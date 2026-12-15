import { useTranslation } from '@/contexts/LanguageContext';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import {
  BROWSER_FAVORITES_EVENT,
  BROWSER_FAVORITES_KEY,
  BROWSER_PENDING_URL_KEY,
  GAME_BROWSER_SITES,
  GAME_BROWSER_SITES_KEY,
  isGameBrowserUrlAllowed,
  parseBrowserFavorites,
  parseGameBrowserSiteIds,
  resolveBrowserAddress,
} from '../services/browserNavigation';
import type { GameBrowserSiteId } from '../services/browserNavigation';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

type BrowserElement = HTMLElement & {
  loadURL: (url: string) => Promise<void>;
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
  stop: () => void;
  canGoBack: () => boolean;
  canGoForward: () => boolean;
  getURL: () => string;
  addEventListener: (event: string, listener: (event: any) => void) => void;
  removeEventListener: (event: string, listener: (event: any) => void) => void;
};

type BrowserMode = 'chooser' | 'normal' | 'games-setup' | 'games-menu' | 'games-site';
type BrowserFavorite = { title: string; url: string };
const GAMES_BLOCKED_ERROR = 'games-site-navigation-blocked';
const GAME_SITE_BY_ID = new Map(GAME_BROWSER_SITES.map((site) => [site.id, site]));

