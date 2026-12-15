import { useTranslation } from '@/contexts/LanguageContext';
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

interface FileEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  size: number;
  modifiedAt: number;
}

type DialogState = { kind: 'create' } | { kind: 'rename'; entry: FileEntry } | { kind: 'trash'; entry: FileEntry } | null;

const formatSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
};

export default function FileManagerView({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation();
  const api = typeof window !== 'undefined' ? (window as any).electronAPI : undefined;
  const [home, setHome] = useState('');
  const [currentPath, setCurrentPath] = useState('');
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDirectory = useCallback(async (directory?: string) => {
    if (!api?.fileManagerList) {
      setError(t('files.desktopOnly'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await api.fileManagerList(directory || home || undefined);
      if (!result?.success) throw new Error(result?.error || 'Não foi possível listar esta pasta.');
      setHome(result.root);
      setCurrentPath(result.path);
      setEntries(result.entries || []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : String(loadError));
    } finally {
      setBusy(false);
    }
  }, [api, home, t]);

  useEffect(() => {
    if (Platform.OS === 'web') void loadDirectory();
  }, [loadDirectory]);

  const goParent = async () => {
    if (currentPath === home || !api?.fileManagerParent) return;
    const result = await api.fileManagerParent(currentPath);
    if (!result?.success) {
      setError(result?.error || 'Não foi possível voltar à pasta anterior.');
      return;
    }
    await loadDirectory(result.path);
  };

  const activateEntry = async (entry: FileEntry) => {
    if (entry.isDirectory) {
      await loadDirectory(entry.path);
      return;
    }
    const result = await api?.fileManagerOpen?.(currentPath, entry.name);
    if (!result?.success) setError(result?.error || 'Não foi possível abrir o arquivo.');
  };

  const submitDialog = async () => {
    if (!dialog || (dialog.kind !== 'trash' && !name.trim())) return;
    setBusy(true);
    setError(null);
    try {
      let result: any;
      if (dialog.kind === 'create') {
        result = await api?.fileManagerCreateFolder?.(currentPath, name.trim());
      } else if (dialog.kind === 'rename') {
        result = await api?.fileManagerRename?.(currentPath, dialog.entry.name, name.trim());
      } else {
        result = await api?.fileManagerTrash?.(currentPath, dialog.entry.name);
      }
      if (!result?.success) throw new Error(result?.error || 'A operação não foi concluída.');
      setDialog(null);
      setName('');
      await loadDirectory(currentPath);
    } catch (operationError) {
      setError(operationError instanceof Error ? operationError.message : String(operationError));
      setBusy(false);
    }
  };

  const showDialog = (next: DialogState) => {
    setDialog(next);
    setName(next?.kind === 'rename' ? next.entry.name : '');
    setError(null);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.iconButton} accessibilityLabel={t('common.back')}>
          <Ionicons name="arrow-back" size={22} color="#FFF" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.heading}>{t('apps.files')}</Text>
          <Text style={styles.location} numberOfLines={1}>{currentPath || t('files.loading')}</Text>
        </View>
        <TouchableOpacity onPress={() => void loadDirectory(home)} style={styles.iconButton} accessibilityLabel={t('browser.reload')}>
          <Ionicons name="refresh" size={19} color="#FFF" />
        </TouchableOpacity>
      </View>
      <View style={styles.toolbar}>
        <TouchableOpacity
          onPress={() => void loadDirectory(home)}
          style={[styles.actionButton, currentPath === home && styles.disabled]}
          disabled={!home || currentPath === home}
        >
          <Ionicons name="home-outline" size={17} color="#FFF" />
          <Text style={styles.actionText}>{t('files.home')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => void goParent()}
          style={[styles.actionButton, currentPath === home && styles.disabled]}
          disabled={!home || currentPath === home}
        >
          <Ionicons name="arrow-up" size={17} color="#FFF" />
          <Text style={styles.actionText}>{t('files.up')}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => showDialog({ kind: 'create' })} style={styles.primaryButton}>
          <Ionicons name="folder-open-outline" size={17} color="#07131D" />
          <Text style={styles.primaryText}>{t('files.newFolder')}</Text>
        </TouchableOpacity>
      </View>
      {!!error && <Text style={styles.error}>{error}</Text>}
      {busy && entries.length === 0 ? (
        <ActivityIndicator style={{ flex: 1 }} color="#00D4FF" size="large" />
      ) : (
        <ScrollView style={styles.list} contentContainerStyle={{ paddingBottom: 24 }}>
          {entries.length === 0 && !busy ? <Text style={styles.empty}>{t('files.empty')}</Text> : null}
          {entries.map((entry) => (
            <View key={entry.path} style={styles.row}>
              <TouchableOpacity style={styles.entry} onPress={() => void activateEntry(entry)}>
                <Ionicons
                  name={entry.isDirectory ? 'folder' : 'document-text-outline'}
                  size={23}
                  color={entry.isDirectory ? '#00D4FF' : '#C9D3DC'}
                />
                <Text style={styles.entryName} numberOfLines={1}>{entry.name}</Text>
                {!entry.isDirectory && <Text style={styles.size}>{formatSize(entry.size)}</Text>}
              </TouchableOpacity>
              <TouchableOpacity onPress={() => showDialog({ kind: 'rename', entry })} style={styles.smallButton} accessibilityLabel={t('files.rename')}>
                <Ionicons name="create-outline" size={18} color="#D8E0E8" />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => showDialog({ kind: 'trash', entry })} style={styles.smallButton} accessibilityLabel={t('files.moveToTrash')}>
                <Ionicons name="trash-outline" size={18} color="#FF8793" />
              </TouchableOpacity>
            </View>
          ))}
          {busy && <ActivityIndicator style={{ padding: 14 }} color="#00D4FF" />}
        </ScrollView>
      )}
      <Modal visible={!!dialog} transparent animationType="fade" onRequestClose={() => showDialog(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.dialog}>
            <Text style={styles.dialogTitle}>
              {dialog?.kind === 'create' ? t('files.newFolder')
                : dialog?.kind === 'rename' ? t('files.rename')
                  : t('files.confirmTrash')}
            </Text>
            {dialog?.kind === 'trash' ? (
              <Text style={styles.dialogDescription}>{t('files.trashDescription', { name: dialog.entry.name })}</Text>
            ) : (
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder={t('files.namePlaceholder')}
                placeholderTextColor="#8493A2"
                autoFocus
                style={styles.nameInput}
                onSubmitEditing={() => void submitDialog()}
              />
            )}
            {!!error && <Text style={styles.error}>{error}</Text>}
            <View style={styles.dialogActions}>
              <TouchableOpacity onPress={() => showDialog(null)} style={styles.cancelButton} disabled={busy}>
                <Text style={styles.actionText}>{t('files.cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void submitDialog()}
                style={[styles.primaryButton, busy && styles.disabled]}
                disabled={busy || (dialog?.kind !== 'trash' && !name.trim())}
              >
                <Text style={styles.primaryText}>{dialog?.kind === 'trash' ? t('files.moveToTrash') : t('files.confirm')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, minHeight: 0, backgroundColor: '#0A111B', borderRadius: 16, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 12, borderBottomWidth: 1, borderColor: '#263342' },
  heading: { color: '#FFF', fontSize: 22, fontWeight: '700' },
  location: { color: '#92A0AE', fontSize: 12, marginTop: 3 },
  iconButton: { width: 40, height: 40, borderRadius: 11, backgroundColor: '#263342', alignItems: 'center', justifyContent: 'center' },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, backgroundColor: '#111A25' },
  actionButton: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 13, height: 40, borderRadius: 10, backgroundColor: '#263342' },
  actionText: { color: '#FFF', fontSize: 13, fontWeight: '600' },
  primaryButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 15, minHeight: 40, borderRadius: 10, backgroundColor: '#00D4FF' },
  primaryText: { color: '#07131D', fontSize: 13, fontWeight: '700' },
  disabled: { opacity: 0.4 },
  list: { flex: 1 },
  row: { minHeight: 58, flexDirection: 'row', alignItems: 'center', paddingLeft: 18, paddingRight: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#263342' },
  entry: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, height: 58 },
  entryName: { flex: 1, color: '#F3F6F8', fontSize: 14 },
  size: { color: '#91A0AE', fontSize: 12, marginHorizontal: 8 },
  smallButton: { width: 38, height: 40, alignItems: 'center', justifyContent: 'center' },
  empty: { color: '#9AA7B3', textAlign: 'center', padding: 32 },
  error: { color: '#FF9A9A', paddingHorizontal: 16, paddingVertical: 9, backgroundColor: '#291A20' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  dialog: { width: '100%', maxWidth: 520, borderRadius: 16, padding: 22, backgroundColor: '#182331', borderWidth: 1, borderColor: '#354454' },
  dialogTitle: { color: '#FFF', fontSize: 20, fontWeight: '700', marginBottom: 14 },
  dialogDescription: { color: '#D5DEE6', fontSize: 15, lineHeight: 22, marginBottom: 18 },
  nameInput: { height: 44, paddingHorizontal: 12, borderRadius: 9, borderWidth: 1, borderColor: '#526171', color: '#FFF', backgroundColor: '#0B121B' },
  dialogActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 18 },
  cancelButton: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 15 },
});
