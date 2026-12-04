import { useTranslation } from '@/contexts/LanguageContext';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { resolveBrowserAddress } from '../services/browserNavigation';
import {
  Platform,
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

export default function BrowserView({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation();
  const hostRef = useRef<View>(null);
  const webviewRef = useRef<BrowserElement | null>(null);
  const [address, setAddress] = useState('https://duckduckgo.com');
  const [currentUrl, setCurrentUrl] = useState('');
  const [pageTitle, setPageTitle] = useState('');
  const [hasLoadedPage, setHasLoadedPage] = useState(false);
  const [loading, setLoading] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [desktopUnavailable, setDesktopUnavailable] = useState(false);

  useEffect(() => {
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
    webview.setAttribute('partition', 'persist:wps5-browser');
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
    webview.addEventListener('did-start-loading', onStart);
    webview.addEventListener('did-stop-loading', onStop);
    webview.addEventListener('did-navigate', onStop);
    webview.addEventListener('did-navigate-in-page', onStop);
    webview.addEventListener('page-title-updated', onTitle);
    webview.addEventListener('did-fail-load', onFail);
    host.appendChild(webview);
    void webview.loadURL('https://duckduckgo.com').catch((loadError: unknown) => {
      setError(loadError instanceof Error ? loadError.message : String(loadError));
      setLoading(false);
    });

    return () => {
      webview.removeEventListener('did-start-loading', onStart);
      webview.removeEventListener('did-stop-loading', onStop);
      webview.removeEventListener('did-navigate', onStop);
      webview.removeEventListener('did-navigate-in-page', onStop);
      webview.removeEventListener('page-title-updated', onTitle);
      webview.removeEventListener('did-fail-load', onFail);
      webviewRef.current = null;
      webview.remove();
    };
  }, []);

  const navigate = async () => {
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
      setAddress('https://duckduckgo.com');
      setError(null);
      setLoading(true);
      void webview.loadURL('https://duckduckgo.com').catch((navigationError: unknown) => {
        setLoading(false);
        setError(navigationError instanceof Error ? navigationError.message : String(navigationError));
      });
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

  const isSecurePage = currentUrl.startsWith('https://');
  let pageDomain = '';
  try {
    pageDomain = currentUrl ? new URL(currentUrl).hostname : '';
  } catch {
    pageDomain = '';
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.iconButton} accessibilityLabel={t('common.back')}>
          <Ionicons name="arrow-back" size={22} color="#FFF" />
        </TouchableOpacity>
        <View style={styles.brandIcon}>
          <Ionicons name="globe-outline" size={21} color="#7DEBFF" />
        </View>
        <View style={styles.headingGroup}>
          <Text style={styles.heading}>WPS5</Text>
          <Text style={styles.subtitle}>{t('apps.browser')}</Text>
        </View>
        <View style={styles.connectionBadge}>
          <View style={[styles.connectionDot, loading && styles.connectionDotLoading]} />
          <Text style={styles.connectionText}>{loading ? t('browser.loading') : 'INTERNET'}</Text>
        </View>
      </View>
      <View style={styles.toolbar}>
        <TouchableOpacity
          onPress={() => runBrowserAction('home')}
          style={styles.iconButton}
          accessibilityLabel={t('browser.home')}
        >
          <Ionicons name="home-outline" size={19} color="#FFF" />
        </TouchableOpacity>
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
          placeholder={t('browser.addressPlaceholder')}
          placeholderTextColor="#9AA4B2"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="go"
          selectTextOnFocus
          style={styles.address}
        />
        <TouchableOpacity onPress={() => void navigate()} style={styles.goButton}>
          <Ionicons name="arrow-forward" size={18} color="#07131D" />
        </TouchableOpacity>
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
      {!!error && <Text style={styles.error}>{t('browser.loadError', { error })}</Text>}
      <View style={styles.webContent}>
        {!hasLoadedPage && (
          <View style={styles.startPage}>
            <View style={styles.startPageGlow} />
            <View style={styles.startPageContent}>
              <View style={styles.startPageLogo}>
                <Ionicons name="globe-outline" size={34} color="#75E9FF" />
              </View>
              <Text style={styles.startTitle}>WPS5</Text>
              <Text style={styles.startSubtitle}>{t('browser.startPage')}</Text>
              <View style={styles.favoriteRow}>
                <TouchableOpacity style={styles.favorite} onPress={() => openFavorite('https://duckduckgo.com')}>
                  <Ionicons name="search" size={21} color="#7DEBFF" />
                  <Text style={styles.favoriteLabel}>DuckDuckGo</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.favorite} onPress={() => openFavorite('https://www.youtube.com')}>
                  <Ionicons name="logo-youtube" size={21} color="#FF6B6B" />
                  <Text style={styles.favoriteLabel}>YouTube</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.favorite} onPress={() => openFavorite('https://www.wikipedia.org')}>
                  <Ionicons name="book-outline" size={21} color="#E4EAF1" />
                  <Text style={styles.favoriteLabel}>Wikipedia</Text>
                </TouchableOpacity>
              </View>
            </View>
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
  startPage: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: '#0B121B' },
  startPageGlow: { position: 'absolute', width: 440, height: 440, borderRadius: 220, backgroundColor: 'rgba(0, 188, 235, 0.08)', top: -150, right: -100 },
  startPageContent: { alignItems: 'center', padding: 24 },
  startPageLogo: { width: 76, height: 76, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: '#123449', borderWidth: 1, borderColor: '#24647B' },
  startTitle: { color: '#F6FAFF', fontSize: 30, fontWeight: '800', letterSpacing: 5, marginTop: 18 },
  startSubtitle: { color: '#9AABBB', fontSize: 14, marginTop: 8 },
  favoriteRow: { flexDirection: 'row', gap: 14, marginTop: 28 },
  favorite: { minWidth: 126, height: 80, paddingHorizontal: 16, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#142130', borderWidth: 1, borderColor: '#293B4D' },
  favoriteLabel: { color: '#D9E3EC', fontSize: 12, fontWeight: '600' },
});
