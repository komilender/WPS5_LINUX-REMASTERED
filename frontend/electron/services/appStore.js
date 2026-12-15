'use strict';

const fs = require('fs');
const { execFile, spawn } = require('child_process');
const { resolveExecutable } = require('./linuxCompat');

const FLATPAK_PATH = '/usr/bin/flatpak';
const FLATHUB_REMOTE_URL = 'https://dl.flathub.org/repo/flathub.flatpakrepo';
const STEAM_FLATPAK_ID = 'com.valvesoftware.Steam';
const MAX_OUTPUT_LENGTH = 64 * 1024;
const MAX_SEARCH_RESULTS = 40;
const APP_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{1,254}$/;

function isFlatpakAvailable({
  platform = process.platform,
  flatpakPath = FLATPAK_PATH,
  accessSync = fs.accessSync,
} = {}) {
  if (platform !== 'linux') return false;
  try {
    accessSync(flatpakPath, fs.constants.X_OK);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'EACCES') return false;
    throw error;
  }
}

function validateFlatpakAppId(appId) {
  if (typeof appId !== 'string' || !APP_ID_PATTERN.test(appId)) {
    throw new Error('O ID do aplicativo Flatpak é inválido.');
  }
  return appId;
}

function validateStoreSearchQuery(query) {
  if (typeof query !== 'string') throw new Error('Digite um termo para pesquisar.');
  const normalized = query.trim();
  if (!normalized || normalized.length > 80 || /[\u0000-\u001f\u007f]/.test(normalized)) {
    throw new Error('O termo de pesquisa é inválido ou longo demais.');
  }
  return normalized;
}

function parseFlatpakSearch(output) {
  const apps = [];
  const seen = new Set();
  for (const line of String(output || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || /^Application ID\s+/i.test(trimmed)) continue;
    const match = trimmed.match(/^([A-Za-z0-9][A-Za-z0-9._-]{1,254})\s+(.+)$/);
    if (!match || seen.has(match[1])) continue;
    seen.add(match[1]);
    apps.push({ appId: match[1], name: match[2].trim() });
    if (apps.length >= MAX_SEARCH_RESULTS) break;
  }
  return apps;
}

function parseFlatpakInstalled(output) {
  return parseFlatpakSearch(output);
}

function runExecFile(file, args, execFileImpl = execFile) {
  return new Promise((resolve, reject) => {
    execFileImpl(file, args, { encoding: 'utf8', timeout: 30_000, maxBuffer: 2 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) {
        const detail = String(stderr || '').trim();
        reject(new Error(detail || error.message || 'Falha ao executar comando.'));
        return;
      }
      resolve(String(stdout || ''));
    });
  });
}

async function getFlatpakStatus({
  platform = process.platform,
  flatpakPath = FLATPAK_PATH,
  execFileImpl = execFile,
  accessSync = fs.accessSync,
} = {}) {
  if (!isFlatpakAvailable({ platform, flatpakPath, accessSync })) {
    return {
      supported: false,
      platformSupported: platform === 'linux',
      message: platform !== 'linux'
        ? 'A loja Flatpak está disponível somente no Linux.'
        : 'Flatpak não está instalado. Instale o pacote “flatpak” pelo gerenciador de pacotes do Arch.',
      installedApps: [],
      flathubConfigured: false,
    };
  }

  const [remotesOutput, appsOutput] = await Promise.all([
    runExecFile(flatpakPath, ['remotes', '--user', '--columns=name'], execFileImpl),
    runExecFile(flatpakPath, ['list', '--user', '--app', '--columns=application,name'], execFileImpl),
  ]);
  const remotes = new Set(remotesOutput.split(/\r?\n/).map((line) => line.trim()).filter(Boolean));
  return {
    supported: true,
    platformSupported: true,
    message: 'Flatpak está disponível. Os apps serão instalados apenas para seu usuário.',
    installedApps: parseFlatpakInstalled(appsOutput),
    flathubConfigured: remotes.has('flathub'),
  };
}

