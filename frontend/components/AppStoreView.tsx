import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTranslation } from '@/contexts/LanguageContext';

type StoreTab = 'flatpak' | 'steam';
type StoreApp = { appId: string; name: string };
type SteamGame = {
  appId: string;
  name: string;
  image: string;
  price: string | null;
  linuxSupported: boolean;
};
type FlatpakStatus = {
  success: boolean;
  supported: boolean;
  platformSupported: boolean;
  message: string;
  flathubConfigured: boolean;
  installedApps: StoreApp[];
};
type SteamStatus = {
  success: boolean;
  supported: boolean;
  nativeInstalled: boolean;
  flatpakInstalled: boolean;
  message: string;
};

const STEAM_FLATPAK_ID = 'com.valvesoftware.Steam';
const getApi = () => (typeof window === 'undefined' ? undefined : (window as any).electronAPI);

export default function AppStoreView({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<StoreTab>('flatpak');
  const [flatpakStatus, setFlatpakStatus] = useState<FlatpakStatus | null>(null);
  const [steamStatus, setSteamStatus] = useState<SteamStatus | null>(null);
  const [canInstallFlatpakFromWps5, setCanInstallFlatpakFromWps5] = useState(false);
  const [flatpakQuery, setFlatpakQuery] = useState('');
  const [steamQuery, setSteamQuery] = useState('');
  const [flatpakApps, setFlatpakApps] = useState<StoreApp[]>([]);
  const [steamGames, setSteamGames] = useState<SteamGame[]>([]);
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState('');
  const [operationOutput, setOperationOutput] = useState('');

  const refreshStatus = useCallback(async () => {
    try {
      const api = getApi();
      if (!api?.getAppStoreFlatpakStatus || !api?.getAppStoreSteamStatus) {
        setMessage(t('appStore.desktopOnly'));
        return;
      }
      const [flatpak, steam, packageStatus] = await Promise.all([
        api.getAppStoreFlatpakStatus(),
        api.getAppStoreSteamStatus(),
        api.getArchPackageStatus?.(),
      ]);
      if (!flatpak?.success) throw new Error(flatpak?.error || t('appStore.statusError'));
      if (!steam?.success) throw new Error(steam?.error || t('appStore.statusError'));
      setFlatpakStatus(flatpak);
      setSteamStatus(steam);
      setCanInstallFlatpakFromWps5(!!packageStatus?.supported && !!packageStatus?.canRequestAuthorization);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('appStore.statusError'));
    }
  }, [t]);

  useEffect(() => {
    void refreshStatus();
    const unsubscribe = getApi()?.onAppStoreOutput?.((chunk: string) => {
      setOperationOutput((previous: string) => `${previous}${chunk}`.slice(-64 * 1024));
    });
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [refreshStatus]);

  const installedFlatpakIds = useMemo(
    () => new Set(flatpakStatus?.installedApps?.map((app) => app.appId) || []),
    [flatpakStatus],
  );

  const searchFlatpak = async () => {
    setSearching(true);
    setMessage('');
    setFlatpakApps([]);
    try {
      const result = await getApi()?.searchAppStoreFlatpak(flatpakQuery);
      if (!result?.success) throw new Error(result?.error || t('appStore.searchError'));
      setFlatpakApps(result.apps || []);
      if (!result.apps?.length) setMessage(t('appStore.noResults'));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('appStore.searchError'));
    } finally {
      setSearching(false);
    }
  };

  const searchSteam = async () => {
    setSearching(true);
    setMessage('');
    setSteamGames([]);
    try {
      const result = await getApi()?.searchAppStoreSteam(steamQuery);
      if (!result?.success) throw new Error(result?.error || t('appStore.searchError'));
      setSteamGames(result.games || []);
      if (!result.games?.length) setMessage(t('appStore.noResults'));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('appStore.searchError'));
    } finally {
      setSearching(false);
    }
  };

  const runFlatpakOperation = async (appId: string, operation: 'install' | 'uninstall') => {
    setBusy(true);
    setMessage('');
    setOperationOutput('');
    try {
      const api = getApi();
      const result = operation === 'install'
        ? await api?.installAppStoreFlatpak(appId)
        : await api?.uninstallAppStoreFlatpak(appId);
      if (result?.cancelled) {
        setMessage(t('appStore.cancelled'));
      } else if (!result?.success) {
        throw new Error(result?.error || t('appStore.operationError'));
      } else {
        setMessage(operation === 'install' ? t('appStore.installed') : t('appStore.uninstalled'));
        await refreshStatus();
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('appStore.operationError'));
    } finally {
      setBusy(false);
    }
  };

  const installFlatpakRuntime = async () => {
    setBusy(true);
    setMessage('');
    try {
      const result = await getApi()?.installArchPackages(['extra/flatpak']);
      if (result?.cancelled) {
        setMessage(t('appStore.cancelled'));
      } else if (!result?.success) {
        throw new Error(result?.error || t('appStore.operationError'));
      } else {
        setMessage(t('appStore.flatpakInstalled'));
        await refreshStatus();
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('appStore.operationError'));
    } finally {
      setBusy(false);
    }
  };

  const openSteam = async () => {
    setBusy(true);
    setMessage('');
    try {
      const result = await getApi()?.openAppStoreSteam();
      if (!result?.success) throw new Error(result?.error || t('appStore.steamLaunchError'));
      setMessage(t('appStore.steamLoginHelp'));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('appStore.steamLaunchError'));
    } finally {
      setBusy(false);
    }
  };

  const openSteamGame = async (appId: string) => {
    setBusy(true);
    setMessage('');
    try {
      const result = await getApi()?.openAppStoreSteamGame(appId);
      if (!result?.success) throw new Error(result?.error || t('appStore.steamLaunchError'));
      setMessage(t('appStore.steamGameHelp'));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('appStore.steamLaunchError'));
    } finally {
      setBusy(false);
    }
  };

  const installSteamClient = async () => {
    await runFlatpakOperation(STEAM_FLATPAK_ID, 'install');
  };

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={onBack} accessibilityLabel={t('common.back')}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <View style={styles.headerMark}>
          <Ionicons name="storefront-outline" size={22} color="#75E9FF" />
        </View>
        <View style={styles.headerText}>
          <Text style={styles.title}>{t('appStore.title')}</Text>
          <Text style={styles.subtitle}>{t('appStore.subtitle')}</Text>
        </View>
      </View>

      <View style={styles.tabs}>
        <TouchableOpacity
          style={[styles.tab, tab === 'flatpak' && styles.activeTab]}
          onPress={() => { setTab('flatpak'); setMessage(''); }}
        >
          <Ionicons name="cube-outline" size={19} color={tab === 'flatpak' ? '#06131B' : '#D3DFE8'} />
          <Text style={[styles.tabText, tab === 'flatpak' && styles.activeTabText]}>Flathub</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, tab === 'steam' && styles.activeTab]}
          onPress={() => { setTab('steam'); setMessage(''); }}
        >
          <Ionicons name="logo-steam" size={19} color={tab === 'steam' ? '#06131B' : '#D3DFE8'} />
          <Text style={[styles.tabText, tab === 'steam' && styles.activeTabText]}>Steam</Text>
        </TouchableOpacity>
      </View>

      {tab === 'flatpak' ? (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.description}>{t('appStore.flatpakDescription')}</Text>
          {flatpakStatus && (
            <View style={styles.statusCard}>
              <Ionicons
                name={flatpakStatus.supported ? 'checkmark-circle' : 'information-circle'}
                size={22}
                color={flatpakStatus.supported ? '#65D6A4' : '#75E9FF'}
              />
              <Text style={styles.statusText}>{flatpakStatus.message}</Text>
            </View>
          )}
          {flatpakStatus && !flatpakStatus.supported ? (
            !flatpakStatus.platformSupported ? (
              <Text style={styles.hint}>{t('appStore.linuxOnly')}</Text>
            ) : canInstallFlatpakFromWps5 ? (
              <TouchableOpacity style={styles.primaryButton} onPress={() => void installFlatpakRuntime()} disabled={busy}>
                <Ionicons name="download-outline" size={20} color="#07131D" />
                <Text style={styles.primaryButtonText}>{t('appStore.installFlatpak')}</Text>
              </TouchableOpacity>
            ) : (
              <Text style={styles.hint}>{t('appStore.flatpakSetupHelp')}</Text>
            )
          ) : (
            <>
              <View style={styles.searchRow}>
                <TextInput
                  value={flatpakQuery}
                  onChangeText={setFlatpakQuery}
                  onSubmitEditing={() => void searchFlatpak()}
                  placeholder={t('appStore.flatpakPlaceholder')}
                  placeholderTextColor="#8D9AA8"
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="search"
                  editable={!searching && !busy}
                  style={styles.searchInput}
                />
                <TouchableOpacity style={styles.searchButton} onPress={() => void searchFlatpak()} disabled={searching || busy}>
                  <Ionicons name="search" size={19} color="#07131D" />
                </TouchableOpacity>
              </View>
              {!flatpakStatus?.flathubConfigured && (
                <Text style={styles.hint}>{t('appStore.flathubWillBeAdded')}</Text>
              )}
              {flatpakApps.map((item) => {
                const installed = installedFlatpakIds.has(item.appId);
                return (
                  <View key={item.appId} style={styles.appCard}>
                    <View style={styles.appIcon}>
                      <Ionicons name="apps-outline" size={24} color="#7DEBFF" />
                    </View>
                    <View style={styles.appDetails}>
                      <Text style={styles.appName} numberOfLines={1}>{item.name}</Text>
                      <Text style={styles.appId} numberOfLines={1}>{item.appId}</Text>
                    </View>
                    <TouchableOpacity
                      style={[styles.smallButton, installed && styles.removeButton]}
                      onPress={() => void runFlatpakOperation(item.appId, installed ? 'uninstall' : 'install')}
                      disabled={busy}
                    >
                      <Text style={styles.smallButtonText}>{installed ? t('appStore.remove') : t('appStore.install')}</Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
            </>
          )}
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.description}>{t('appStore.steamDescription')}</Text>
          <View style={styles.statusCard}>
            <Ionicons
              name={steamStatus?.nativeInstalled || steamStatus?.flatpakInstalled ? 'checkmark-circle' : 'information-circle'}
              size={22}
              color={steamStatus?.nativeInstalled || steamStatus?.flatpakInstalled ? '#65D6A4' : '#75E9FF'}
            />
            <Text style={styles.statusText}>{steamStatus?.message || t('appStore.checking')}</Text>
          </View>
          <View style={styles.steamActions}>
            <TouchableOpacity style={styles.primaryButton} onPress={() => void openSteam()} disabled={busy || !(steamStatus?.nativeInstalled || steamStatus?.flatpakInstalled)}>
              <Ionicons name="log-in-outline" size={20} color="#07131D" />
              <Text style={styles.primaryButtonText}>{t('appStore.openSteam')}</Text>
            </TouchableOpacity>
            {!steamStatus?.nativeInstalled && !steamStatus?.flatpakInstalled && flatpakStatus?.supported && (
              <TouchableOpacity style={styles.secondaryButton} onPress={() => void installSteamClient()} disabled={busy}>
                <Ionicons name="download-outline" size={19} color="#D3DFE8" />
                <Text style={styles.secondaryButtonText}>{t('appStore.installSteam')}</Text>
              </TouchableOpacity>
            )}
          </View>
          <View style={styles.loginHelp}>
            <Ionicons name="shield-checkmark-outline" size={20} color="#7DEBFF" />
            <Text style={styles.loginHelpText}>{t('appStore.steamLoginHelp')}</Text>
          </View>
          <View style={styles.searchRow}>
            <TextInput
              value={steamQuery}
              onChangeText={setSteamQuery}
              onSubmitEditing={() => void searchSteam()}
              placeholder={t('appStore.steamPlaceholder')}
              placeholderTextColor="#8D9AA8"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              editable={!searching && !busy}
              style={styles.searchInput}
            />
            <TouchableOpacity style={styles.searchButton} onPress={() => void searchSteam()} disabled={searching || busy}>
              <Ionicons name="search" size={19} color="#07131D" />
            </TouchableOpacity>
          </View>
          {steamGames.map((game) => (
            <View key={game.appId} style={styles.gameCard}>
              {game.image
                ? <Image source={{ uri: game.image }} style={styles.gameImage} />
                : <View style={[styles.gameImage, styles.gameImageFallback]}><Ionicons name="game-controller-outline" size={26} color="#7DEBFF" /></View>}
              <View style={styles.appDetails}>
                <Text style={styles.appName} numberOfLines={1}>{game.name}</Text>
                <Text style={styles.appId}>{game.linuxSupported ? t('appStore.linuxSupported') : t('appStore.linuxCompatibility')}</Text>
                {game.price && <Text style={styles.gamePrice}>{game.price}</Text>}
              </View>
              <TouchableOpacity style={styles.smallButton} onPress={() => void openSteamGame(game.appId)} disabled={busy || !(steamStatus?.nativeInstalled || steamStatus?.flatpakInstalled)}>
                <Text style={styles.smallButtonText}>{t('appStore.openInSteam')}</Text>
              </TouchableOpacity>
            </View>
          ))}
        </ScrollView>
      )}

      {!!message && <Text style={styles.message}>{message}</Text>}
      {!!operationOutput && busy && <Text numberOfLines={3} style={styles.output}>{operationOutput.slice(-500)}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, minHeight: 0, backgroundColor: '#0A111B', borderRadius: 16, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 22, paddingVertical: 15, backgroundColor: '#0D1724', gap: 12 },
  backButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#263342' },
  headerMark: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: '#15364A', borderWidth: 1, borderColor: '#24647B' },
  headerText: { flex: 1 },
  title: { color: '#FFF', fontSize: 22, fontWeight: '800' },
  subtitle: { color: '#9AAFC1', fontSize: 12, marginTop: 2 },
  tabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 24, paddingVertical: 12, backgroundColor: '#111B27', borderBottomWidth: 1, borderColor: '#263544' },
  tab: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minWidth: 140, paddingVertical: 10, paddingHorizontal: 16, borderRadius: 12, backgroundColor: '#1C2937' },
  activeTab: { backgroundColor: '#7DEBFF' },
  tabText: { color: '#D3DFE8', fontWeight: '700' },
  activeTabText: { color: '#06131B' },
  content: { paddingHorizontal: 28, paddingVertical: 20, paddingBottom: 52, gap: 14 },
  description: { color: '#BECBD7', fontSize: 14, lineHeight: 21, marginBottom: 2 },
  statusCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 12, backgroundColor: '#142130', borderWidth: 1, borderColor: '#26394A' },
  statusText: { flex: 1, color: '#CFD9E2', fontSize: 13, lineHeight: 19 },
  searchRow: { flexDirection: 'row', gap: 10, alignItems: 'center', marginTop: 2 },
  searchInput: { flex: 1, height: 48, borderRadius: 24, paddingHorizontal: 17, color: '#FFF', backgroundColor: '#0B121B', borderWidth: 1, borderColor: '#354454' },
  searchButton: { width: 48, height: 48, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: '#7DEBFF' },
  hint: { color: '#9AB0C3', fontSize: 12 },
  appCard: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 14, borderRadius: 14, backgroundColor: '#142130', borderWidth: 1, borderColor: '#293B4D' },
  appIcon: { width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1C3344' },
  appDetails: { flex: 1, minWidth: 0 },
  appName: { color: '#F6FAFF', fontSize: 15, fontWeight: '700' },
  appId: { color: '#95A8B9', fontSize: 11, marginTop: 4 },
  smallButton: { minHeight: 38, paddingHorizontal: 14, borderRadius: 11, justifyContent: 'center', alignItems: 'center', backgroundColor: '#7DEBFF' },
  removeButton: { backgroundColor: '#394453' },
  smallButtonText: { color: '#07131D', fontSize: 12, fontWeight: '800' },
  primaryButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, minHeight: 48, paddingHorizontal: 18, borderRadius: 14, backgroundColor: '#7DEBFF' },
  primaryButtonText: { color: '#07131D', fontSize: 14, fontWeight: '800' },
  secondaryButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, paddingHorizontal: 16, borderRadius: 14, backgroundColor: '#263342', borderWidth: 1, borderColor: '#3A4B5C' },
  secondaryButtonText: { color: '#D3DFE8', fontSize: 13, fontWeight: '700' },
  steamActions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  loginHelp: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 14, backgroundColor: '#12222B', borderRadius: 12, borderWidth: 1, borderColor: '#224653' },
  loginHelpText: { flex: 1, color: '#BED0DA', fontSize: 13, lineHeight: 20 },
  gameCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 14, backgroundColor: '#142130', borderWidth: 1, borderColor: '#293B4D' },
  gameImage: { width: 132, height: 50, borderRadius: 8, backgroundColor: '#1C3344' },
  gameImageFallback: { alignItems: 'center', justifyContent: 'center' },
  gamePrice: { color: '#75E9B2', fontSize: 12, fontWeight: '700', marginTop: 4 },
  linuxSupported: {},
  message: { color: '#C6D7E4', paddingHorizontal: 28, paddingVertical: 10, backgroundColor: '#12202C', fontSize: 13, lineHeight: 19 },
  output: { color: '#AAB8C6', paddingHorizontal: 28, paddingBottom: 12, fontSize: 11 },
});
