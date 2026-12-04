import { useTranslation } from '@/contexts/LanguageContext';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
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
  canGoBack: () => boolean;
  canGoForward: () => boolean;
  addEventListener: (event: string, listener: (event: any) => void) => void;
  removeEventListener: (event: string, listener: (event: any) => void) => void;
};

const browserUrl = (input: string): string => {
  const value = input.trim();
  if (!value) throw new Error('Digite um endereço ou termo para pesquisar.');
  const hasScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(value);
  if (!hasScheme && (/\s/.test(value) || (!value.includes('.') && value !== 'localhost'))) {
    return `https://duckduckgo.com/?q=${encodeURIComponent(value)}`;
  }
  const candidate = hasScheme ? value : `https://${value}`;
  try {
    const url = new URL(candidate);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.toString();
  } catch {
    // Treat input that is not a valid web URL as a search query.
  }
  return `https://duckduckgo.com/?q=${encodeURIComponent(value)}`;
};

export default function BrowserView({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation();
  const hostRef = useRef<View>(null);
  const webviewRef = useRef<BrowserElement | null>(null);
  const [address, setAddress] = useState('https://duckduckgo.com');
  const [currentUrl, setCurrentUrl] = useState('');
  const [pageTitle, setPageTitle] = useState('');
  const [loading, setLoading] = useState(false);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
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
      if (event.url) {
        setCurrentUrl(event.url);
        setAddress(event.url);
      }
      updateHistory();
    };
    const onTitle = (event: any) => setPageTitle(event.title || '');
    const onFail = (event: any) => {
      if (event.errorCode !== -3) {
        setLoading(false);
        setError(event.errorDescription || 'Não foi possível carregar esta página.');
      }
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
      const url = browserUrl(address);
      setAddress(url);
      setError(null);
      setLoading(true);
      await webviewRef.current?.loadURL(url);
    } catch (navigationError) {
      setLoading(false);
      setError(navigationError instanceof Error ? navigationError.message : String(navigationError));
    }
  };

  const runBrowserAction = (action: 'back' | 'forward' | 'reload') => {
    const webview = webviewRef.current;
    if (!webview) return;
    if (action === 'back' && webview.canGoBack()) webview.goBack();
    if (action === 'forward' && webview.canGoForward()) webview.goForward();
    if (action === 'reload') webview.reload();
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.iconButton} accessibilityLabel={t('common.back')}>
          <Ionicons name="arrow-back" size={22} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.heading}>{t('apps.browser')}</Text>
      </View>
      <View style={styles.toolbar}>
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
        <TouchableOpacity onPress={() => runBrowserAction('reload')} style={styles.iconButton} accessibilityLabel={t('browser.reload')}>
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
          style={styles.address}
        />
        <TouchableOpacity onPress={() => void navigate()} style={styles.goButton}>
          <Ionicons name="arrow-forward" size={18} color="#07131D" />
        </TouchableOpacity>
      </View>
      <View style={styles.pageInfo}>
        <Text style={styles.pageTitle} numberOfLines={1}>{pageTitle || currentUrl}</Text>
        {loading && <Text style={styles.loading}>{t('browser.loading')}</Text>}
      </View>
      {!!error && <Text style={styles.error}>{t('browser.loadError', { error })}</Text>}
      <View ref={hostRef} style={styles.webContent} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, minHeight: 0, backgroundColor: '#0A111B', borderRadius: 16, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 10, gap: 12 },
  heading: { color: '#FFF', fontSize: 22, fontWeight: '700' },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: '#151F2B' },
  iconButton: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#263342' },
  disabled: { opacity: 0.35 },
  address: { flex: 1, height: 40, borderRadius: 10, paddingHorizontal: 14, color: '#FFF', backgroundColor: '#0B121B', borderWidth: 1, borderColor: '#354454' },
  goButton: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#00D4FF' },
  pageInfo: { minHeight: 28, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#111A25' },
  pageTitle: { flex: 1, color: '#AAB8C6', fontSize: 12 },
  loading: { color: '#00D4FF', fontSize: 12, marginLeft: 12 },
  error: { color: '#FF9A9A', paddingHorizontal: 16, paddingVertical: 8, backgroundColor: '#291A20' },
  webContent: { flex: 1, minHeight: 200, backgroundColor: '#FFF' },
});