async function searchFlatpakApps(query, {
  flatpakPath = FLATPAK_PATH,
  execFileImpl = execFile,
  accessSync = fs.accessSync,
  spawnImpl = spawn,
} = {}) {
  const normalized = validateStoreSearchQuery(query);
  const status = await getFlatpakStatus({ flatpakPath, execFileImpl, accessSync });
  if (!status.supported) throw new Error(status.message);
  if (!status.flathubConfigured) {
    const remoteResult = await runFlatpakOperation(
      ['remote-add', '--user', '--if-not-exists', 'flathub', FLATHUB_REMOTE_URL],
      undefined,
      { flatpakPath, accessSync, spawnImpl },
    );
    if (remoteResult.exitCode !== 0) {
      throw new Error(`Não foi possível configurar o Flathub: ${remoteResult.output || `código ${remoteResult.exitCode}`}`);
    }
  }
  const output = await runExecFile(
    flatpakPath,
    ['search', '--columns=application,name', normalized],
    execFileImpl,
  );
  return parseFlatpakSearch(output);
}

function runFlatpakOperation(args, onOutput, {
  spawnImpl = spawn,
  flatpakPath = FLATPAK_PATH,
  accessSync = fs.accessSync,
} = {}) {
  if (!isFlatpakAvailable({ flatpakPath, accessSync })) {
    throw new Error('Flatpak não está instalado.');
  }
  return new Promise((resolve, reject) => {
    const child = spawnImpl(flatpakPath, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    });
    let output = '';
    const capture = (chunk) => {
      const text = String(chunk);
      output = `${output}${text}`.slice(-MAX_OUTPUT_LENGTH);
      if (typeof onOutput === 'function') onOutput(text);
    };
    child.stdout.on('data', capture);
    child.stderr.on('data', capture);
    child.once('error', reject);
    child.once('close', (exitCode, signal) => resolve({ exitCode, signal, output }));
  });
}

async function installFlatpakApp(appId, onOutput, options = {}) {
  const normalizedId = validateFlatpakAppId(appId);
  const status = await getFlatpakStatus(options);
  if (!status.supported) throw new Error(status.message);

  if (!status.flathubConfigured) {
    const remoteResult = await runFlatpakOperation(
      ['remote-add', '--user', '--if-not-exists', 'flathub', FLATHUB_REMOTE_URL],
      onOutput,
      options,
    );
    if (remoteResult.exitCode !== 0) {
      throw new Error(`Não foi possível configurar o Flathub: ${remoteResult.output || `código ${remoteResult.exitCode}`}`);
    }
  }

  const result = await runFlatpakOperation(
    ['install', '--user', '--noninteractive', 'flathub', normalizedId],
    onOutput,
    options,
  );
  if (result.exitCode !== 0) {
    throw new Error(`A instalação Flatpak falhou: ${result.output || `código ${result.exitCode}`}`);
  }
  return { success: true, output: result.output };
}

async function uninstallFlatpakApp(appId, onOutput, options = {}) {
  const normalizedId = validateFlatpakAppId(appId);
  const status = await getFlatpakStatus(options);
  if (!status.supported) throw new Error(status.message);
  if (!status.installedApps.some((app) => app.appId === normalizedId)) {
    throw new Error('O aplicativo não está instalado no escopo do usuário atual.');
  }
  const result = await runFlatpakOperation(
    ['uninstall', '--user', '--noninteractive', normalizedId],
    onOutput,
    options,
  );
  if (result.exitCode !== 0) {
    throw new Error(`A remoção Flatpak falhou: ${result.output || `código ${result.exitCode}`}`);
  }
  return { success: true, output: result.output };
}

function getSteamStatus({
  platform = process.platform,
  resolveExecutableImpl = resolveExecutable,
  flatpakAvailable = isFlatpakAvailable(),
  execFileImpl = execFile,
} = {}) {
  if (platform !== 'linux') {
    return Promise.resolve({
      supported: false,
      nativeInstalled: false,
      flatpakInstalled: false,
      message: 'A integração com o cliente Steam desta loja é para Linux.',
    });
  }
  const nativePath = resolveExecutableImpl('steam');
  if (!flatpakAvailable) {
    return Promise.resolve({
      supported: true,
      nativeInstalled: !!nativePath,
      flatpakInstalled: false,
      message: nativePath ? 'O cliente Steam está instalado.' : 'Instale o Steam pelo Flathub ou pelo método recomendado pela sua distribuição.',
    });
  }

  return Promise.all([
    runExecFile(FLATPAK_PATH, ['list', '--user', '--app', '--columns=application'], execFileImpl),
    runExecFile(FLATPAK_PATH, ['list', '--system', '--app', '--columns=application'], execFileImpl),
  ]).then(([userApps, systemApps]) => {
    const flatpakInstalled = `${userApps}\n${systemApps}`
      .split(/\r?\n/)
      .some((line) => line.trim() === STEAM_FLATPAK_ID);
    return {
      supported: true,
      nativeInstalled: !!nativePath,
      flatpakInstalled,
      message: nativePath
        ? 'O cliente Steam está instalado.'
        : flatpakInstalled
          ? 'O cliente Steam está instalado via Flatpak.'
          : 'Instale o Steam pelo Flathub ou pelo método recomendado pela sua distribuição.',
    };
  });
}

