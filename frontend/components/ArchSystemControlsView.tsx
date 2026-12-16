import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

type Props = { onBack: () => void };
type Result<T> = { success: boolean; error?: string; cancelled?: boolean } & Partial<T>;
type Connection = { name: string; type: string; device: string; active: boolean };
type DisplayMode = { resolution: string; refreshRates: string[]; current: boolean; modeId?: string };
type DisplayOutput = { name: string; primary: boolean; currentMode: string | null; modes: DisplayMode[] };
type UserAccount = { name: string; uid: number; current: boolean; administrator: boolean; home: string };
type SystemService = {
  unit: string;
  fileState: string;
  active: string;
  sub: string;
  description: string;
  protected: boolean;
};
type BlockDevice = {
  name: string;
  path: string;
  size: number;
  type: string;
  filesystem: string;
  label: string;
  mountpoints: string[];
  removable: boolean;
  readOnly: boolean;
};
type Snapshot = {
  network?: Result<{ connections: Connection[] }>;
  audio?: Result<{
    volume: number;
    muted: boolean;
    backend: string;
    microphoneVolume: number | null;
    microphoneMuted: boolean | null;
  }>;
  display?: Result<{ outputs: DisplayOutput[] }>;
  brightness?: Result<{ percent: number }>;
  bluetooth?: Result<{ powered: boolean; devices: { address: string; name: string; paired: boolean; connected: boolean }[] }>;
  storage?: Result<{ devices: BlockDevice[]; filesystems: { source: string; size: number; used: number; available: number; usagePercent: string; mountpoint: string }[] }>;
  users?: Result<{ users: UserAccount[] }>;
  firewall?: Result<{ backend: string | null; active: boolean; message?: string; details?: string }>;
  services?: Result<{ services: SystemService[] }>;
};

