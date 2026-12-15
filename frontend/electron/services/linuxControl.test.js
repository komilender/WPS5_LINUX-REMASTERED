'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  createGameFolderTree,
  GAME_FOLDER_TREE,
  getLinuxSystemInfo,
  parseOsRelease,
} = require('./linuxControl');

test('parses quoted values from os-release', () => {
  assert.deepEqual(parseOsRelease([
    'NAME="Arch Linux"',
    'PRETTY_NAME="Arch Linux (rolling)"',
    'ID=arch',
    "SINGLE_QUOTED='literal value'",
    'INVALID_LINE',
  ].join('\n')), {
    NAME: 'Arch Linux',
    PRETTY_NAME: 'Arch Linux (rolling)',
    ID: 'arch',
    SINGLE_QUOTED: 'literal value',
  });
});

test('reports Linux distribution and desktop session details', () => {
  const releaseFile = path.join(os.tmpdir(), `wps5-os-release-${process.pid}`);
  fs.writeFileSync(releaseFile, 'PRETTY_NAME="Arch Linux"\nID=arch\nVERSION_ID=rolling\n');
  try {
    assert.deepEqual(getLinuxSystemInfo({
      platform: 'linux',
      release: '6.12.1-arch1-1',
      arch: 'x64',
      hostname: 'gaming-pc',
      env: { XDG_CURRENT_DESKTOP: 'KDE', XDG_SESSION_TYPE: 'wayland' },
      osReleasePath: releaseFile,
    }), {
      distribution: 'Arch Linux',
      distributionId: 'arch',
      version: 'rolling',
      kernel: '6.12.1-arch1-1',
      architecture: 'x64',
      hostname: 'gaming-pc',
      desktop: 'KDE',
      sessionType: 'wayland',
    });
  } finally {
    fs.rmSync(releaseFile, { force: true });
  }
});

test('creates the categorized game folder tree and rejects relative roots', () => {
  const rootPath = fs.mkdtempSync(path.join(os.tmpdir(), 'wps5-games-'));
  try {
    const gameRoot = path.join(rootPath, 'Games', 'WPS5');
    const existingGameFile = path.join(gameRoot, 'PC', 'existing-game.txt');
    fs.mkdirSync(path.dirname(existingGameFile), { recursive: true });
    fs.writeFileSync(existingGameFile, 'keep');

    const result = createGameFolderTree(gameRoot);
    assert.equal(result.directories.length, GAME_FOLDER_TREE.length);
    for (const relativePath of GAME_FOLDER_TREE) {
      assert.equal(fs.statSync(path.join(result.rootPath, relativePath)).isDirectory(), true);
    }
    createGameFolderTree(gameRoot);
    assert.equal(fs.readFileSync(existingGameFile, 'utf8'), 'keep');
    assert.throws(() => createGameFolderTree('relative/games'), /caminho absoluto/);
  } finally {
    fs.rmSync(rootPath, { recursive: true, force: true });
  }
});

test('does not present Linux system details on another platform', () => {
  assert.throws(() => getLinuxSystemInfo({ platform: 'win32' }), /só estão disponíveis no Linux/);
});
