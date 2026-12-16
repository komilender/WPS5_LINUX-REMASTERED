'use strict';

const fs = require('fs');
const { execFile, spawn } = require('child_process');
const { isArchLinux } = require('./archPackageManager');

const BINARIES = {
  nmcli: '/usr/bin/nmcli',
  nmConnectionEditor: '/usr/bin/nm-connection-editor',
  xfceSettingsManager: '/usr/bin/xfce4-settings-manager',
  gnomeControlCenter: '/usr/bin/gnome-control-center',
  kdeSystemSettings: '/usr/bin/systemsettings',
  mateControlCenter: '/usr/bin/mate-control-center',
  lxqtConfig: '/usr/bin/lxqt-config',
  cinnamonSettings: '/usr/bin/cinnamon-settings',
  budgieControlCenter: '/usr/bin/budgie-control-center',
  wpctl: '/usr/bin/wpctl',
  pactl: '/usr/bin/pactl',
  xrandr: '/usr/bin/xrandr',
  wlrRandr: '/usr/bin/wlr-randr',
  brightnessctl: '/usr/bin/brightnessctl',
  bluetoothctl: '/usr/bin/bluetoothctl',
  bluemanManager: '/usr/bin/blueman-manager',
  systemConfigPrinter: '/usr/bin/system-config-printer',
  systemctl: '/usr/bin/systemctl',
  lsblk: '/usr/bin/lsblk',
  df: '/usr/bin/df',
  getent: '/usr/bin/getent',
  useradd: '/usr/bin/useradd',
  userdel: '/usr/bin/userdel',
  usermod: '/usr/bin/usermod',
  gpasswd: '/usr/bin/gpasswd',
  chpasswd: '/usr/bin/chpasswd',
  firewallCmd: '/usr/bin/firewall-cmd',
  ufw: '/usr/bin/ufw',
  udisksctl: '/usr/bin/udisksctl',
  pkexec: '/usr/bin/pkexec',
};

const MAX_CAPTURED_OUTPUT = 128 * 1024;
const DESKTOP_UTILITIES = Object.freeze({
  network: { command: 'nmConnectionEditor', args: [] },
  bluetooth: { command: 'bluemanManager', args: [] },
  printers: { command: 'systemConfigPrinter', args: [] },
});
const SYSTEM_SETTINGS_MANAGERS = Object.freeze([
  { id: 'xfce', name: 'XFCE Settings Manager', command: 'xfceSettingsManager', pattern: /xfce/i },
  { id: 'gnome', name: 'GNOME Settings', command: 'gnomeControlCenter', pattern: /gnome/i },
  { id: 'kde', name: 'KDE System Settings', command: 'kdeSystemSettings', pattern: /(kde|plasma)/i },
  { id: 'mate', name: 'MATE Control Center', command: 'mateControlCenter', pattern: /mate/i },
  { id: 'lxqt', name: 'LXQt Configuration Center', command: 'lxqtConfig', pattern: /lxqt/i },
  { id: 'cinnamon', name: 'Cinnamon Settings', command: 'cinnamonSettings', pattern: /cinnamon/i },
  { id: 'budgie', name: 'Budgie Control Center', command: 'budgieControlCenter', pattern: /budgie/i },
]);
const USERNAME_PATTERN = /^[a-z_][a-z0-9_-]{0,31}$/i;
const SERVICE_UNIT_PATTERN = /^[A-Za-z0-9:_.@-]{1,180}\.service$/;
const SERVICE_ACTIONS = new Set(['start', 'stop', 'restart', 'enable', 'disable']);
const PROTECTED_SERVICE_PATTERN = /^(?:systemd(?:[-@].*|\.service)|dbus(?:[-@].*|\.service)|dbus-broker\.service|polkit\.service|NetworkManager\.service|systemd-networkd\.service|iwd\.service|wpa_supplicant\.service|display-manager\.service|getty@.*\.service|user@.*\.service)$/i;
const DEVICE_ADDRESS_PATTERN = /^(?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/;
const DEVICE_PATH_PATTERN = /^\/dev\/[a-zA-Z0-9/_-]{1,100}$/;
const DISPLAY_OUTPUT_PATTERN = /^[a-zA-Z0-9._:-]{1,64}$/;
const DISPLAY_MODE_PATTERN = /^\d{2,5}x\d{2,5}(?:@\d+(?:\.\d+)?Hz)?$/;

function assertArchLinux() {
  if (!isArchLinux()) throw new Error('Os controles do sistema WPS5 estão disponíveis no Arch Linux e no CachyOS.');
  if (typeof process.getuid === 'function' && process.getuid() === 0) {
    throw new Error('Por segurança, execute o WPS5 como usuário normal; as ações administrativas usam Polkit.');
  }
}

function isExecutable(command, accessSync = fs.accessSync) {
  if (!Object.hasOwn(BINARIES, command)) return false;
  try {
    accessSync(BINARIES[command], fs.constants.X_OK);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'EACCES') return false;
    throw error;
  }
}

