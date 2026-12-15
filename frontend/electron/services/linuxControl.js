'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const GAME_FOLDER_TREE = [
  'PC',
  'Emuladores/Microsoft/Xbox 360',
  'Emuladores/Sony/PlayStation 2',
  'Emuladores/Sony/PlayStation 3',
  'Emuladores/Sony/PlayStation Portable',
  'Emuladores/BIOS/PlayStation 2',
  'Capturas',
];

function parseOsRelease(contents) {
  const values = {};
  for (const line of contents.split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match) continue;

    let value = match[2];
    if (value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1).replace(/\\(["\\$`])/g, '$1');
    } else if (value.startsWith("'") && value.endsWith("'")) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }
  return values;
}

function getLinuxSystemInfo({
  platform = process.platform,
  release = os.release(),
  arch = os.arch(),
  hostname = os.hostname(),
  env = process.env,
  osReleasePath = '/etc/os-release',
} = {}) {
  if (platform !== 'linux') {
    throw new Error('As informações do sistema Arch só estão disponíveis no Linux.');
  }

  let releaseInfo = {};
  try {
    releaseInfo = parseOsRelease(fs.readFileSync(osReleasePath, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'EACCES') throw error;
  }

  return {
    distribution: releaseInfo.PRETTY_NAME || releaseInfo.NAME || 'Linux',
    distributionId: releaseInfo.ID || 'unknown',
    version: releaseInfo.VERSION_ID || '',
    kernel: release,
    architecture: arch,
    hostname,
    desktop: env.XDG_CURRENT_DESKTOP || env.DESKTOP_SESSION || 'Não detectado',
    sessionType: env.XDG_SESSION_TYPE || 'Não detectado',
  };
}

function createGameFolderTree(rootPath) {
  if (!path.isAbsolute(rootPath)) {
    throw new Error('O diretório de jogos precisa ser um caminho absoluto.');
  }

  const createdDirectories = [];
  for (const relativePath of GAME_FOLDER_TREE) {
    const directoryPath = path.join(rootPath, relativePath);
    fs.mkdirSync(directoryPath, { recursive: true });
    createdDirectories.push(directoryPath);
  }

  return { rootPath, directories: createdDirectories };
}

module.exports = {
  createGameFolderTree,
  GAME_FOLDER_TREE,
  getLinuxSystemInfo,
  parseOsRelease,
};