async function searchSteamGames(query, fetchImpl = globalThis.fetch) {
  const normalized = validateStoreSearchQuery(query);
  if (typeof fetchImpl !== 'function') throw new Error('A pesquisa da loja Steam não está disponível.');
  const url = new URL('https://store.steampowered.com/api/storesearch/');
  url.searchParams.set('term', normalized);
  url.searchParams.set('l', 'brazilian');
  url.searchParams.set('cc', 'br');
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`A loja Steam respondeu com HTTP ${response.status}.`);
  const data = await response.json();
  if (!data || !Array.isArray(data.items)) throw new Error('A resposta da loja Steam está em formato inesperado.');
  return data.items
    .filter((item) => item?.type === 'app' && Number.isSafeInteger(Number(item.id)) && Number(item.id) > 0 && typeof item.name === 'string')
    .slice(0, MAX_SEARCH_RESULTS)
    .map((item) => ({
      appId: String(Number(item.id)),
      name: item.name.slice(0, 200),
      image: typeof item.tiny_image === 'string' && /^https:\/\/[^/]+\/.+/i.test(item.tiny_image)
        ? item.tiny_image
        : '',
      price: item.price && typeof item.price.final_formatted === 'string'
        ? item.price.final_formatted
        : null,
      linuxSupported: item.platforms?.linux === true,
    }));
}

function openSteamClient({
  platform = process.platform,
  resolveExecutableImpl = resolveExecutable,
  spawnImpl = spawn,
  flatpakAvailable = isFlatpakAvailable(),
} = {}) {
  if (platform !== 'linux') throw new Error('O cliente Steam desta loja pode ser aberto apenas no Linux.');
  const nativePath = resolveExecutableImpl('steam');
  const command = nativePath || (flatpakAvailable ? FLATPAK_PATH : null);
  if (!command) throw new Error('Steam não está instalado. Instale o cliente pelo Flathub ou pelo método recomendado pela sua distribuição.');
  const args = nativePath
    ? ['steam://open/main']
    : ['run', STEAM_FLATPAK_ID, 'steam://open/main'];
  const child = spawnImpl(command, args, {
    detached: true,
    stdio: 'ignore',
    env: process.env,
  });
  child.once('error', (error) => console.error('[AppStore] Não foi possível abrir o Steam:', error));
  child.unref();
  return { success: true };
}

function openSteamGame(appId, {
  platform = process.platform,
  resolveExecutableImpl = resolveExecutable,
  spawnImpl = spawn,
  flatpakAvailable = isFlatpakAvailable(),
} = {}) {
  if (platform !== 'linux') throw new Error('A instalação via Steam desta loja é compatível somente com Linux.');
  if (typeof appId !== 'string' || !/^\d{1,12}$/.test(appId) || Number(appId) < 1) {
    throw new Error('O ID do jogo Steam é inválido.');
  }
  const nativePath = resolveExecutableImpl('steam');
  const command = nativePath || (flatpakAvailable ? FLATPAK_PATH : null);
  if (!command) throw new Error('Instale o cliente Steam antes de abrir jogos da loja.');
  const url = `steam://store/${appId}`;
  const args = nativePath ? [url] : ['run', STEAM_FLATPAK_ID, url];
  const child = spawnImpl(command, args, {
    detached: true,
    stdio: 'ignore',
    env: process.env,
  });
  child.once('error', (error) => console.error('[AppStore] Não foi possível abrir a instalação Steam:', error));
  child.unref();
  return { success: true };
}

module.exports = {
  FLATPAK_PATH,
  FLATHUB_REMOTE_URL,
  STEAM_FLATPAK_ID,
  getFlatpakStatus,
  getSteamStatus,
  installFlatpakApp,
  isFlatpakAvailable,
  openSteamClient,
  openSteamGame,
  parseFlatpakInstalled,
  parseFlatpakSearch,
  runFlatpakOperation,
  searchFlatpakApps,
  searchSteamGames,
  uninstallFlatpakApp,
  validateFlatpakAppId,
  validateStoreSearchQuery,
};