function getDesktopSettingsManagers({
  desktop = process.env.XDG_CURRENT_DESKTOP,
  session = process.env.DESKTOP_SESSION,
  accessSync = fs.accessSync,
} = {}) {
  const desktopIdentity = `${desktop || ''} ${session || ''}`;
  const preferred = SYSTEM_SETTINGS_MANAGERS.filter((manager) => manager.pattern.test(desktopIdentity));
  const candidates = [...preferred, ...SYSTEM_SETTINGS_MANAGERS.filter((manager) => !preferred.includes(manager))];
  return candidates
    .filter((manager) => isExecutable(manager.command, accessSync))
    .map((manager) => ({
      id: manager.id,
      name: manager.name,
      command: manager.command,
      executable: BINARIES[manager.command],
    }));
}

function getSystemControlStatus() {
  const archLinux = isArchLinux();
  const runningAsRoot = process.platform === 'linux' && typeof process.getuid === 'function' && process.getuid() === 0;
  const commands = Object.fromEntries(
    Object.keys(BINARIES).map((command) => [command, isExecutable(command)]),
  );
  return {
    supported: archLinux && !runningAsRoot,
    commands,
    systemSettingsManagers: getDesktopSettingsManagers(),
    message: !archLinux
      ? 'Os controles do sistema WPS5 estão disponíveis no Arch Linux e no CachyOS.'
      : runningAsRoot
        ? 'Por segurança, execute o WPS5 como usuário normal; as ações administrativas usam Polkit.'
        : 'Controles disponíveis dependem dos serviços instalados na sessão Arch/CachyOS.',
  };
}

