import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTranslation } from '@/contexts/LanguageContext';

type SettingsManager = { id: string; name: string };
type SystemStatus = {
  supported: boolean;
  message?: string;
  systemSettingsManagers?: SettingsManager[];
};
type LaunchResult = { success: boolean; error?: string; manager?: string };

const getApi = () => (typeof window === 'undefined' ? undefined : (window as any).electronAPI);

export default function SystemSettingsLauncherView({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const refreshStatus = useCallback(async () => {
    try {
      const result = await getApi()?.getArchSystemControlStatus?.();
      if (!result) throw new Error(t('systemSettings.statusError'));
      setStatus(result);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('systemSettings.statusError'));
    }
  }, [t]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const openManager = async () => {
    setBusy(true);
    setMessage('');
    try {
      const result = await getApi()?.launchArchSystemUtility('system-settings') as LaunchResult | undefined;
      if (!result?.success) throw new Error(result?.error || t('systemSettings.openError'));
      setMessage(t('systemSettings.opened', { manager: result.manager || '' }));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('systemSettings.openError'));
    } finally {
      setBusy(false);
    }
  };

  const manager = status?.systemSettingsManagers?.[0];

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={onBack} accessibilityLabel={t('common.back')}>
          <Ionicons name="arrow-back" size={23} color="#FFF" />
        </TouchableOpacity>
        <Text style={styles.title}>{t('systemSettings.title')}</Text>
      </View>
      <View style={styles.content}>
        <View style={styles.infoCard}>
          <Ionicons name="settings-outline" size={30} color="#7DEBFF" />
          <Text style={styles.description}>{t('systemSettings.description')}</Text>
        </View>
        {status?.supported === false && (
          <Text style={styles.message}>{status.message || t('systemSettings.linuxOnly')}</Text>
        )}
        {status?.supported && manager ? (
          <>
            <Text style={styles.detected}>{t('systemSettings.detected', { manager: manager.name })}</Text>
            <TouchableOpacity
              style={[styles.openButton, busy && styles.disabled]}
              onPress={() => void openManager()}
              disabled={busy}
            >
              <Ionicons name="open-outline" size={21} color="#07131D" />
              <Text style={styles.openButtonText}>{t('systemSettings.open')}</Text>
            </TouchableOpacity>
          </>
        ) : status?.supported ? (
          <Text style={styles.message}>{t('systemSettings.notFound')}</Text>
        ) : null}
        {!!message && <Text style={styles.message}>{message}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, minHeight: 0, backgroundColor: '#0A111B', borderRadius: 16, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, backgroundColor: '#0D1724' },
  backButton: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#263342' },
  title: { color: '#FFF', fontSize: 21, fontWeight: '800' },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18, padding: 32 },
  infoCard: { maxWidth: 700, alignItems: 'center', gap: 16, padding: 24, borderRadius: 18, backgroundColor: '#142130', borderWidth: 1, borderColor: '#26394A' },
  description: { color: '#CFD9E2', fontSize: 15, lineHeight: 23, textAlign: 'center' },
  detected: { color: '#9AAFC1', fontSize: 14, textAlign: 'center' },
  openButton: { minWidth: 230, minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 20, borderRadius: 14, backgroundColor: '#7DEBFF' },
  openButtonText: { color: '#07131D', fontSize: 15, fontWeight: '800' },
  disabled: { opacity: 0.6 },
  message: { maxWidth: 700, color: '#FFB7B7', fontSize: 13, lineHeight: 19, textAlign: 'center' },
});
