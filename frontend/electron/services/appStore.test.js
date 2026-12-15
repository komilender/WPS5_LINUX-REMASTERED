'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getFlatpakStatus,
  getSteamStatus,
  openSteamGame,
  parseFlatpakInstalled,
  parseFlatpakSearch,
  searchFlatpakApps,
  searchSteamGames,
  validateFlatpakAppId,
} = require('./appStore');

test('parses Flatpak search and installed listings without duplicate IDs', () => {
  const output = [
    'Application ID             Name',
    'org.gimp.GIMP              GIMP',
    'org.mozilla.firefox        Firefox',
    'org.gimp.GIMP              GIMP duplicate',
  ].join('\n');

  assert.deepEqual(parseFlatpakSearch(output), [
    { appId: 'org.gimp.GIMP', name: 'GIMP' },
    { appId: 'org.mozilla.firefox', name: 'Firefox' },
  ]);
  assert.deepEqual(parseFlatpakInstalled(output), parseFlatpakSearch(output));
});

test('rejects invalid Flatpak IDs before passing them to a command', () => {
  assert.equal(validateFlatpakAppId('org.mozilla.firefox'), 'org.mozilla.firefox');
  assert.throws(() => validateFlatpakAppId('--system'), /inválido/i);
});

test('searches Flatpak with a fixed executable and validated arguments', async () => {
  let captured;
  const apps = await searchFlatpakApps('  Firefox  ', {
    flatpakPath: '/usr/bin/flatpak',
    accessSync: () => {},
    execFileImpl: (file, args, _options, callback) => {
      if (args[0] === 'search') {
        captured = { file, args };
        callback(null, 'org.mozilla.firefox Firefox\n', '');
      } else if (args[0] === 'remotes') {
        callback(null, 'flathub\n', '');
      } else {
        callback(null, '', '');
      }
    },
  });
  assert.deepEqual(captured, {
    file: '/usr/bin/flatpak',
    args: ['search', '--columns=application,name', 'Firefox'],
  });
  assert.deepEqual(apps, [{ appId: 'org.mozilla.firefox', name: 'Firefox' }]);
});

test('reports Flatpak user apps and Flathub status', async () => {
  const calls = [];
  const status = await getFlatpakStatus({
    flatpakPath: '/usr/bin/flatpak',
    accessSync: () => {},
    execFileImpl: (_file, args, _options, callback) => {
      calls.push(args);
      callback(null, args[0] === 'remotes'
        ? 'flathub\n'
        : 'org.gimp.GIMP GIMP\n', '');
    },
  });
  assert.deepEqual(calls, [
    ['remotes', '--user', '--columns=name'],
    ['list', '--user', '--app', '--columns=application,name'],
  ]);
  assert.equal(status.supported, true);
  assert.equal(status.flathubConfigured, true);
  assert.deepEqual(status.installedApps, [{ appId: 'org.gimp.GIMP', name: 'GIMP' }]);
});

test('reports Flatpak as unsupported outside Linux without probing host paths', async () => {
  const status = await getFlatpakStatus({
    platform: 'darwin',
    accessSync: () => { throw new Error('must not probe'); },
  });
  assert.equal(status.supported, false);
  assert.equal(status.platformSupported, false);
  assert.match(status.message, /somente no Linux/i);
});

test('detects native and user/system Flatpak Steam installations', async () => {
  const calls = [];
  const status = await getSteamStatus({
    platform: 'linux',
    flatpakAvailable: true,
    resolveExecutableImpl: () => null,
    execFileImpl: (_file, args, _options, callback) => {
      calls.push(args);
      callback(null, args.includes('--user') ? 'com.valvesoftware.Steam\n' : '', '');
    },
  });
  assert.deepEqual(calls, [
    ['list', '--user', '--app', '--columns=application'],
    ['list', '--system', '--app', '--columns=application'],
  ]);
  assert.equal(status.flatpakInstalled, true);
});

test('searches Steam catalog and filters malformed or non-game entries', async () => {
  const games = await searchSteamGames('Portal', async (url) => {
    assert.match(url.toString(), /^https:\/\/store\.steampowered\.com\/api\/storesearch\//);
    return {
      ok: true,
      json: async () => ({
        items: [
          {
            type: 'app',
            id: 620,
            name: 'Portal 2',
            tiny_image: 'https://cdn.example/620.jpg',
            price: { final_formatted: 'R$ 3,39' },
            platforms: { linux: true },
          },
          { type: 'bundle', id: 12, name: 'Bundle' },
          { type: 'app', id: 'invalid', name: 'Bad result' },
        ],
      }),
    };
  });
  assert.deepEqual(games, [{
    appId: '620',
    name: 'Portal 2',
    image: 'https://cdn.example/620.jpg',
    price: 'R$ 3,39',
    linuxSupported: true,
  }]);
});

test('opens Steam game install URI only for numeric app IDs', () => {
  let captured;
  const result = openSteamGame('620', {
    platform: 'linux',
    flatpakAvailable: false,
    resolveExecutableImpl: () => '/usr/bin/steam',
    spawnImpl: (command, args, options) => {
      captured = { command, args, detached: options.detached };
      return { once: () => {}, unref: () => {} };
    },
  });
  assert.equal(result.success, true);
  assert.deepEqual(captured, {
    command: '/usr/bin/steam',
    args: ['steam://store/620'],
    detached: true,
  });
  assert.throws(() => openSteamGame('../620', {
    platform: 'linux',
    resolveExecutableImpl: () => '/usr/bin/steam',
  }), /inválido/i);
});