function execCommand(command, args = [], {
  timeout = 15_000,
  maxBuffer = 2 * 1024 * 1024,
  execFileImpl = execFile,
} = {}) {
  assertArchLinux();
  const executable = Object.hasOwn(BINARIES, command) ? BINARIES[command] : null;
  if (!executable || !isExecutable(command)) {
    throw new Error(`O comando necessário não está instalado: ${command}.`);
  }
  if (!Array.isArray(args) || args.some((arg) => typeof arg !== 'string' || arg.includes('\0'))) {
    throw new Error('Argumentos inválidos para o controle do sistema.');
  }
  return new Promise((resolve, reject) => {
    execFileImpl(executable, args, {
      encoding: 'utf8',
      timeout,
      maxBuffer,
      windowsHide: true,
    }, (error, stdout, stderr) => {
      if (error) {
        const detail = String(stderr || stdout || error.message || 'Falha ao executar o comando.').trim();
        const commandError = new Error(detail);
        commandError.code = error.code;
        reject(commandError);
        return;
      }
      resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

function splitNmcliFields(line) {
  const fields = [];
  let value = '';
  let escaped = false;
  for (const char of line) {
    if (escaped) {
      value += char;
      escaped = false;
    } else if (char === '\\') {
      escaped = true;
    } else if (char === ':') {
      fields.push(value);
      value = '';
    } else {
      value += char;
    }
  }
  if (escaped) value += '\\';
  fields.push(value);
  return fields;
}

async function getNetworkConnections() {
  const { stdout } = await execCommand('nmcli', [
    '--terse', '--escape', 'yes', '--fields', 'NAME,TYPE,DEVICE', 'connection', 'show',
  ]);
  return stdout.split(/\r?\n/).filter(Boolean).map((line) => {
    const [name, type, device] = splitNmcliFields(line);
    return { name, type, device: device === '--' ? '' : device, active: device !== '--' };
  });
}

async function setNetworkConnection(name, action) {
  if (typeof name !== 'string' || !name.trim() || name.length > 200) {
    throw new Error('Perfil de rede inválido.');
  }
  if (action !== 'connect' && action !== 'disconnect') throw new Error('Ação de rede não permitida.');
  const connections = await getNetworkConnections();
  const connection = connections.find((item) => item.name === name);
  if (!connection) throw new Error('O perfil não existe ou não está mais disponível.');
  if (action === 'disconnect' && !connection.active) throw new Error('Esse perfil não está conectado.');
  if (action === 'connect' && connection.active) throw new Error('Esse perfil já está conectado.');
  const verb = action === 'connect' ? 'up' : 'down';
  await execCommand('nmcli', ['connection', verb, 'id', connection.name], { timeout: 45_000 });
  return { success: true };
}

function buildDesktopUtilityLaunch(utility, options = {}) {
  if (utility === 'system-settings') {
    const manager = getDesktopSettingsManagers(options)[0];
    if (!manager) throw new Error('Nenhum gerenciador de configurações do desktop compatível foi encontrado.');
    return {
      utility,
      command: manager.command,
      executable: manager.executable,
      args: [],
      manager: manager.name,
    };
  }
  const request = Object.hasOwn(DESKTOP_UTILITIES, utility) ? DESKTOP_UTILITIES[utility] : null;
  if (!request) throw new Error('Utilitário de sistema não permitido.');
  return {
    utility,
    command: request.command,
    executable: BINARIES[request.command],
    args: [...request.args],
  };
}

function launchDesktopUtility(utility, { spawnImpl = spawn, ...options } = {}) {
  assertArchLinux();
  const request = buildDesktopUtilityLaunch(utility, options);
  if (!isExecutable(request.command, options.accessSync)) {
    throw new Error(`O utilitário de sistema necessário não está instalado: ${request.executable}.`);
  }
  return new Promise((resolve, reject) => {
    const child = spawnImpl(request.executable, request.args, {
      detached: true,
      stdio: 'ignore',
      env: process.env,
    });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve({ success: true, utility, manager: request.manager });
    });
  });
}

async function getAudioStatus() {
  if (isExecutable('wpctl')) {
    const [{ stdout }, sourceResult] = await Promise.all([
      execCommand('wpctl', ['get-volume', '@DEFAULT_AUDIO_SINK@']),
      execCommand('wpctl', ['get-volume', '@DEFAULT_AUDIO_SOURCE@']).catch(() => null),
    ]);
    const match = stdout.match(/Volume:\s*(\d+(?:\.\d+)?)(?:\s+\[MUTED\])?/);
    if (!match) throw new Error('Não foi possível interpretar o volume do PipeWire.');
    const sourceMatch = sourceResult?.stdout.match(/Volume:\s*(\d+(?:\.\d+)?)(?:\s+\[MUTED\])?/);
    return {
      backend: 'wpctl',
      volume: Math.max(0, Math.min(100, Math.round(Number(match[1]) * 100))),
      muted: /\[MUTED\]/.test(stdout),
      microphoneVolume: sourceMatch ? Math.max(0, Math.min(100, Math.round(Number(sourceMatch[1]) * 100))) : null,
      microphoneMuted: sourceMatch ? /\[MUTED\]/.test(sourceResult.stdout) : null,
    };
  }
  if (isExecutable('pactl')) {
    const [{ stdout: volumeOutput }, { stdout: muteOutput }, sourceVolume, sourceMute] = await Promise.all([
      execCommand('pactl', ['get-sink-volume', '@DEFAULT_SINK@']),
      execCommand('pactl', ['get-sink-mute', '@DEFAULT_SINK@']),
      execCommand('pactl', ['get-source-volume', '@DEFAULT_SOURCE@']).catch(() => null),
      execCommand('pactl', ['get-source-mute', '@DEFAULT_SOURCE@']).catch(() => null),
    ]);
    const match = volumeOutput.match(/(\d{1,3})%/);
    if (!match) throw new Error('Não foi possível interpretar o volume do servidor de áudio.');
    const sourceMatch = sourceVolume?.stdout.match(/(\d{1,3})%/);
    return {
      backend: 'pactl',
      volume: Math.max(0, Math.min(100, Number(match[1]))),
      muted: /yes/i.test(muteOutput),
      microphoneVolume: sourceMatch ? Math.max(0, Math.min(100, Number(sourceMatch[1]))) : null,
      microphoneMuted: sourceMatch ? /yes/i.test(sourceMute?.stdout || '') : null,
    };
  }
  throw new Error('Instale PipeWire (wpctl) ou PulseAudio (pactl) para controlar o áudio.');
}

async function setAudioVolume(volume, target = 'output') {
  if (!Number.isInteger(volume) || volume < 0 || volume > 100) {
    throw new Error('O volume precisa estar entre 0 e 100%.');
  }
  if (target !== 'output' && target !== 'input') throw new Error('Destino de áudio não permitido.');
  if (isExecutable('wpctl')) {
    await execCommand('wpctl', [
      'set-volume',
      target === 'output' ? '@DEFAULT_AUDIO_SINK@' : '@DEFAULT_AUDIO_SOURCE@',
      (volume / 100).toFixed(2),
    ]);
  } else if (isExecutable('pactl')) {
    await execCommand('pactl', [
      target === 'output' ? 'set-sink-volume' : 'set-source-volume',
      target === 'output' ? '@DEFAULT_SINK@' : '@DEFAULT_SOURCE@',
      `${volume}%`,
    ]);
  } else {
    throw new Error('Instale PipeWire (wpctl) ou PulseAudio (pactl) para controlar o áudio.');
  }
  return getAudioStatus();
}

async function setAudioMuted(muted, target = 'output') {
  if (typeof muted !== 'boolean') throw new Error('Estado de mudo inválido.');
  if (target !== 'output' && target !== 'input') throw new Error('Destino de áudio não permitido.');
  if (isExecutable('wpctl')) {
    await execCommand('wpctl', [
      'set-mute',
      target === 'output' ? '@DEFAULT_AUDIO_SINK@' : '@DEFAULT_AUDIO_SOURCE@',
      muted ? '1' : '0',
    ]);
  } else if (isExecutable('pactl')) {
    await execCommand('pactl', [
      target === 'output' ? 'set-sink-mute' : 'set-source-mute',
      target === 'output' ? '@DEFAULT_SINK@' : '@DEFAULT_SOURCE@',
      muted ? '1' : '0',
    ]);
  } else {
    throw new Error('Instale PipeWire (wpctl) ou PulseAudio (pactl) para controlar o áudio.');
  }
  return getAudioStatus();
}

async function getDisplayInfo() {
  if (process.env.WAYLAND_DISPLAY) {
    if (!isExecutable('wlrRandr')) {
      throw new Error('Instale wlr-randr para ajustar monitores na sessão Wayland.');
    }
    const { stdout } = await execCommand('wlrRandr', []);
    return { backend: 'wlr-randr', outputs: parseWlrRandrOutput(stdout) };
  }
  const { stdout } = await execCommand('xrandr', ['--query']);
  return { backend: 'xrandr', outputs: parseXrandrOutput(stdout) };
}

function parseXrandrOutput(outputText) {
  const outputs = [];
  let current = null;
  for (const line of String(outputText).split(/\r?\n/)) {
    const header = line.match(/^([A-Za-z0-9._:-]+)\s+(connected|disconnected)(?:\s+(primary))?(?:\s+(\d+x\d+\+\d+\+\d+))?/);
    if (header) {
      current = {
        name: header[1],
        connected: header[2] === 'connected',
        primary: header[3] === 'primary',
        currentMode: header[4]?.match(/^(\d+x\d+)/)?.[1] || null,
        modes: [],
      };
      outputs.push(current);
    } else if (current && current.connected) {
      const mode = line.match(/^\s+(\d+x\d+)\s+(.+)$/);
      if (mode) {
        const rates = mode[2].match(/\d+(?:\.\d+)?(?=[*+]?)/g) || [];
        current.modes.push({
          resolution: mode[1],
          refreshRates: rates,
          current: /\*/.test(mode[2]),
        });
      } else if (line && !/^\s/.test(line)) {
        current = null;
      }
    }
  }
  return outputs.filter((output) => output.connected);
}

function parseWlrRandrOutput(outputText) {
  const outputs = [];
  let current = null;
  for (const line of String(outputText).split(/\r?\n/)) {
    const header = line.match(/^([A-Za-z0-9._:-]+)(?:\s+"[^"]*")?$/);
    if (header) {
      current = {
        name: header[1],
        connected: true,
        enabled: false,
        primary: false,
        currentMode: null,
        currentModeId: null,
        modes: [],
      };
      outputs.push(current);
      continue;
    }
    if (!current) continue;
    const enabled = line.match(/^\s+Enabled:\s+(yes|no)\s*$/);
    if (enabled) {
      current.enabled = enabled[1] === 'yes';
      current.connected = current.enabled;
      continue;
    }
    const mode = line.match(/^\s+(\d{2,5}x\d{2,5}) px,\s*(\d+(?:\.\d+)?) Hz(?:\s+\(([^)]*)\))?\s*$/);
    if (!mode) continue;
    const refreshRate = Number(mode[2]).toFixed(3).replace(/\.?0+$/, '');
    const modeId = `${mode[1]}@${refreshRate}Hz`;
    const isCurrent = /\bcurrent\b/i.test(mode[3] || '');
    current.modes.push({
      resolution: mode[1],
      refreshRates: [refreshRate],
      current: isCurrent,
      modeId,
    });
    if (isCurrent) {
      current.currentMode = mode[1];
      current.currentModeId = modeId;
    }
  }
  return outputs.filter((output) => output.enabled);
}

async function setDisplayMode(outputName, mode) {
  if (
    typeof outputName !== 'string'
    || typeof mode !== 'string'
    || !DISPLAY_OUTPUT_PATTERN.test(outputName)
    || !DISPLAY_MODE_PATTERN.test(mode)
  ) {
    throw new Error('Monitor ou resolução inválida.');
  }
  const info = await getDisplayInfo();
  const output = info.outputs.find((item) => item.name === outputName);
  const selectedMode = output?.modes.find((item) => (item.modeId || item.resolution) === mode);
  if (!output || !selectedMode) {
    throw new Error('A resolução não está disponível para esse monitor.');
  }
  const previousMode = output.currentModeId || output.currentMode;
  if (!previousMode) throw new Error('Não é possível guardar a resolução anterior para reverter com segurança.');
  if (previousMode === (selectedMode.modeId || selectedMode.resolution)) {
    return { success: true, unchanged: true };
  }
  if (info.backend === 'wlr-randr') {
    await execCommand('wlrRandr', ['--output', output.name, '--mode', selectedMode.modeId]);
  } else {
    await execCommand('xrandr', ['--output', output.name, '--mode', selectedMode.resolution]);
  }
  return {
    success: true,
    previousMode,
    output: output.name,
    mode: selectedMode.modeId || selectedMode.resolution,
  };
}

async function getBrightness() {
  const { stdout } = await execCommand('brightnessctl', ['--machine-readable']);
  const match = stdout.trim().match(/^[^,]+,\s*(\d+),\s*(\d+),\s*(\d+)%$/);
  if (!match || Number(match[2]) <= 0) throw new Error('Nenhum controle de brilho compatível foi encontrado.');
  return { current: Number(match[1]), maximum: Number(match[2]), percent: Number(match[3]) };
}

async function setBrightness(percent) {
  if (!Number.isInteger(percent) || percent < 1 || percent > 100) {
    throw new Error('O brilho precisa estar entre 1 e 100%.');
  }
  await execCommand('brightnessctl', ['set', `${percent}%`]);
  return getBrightness();
}

async function getBluetoothStatus() {
  const { stdout: adapterOutput } = await execCommand('bluetoothctl', ['show']);
  const { stdout: deviceOutput } = await execCommand('bluetoothctl', ['devices']);
  const addresses = [...deviceOutput.matchAll(/^Device ((?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}) (.+)$/gm)];
  const devices = await Promise.all(addresses.slice(0, 20).map(async ([, address, name]) => {
    const info = await execCommand('bluetoothctl', ['info', address]);
    return {
      address,
      name,
      paired: /Paired:\s*yes/i.test(info.stdout),
      connected: /Connected:\s*yes/i.test(info.stdout),
    };
  }));
  return {
    powered: /Powered:\s*yes/i.test(adapterOutput),
    name: adapterOutput.match(/Name:\s*(.+)/)?.[1]?.trim() || 'Bluetooth',
    devices,
  };
}

async function setBluetoothPower(powered) {
  if (typeof powered !== 'boolean') throw new Error('Estado Bluetooth inválido.');
  await execCommand('bluetoothctl', ['power', powered ? 'on' : 'off']);
  return getBluetoothStatus();
}

async function setBluetoothDevice(address, action) {
  if (!DEVICE_ADDRESS_PATTERN.test(address)) throw new Error('Endereço Bluetooth inválido.');
  if (action !== 'connect' && action !== 'disconnect') throw new Error('Ação Bluetooth não permitida.');
  const devices = (await getBluetoothStatus()).devices;
  const device = devices.find((item) => item.address.toLowerCase() === address.toLowerCase());
  if (!device) throw new Error('Dispositivo Bluetooth não encontrado.');
  if (action === 'connect' && !device.paired) throw new Error('Pareie o dispositivo pelo ambiente gráfico antes de conectar.');
  await execCommand('bluetoothctl', [action, device.address], { timeout: 20_000 });
  return { success: true };
}

async function getStorageStatus() {
  const [{ stdout: blockOutput }, { stdout: filesystemOutput }] = await Promise.all([
    execCommand('lsblk', [
      '--json', '--bytes', '--output',
      'NAME,PATH,SIZE,TYPE,FSTYPE,LABEL,MOUNTPOINTS,RM,RO',
    ]),
    execCommand('df', ['-P', '-B1', '--output=source,size,used,avail,pcent,target']),
  ]);
  const block = JSON.parse(blockOutput);
  const devices = [];
  const collect = (items) => {
    for (const item of items || []) {
      const mountpoints = (item.mountpoints || []).filter(Boolean);
      devices.push({
        name: item.name,
        path: item.path,
        size: Number(item.size || 0),
        type: item.type,
        filesystem: item.fstype || '',
        label: item.label || '',
        mountpoints,
        removable: Number(item.rm) === 1,
        readOnly: Number(item.ro) === 1,
      });
      collect(item.children);
    }
  };
  collect(block.blockdevices);
  return { devices, filesystems: parseFilesystemUsage(filesystemOutput) };
}

function parseFilesystemUsage(output) {
  return String(output).split(/\r?\n/).slice(1).filter(Boolean).map((line) => {
    const columns = line.trim().split(/\s+/);
    if (columns.length < 6) return null;
    return {
      source: columns[0],
      size: Number(columns[1]),
      used: Number(columns[2]),
      available: Number(columns[3]),
      usagePercent: columns[4],
      mountpoint: columns.slice(5).join(' '),
    };
  }).filter(Boolean);
}

async function setRemovablePartitionMounted(devicePath, action) {
  if (typeof devicePath !== 'string' || !DEVICE_PATH_PATTERN.test(devicePath)) {
    throw new Error('Caminho de dispositivo inválido.');
  }
  const storage = await getStorageStatus();
  const device = storage.devices.find((item) => item.path === devicePath);
  validateRemovablePartition(device, action);
  const verb = action === 'mount' ? 'mount' : 'unmount';
  await execCommand('udisksctl', [verb, '--block-device', device.path], { timeout: 30_000 });
  return { success: true };
}

function validateRemovablePartition(device, action) {
  if (action !== 'mount' && action !== 'unmount') throw new Error('Ação de armazenamento não permitida.');
  if (
    !device
    || device.type !== 'part'
    || !device.removable
    || device.readOnly
    || !Array.isArray(device.mountpoints)
  ) {
    throw new Error('Somente partições graváveis de discos removíveis podem ser montadas pelo WPS5.');
  }
  if (!device.filesystem || device.filesystem === 'swap') {
    throw new Error('Partição sem sistema de arquivos montável.');
  }
  const protectedRoots = ['/', '/boot', '/efi', '/home', '/root', '/usr', '/var', '/etc', '/opt', '/srv'];
  const isProtectedMount = (mountpoint) => (
    mountpoint === '[SWAP]'
    || protectedRoots.some((root) => mountpoint === root || (root !== '/' && mountpoint.startsWith(`${root}/`)))
  );
  if (device.mountpoints.some(isProtectedMount)) {
    throw new Error('O WPS5 não altera a montagem de partições críticas do sistema.');
  }
  if (action === 'mount' && device.mountpoints.length) throw new Error('A partição já está montada.');
  if (action === 'unmount' && !device.mountpoints.length) throw new Error('A partição não está montada.');
  return device;
}

function validateUsername(username) {
  if (typeof username !== 'string' || !USERNAME_PATTERN.test(username)) {
    throw new Error('Use um nome de usuário Linux válido (letras, números, _ ou -; até 32 caracteres).');
  }
  return username;
}

async function getHumanUsers() {
  const [{ stdout }, { stdout: groupOutput }] = await Promise.all([
    execCommand('getent', ['passwd']),
    execCommand('getent', ['group']),
  ]);
  const wheelMembers = new Set(
    groupOutput.split(/\r?\n/)
      .map((line) => line.split(':'))
      .find(([name]) => name === 'wheel')?.[3]?.split(',').filter(Boolean) || [],
  );
  const currentUid = typeof process.getuid === 'function' ? process.getuid() : -1;
  return stdout.split(/\r?\n/).filter(Boolean).map((line) => {
    const [name, , uidText, gidText, gecos, home, shell] = line.split(':');
    return {
      name,
      uid: Number(uidText),
      gid: Number(gidText),
      gecos,
      home,
      shell,
    };
  }).filter((user) => user.uid >= 1000 && user.shell && !/(?:nologin|false)$/.test(user.shell))
    .map((user) => ({
      ...user,
      current: user.uid === currentUid,
      administrator: wheelMembers.has(user.name),
    }));
}

function parseSystemdUnitFiles(outputText) {
  return String(outputText).split(/\r?\n/).flatMap((line) => {
    const match = line.trim().match(/^(\S+\.service)\s+(\S+)(?:\s+(\S+))?$/);
    if (!match || !SERVICE_UNIT_PATTERN.test(match[1])) return [];
    return [{
      unit: match[1],
      fileState: match[2],
      preset: match[3] || '',
    }];
  });
}

function parseSystemdUnits(outputText) {
  return String(outputText).split(/\r?\n/).flatMap((line) => {
    const fields = line.trim().split(/\s+/);
    if (fields.length < 4 || !SERVICE_UNIT_PATTERN.test(fields[0])) return [];
    return [{
      unit: fields[0],
      load: fields[1],
      active: fields[2],
      sub: fields[3],
      description: fields.slice(4).join(' '),
    }];
  });
}

function isProtectedServiceUnit(unit) {
  return typeof unit === 'string' && PROTECTED_SERVICE_PATTERN.test(unit);
}

function buildServiceCommand(action, unit) {
  if (!SERVICE_ACTIONS.has(action)) throw new Error('Ação de serviço systemd não permitida.');
  if (typeof unit !== 'string' || !SERVICE_UNIT_PATTERN.test(unit)) {
    throw new Error('Nome de serviço systemd inválido.');
  }
  if (['stop', 'restart', 'disable'].includes(action) && isProtectedServiceUnit(unit)) {
    throw new Error('Por segurança, o WPS5 não interrompe nem desativa um serviço essencial do sistema.');
  }
  return { command: 'systemctl', args: [action, unit] };
}

async function getSystemdServices() {
  const [unitFiles, units] = await Promise.all([
    execCommand('systemctl', ['list-unit-files', '--type=service', '--no-legend', '--no-pager']),
    execCommand('systemctl', ['list-units', '--all', '--type=service', '--no-legend', '--no-pager', '--plain']),
  ]);
  const activeByUnit = new Map(parseSystemdUnits(units.stdout).map((service) => [service.unit, service]));
  return parseSystemdUnitFiles(unitFiles.stdout).map((file) => {
    const current = activeByUnit.get(file.unit);
    return {
      ...file,
      load: current?.load || 'loaded',
      active: current?.active || 'inactive',
      sub: current?.sub || 'dead',
      description: current?.description || '',
      protected: isProtectedServiceUnit(file.unit),
    };
  }).sort((left, right) => (
    Number(right.active === 'active') - Number(left.active === 'active')
      || left.unit.localeCompare(right.unit)
  )).slice(0, 200);
}

async function applySystemdServiceAction(action, unit) {
  const service = (await getSystemdServices()).find((item) => item.unit === unit);
  if (!service) throw new Error('O serviço não está instalado ou não está mais disponível.');
  if (['stop', 'restart', 'disable'].includes(action) && service.protected) {
    throw new Error('Por segurança, o WPS5 não interrompe nem desativa um serviço essencial do sistema.');
  }
  if (['enable', 'disable'].includes(action) && ['static', 'generated', 'transient', 'indirect', 'masked'].includes(service.fileState)) {
    throw new Error(`O serviço ${unit} não pode ser habilitado ou desabilitado neste estado (${service.fileState}).`);
  }
  buildServiceCommand(action, unit);
  const result = await runPrivilegedCommand('service-action', { action, unit });
  if (result.exitCode !== 0) {
    return { success: false, error: `A operação de serviço terminou com código ${result.exitCode}.`, output: result.output };
  }
  return { success: true };
}

function buildPrivilegedCommand(action, options = {}) {
  if (action === 'user-create') {
    const username = validateUsername(options.username);
    return { command: 'useradd', args: ['--create-home', '--shell', '/bin/bash', '--', username] };
  }
  if (action === 'user-delete') {
    const username = validateUsername(options.username);
    return { command: 'userdel', args: ['--', username] };
  }
  if (action === 'user-admin-enable') {
    const username = validateUsername(options.username);
    return { command: 'usermod', args: ['--append', '--groups', 'wheel', '--', username] };
  }
  if (action === 'user-admin-disable') {
    const username = validateUsername(options.username);
    return { command: 'gpasswd', args: ['--delete', username, 'wheel'] };
  }
  if (action === 'user-set-password') {
    const username = validateUsername(options.username);
    if (
      typeof options.password !== 'string'
      || options.password.length < 12
      || options.password.length > 128
      || /[\r\n\0:]/.test(options.password)
    ) {
      throw new Error('A senha precisa ter de 12 a 128 caracteres e não pode conter quebras de linha.');
    }
    return { command: 'chpasswd', args: [], stdin: `${username}:${options.password}\n` };
  }
  if (action === 'firewall-firewalld-enable') {
    return { command: 'systemctl', args: ['enable', '--now', 'firewalld.service'] };
  }
  if (action === 'firewall-firewalld-disable') {
    return { command: 'systemctl', args: ['disable', '--now', 'firewalld.service'] };
  }
  if (action === 'firewall-ufw-enable') {
    return { command: 'ufw', args: ['--force', 'enable'] };
  }
  if (action === 'firewall-ufw-disable') {
    return { command: 'ufw', args: ['--force', 'disable'] };
  }
  if (action === 'service-action') {
    return buildServiceCommand(options.action, options.unit);
  }
  throw new Error('Operação administrativa não permitida.');
}

function runPrivilegedCommand(action, options = {}, {
  spawnImpl = spawn,
  onOutput,
} = {}) {
  assertArchLinux();
  const request = buildPrivilegedCommand(action, options);
  if (!isExecutable('pkexec') || !isExecutable(request.command)) {
    throw new Error('pkexec ou o comando de sistema necessário não está instalado.');
  }
  return new Promise((resolve, reject) => {
    const child = spawnImpl(BINARIES.pkexec, [BINARIES[request.command], ...request.args], {
      stdio: [request.stdin ? 'pipe' : 'ignore', 'pipe', 'pipe'],
      env: process.env,
    });
    let output = '';
    const capture = (chunk) => {
      const text = String(chunk);
      output = `${output}${text}`.slice(-MAX_CAPTURED_OUTPUT);
      if (typeof onOutput === 'function') onOutput(text);
    };
    child.stdout.on('data', capture);
    child.stderr.on('data', capture);
    child.once('error', reject);
    child.once('close', (exitCode, signal) => resolve({ exitCode, signal, output }));
    if (request.stdin) {
      child.stdin.end(request.stdin);
      request.stdin = '';
    }
  });
}

async function createUserAccount(username, password, confirmation) {
  validateUsername(username);
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
    throw new Error('A senha precisa ter entre 12 e 128 caracteres.');
  }
  if (password !== confirmation) throw new Error('As senhas não coincidem.');
  if (/[\r\n\0:]/.test(password)) throw new Error('A senha contém caracteres não aceitos.');
  if ((await getHumanUsers()).some((user) => user.name === username)) {
    throw new Error('Esse usuário já existe.');
  }
  const createResult = await runPrivilegedCommand('user-create', { username });
  if (createResult.exitCode !== 0) {
    return { success: false, error: 'Não foi possível criar o usuário.', output: createResult.output };
  }
  const passwordResult = await runPrivilegedCommand('user-set-password', { username, password });
  if (passwordResult.exitCode !== 0) {
    return {
      success: false,
      partial: true,
      error: 'A conta foi criada, mas a senha não foi aplicada. O Arch mantém a conta bloqueada até definir uma senha.',
      output: passwordResult.output,
    };
  }
  return { success: true };
}

async function manageUserAccount(action, username) {
  validateUsername(username);
  const user = (await getHumanUsers()).find((item) => item.name === username);
  if (!user) throw new Error('Usuário humano não encontrado.');
  if (user.current) throw new Error('O WPS5 não permite alterar a conta da sessão atual.');
  const commandAction = action === 'delete'
    ? 'user-delete'
    : action === 'grant-admin'
      ? 'user-admin-enable'
      : action === 'revoke-admin'
        ? 'user-admin-disable'
        : null;
  if (!commandAction) throw new Error('Ação de usuário não permitida.');
  const result = await runPrivilegedCommand(commandAction, { username });
  if (result.exitCode !== 0) {
    return { success: false, error: `A operação de usuário terminou com código ${result.exitCode}.`, output: result.output };
  }
  return { success: true };
}

async function getFirewallStatus() {
  const hasFirewalld = isExecutable('firewallCmd');
  const hasUfw = isExecutable('ufw');
  const [firewalldActive, ufwState] = await Promise.all([
    hasFirewalld
      ? execCommand('systemctl', ['is-active', 'firewalld.service'])
        .then(({ stdout }) => stdout.trim() === 'active')
        .catch((error) => {
          if (error.code === 3) return false;
          throw error;
        })
      : false,
    hasUfw
      ? execCommand('ufw', ['status'])
        .then(({ stdout }) => ({ active: /^Status:\s+active/im.test(stdout), details: stdout.trim() }))
      : null,
  ]);
  if (!hasFirewalld && !hasUfw) {
    return { backend: null, active: false, message: 'Instale e configure firewalld ou ufw para gerenciar o firewall.' };
  }
  if (firewalldActive && ufwState?.active) {
    return {
      backend: 'conflict',
      active: true,
      message: 'firewalld e ufw estão ativos ao mesmo tempo. Desative um deles antes de alterar o firewall.',
    };
  }
  if (firewalldActive) return { backend: 'firewalld', active: true };
  if (ufwState?.active) return { backend: 'ufw', active: true, details: ufwState.details };
  if (hasFirewalld) return { backend: 'firewalld', active: false };
  return { backend: 'ufw', active: false, details: ufwState?.details || '' };
}

async function setFirewallEnabled(enabled) {
  if (typeof enabled !== 'boolean') throw new Error('Estado do firewall inválido.');
  const state = await getFirewallStatus();
  if (!state.backend) throw new Error(state.message);
  if (state.backend === 'conflict') throw new Error(state.message);
  const operation = `${state.backend === 'firewalld' ? 'firewall-firewalld' : 'firewall-ufw'}-${enabled ? 'enable' : 'disable'}`;
  const result = await runPrivilegedCommand(operation);
  if (result.exitCode !== 0) {
    return { success: false, error: `A operação de firewall terminou com código ${result.exitCode}.`, output: result.output };
  }
  return { success: true, ...(await getFirewallStatus()) };
}

const POWER_ACTIONS = new Set(['suspend', 'reboot', 'poweroff']);

async function runPowerAction(action) {
  if (!POWER_ACTIONS.has(action)) throw new Error('Ação de energia não permitida.');
  await execCommand('systemctl', [action]);
  return { success: true };
}

module.exports = {
  BINARIES,
  DEVICE_ADDRESS_PATTERN,
  DEVICE_PATH_PATTERN,
  DISPLAY_MODE_PATTERN,
  DISPLAY_OUTPUT_PATTERN,
  SERVICE_ACTIONS,
  SERVICE_UNIT_PATTERN,
  POWER_ACTIONS,
  USERNAME_PATTERN,
  buildPrivilegedCommand,
  buildDesktopUtilityLaunch,
  buildServiceCommand,
  createUserAccount,
  execCommand,
  getAudioStatus,
  getBluetoothStatus,
  getDisplayInfo,
  getDesktopSettingsManagers,
  getFirewallStatus,
  getHumanUsers,
  getNetworkConnections,
  getStorageStatus,
  getSystemControlStatus,
  getSystemdServices,
  isExecutable,
  isProtectedServiceUnit,
  launchDesktopUtility,
  manageUserAccount,
  parseSystemdUnitFiles,
  parseSystemdUnits,
  parseFilesystemUsage,
  parseWlrRandrOutput,
  parseXrandrOutput,
  runPowerAction,
  runPrivilegedCommand,
  setAudioMuted,
  setAudioVolume,
  setBluetoothDevice,
  setBluetoothPower,
  setBrightness,
  setDisplayMode,
  setFirewallEnabled,
  setNetworkConnection,
  setRemovablePartitionMounted,
  applySystemdServiceAction,
  getBrightness,
  validateUsername,
  validateRemovablePartition,
  splitNmcliFields,
};
