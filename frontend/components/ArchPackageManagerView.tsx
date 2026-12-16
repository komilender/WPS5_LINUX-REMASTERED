import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

type PackageResult = {
  repository: string;
  name: string;
  version: string;
  installed: boolean;
  description: string;
};

type PackageStatus = {
  supported: boolean;
  canRequestAuthorization: boolean;
  message: string;
};

type Props = {
  onBack: () => void;
};

const getApi = () => (typeof window === 'undefined' ? undefined : (window as any).electronAPI);

export default function ArchPackageManagerView({ onBack }: Props) {
  const [status, setStatus] = useState<PackageStatus | null>(null);
  const [query, setQuery] = useState('');
  const [packages, setPackages] = useState<PackageResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [focusIndex, setFocusIndex] = useState(0);
  const [message, setMessage] = useState('');
  const [operationOutput, setOperationOutput] = useState('');
  const searchInputRef = useRef<TextInput>(null);

  const searchPackages = useCallback(async () => {
    setBusy(true);
    setMessage('');
    setPackages([]);
    try {
      const result = await getApi()?.searchArchPackages(query);
      if (!result?.success) throw new Error(result?.error || 'Não foi possível pesquisar os pacotes.');
      setPackages(result.packages || []);
      setFocusIndex(0);
      if (!result.packages?.length) setMessage('Nenhum pacote oficial encontrado.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Falha ao pesquisar pacotes.');
    } finally {
      setBusy(false);
    }
  }, [query]);

  const runOperation = useCallback(async (operation: 'install' | 'remove' | 'upgrade', names: string[] = []) => {
    setBusy(true);
    setMessage('');
    setOperationOutput('');
    try {
      const api = getApi();
      const result = operation === 'upgrade'
        ? await api?.upgradeArchSystem()
        : operation === 'install'
          ? await api?.installArchPackages(names)
          : await api?.removeArchPackages(names);
      if (result?.cancelled) {
        setMessage('Operação cancelada.');
      } else if (!result?.success) {
        setMessage(result?.error || 'A operação não foi concluída.');
      } else {
        if (query.trim()) {
          const refreshed = await getApi()?.searchArchPackages(query);
          if (refreshed?.success) setPackages(refreshed.packages || []);
        }
        setMessage('Operação concluída com sucesso.');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Falha na operação de pacotes.');
    } finally {
      setBusy(false);
    }
  }, [query]);

  useEffect(() => {
    let active = true;
    getApi()?.getArchPackageStatus?.()
      .then((result: PackageStatus) => {
        if (active) setStatus(result);
      })
      .catch((error: unknown) => {
        if (active) {
          setStatus({
            supported: false,
            canRequestAuthorization: false,
            message: error instanceof Error ? error.message : 'Não foi possível verificar o gerenciador de pacotes.',
          });
        }
      });
    const unsubscribe = getApi()?.onArchPackageOutput?.((chunk: string) => {
      setOperationOutput((previous: string) => `${previous}${chunk}`.slice(-64 * 1024));
    });
    return () => {
      active = false;
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') {
        if (event.key === 'Escape') {
          event.preventDefault();
          if (busy) return;
          searchInputRef.current?.blur();
          onBack();
        }
        return;
      }
      if (event.key === 'Escape' || event.key === 'b' || event.key === 'B') {
        event.preventDefault();
        if (busy) return;
        onBack();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setFocusIndex((index) => Math.min(index + 1, packages.length + 2));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setFocusIndex((index) => Math.max(index - 1, 0));
      } else if (event.key === 'Enter') {
        event.preventDefault();
        if (focusIndex === 0) searchInputRef.current?.focus();
        else if (focusIndex === 1) void searchPackages();
        else if (focusIndex === 2) void runOperation('upgrade');
        else {
          const item = packages[focusIndex - 3];
          if (item) void runOperation(item.installed ? 'remove' : 'install', [item.installed ? item.name : `${item.repository}/${item.name}`]);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [busy, focusIndex, onBack, packages, runOperation, searchPackages]);

  const buttonStyle = (index: number) => [
    styles.button,
    focusIndex === index && styles.focused,
    busy && styles.disabled,
  ];

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={onBack} disabled={busy} accessibilityLabel="Voltar">
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Pacotes Arch / CachyOS</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.description}>
          Pesquise nos repositórios oficiais, instale ou remova pacotes e atualize o sistema.
          Instalações também sincronizam e atualizam o Arch para evitar atualizações parciais.
        </Text>

        <View style={styles.searchRow}>
          <TextInput
            ref={searchInputRef}
            style={[styles.input, focusIndex === 0 && styles.focused]}
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => void searchPackages()}
            placeholder="Pesquisar pacotes (ex.: firefox)"
            placeholderTextColor="#8D96A2"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            editable={!busy}
          />
          <TouchableOpacity
            style={buttonStyle(1)}
            onPress={() => void searchPackages()}
            disabled={busy || !status?.supported}
          >
            <Ionicons name="search" size={20} color="#fff" />
            <Text style={styles.buttonText}>{busy ? 'Aguarde…' : 'Pesquisar'}</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.infoCard}>
          <Ionicons name="information-circle-outline" size={22} color="#00D4FF" />
          <Text style={styles.infoText}>
            {status?.message || 'Verificando disponibilidade do sistema…'}
          </Text>
        </View>

        <TouchableOpacity
          style={[buttonStyle(2), styles.updateButton]}
          onPress={() => void runOperation('upgrade')}
          disabled={busy || !status?.supported || !status?.canRequestAuthorization}
        >
          <Ionicons name="cloud-download-outline" size={21} color="#fff" />
          <Text style={styles.buttonText}>Atualizar o sistema (pacman -Syu)</Text>
        </TouchableOpacity>

        {!!message && (
          <Text style={[styles.message, message.includes('sucesso') ? styles.success : styles.error]}>
            {message}
          </Text>
        )}

        {packages.map((item, index) => (
          <TouchableOpacity
            key={`${item.repository}/${item.name}`}
            style={[styles.packageCard, focusIndex === index + 3 && styles.focused]}
            onPress={() => void runOperation(
              item.installed ? 'remove' : 'install',
              [item.installed ? item.name : `${item.repository}/${item.name}`],
            )}
            disabled={busy || !status?.supported || !status?.canRequestAuthorization}
          >
            <View style={styles.packageHeading}>
              <Text style={styles.packageName}>{item.name}</Text>
              <Text style={styles.repository}>{item.repository}</Text>
            </View>
            <Text style={styles.packageDescription}>{item.description || 'Sem descrição disponível.'}</Text>
            <Text style={styles.packageVersion}>
              {item.version} · {item.installed ? 'Instalado — selecionar para remover' : 'Selecionar para instalar'}
            </Text>
          </TouchableOpacity>
        ))}

        {!!operationOutput && (
          <View style={styles.outputCard}>
            <Text style={styles.outputTitle}>Saída da operação</Text>
            <Text selectable style={styles.output}>{operationOutput}</Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0A0D12', paddingHorizontal: 48, paddingTop: 32 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 22 },
  backButton: { width: 48, height: 48, justifyContent: 'center' },
  headerTitle: { color: '#fff', fontSize: 28, fontWeight: '700', marginLeft: 8 },
  content: { paddingBottom: 50, gap: 14 },
  description: { color: '#B9C1CB', fontSize: 16, lineHeight: 24, marginBottom: 4 },
  searchRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  input: {
    flex: 1,
    minHeight: 52,
    color: '#fff',
    backgroundColor: '#171C24',
    borderWidth: 1,
    borderColor: '#343B46',
    borderRadius: 8,
    paddingHorizontal: 16,
    fontSize: 16,
  },
  button: {
    minHeight: 52,
    paddingHorizontal: 18,
    backgroundColor: '#252D38',
    borderWidth: 1,
    borderColor: '#414B58',
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  focused: { borderColor: '#00D4FF', borderWidth: 2 },
  disabled: { opacity: 0.55 },
  buttonText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  infoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    backgroundColor: '#141B23',
    borderRadius: 8,
  },
  infoText: { color: '#C4CCD6', fontSize: 14, flex: 1, lineHeight: 20 },
  updateButton: { alignSelf: 'flex-start', backgroundColor: '#006C83', borderColor: '#00A8C7' },
  message: { fontSize: 15, paddingVertical: 5 },
  success: { color: '#00D478' },
  error: { color: '#FF8A80' },
  packageCard: { padding: 16, backgroundColor: '#141920', borderRadius: 8, borderWidth: 1, borderColor: '#303843' },
  packageHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  packageName: { color: '#fff', fontSize: 17, fontWeight: '700' },
  repository: { color: '#00D4FF', fontSize: 13 },
  packageDescription: { color: '#B9C1CB', fontSize: 14, lineHeight: 20 },
  packageVersion: { color: '#8D96A2', fontSize: 12, marginTop: 8 },
  outputCard: { padding: 14, backgroundColor: '#11161D', borderRadius: 8 },
  outputTitle: { color: '#fff', fontSize: 14, fontWeight: '600', marginBottom: 8 },
  output: { color: '#B9C1CB', fontSize: 12, lineHeight: 18 },
});
