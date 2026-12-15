'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
  buildPrivilegedCommand,
  buildDesktopUtilityLaunch,
  buildServiceCommand,
  getDesktopSettingsManagers,
  parseFilesystemUsage,
  parseSystemdUnitFiles,
  parseSystemdUnits,
  parseWlrRandrOutput,
  parseXrandrOutput,
  splitNmcliFields,
  validateRemovablePartition,
  validateUsername,
} = require('./archSystemControls');

test('parses escaped NetworkManager fields without splitting profile names', () => {
  assert.deepEqual(splitNmcliFields('Home\\: upstairs:802-11-wireless:wlp2s0'), [
    'Home: upstairs',
    '802-11-wireless',
    'wlp2s0',
  ]);
});

test('parses connected displays and available modes from xrandr output', () => {
  assert.deepEqual(parseXrandrOutput([
    'Screen 0: minimum 320 x 200, current 1920 x 1080, maximum 16384 x 16384',
    'eDP-1 connected primary 1920x1080+0+0 (normal left inverted right x axis y axis)',
    '   1920x1080     60.00*+ 59.94',
    '   1280x720      60.00',
    'HDMI-1 disconnected (normal left inverted right x axis y axis)',
  ].join('\n')), [
    {
      name: 'eDP-1',
      connected: true,
      primary: true,
      currentMode: '1920x1080',
      modes: [
        { resolution: '1920x1080', refreshRates: ['60.00', '59.94'], current: true },
        { resolution: '1280x720', refreshRates: ['60.00'], current: false },
      ],
    },
  ]);
});

test('parses enabled Wayland outputs and exact refresh-rate mode identifiers', () => {
  assert.deepEqual(parseWlrRandrOutput([
    'eDP-1 "Built-in display"',
    '  Enabled: yes',
    '  Modes:',
    '    1920x1080 px, 60.000000 Hz (current)',
    '    1920x1080 px, 59.940000 Hz',
    'HDMI-A-1 "External display"',
    '  Enabled: no',
    '  Modes:',
    '    1280x720 px, 60.000000 Hz',
  ].join('\n')), [{
    name: 'eDP-1',
    connected: true,
    enabled: true,
    primary: false,
    currentMode: '1920x1080',
    currentModeId: '1920x1080@60Hz',
    modes: [
      { resolution: '1920x1080', refreshRates: ['60'], current: true, modeId: '1920x1080@60Hz' },
      { resolution: '1920x1080', refreshRates: ['59.94'], current: false, modeId: '1920x1080@59.94Hz' },
    ],
  }]);
});

test('limits account management to validated user names and fixed commands', () => {
  assert.equal(validateUsername('player_1'), 'player_1');
  assert.throws(() => validateUsername('player;touch /tmp/x'), /nome de usuário Linux válido/);
  assert.deepEqual(buildPrivilegedCommand('user-create', { username: 'player_1' }), {
    command: 'useradd',
    args: ['--create-home', '--shell', '/bin/bash', '--', 'player_1'],
  });
  assert.deepEqual(buildPrivilegedCommand('user-delete', { username: 'player_1' }), {
    command: 'userdel',
    args: ['--', 'player_1'],
  });
  assert.deepEqual(buildPrivilegedCommand('user-admin-enable', { username: 'player_1' }), {
    command: 'usermod',
    args: ['--append', '--groups', 'wheel', '--', 'player_1'],
  });
  assert.throws(() => buildPrivilegedCommand('run-command', { username: 'player_1' }), /não permitida/);
});

test('desktop setup launches are fixed to approved network, Bluetooth, and printer tools', () => {
  assert.deepEqual(buildDesktopUtilityLaunch('network'), {
    utility: 'network',
    command: 'nmConnectionEditor',
    executable: '/usr/bin/nm-connection-editor',
    args: [],
  });
  assert.deepEqual(buildDesktopUtilityLaunch('bluetooth'), {
    utility: 'bluetooth',
    command: 'bluemanManager',
    executable: '/usr/bin/blueman-manager',
    args: [],
  });
  assert.deepEqual(buildDesktopUtilityLaunch('printers'), {
    utility: 'printers',
    command: 'systemConfigPrinter',
    executable: '/usr/bin/system-config-printer',
    args: [],
  });
  assert.throws(() => buildDesktopUtilityLaunch('reboot; touch /tmp/x'), /não permitido/);
});

test('prefers the installed native settings manager for the active desktop', () => {
  const installed = new Set(['/usr/bin/systemsettings', '/usr/bin/xfce4-settings-manager']);
  const accessSync = (path) => {
    if (!installed.has(path)) {
      const error = new Error('not found');
      error.code = 'ENOENT';
      throw error;
    }
  };
  const options = { desktop: 'KDE', session: 'plasma', accessSync };
  assert.deepEqual(getDesktopSettingsManagers(options), [
    {
      id: 'kde',
      name: 'KDE System Settings',
      command: 'kdeSystemSettings',
      executable: '/usr/bin/systemsettings',
    },
    {
      id: 'xfce',
      name: 'XFCE Settings Manager',
      command: 'xfceSettingsManager',
      executable: '/usr/bin/xfce4-settings-manager',
    },
  ]);
  assert.deepEqual(buildDesktopUtilityLaunch('system-settings', options), {
    utility: 'system-settings',
    command: 'kdeSystemSettings',
    executable: '/usr/bin/systemsettings',
    args: [],
    manager: 'KDE System Settings',
  });
  assert.throws(
    () => buildDesktopUtilityLaunch('system-settings', { desktop: 'unknown', accessSync: () => { const error = new Error('missing'); error.code = 'ENOENT'; throw error; } }),
    /gerenciador de configurações/i,
  );
});