function getStoredValue(key: string) {
  try {
    return typeof window === 'undefined' ? null : window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export default function BrowserView({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation();
  const hostRef = useRef<View>(null);
  const webviewRef = useRef<BrowserElement | null>(null);
  const [mode, setMode] = useState<BrowserMode>(() => (
    getStoredValue(BROWSER_PENDING_URL_KEY) ? 'normal' : 'chooser'
  ));
  const [address, setAddress] = useState('');
  const [currentUrl, setCurrentUrl] = useState('');
  const [pageTitle, setPageTitle] = useState('');
  const [hasLoadedPage, setHasLoadedPage] = useState(false);
  const [favorites, setFavorites] = useState<BrowserFavorite[]>(() => (
    parseBrowserFavorites(getStoredValue(BROWSER_FAVORITES_KEY))
  ));
  const [gameSiteIds, setGameSiteIds] = useState<GameBrowserSiteId[]>(() => (
    parseGameBrowserSiteIds(getStoredValue(GAME_BROWSER_SITES_KEY))
  ));
  const [draftGameSiteIds, setDraftGameSiteIds] = useState<GameBrowserSiteId[]>([]);
  const [currentGameSiteId, setCurrentGameSiteId] = useState<GameBrowserSiteId | null>(null);
  const [loading, setLoading] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [desktopUnavailable, setDesktopUnavailable] = useState(false);

  useEffect(() => {
    if (mode !== 'normal' && mode !== 'games-site') return;
    if (Platform.OS !== 'web' || typeof document === 'undefined') {
      setDesktopUnavailable(true);
      return;
    }
    if (!(window as any).electronAPI) {
      setDesktopUnavailable(true);
      return;
    }
    const host = hostRef.current as unknown as HTMLElement | null;
    if (!host) return;

    const webview = document.createElement('webview') as unknown as BrowserElement;
    const activeMode = mode;
    const gameSite = activeMode === 'games-site' && currentGameSiteId
      ? GAME_SITE_BY_ID.get(currentGameSiteId)
      : undefined;
    webview.setAttribute('partition', activeMode === 'normal'
      ? 'persist:wps5-browser-normal'
      : 'persist:wps5-browser-games');
    webview.setAttribute('allowpopups', 'false');
    webview.setAttribute('webpreferences', 'nodeIntegration=no,contextIsolation=yes,sandbox=yes,webSecurity=yes,allowRunningInsecureContent=no');
    webview.style.width = '100%';
    webview.style.height = '100%';
    webview.style.border = '0';
    webviewRef.current = webview;

    const updateHistory = () => {
      setCanGoBack(webview.canGoBack());
      setCanGoForward(webview.canGoForward());
    };
    const onStart = () => {
      setLoading(true);
      setError(null);
    };
    const onStop = (event: any) => {
      setLoading(false);
      const url = event.url || webview.getURL();
      if (url) {
        setCurrentUrl(url);
        setAddress(url);
        setHasLoadedPage(true);
      }
      updateHistory();
    };
    const onTitle = (event: any) => setPageTitle(event.title || '');
    const onFail = (event: any) => {
      if (event.isMainFrame) {
        setLoading(false);
        if (event.errorCode !== -3) {
          setError(event.errorDescription || 'Não foi possível carregar esta página.');
        }
      }
      updateHistory();
    };
    const onWillNavigate = (event: any) => {
      let isWebUrl = false;
      try {
        const target = new URL(event.url);
        isWebUrl = target.protocol === 'https:' || target.protocol === 'http:';
      } catch {
        isWebUrl = false;
      }
      if (!isWebUrl || (activeMode === 'games-site' && !isGameBrowserUrlAllowed(event.url, gameSite))) {
        event.preventDefault();
        setError(activeMode === 'games-site' ? GAMES_BLOCKED_ERROR : event.url);
      }
    };
    webview.addEventListener('did-start-loading', onStart);
    webview.addEventListener('did-stop-loading', onStop);
    webview.addEventListener('did-navigate', onStop);
    webview.addEventListener('did-navigate-in-page', onStop);
    webview.addEventListener('page-title-updated', onTitle);
    webview.addEventListener('did-fail-load', onFail);
    webview.addEventListener('will-navigate', onWillNavigate);
    host.appendChild(webview);

    let initialUrl = '';
    if (activeMode === 'normal') {
      const pendingUrl = getStoredValue(BROWSER_PENDING_URL_KEY);
      if (pendingUrl) {
        try {
          initialUrl = resolveBrowserAddress(pendingUrl);
        } catch {
          initialUrl = '';
        }
      }
      try {
        window.localStorage.removeItem(BROWSER_PENDING_URL_KEY);
      } catch (storageError) {
        console.error('[Browser] Could not clear the pending favorite URL:', storageError);
      }
    } else {
      initialUrl = gameSite?.url || '';
    }
    if (initialUrl) {
      setAddress(initialUrl);
      setLoading(true);
      void webview.loadURL(initialUrl).catch((loadError: unknown) => {
        setError(loadError instanceof Error ? loadError.message : String(loadError));
        setLoading(false);
      });
    } else {
      setHasLoadedPage(false);
      setCurrentUrl('');
      setPageTitle('');
    }

    return () => {
      webview.removeEventListener('did-start-loading', onStart);
      webview.removeEventListener('did-stop-loading', onStop);
      webview.removeEventListener('did-navigate', onStop);
      webview.removeEventListener('did-navigate-in-page', onStop);
      webview.removeEventListener('page-title-updated', onTitle);
      webview.removeEventListener('did-fail-load', onFail);
      webview.removeEventListener('will-navigate', onWillNavigate);
      webviewRef.current = null;
      webview.remove();
    };
  }, [currentGameSiteId, mode, t]);

  const navigate = async () => {
    if (mode !== 'normal') return;
    try {
      const url = resolveBrowserAddress(address);
      if (!webviewRef.current) {
        setDesktopUnavailable(true);
        return;
      }
      setAddress(url);
      setError(null);
      setLoading(true);
      await webviewRef.current.loadURL(url);
    } catch (navigationError) {
      setLoading(false);
      setError(navigationError instanceof Error ? navigationError.message : String(navigationError));
    }
  };

  const runBrowserAction = (action: 'back' | 'forward' | 'reload' | 'stop' | 'home') => {
    const webview = webviewRef.current;
    if (!webview) return;
    if (action === 'back' && webview.canGoBack()) webview.goBack();
    if (action === 'forward' && webview.canGoForward()) webview.goForward();
    if (action === 'reload') webview.reload();
    if (action === 'stop') webview.stop();
    if (action === 'home') {
      setAddress('');
      setPageTitle('');
      setCurrentUrl('');
      setHasLoadedPage(false);
      setError(null);
    }
  };

  const openFavorite = (url: string) => {
    setAddress(url);
    setError(null);
    if (!webviewRef.current) {
      setDesktopUnavailable(true);
      return;
    }
    setLoading(true);
    void webviewRef.current.loadURL(url).catch((navigationError: unknown) => {
      setLoading(false);
      setError(navigationError instanceof Error ? navigationError.message : String(navigationError));
    });
  };

  const openNormalBrowser = () => {
    setError(null);
    setCurrentUrl('');
    setPageTitle('');
    setHasLoadedPage(false);
    setAddress('');
    setMode('normal');
  };

  const openGamesBrowser = () => {
    setDraftGameSiteIds(gameSiteIds);
    setError(null);
    setMode(gameSiteIds.length ? 'games-menu' : 'games-setup');
  };

  const toggleGameSite = (siteId: GameBrowserSiteId) => {
    setDraftGameSiteIds((previous) => {
      if (previous.includes(siteId)) return previous.filter((id) => id !== siteId);
      if (previous.length >= 5) return previous;
      return [...previous, siteId];
    });
    setError(null);
  };

  const saveGameSites = () => {
    if (draftGameSiteIds.length < 1 || draftGameSiteIds.length > 5) {
      setError(t('browser.selectOneToFive'));
      return;
    }
    try {
      window.localStorage.setItem(GAME_BROWSER_SITES_KEY, JSON.stringify(draftGameSiteIds));
      setGameSiteIds(draftGameSiteIds);
      setMode('games-menu');
      setError(null);
    } catch (storageError) {
      setError(storageError instanceof Error ? storageError.message : String(storageError));
    }
  };

  const openGameSite = (siteId: GameBrowserSiteId) => {
    if (!gameSiteIds.includes(siteId)) return;
    setCurrentGameSiteId(siteId);
    setCurrentUrl('');
    setPageTitle('');
    setHasLoadedPage(false);
    setError(null);
    setMode('games-site');
  };

  const toggleFavorite = () => {
    if (!currentUrl || !/^https?:\/\//i.test(currentUrl)) return;
    const alreadySaved = favorites.some((favorite) => favorite.url === currentUrl);
    const next = alreadySaved
      ? favorites.filter((favorite) => favorite.url !== currentUrl)
      : [...favorites, {
        url: currentUrl,
        title: (pageTitle || new URL(currentUrl).hostname).slice(0, 100),
      }].slice(-30);
    try {
      window.localStorage.setItem(BROWSER_FAVORITES_KEY, JSON.stringify(next));
      setFavorites(next);
      window.dispatchEvent(new Event(BROWSER_FAVORITES_EVENT));
      setError(null);
    } catch (storageError) {
      setError(storageError instanceof Error ? storageError.message : String(storageError));
    }
  };

  const backToBrowserChooser = () => {
    setError(null);
    setMode('chooser');
  };

  const savedCurrentPage = favorites.some((favorite) => favorite.url === currentUrl);
  const isSecurePage = currentUrl.startsWith('https://');
  let pageDomain = '';
  try {
    pageDomain = currentUrl ? new URL(currentUrl).hostname : '';
  } catch {
    pageDomain = '';
  }

  if (mode === 'chooser') {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onBack} style={styles.iconButton} accessibilityLabel={t('common.back')}>
            <Ionicons name="arrow-back" size={22} color="#FFF" />
          </TouchableOpacity>
          <View style={styles.brandIcon}><Ionicons name="globe-outline" size={21} color="#7DEBFF" /></View>
          <View style={styles.headingGroup}>
            <Text style={styles.heading}>WPS5</Text>
            <Text style={styles.subtitle}>{t('browser.chooseMode')}</Text>
          </View>
        </View>
        <View style={styles.modeScreen}>
          <TouchableOpacity style={styles.modeCard} onPress={openNormalBrowser}>
            <Ionicons name="globe-outline" size={36} color="#7DEBFF" />
            <Text style={styles.modeTitle}>{t('browser.normalBrowser')}</Text>
            <Text style={styles.modeDescription}>{t('browser.normalDescription')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.modeCard} onPress={openGamesBrowser}>
            <Ionicons name="game-controller-outline" size={36} color="#7DEBFF" />
            <Text style={styles.modeTitle}>{t('browser.gamesBrowser')}</Text>
            <Text style={styles.modeDescription}>{t('browser.gamesDescription')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (mode === 'games-setup') {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => setMode(gameSiteIds.length ? 'games-menu' : 'chooser')}
            style={styles.iconButton}
            accessibilityLabel={t('common.back')}
          >
            <Ionicons name="arrow-back" size={22} color="#FFF" />
          </TouchableOpacity>
          <View style={styles.brandIcon}><Ionicons name="game-controller-outline" size={21} color="#7DEBFF" /></View>
          <View style={styles.headingGroup}>
            <Text style={styles.heading}>{t('browser.gamesBrowser')}</Text>
            <Text style={styles.subtitle}>{t('browser.configureGameSites')}</Text>
          </View>
          <Text style={styles.connectionText}>{t('browser.selectedSites', { count: draftGameSiteIds.length })}</Text>
        </View>
        <ScrollView contentContainerStyle={styles.gameSetupContent}>
          {GAME_BROWSER_SITES.map((site) => {
            const selected = draftGameSiteIds.includes(site.id);
            return (
              <TouchableOpacity
                key={site.id}
                style={[styles.gameSiteOption, selected && styles.gameSiteOptionSelected]}
                onPress={() => toggleGameSite(site.id)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected }}
              >
                <Ionicons name="game-controller-outline" size={22} color="#7DEBFF" />
                <View style={styles.gameSiteInfo}>
                  <Text style={styles.modeTitle}>{site.name}</Text>
                  <Text style={styles.gameSiteUrl}>{site.url}</Text>
                </View>
                <Ionicons name={selected ? 'checkbox' : 'square-outline'} size={23} color={selected ? '#70E6B2' : '#8798A8'} />
              </TouchableOpacity>
            );
          })}
          {!!error && <Text style={styles.error}>{error}</Text>}
          <TouchableOpacity
            style={[styles.primaryButton, !draftGameSiteIds.length && styles.disabled]}
            onPress={saveGameSites}
            disabled={!draftGameSiteIds.length}
          >
            <Text style={styles.primaryButtonText}>{t('browser.saveGameSites')}</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    );
  }

  if (mode === 'games-menu') {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={backToBrowserChooser} style={styles.iconButton} accessibilityLabel={t('common.back')}>
            <Ionicons name="arrow-back" size={22} color="#FFF" />
          </TouchableOpacity>
          <View style={styles.brandIcon}><Ionicons name="game-controller-outline" size={21} color="#7DEBFF" /></View>
          <View style={styles.headingGroup}>
            <Text style={styles.heading}>{t('browser.gamesBrowser')}</Text>
            <Text style={styles.subtitle}>{t('browser.chooseGamesSite')}</Text>
          </View>
          <TouchableOpacity
            style={styles.iconButton}
            onPress={() => { setDraftGameSiteIds(gameSiteIds); setError(null); setMode('games-setup'); }}
            accessibilityLabel={t('browser.manageGameSites')}
          >
            <Ionicons name="settings-outline" size={20} color="#FFF" />
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.gameMenuContent}>
          {gameSiteIds.map((siteId) => {
            const site = GAME_SITE_BY_ID.get(siteId);
            if (!site) return null;
            return (
              <TouchableOpacity key={site.id} style={styles.gameSiteCard} onPress={() => openGameSite(site.id)}>
                <Ionicons name="game-controller" size={26} color="#7DEBFF" />
                <Text style={styles.modeTitle}>{site.name}</Text>
                <Text style={styles.gameSiteUrl}>{site.url}</Text>
                <Ionicons name="arrow-forward" size={20} color="#7DEBFF" />
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={backToBrowserChooser} style={styles.iconButton} accessibilityLabel={t('common.back')}>
          <Ionicons name="arrow-back" size={22} color="#FFF" />
        </TouchableOpacity>
        <View style={styles.brandIcon}>
          <Ionicons name="globe-outline" size={21} color="#7DEBFF" />
        </View>
        <View style={styles.headingGroup}>
          <Text style={styles.heading}>WPS5</Text>
          <Text style={styles.subtitle}>{mode === 'normal' ? t('browser.normalBrowser') : t('browser.gamesBrowser')}</Text>
        </View>
        <View style={styles.connectionBadge}>
          <View style={[styles.connectionDot, loading && styles.connectionDotLoading]} />
          <Text style={styles.connectionText}>{loading ? t('browser.loading') : 'INTERNET'}</Text>
        </View>
      </View>
      <View style={styles.toolbar}>
        {mode === 'normal' ? (
          <TouchableOpacity
            onPress={() => runBrowserAction('home')}
            style={styles.iconButton}
            accessibilityLabel={t('browser.home')}
          >
            <Ionicons name="home-outline" size={19} color="#FFF" />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            onPress={() => setMode('games-menu')}
            style={styles.iconButton}
            accessibilityLabel={t('browser.backToSites')}
          >
            <Ionicons name="grid-outline" size={19} color="#FFF" />
          </TouchableOpacity>
        )}
        <TouchableOpacity
          onPress={() => runBrowserAction('back')}
          disabled={!canGoBack}
          style={[styles.iconButton, !canGoBack && styles.disabled]}
          accessibilityLabel={t('browser.back')}
        >
          <Ionicons name="chevron-back" size={21} color="#FFF" />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => runBrowserAction('forward')}
          disabled={!canGoForward}
          style={[styles.iconButton, !canGoForward && styles.disabled]}
          accessibilityLabel={t('browser.forward')}
        >
          <Ionicons name="chevron-forward" size={21} color="#FFF" />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => runBrowserAction(loading ? 'stop' : 'reload')}
          style={styles.iconButton}
          accessibilityLabel={loading ? t('browser.stop') : t('browser.reload')}
        >
          <Ionicons name={loading ? 'close' : 'refresh'} size={19} color="#FFF" />
        </TouchableOpacity>
        <TextInput
          value={address}
          onChangeText={setAddress}
          onSubmitEditing={() => void navigate()}
          placeholder={mode === 'normal' ? t('browser.addressPlaceholder') : t('browser.gamesBrowser')}
          placeholderTextColor="#9AA4B2"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="go"
          selectTextOnFocus
          editable={mode === 'normal'}
          style={styles.address}
        />
        {mode === 'normal' ? (
          <>
            <TouchableOpacity onPress={() => void navigate()} style={styles.goButton}>
              <Ionicons name="arrow-forward" size={18} color="#07131D" />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={toggleFavorite}
              style={[styles.iconButton, !currentUrl && styles.disabled]}
              disabled={!currentUrl}
              accessibilityLabel={savedCurrentPage ? t('browser.removeFavorite') : t('browser.markFavorite')}
            >
              <Ionicons name={savedCurrentPage ? 'star' : 'star-outline'} size={19} color={savedCurrentPage ? '#FFD166' : '#FFF'} />
            </TouchableOpacity>
          </>
        ) : null}
      </View>
      <View style={styles.pageInfo}>
        <View style={styles.pageIdentity}>
          <Ionicons
            name={isSecurePage ? 'lock-closed' : 'globe-outline'}
            size={13}
            color={isSecurePage ? '#70E6B2' : '#9AA4B2'}
          />
          <Text style={styles.pageTitle} numberOfLines={1}>{pageTitle || currentUrl || t('browser.newTab')}</Text>
        </View>
        <Text style={styles.pageDomain} numberOfLines={1}>{pageDomain}</Text>
      </View>
      {desktopUnavailable && <Text style={styles.error}>{t('browser.desktopOnly')}</Text>}
      {!!error && (
        <Text style={styles.error}>
          {error === GAMES_BLOCKED_ERROR ? t('browser.gamesBlocked') : t('browser.loadError', { error })}
        </Text>
      )}
      <View style={styles.webContent}>
        {!hasLoadedPage && mode === 'normal' && (
          <View style={styles.startPage}>
            <View style={styles.startPageGlow} />
            <View style={styles.startPageContent}>
              <View style={styles.startPageLogo}>
                <Ionicons name="globe-outline" size={34} color="#75E9FF" />
              </View>
              <Text style={styles.startTitle}>WPS5</Text>
              <Text style={styles.startSubtitle}>{t('browser.normalStartPage')}</Text>
              <Text style={styles.favoriteSectionTitle}>{t('browser.savedSites')}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.favoriteRow}>
                {favorites.map((favorite) => (
                  <TouchableOpacity key={favorite.url} style={styles.favorite} onPress={() => openFavorite(favorite.url)}>
                    <Ionicons name="globe-outline" size={21} color="#7DEBFF" />
                    <Text style={styles.favoriteLabel} numberOfLines={1}>{favorite.title}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              {!favorites.length && <Text style={styles.startSubtitle}>{t('browser.noFavorites')}</Text>}
            </View>
          </View>
        )}
        {!hasLoadedPage && mode === 'games-site' && (
          <View style={styles.gameLoading}>
            <Ionicons name="game-controller-outline" size={34} color="#7DEBFF" />
            <Text style={styles.startSubtitle}>{t('browser.loading')}</Text>
          </View>
        )}
        <View ref={hostRef} style={[styles.webviewHost, !hasLoadedPage && styles.hiddenWebview]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, minHeight: 0, backgroundColor: '#0A111B', borderRadius: 16, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 12, gap: 12, backgroundColor: '#0D1724' },
  brandIcon: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#15364A', borderWidth: 1, borderColor: '#24647B' },
  headingGroup: { flex: 1 },
  heading: { color: '#FFF', fontSize: 18, fontWeight: '800', letterSpacing: 1.2 },
  subtitle: { color: '#9AAFC1', fontSize: 12, marginTop: 1 },
  connectionBadge: { flexDirection: 'row', alignItems: 'center', gap: 7, borderWidth: 1, borderColor: '#263A4E', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 },
  connectionDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#66D6A4' },
  connectionDotLoading: { backgroundColor: '#7DEBFF' },
  connectionText: { color: '#B8C6D3', fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#151F2B', borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#243243' },
  iconButton: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#263342' },
  disabled: { opacity: 0.35 },
  address: { flex: 1, height: 40, borderRadius: 20, paddingHorizontal: 16, color: '#FFF', backgroundColor: '#0B121B', borderWidth: 1, borderColor: '#354454' },
  goButton: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#7DEBFF' },
  pageInfo: { minHeight: 32, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#101925', gap: 12 },
  pageIdentity: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7 },
  pageTitle: { flex: 1, color: '#C4D0DC', fontSize: 12 },
  pageDomain: { maxWidth: '40%', color: '#7F91A3', fontSize: 11 },
  error: { color: '#FF9A9A', paddingHorizontal: 16, paddingVertical: 8, backgroundColor: '#291A20' },
  webContent: { flex: 1, minHeight: 200, backgroundColor: '#0B121B' },
  webviewHost: { ...StyleSheet.absoluteFillObject, top: 0, backgroundColor: '#FFF' },
  hiddenWebview: { opacity: 0, pointerEvents: 'none' },
  modeScreen: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 20, padding: 28 },
  modeCard: { width: '42%', minHeight: 230, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, borderRadius: 20, backgroundColor: '#142130', borderWidth: 1, borderColor: '#2A3B4D' },
  modeTitle: { color: '#F3F7FB', fontSize: 17, fontWeight: '800', textAlign: 'center' },
  modeDescription: { maxWidth: 420, color: '#9AAFC1', fontSize: 13, lineHeight: 19, textAlign: 'center' },
  gameSetupContent: { flexGrow: 1, alignItems: 'center', gap: 12, paddingHorizontal: 24, paddingVertical: 18 },
  gameSiteOption: { width: '100%', maxWidth: 760, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, borderRadius: 14, backgroundColor: '#142130', borderWidth: 1, borderColor: '#293B4D' },
  gameSiteOptionSelected: { borderColor: '#70E6B2', backgroundColor: '#172D31' },
  gameSiteInfo: { flex: 1, alignItems: 'flex-start', gap: 4 },
  gameSiteUrl: { color: '#8396A8', fontSize: 12 },
  primaryButton: { minWidth: 220, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, borderRadius: 13, backgroundColor: '#7DEBFF' },
  primaryButtonText: { color: '#07131D', fontSize: 14, fontWeight: '800' },
  gameMenuContent: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 },
  gameSiteCard: { width: '100%', maxWidth: 760, minHeight: 74, flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 20, borderRadius: 15, backgroundColor: '#142130', borderWidth: 1, borderColor: '#293B4D' },
  gameLoading: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: '#0B121B' },
  startPage: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: '#0B121B' },
  startPageGlow: { position: 'absolute', width: 440, height: 440, borderRadius: 220, backgroundColor: 'rgba(0, 188, 235, 0.08)', top: -150, right: -100 },
  startPageContent: { alignItems: 'center', padding: 24 },
  startPageLogo: { width: 76, height: 76, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: '#123449', borderWidth: 1, borderColor: '#24647B' },
  startTitle: { color: '#F6FAFF', fontSize: 30, fontWeight: '800', letterSpacing: 5, marginTop: 18 },
  startSubtitle: { color: '#9AABBB', fontSize: 14, marginTop: 8, textAlign: 'center' },
  favoriteSectionTitle: { color: '#DDE8F0', fontSize: 13, fontWeight: '700', marginTop: 22 },
  favoriteRow: { flexDirection: 'row', gap: 14, marginTop: 12, paddingHorizontal: 8 },
  favorite: { minWidth: 126, height: 80, paddingHorizontal: 16, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#142130', borderWidth: 1, borderColor: '#293B4D' },
  favoriteLabel: { color: '#D9E3EC', fontSize: 12, fontWeight: '600' },
});