const getApi = () => (typeof window === 'undefined' ? undefined : (window as any).electronAPI);
const formatBytes = (bytes: number) => {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(unitIndex > 0 ? 1 : 0)} ${units[unitIndex]}`;
};

export default function ArchSystemControlsView({ onBack }: Props) {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [supportMessage, setSupportMessage] = useState('');
  const [availableCommands, setAvailableCommands] = useState<Record<string, boolean>>({});
  const [snapshot, setSnapshot] = useState<Snapshot>({});
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [serviceQuery, setServiceQuery] = useState('');
  const [focusIndex, setFocusIndex] = useState(0);

  const loadData = useCallback(async (showSpinner = true) => {
    const api = getApi();
    if (showSpinner) setLoading(true);
    try {
      const status = await api?.getArchSystemControlStatus?.();
      setSupported(!!status?.supported);
      setAvailableCommands(status?.commands || {});
      setSupportMessage(status?.message || 'Não foi possível verificar os controles do sistema.');
      if (!status?.supported) {
        setSnapshot({});
        return;
      }
      const [network, audio, display, brightness, bluetooth, storage, users, firewall, services] = await Promise.all([
        api.getArchNetworkConnections(),
        api.getArchAudioStatus(),
        api.getArchDisplayInfo(),
        api.getArchBrightness(),
        api.getArchBluetoothStatus(),
        api.getArchStorageStatus(),
        api.getArchUsers(),
        api.getArchFirewallStatus(),
        api.getArchSystemServices(),
      ]);
      setSnapshot({ network, audio, display, brightness, bluetooth, storage, users, firewall, services });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Falha ao consultar os controles do Arch.');
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, []);

  const runAction = useCallback(async (
    operation: () => Promise<Result<unknown>>,
    refresh = true,
    successMessage = 'Alteração aplicada.',
  ) => {
    setBusy(true);
    setMessage('');
    try {
      const result = await operation();
      const audioResult = result as Result<{
        volume: number;
        muted: boolean;
        backend: string;
        microphoneVolume: number | null;
        microphoneMuted: boolean | null;
      }>;
      if (typeof audioResult?.volume === 'number' && audioResult.backend) {
        setSnapshot((previous) => ({ ...previous, audio: audioResult }));
      }
      const brightnessResult = result as Result<{ percent: number }>;
      if (typeof brightnessResult?.percent === 'number') {
        setSnapshot((previous) => ({ ...previous, brightness: brightnessResult }));
      }
      if (result?.cancelled) {
        setMessage('Operação cancelada ou revertida.');
      } else if (!result?.success) {
        setMessage(result?.error || 'A operação não foi concluída.');
      } else {
        setMessage(successMessage);
        if (refresh) await loadData(false);
      }
      return result;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Falha na operação.');
      return { success: false, error: error instanceof Error ? error.message : 'Falha na operação.' };
    } finally {
      setBusy(false);
    }
  }, [loadData]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') {
        if (event.key === 'Escape' && !busy) {
          event.preventDefault();
          onBack();
        }
        return;
      }
      if (event.key === 'Escape' || event.key === 'b' || event.key === 'B') {
        event.preventDefault();
        if (!busy) onBack();
        return;
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      const controls = Array.from(document.querySelectorAll<HTMLElement>('[data-testid^="wps5-arch-action-"]'))
        .filter((element) => !element.hasAttribute('disabled') && element.getAttribute('aria-disabled') !== 'true');
      if (!controls.length) return;
      event.preventDefault();
      const currentIndex = controls.findIndex((element) => element === document.activeElement);
      const nextIndex = currentIndex < 0
        ? 0
        : Math.max(0, Math.min(controls.length - 1, currentIndex + (event.key === 'ArrowDown' ? 1 : -1)));
      controls[nextIndex].focus();
      const focusedIndex = Number(controls[nextIndex].getAttribute('data-testid')?.slice('wps5-arch-action-'.length));
      setFocusIndex(Number.isFinite(focusedIndex) ? focusedIndex : nextIndex);
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [busy, onBack]);

  let renderedActionIndex = 0;
  const actionButton = (
    label: string,
    action: () => void,
    options: {
      disabled?: boolean;
      secondary?: boolean;
      alwaysAvailable?: boolean;
      icon?: React.ComponentProps<typeof Ionicons>['name'];
    } = {},
  ) => {
    const index = renderedActionIndex++;
    return (
      <TouchableOpacity
        key={`${label}-${index}`}
        testID={`wps5-arch-action-${index}`}
        accessibilityLabel={label}
        accessibilityRole="button"
        style={[
          styles.button,
          options.secondary && styles.secondaryButton,
          focusIndex === index && styles.focused,
          (busy || loading || options.disabled || (supported !== true && !options.alwaysAvailable)) && styles.disabled,
        ]}
        disabled={busy || loading || options.disabled || (supported !== true && !options.alwaysAvailable)}
        onPress={action}
      >
        {!!options.icon && <Ionicons name={options.icon} size={19} color="#fff" />}
        <Text style={styles.buttonText}>{label}</Text>
      </TouchableOpacity>
    );
  };

  const section = (title: string, children: React.ReactNode, error?: string) => (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {error && <Text style={styles.warning}>{error}</Text>}
      {children}
    </View>
  );
  const audioControl = (
    label: string,
    volume: number,
    muted: boolean,
    target: 'output' | 'input',
  ) => (
    <View style={styles.row}>
      <Text style={styles.itemTitle}>{label}: {volume}%{muted ? ' · mudo' : ''}</Text>
      <View style={styles.buttonRow}>
        {actionButton('− 5%', () => void runAction(
          () => api.setArchAudioVolume(Math.max(0, volume - 5), target), false,
        ), { secondary: true })}
        {actionButton('+ 5%', () => void runAction(
          () => api.setArchAudioVolume(Math.min(100, volume + 5), target), false,
        ), { secondary: true })}
        {actionButton(muted ? 'Ativar som' : 'Mudo', () => void runAction(
          () => api.setArchAudioMute(!muted, target), false,
        ))}
      </View>
    </View>
  );

  const api = getApi();
  const firewall = snapshot.firewall;

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={onBack} disabled={busy} accessibilityLabel="Voltar">
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Controles Arch / CachyOS</Text>
        {actionButton('Atualizar informações', () => void loadData(), {
          icon: 'refresh-outline',
          secondary: true,
          alwaysAvailable: true,
        })}
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.intro}>
          Ajustes comuns e operações administrativas com confirmação. O WPS5 não é executado como root.
        </Text>
        {loading && <Text style={styles.muted}>Consultando o sistema…</Text>}
        {supported === false && <Text style={styles.warning}>{supportMessage}</Text>}
        {supported && <Text style={styles.muted}>{supportMessage}</Text>}
        {!!message && <Text style={message.includes('concluída') || message.includes('aplicada') ? styles.success : styles.warning}>{message}</Text>}

        {section('Rede e Wi-Fi', (
          <>
            <Text style={styles.muted}>Perfis salvos do NetworkManager. O WPS5 não coleta nem armazena senhas de Wi-Fi.</Text>
            {actionButton('Configurar Wi-Fi e VPN', () => void runAction(
              () => api.launchArchSystemUtility('network'),
              false,
              'Utilitário aberto.',
            ), { disabled: !availableCommands.nmConnectionEditor, secondary: true })}
            {(snapshot.network?.connections || []).map((connection) => (
              <View key={`${connection.name}-${connection.type}`} style={styles.row}>
                <View style={styles.rowText}>
                  <Text style={styles.itemTitle}>{connection.name}</Text>
                  <Text style={styles.muted}>{connection.type}{connection.device ? ` · ${connection.device}` : ''}</Text>
                </View>
                {actionButton(connection.active ? 'Desconectar' : 'Conectar', () => void runAction(
                  () => api.applyArchNetworkConnection(connection.name, connection.active ? 'disconnect' : 'connect'),
                ), { secondary: !connection.active })}
              </View>
            ))}
          </>
        ), snapshot.network?.error)}

        {section('Áudio', (
          <>
            {snapshot.audio?.success ? (
              <>
                {audioControl('Saída', snapshot.audio.volume ?? 0, snapshot.audio.muted ?? false, 'output')}
                {typeof snapshot.audio.microphoneVolume === 'number' && typeof snapshot.audio.microphoneMuted === 'boolean'
                  ? audioControl('Microfone', snapshot.audio.microphoneVolume, snapshot.audio.microphoneMuted, 'input')
                  : <Text style={styles.muted}>Nenhum microfone padrão disponível.</Text>}
              </>
            ) : <Text style={styles.muted}>Controle indisponível nesta sessão.</Text>}
          </>
        ), snapshot.audio?.error)}

        {section('Monitores e brilho', (
          <>
            {(snapshot.display?.outputs || []).map((output) => (
              <View key={output.name} style={styles.subsection}>
                <Text style={styles.itemTitle}>{output.name}{output.primary ? ' · principal' : ''}</Text>
                <Text style={styles.muted}>Resolução atual: {output.currentMode || 'desconhecida'}</Text>
                <View style={styles.buttonRow}>
                  {output.modes.map((mode) => actionButton(
                    `${mode.resolution}${mode.refreshRates.length ? ` · ${mode.refreshRates[0]} Hz` : ''}${mode.current ? ' · atual' : ''}`,
                    () => void runAction(() => api.setArchDisplayMode(output.name, mode.modeId || mode.resolution)),
                    { disabled: mode.current, secondary: !mode.current },
                  ))}
                </View>
              </View>
            ))}
            <View style={styles.row}>
              <Text style={styles.itemTitle}>Brilho: {snapshot.brightness?.percent ?? '—'}%</Text>
              <View style={styles.buttonRow}>
                {actionButton('− 10%', () => void runAction(
                  () => api.setArchBrightness(Math.max(1, (snapshot.brightness?.percent || 0) - 10)), false,
                ), { secondary: true, disabled: snapshot.brightness?.percent === undefined })}
                {actionButton('+ 10%', () => void runAction(
                  () => api.setArchBrightness(Math.min(100, (snapshot.brightness?.percent || 0) + 10)), false,
                ), { secondary: true, disabled: snapshot.brightness?.percent === undefined })}
              </View>
            </View>
          </>
        ), snapshot.display?.error || snapshot.brightness?.error)}

        {section('Bluetooth', (
          <>
            {snapshot.bluetooth?.success && (
              <>
                <View style={styles.row}>
                  <Text style={styles.itemTitle}>{snapshot.bluetooth.powered ? 'Ligado' : 'Desligado'}</Text>
                  {actionButton(snapshot.bluetooth.powered ? 'Desativar' : 'Ativar', () => void runAction(
                    () => api.setArchBluetoothPower(!snapshot.bluetooth?.powered),
                  ))}
                  {actionButton('Parear dispositivo', () => void runAction(
                    () => api.launchArchSystemUtility('bluetooth'),
                    false,
                    'Utilitário aberto.',
                  ), { disabled: !availableCommands.bluemanManager, secondary: true })}
                </View>
                {(snapshot.bluetooth.devices || []).map((device) => (
                  <View key={device.address} style={styles.row}>
                    <View style={styles.rowText}>
                      <Text style={styles.itemTitle}>{device.name}</Text>
                      <Text style={styles.muted}>{device.address} · {device.connected ? 'conectado' : device.paired ? 'pareado' : 'não pareado'}</Text>
                    </View>
                    {device.paired && actionButton(device.connected ? 'Desconectar' : 'Conectar', () => void runAction(
                      () => api.setArchBluetoothDevice(device.address, device.connected ? 'disconnect' : 'connect'),
                    ), { secondary: !device.connected })}
                  </View>
                ))}
                <Text style={styles.muted}>O pareamento abre o Blueman, se instalado. Sem ele, o WPS5 continua aceitando dispositivos já pareados.</Text>
              </>
            )}
          </>
        ), snapshot.bluetooth?.error)}

        {section('Impressoras', (
          <>
            <Text style={styles.muted}>A configuração abre o utilitário de impressoras do Arch, se instalado.</Text>
            {actionButton('Configurar impressoras', () => void runAction(
              () => api.launchArchSystemUtility('printers'),
              false,
              'Utilitário aberto.',
            ), { disabled: !availableCommands.systemConfigPrinter, secondary: true })}
          </>
        ))}

        {section('Serviços do sistema', (
          <>
            <Text style={styles.muted}>
              Alterar serviços exige confirmação e autorização. O WPS5 impede parar/desabilitar componentes essenciais.
            </Text>
            <TextInput
              style={styles.input}
              value={serviceQuery}
              onChangeText={setServiceQuery}
              placeholder="Filtrar serviços"
              placeholderTextColor="#8D96A2"
              autoCapitalize="none"
              autoCorrect={false}
              editable={!busy}
            />
            {(snapshot.services?.services || [])
              .filter((service) => `${service.unit} ${service.description}`.toLowerCase().includes(serviceQuery.trim().toLowerCase()))
              .map((service) => (
                <View key={service.unit} style={styles.row}>
                  <View style={styles.rowText}>
                    <Text style={styles.itemTitle}>{service.unit}{service.protected ? ' · protegido' : ''}</Text>
                    <Text style={styles.muted}>
                      {service.description || 'Sem descrição'} · {service.active}/{service.sub} · inicialização: {service.fileState}
                    </Text>
                  </View>
                  <View style={styles.buttonRow}>
                    {actionButton(service.active === 'active' ? 'Parar' : 'Iniciar', () => void runAction(
                      () => api.setArchSystemService(service.active === 'active' ? 'stop' : 'start', service.unit),
                    ), {
                      disabled: !availableCommands.pkexec
                        || !availableCommands.systemctl
                        || (service.protected && service.active === 'active'),
                      secondary: service.active !== 'active',
                    })}
                    {actionButton(
                      service.fileState.startsWith('enabled') ? 'Desabilitar início automático' : 'Habilitar início automático',
                      () => void runAction(
                        () => api.setArchSystemService(service.fileState.startsWith('enabled') ? 'disable' : 'enable', service.unit),
                      ),
                      {
                        disabled: !availableCommands.pkexec
                          || !availableCommands.systemctl
                          || (service.protected && service.fileState.startsWith('enabled'))
                          || ['static', 'generated', 'transient', 'indirect', 'masked'].includes(service.fileState),
                        secondary: true,
                      },
                    )}
                  </View>
                </View>
              ))}
            {!snapshot.services?.services?.length && (
              <Text style={styles.muted}>Não foi possível carregar serviços systemd ou nenhum serviço foi encontrado.</Text>
            )}
          </>
        ), snapshot.services?.error)}

        {section('Energia', (
          <View style={styles.buttonRow}>
            {actionButton('Suspender', () => void runAction(() => api.runArchPowerAction('suspend'), false), { icon: 'moon-outline', disabled: !availableCommands.systemctl })}
            {actionButton('Reiniciar', () => void runAction(() => api.runArchPowerAction('reboot'), false), { icon: 'refresh-outline', disabled: !availableCommands.systemctl })}
            {actionButton('Desligar', () => void runAction(() => api.runArchPowerAction('poweroff'), false), { icon: 'power-outline', disabled: !availableCommands.systemctl })}
          </View>
        ))}

        {section('Armazenamento e partições', (
          <>
            {(snapshot.storage?.filesystems || []).map((filesystem) => (
              <View key={`${filesystem.source}-${filesystem.mountpoint}`} style={styles.row}>
                <View style={styles.rowText}>
                  <Text style={styles.itemTitle}>{filesystem.mountpoint || filesystem.source}</Text>
                  <Text style={styles.muted}>
                    {filesystem.source} · {formatBytes(filesystem.used)} usados de {formatBytes(filesystem.size)} ({filesystem.usagePercent})
                  </Text>
                </View>
              </View>
            ))}
            {(snapshot.storage?.devices || []).filter((device) => device.type === 'part').map((device) => (
              <View key={device.path} style={styles.row}>
                <View style={styles.rowText}>
                  <Text style={styles.itemTitle}>{device.label || device.path}</Text>
                  <Text style={styles.muted}>
                    {formatBytes(device.size)} · {device.filesystem || 'sem sistema de arquivos'} · {device.mountpoints.join(', ') || 'desmontada'}
                    {device.removable ? ' · removível' : ''}
                  </Text>
                </View>
                {device.removable && device.filesystem && device.filesystem !== 'swap' && !device.readOnly
                  ? actionButton(device.mountpoints.length ? 'Desmontar' : 'Montar', () => void runAction(
                    () => api.setArchRemovablePartitionMounted(device.path, device.mountpoints.length ? 'unmount' : 'mount'),
                  ), { secondary: !device.mountpoints.length, disabled: !availableCommands.udisksctl })
                  : null}
              </View>
            ))}
            <Text style={styles.muted}>
              Por segurança, esta tela não formata discos nem altera tabelas de partição; apenas mostra o estado e monta/desmonta partições removíveis.
            </Text>
          </>
        ), snapshot.storage?.error)}

        {section('Contas e grupos', (
          <>
            <Text style={styles.muted}>Contas novas são padrão. Conceder “wheel” dá acesso administrativo. Remover conta não apaga a pasta pessoal.</Text>
            <View style={styles.form}>
              <TextInput
                style={styles.input}
                value={username}
                onChangeText={setUsername}
                placeholder="Novo nome de usuário"
                placeholderTextColor="#8D96A2"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!busy}
              />
              <TextInput
                style={styles.input}
                value={password}
                onChangeText={setPassword}
                placeholder="Senha (mínimo 12 caracteres)"
                placeholderTextColor="#8D96A2"
                secureTextEntry
                autoCapitalize="none"
                editable={!busy}
              />
              <TextInput
                style={styles.input}
                value={passwordConfirmation}
                onChangeText={setPasswordConfirmation}
                placeholder="Confirmar senha"
                placeholderTextColor="#8D96A2"
                secureTextEntry
                autoCapitalize="none"
                editable={!busy}
              />
              {actionButton('Criar conta padrão', () => {
                void runAction(() => api.createArchUser(username, password, passwordConfirmation))
                  .finally(() => {
                    setPassword('');
                    setPasswordConfirmation('');
                    setUsername('');
                  });
              }, {
                disabled: !availableCommands.pkexec
                  || !availableCommands.getent
                  || !availableCommands.useradd
                  || !availableCommands.chpasswd,
              })}
            </View>
            {(snapshot.users?.users || []).map((user) => (
              <View key={user.name} style={styles.row}>
                <View style={styles.rowText}>
                  <Text style={styles.itemTitle}>{user.name}{user.current ? ' · sessão atual' : ''}</Text>
                  <Text style={styles.muted}>UID {user.uid} · {user.administrator ? 'administrador (wheel)' : 'padrão'} · {user.home}</Text>
                </View>
                {!user.current && (
                  <View style={styles.buttonRow}>
                    {actionButton(user.administrator ? 'Remover admin' : 'Conceder admin', () => void runAction(
                      () => api.manageArchUser(user.administrator ? 'revoke-admin' : 'grant-admin', user.name),
                    ), {
                      secondary: true,
                      disabled: !availableCommands.pkexec || !(user.administrator ? availableCommands.gpasswd : availableCommands.usermod),
                    })}
                    {actionButton('Remover conta', () => void runAction(
                      () => api.manageArchUser('delete', user.name),
                    ), { disabled: !availableCommands.pkexec || !availableCommands.userdel })}
                  </View>
                )}
              </View>
            ))}
          </>
        ), snapshot.users?.error)}

        {section('Firewall', (
          <>
            <View style={styles.row}>
              <View style={styles.rowText}>
                <Text style={styles.itemTitle}>
                  {firewall?.backend ? `${firewall.backend} · ${firewall.active ? 'ativo' : 'inativo'}` : 'Não configurado'}
                </Text>
                {!!firewall?.details && <Text style={styles.muted}>{firewall.details}</Text>}
                {!!firewall?.message && <Text style={styles.warning}>{firewall.message}</Text>}
              </View>
              {firewall?.backend && firewall.backend !== 'conflict' && actionButton(
                firewall.active ? 'Desativar firewall' : 'Ativar firewall',
                () => void runAction(() => api.setArchFirewallEnabled(!firewall.active)),
              {
                disabled: !availableCommands.pkexec
                  || !(firewall.backend === 'ufw' ? availableCommands.ufw : availableCommands.systemctl),
                secondary: !firewall.active,
              },
              )}
            </View>
            <Text style={styles.muted}>O WPS5 controla apenas ativar/desativar firewalld ou ufw; não cria regras nem altera nftables diretamente.</Text>
          </>
        ), firewall?.error)}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0A0D12', paddingHorizontal: 48, paddingTop: 28 },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: 16, gap: 12 },
  backButton: { width: 42, height: 48, justifyContent: 'center' },
  headerTitle: { flex: 1, color: '#fff', fontSize: 27, fontWeight: '700' },
  content: { paddingBottom: 52, gap: 14 },
  intro: { color: '#D5DBE3', fontSize: 16, lineHeight: 24 },
  section: { padding: 18, backgroundColor: '#141920', borderRadius: 10, borderWidth: 1, borderColor: '#303843', gap: 12 },
  sectionTitle: { color: '#fff', fontSize: 20, fontWeight: '700' },
  subsection: { paddingVertical: 8, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14, paddingVertical: 7 },
  rowText: { flex: 1, gap: 4 },
  itemTitle: { color: '#fff', fontSize: 15, fontWeight: '600' },
  muted: { color: '#A6B0BC', fontSize: 13, lineHeight: 19 },
  warning: { color: '#FFC266', fontSize: 14, lineHeight: 20 },
  success: { color: '#00D478', fontSize: 14, lineHeight: 20 },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  button: {
    minHeight: 42,
    paddingHorizontal: 14,
    backgroundColor: '#006C83',
    borderWidth: 1,
    borderColor: '#00A8C7',
    borderRadius: 7,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  secondaryButton: { backgroundColor: '#252D38', borderColor: '#414B58' },
  focused: { borderWidth: 2, borderColor: '#00D4FF' },
  disabled: { opacity: 0.5 },
  buttonText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  form: { gap: 9, paddingVertical: 4 },
  input: {
    minHeight: 46,
    color: '#fff',
    backgroundColor: '#0D1218',
    borderWidth: 1,
    borderColor: '#414B58',
    borderRadius: 7,
    paddingHorizontal: 12,
    fontSize: 15,
  },
});