test('systemd controls parse installed services and protect essential units', () => {
  const files = parseSystemdUnitFiles([
    'cups.service enabled enabled',
    'bluetooth.service disabled enabled',
    'generated.service generated -',
    'not-a-unit.service;reboot enabled enabled',
  ].join('\n'));
  assert.deepEqual(files, [
    { unit: 'cups.service', fileState: 'enabled', preset: 'enabled' },
    { unit: 'bluetooth.service', fileState: 'disabled', preset: 'enabled' },
    { unit: 'generated.service', fileState: 'generated', preset: '-' },
  ]);
  assert.deepEqual(parseSystemdUnits([
    'cups.service loaded active running CUPS Scheduler',
    'bluetooth.service loaded inactive dead Bluetooth service',
  ].join('\n')), [
    { unit: 'cups.service', load: 'loaded', active: 'active', sub: 'running', description: 'CUPS Scheduler' },
    { unit: 'bluetooth.service', load: 'loaded', active: 'inactive', sub: 'dead', description: 'Bluetooth service' },
  ]);
  assert.deepEqual(buildServiceCommand('stop', 'cups.service'), {
    command: 'systemctl',
    args: ['stop', 'cups.service'],
  });
  assert.deepEqual(buildPrivilegedCommand('service-action', {
    action: 'enable',
    unit: 'bluetooth.service',
  }), {
    command: 'systemctl',
    args: ['enable', 'bluetooth.service'],
  });
  assert.throws(() => buildServiceCommand('disable', 'NetworkManager.service'), /serviço essencial/);
  assert.throws(() => buildServiceCommand('stop', 'systemd-logind.service'), /serviço essencial/);
  assert.throws(() => buildServiceCommand('start', 'cups.service;reboot'), /Nome de serviço/);
  assert.throws(() => buildServiceCommand('run', 'cups.service'), /Ação de serviço/);
});

test('sends account passwords only as validated chpasswd input, never as command arguments', () => {
  const command = buildPrivilegedCommand('user-set-password', {
    username: 'player_1',
    password: 'SafePassphrase123',
  });
  assert.deepEqual(command, {
    command: 'chpasswd',
    args: [],
    stdin: 'player_1:SafePassphrase123\n',
  });
  assert.throws(() => buildPrivilegedCommand('user-set-password', {
    username: 'player_1',
    password: 'short',
  }), /senha precisa/);
  assert.throws(() => buildPrivilegedCommand('user-set-password', {
    username: 'player_1',
    password: 'SafePassphrase:123',
  }), /senha precisa/);
});

test('firewall and filesystem controls use fixed allowlisted command arguments', () => {
  assert.deepEqual(buildPrivilegedCommand('firewall-ufw-enable'), {
    command: 'ufw',
    args: ['--force', 'enable'],
  });
  assert.deepEqual(buildPrivilegedCommand('firewall-firewalld-disable'), {
    command: 'systemctl',
    args: ['disable', '--now', 'firewalld.service'],
  });
  assert.throws(() => buildPrivilegedCommand('firewall-ufw-enable;reboot'), /não permitida/);
  assert.deepEqual(parseFilesystemUsage([
    'Filesystem 1B-blocks Used Available Use% Mounted on',
    '/dev/sda2 1000 400 600 40% /home/user/Games',
  ].join('\n')), [{
    source: '/dev/sda2',
    size: 1000,
    used: 400,
    available: 600,
    usagePercent: '40%',
    mountpoint: '/home/user/Games',
  }]);
});

test('only mounts removable data partitions and refuses system filesystems', () => {
  const removableData = {
    path: '/dev/sdb1',
    type: 'part',
    removable: true,
    readOnly: false,
    filesystem: 'ext4',
    mountpoints: [],
  };
  assert.equal(validateRemovablePartition(removableData, 'mount'), removableData);
  assert.throws(() => validateRemovablePartition({ ...removableData, removable: false }, 'mount'), /discos removíveis/);
  assert.throws(() => validateRemovablePartition({ ...removableData, readOnly: true }, 'mount'), /graváveis/);
  assert.throws(() => validateRemovablePartition({ ...removableData, mountpoints: ['/home/user'] }, 'unmount'), /partições críticas/);
  assert.throws(() => validateRemovablePartition({ ...removableData, mountpoints: ['/run/media/user/drive'] }, 'mount'), /já está montada/);
  assert.throws(() => validateRemovablePartition({ ...removableData, filesystem: 'swap' }, 'mount'), /montável/);
});
