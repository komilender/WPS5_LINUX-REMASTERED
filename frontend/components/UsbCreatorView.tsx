import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTranslation } from '@/contexts/LanguageContext';

type UsbDevice = {
  path: string;
  model: string;
  sizeBytes: number;
  available: boolean;
  mounted: boolean;
  inUse: boolean;
};

type UsbWriterStatus = {
  supported: boolean;
  ventoyVersion: string;
  message?: string;
};

type UsbWriterResult = {
  success: boolean;
  error?: string;
  cancelled?: boolean;
};

const getApi = () => (typeof window === 'undefined' ? undefined : (window as any).electronAPI);

function formatSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

export default function UsbCreatorView({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<UsbWriterStatus | null>(null);
  const [devices, setDevices] = useState<UsbDevice[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<UsbDevice | null>(null);
  const [isoPath, setIsoPath] = useState('');
  const [confirmationText, setConfirmationText] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [output, setOutput] = useState('');

  const refresh = useCallback(async () => {
    setMessage('');
    try {
      const api = getApi();
      const [writerStatus, deviceResult] = await Promise.all([
        api?.getZps5UsbWriterStatus?.(),
        api?.listZps5UsbDevices?.(),
      ]);
      if (!writerStatus) throw new Error(t('usbCreator.statusError'));
      setStatus(writerStatus);
      if (!deviceResult?.success) throw new Error(deviceResult?.error || t('usbCreator.devicesError'));
      setDevices(deviceResult.devices || []);
      setSelectedDevice((current) => (
        deviceResult.devices?.find((device: UsbDevice) => device.path === current?.path) || null
      ));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('usbCreator.devicesError'));
    }
  }, [t]);

  useEffect(() => {
    void refresh();
    const unsubscribe = getApi()?.onZps5UsbOutput?.((chunk: string) => {
      setOutput((current) => `${current}${chunk}`.slice(-8000));
    });
    return () => unsubscribe?.();
  }, [refresh]);

  const chooseIso = async () => {
    setMessage('');
    try {
      const path = await getApi()?.selectZps5Iso?.();
      if (path) setIsoPath(path);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('usbCreator.isoError'));
    }
  };

  const start = async () => {
    if (!selectedDevice || !isoPath || confirmationText !== selectedDevice.path) return;
    setBusy(true);
    setMessage('');
    setOutput('');
    try {
      const result = await getApi()?.createZps5Usb?.(selectedDevice.path, isoPath) as UsbWriterResult | undefined;
      if (!result?.success) {
        if (result?.cancelled) return;
        throw new Error(result?.error || t('usbCreator.writeError'));
      }
      setMessage(t('usbCreator.complete'));
      setConfirmationText('');
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('usbCreator.writeError'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={onBack} accessibilityLabel={t('common.back')}>
          <Ionicons name="arrow-back" size={23} color="#FFF" />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={styles.title}>{t('usbCreator.title')}</Text>
          <Text style={styles.subtitle}>{t('usbCreator.ventoyVersion', { version: status?.ventoyVersion || '—' })}</Text>
        </View>
        <TouchableOpacity style={styles.refreshButton} onPress={() => void refresh()} disabled={busy}>
          <Ionicons name="refresh" size={20} color="#CFEFFF" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.descriptionCard}>
          <Ionicons name="warning-outline" size={25} color="#FFCC73" />
          <Text style={styles.description}>{t('usbCreator.description')}</Text>
        </View>

        {status?.supported === false && (
          <Text style={styles.error}>{status.message || t('usbCreator.unsupported')}</Text>
        )}

        <Text style={styles.sectionTitle}>{t('usbCreator.isoSection')}</Text>
        <TouchableOpacity style={styles.actionButton} onPress={() => void chooseIso()} disabled={busy}>
          <Ionicons name="document-attach-outline" size={21} color="#07131D" />
          <Text style={styles.actionButtonText}>{t('usbCreator.chooseIso')}</Text>
        </TouchableOpacity>
        {!!isoPath && <Text style={styles.pathText} numberOfLines={2}>{isoPath}</Text>}

        <Text style={styles.sectionTitle}>{t('usbCreator.deviceSection')}</Text>
        {devices.length === 0 ? (
          <Text style={styles.secondaryText}>{t('usbCreator.noDevices')}</Text>
        ) : devices.map((device) => {
          const selected = selectedDevice?.path === device.path;
          return (
            <TouchableOpacity
              key={device.path}
              style={[styles.deviceCard, selected && styles.deviceCardSelected, !device.available && styles.deviceCardDisabled]}
              onPress={() => {
                if (!device.available || busy) return;
                setSelectedDevice(device);
                setConfirmationText('');
              }}
              disabled={!device.available || busy}
            >
              <Ionicons name="hardware-chip-outline" size={24} color={device.available ? '#7DEBFF' : '#718092'} />
              <View style={styles.deviceText}>
                <Text style={styles.deviceName}>{device.model}</Text>
                <Text style={styles.secondaryText}>{device.path} · {formatSize(device.sizeBytes)}</Text>
                {!device.available && (
                  <Text style={styles.deviceWarning}>
                    {device.inUse ? t('usbCreator.deviceInUse') : device.mounted ? t('usbCreator.deviceMounted') : t('usbCreator.deviceUnavailable')}
                  </Text>
                )}
              </View>
              {selected && <Ionicons name="checkmark-circle" size={23} color="#7DEBFF" />}
            </TouchableOpacity>
          );
        })}

        {selectedDevice && (
          <View style={styles.confirmCard}>
            <Text style={styles.confirmTitle}>{t('usbCreator.confirmTitle')}</Text>
            <Text style={styles.confirmText}>{t('usbCreator.confirmDescription', { device: selectedDevice.path })}</Text>
            <TextInput
              value={confirmationText}
              onChangeText={setConfirmationText}
              placeholder={selectedDevice.path}
              placeholderTextColor="#718092"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!busy}
              style={styles.confirmInput}
              accessibilityLabel={t('usbCreator.confirmInput')}
            />
          </View>
        )}

        <TouchableOpacity
          style={[styles.writeButton, (busy || !status?.supported || !selectedDevice?.available || !isoPath || confirmationText !== selectedDevice?.path) && styles.buttonDisabled]}
          onPress={() => void start()}
          disabled={busy || !status?.supported || !selectedDevice?.available || !isoPath || confirmationText !== selectedDevice?.path}
        >
          <Ionicons name={busy ? 'hourglass-outline' : 'flash-outline'} size={21} color="#07131D" />
          <Text style={styles.actionButtonText}>{busy ? t('usbCreator.writing') : t('usbCreator.write')}</Text>
        </TouchableOpacity>

        {!!message && <Text style={message === t('usbCreator.complete') ? styles.success : styles.error}>{message}</Text>}
        {!!output && <Text selectable style={styles.output}>{output}</Text>}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, minHeight: 0, backgroundColor: '#0A111B', borderRadius: 16, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, backgroundColor: '#0D1724' },
  backButton: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#263342' },
  headerText: { flex: 1 },
  title: { color: '#FFF', fontSize: 21, fontWeight: '800' },
  subtitle: { color: '#95A8BB', fontSize: 12, marginTop: 4 },
  refreshButton: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#263342' },
  content: { gap: 14, padding: 24, paddingBottom: 44 },
  descriptionCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 14, backgroundColor: '#32271A', borderWidth: 1, borderColor: '#75572D' },
  description: { flex: 1, color: '#F3E2C3', fontSize: 13, lineHeight: 20 },
  sectionTitle: { color: '#FFF', fontSize: 16, fontWeight: '800', marginTop: 8 },
  actionButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 18, borderRadius: 12, backgroundColor: '#7DEBFF', alignSelf: 'flex-start' },
  actionButtonText: { color: '#07131D', fontSize: 14, fontWeight: '800' },
  pathText: { color: '#9FB3C7', fontSize: 12, lineHeight: 18 },
  deviceCard: { minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 13, borderWidth: 1, borderColor: '#26394A', backgroundColor: '#111D2A' },
  deviceCardSelected: { borderColor: '#7DEBFF', backgroundColor: '#10283A' },
  deviceCardDisabled: { opacity: 0.62 },
  deviceText: { flex: 1, gap: 4 },
  deviceName: { color: '#FFF', fontSize: 14, fontWeight: '700' },
  secondaryText: { color: '#9AAFC1', fontSize: 12, lineHeight: 18 },
  deviceWarning: { color: '#FFBD73', fontSize: 12 },
  confirmCard: { gap: 8, padding: 16, borderRadius: 13, backgroundColor: '#141E2A', borderWidth: 1, borderColor: '#394A5A' },
  confirmTitle: { color: '#FFF', fontSize: 14, fontWeight: '800' },
  confirmText: { color: '#BCC9D5', fontSize: 12, lineHeight: 18 },
  confirmInput: { minHeight: 44, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: '#465A6D', color: '#FFF', backgroundColor: '#08111B', fontSize: 14 },
  writeButton: { minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 20, borderRadius: 13, backgroundColor: '#7DEBFF' },
  buttonDisabled: { opacity: 0.45 },
  success: { color: '#77E4A5', fontSize: 13, lineHeight: 19 },
  error: { color: '#FF9A9A', fontSize: 13, lineHeight: 19 },
  output: { color: '#A8C6D9', fontFamily: 'monospace', fontSize: 11, lineHeight: 17, padding: 12, borderRadius: 10, backgroundColor: '#050A0F' },
});
