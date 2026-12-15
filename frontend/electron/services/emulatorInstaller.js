'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { Transform, Readable } = require('stream');
const { pipeline } = require('stream/promises');
const { createGameFolderTree } = require('./linuxControl');

const INSTALLERS = Object.freeze({
  ps2: {
    releaseApi: 'https://api.github.com/repos/PCSX2/pcsx2/releases/latest',
    assetName: /^pcsx2-v[^/]+-linux-appimage-x64-Qt\.AppImage$/i,
    fileName: 'PCSX2.AppImage',
    romSubfolder: 'Emuladores/Sony/PlayStation 2',
    biosSubfolder: 'Emuladores/BIOS/PlayStation 2',
    maxBytes: 300 * 1024 * 1024,
  },
  psp: {
    releaseApi: 'https://api.github.com/repos/hrydgard/ppsspp/releases/latest',
    assetName: /^PPSSPP-v[^/]+-anylinux-x86_64\.AppImage$/i,
    fileName: 'PPSSPP.AppImage',
    romSubfolder: 'Emuladores/Sony/PlayStation Portable',
    maxBytes: 300 * 1024 * 1024,
  },
  ps3: {
    downloadUrl: 'https://rpcs3.net/latest-appimage',
    allowedHosts: ['rpcs3.net', 'github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com'],
    fileName: 'RPCS3.AppImage',
    romSubfolder: 'Emuladores/Sony/PlayStation 3',
    maxBytes: 500 * 1024 * 1024,
  },
  xbox360: {
    releaseApi: 'https://api.github.com/repos/xenia-canary/xenia-canary/releases/latest',
    assetName: /^xenia_canary_linux\.AppImage$/i,
    fileName: 'Xenia-Canary.AppImage',
    romSubfolder: 'Emuladores/Microsoft/Xbox 360',
    maxBytes: 300 * 1024 * 1024,
  },
});

function isAllowedDownloadHost(hostname, installer) {
  const host = hostname.toLowerCase();
  return installer.allowedHosts.some((allowedHost) =>
    host === allowedHost || host.endsWith(`.${allowedHost}`)
  );
}

async function fetchResponse(fetchImpl, url, timeoutMs) {
  const response = await fetchImpl(url, {
    headers: { 'User-Agent': 'WPS5 Emulator Installer' },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    throw new Error(`Download oficial indisponível (HTTP ${response.status}).`);
  }
  return response;
}

async function resolveDownload(id, installer, fetchImpl) {
  if (installer.downloadUrl) {
    return {
      url: installer.downloadUrl,
      version: 'rolling',
      expectedDigest: null,
    };
  }

  const response = await fetchResponse(fetchImpl, installer.releaseApi, 30_000);
  const release = await response.json();
  const asset = release.assets?.find((candidate) => installer.assetName.test(candidate.name || ''));
  if (!asset) {
    throw new Error(`Não foi encontrado um AppImage Linux x86_64 oficial para ${id}.`);
  }
  if (!/^https:\/\/github\.com\/[^/]+\/[^/]+\/releases\/download\//i.test(asset.browser_download_url || '')) {
    throw new Error('A URL de download oficial do emulador não é válida.');
  }
  if (!/^sha256:[a-f0-9]{64}$/i.test(asset.digest || '')) {
    throw new Error('A versão oficial não publicou um SHA-256 verificável; download cancelado.');
  }
  return {
    url: asset.browser_download_url,
    version: release.tag_name || release.name || 'latest',
    expectedDigest: asset.digest.slice('sha256:'.length).toLowerCase(),
  };
}

function verifyAppImage(filePath) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(4);
    const bytesRead = fs.readSync(fd, header, 0, header.length, 0);
    if (bytesRead !== 4 || !header.equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46]))) {
      throw new Error('O download não é um AppImage ELF válido.');
    }
  } finally {
    fs.closeSync(fd);
  }
}

async function installEmulator(id, homePath, fetchImpl = globalThis.fetch) {
  const installer = INSTALLERS[id];
  if (!installer) throw new Error('Emulador não suportado.');
  if (!path.isAbsolute(homePath)) throw new Error('A pasta pessoal precisa ser um caminho absoluto.');
  if (typeof fetchImpl !== 'function') throw new Error('Downloads não estão disponíveis neste runtime.');

  const gameRoot = path.join(homePath, 'Games', 'WPS5');
  createGameFolderTree(gameRoot);
  const download = await resolveDownload(id, installer, fetchImpl);
  const response = await fetchResponse(fetchImpl, download.url, 10 * 60_000);
  const finalUrl = new URL(response.url || download.url);
  if (finalUrl.protocol !== 'https:' || !isAllowedDownloadHost(finalUrl.hostname, {
    allowedHosts: installer.allowedHosts || [
      'github.com',
      'release-assets.githubusercontent.com',
      'objects.githubusercontent.com',
    ],
  })) {
    throw new Error('O servidor redirecionou o download para uma origem não autorizada.');
  }

  const contentLength = Number(response.headers.get('content-length')) || 0;
  if (contentLength > installer.maxBytes) {
    throw new Error('O arquivo do emulador excede o limite de tamanho permitido.');
  }

  const installDirectory = path.join(gameRoot, 'Emuladores', '.wps5-apps');
  fs.mkdirSync(installDirectory, { recursive: true });
  const executablePath = path.join(installDirectory, installer.fileName);
  const temporaryPath = `${executablePath}.part-${process.pid}-${crypto.randomUUID()}`;

  try {
    if (!response.body) throw new Error('A resposta oficial não contém o arquivo do emulador.');
    let downloadedBytes = 0;
    const hash = crypto.createHash('sha256');
    const boundedStream = new Transform({
      transform(chunk, _encoding, callback) {
        downloadedBytes += chunk.length;
        if (downloadedBytes > installer.maxBytes) {
          callback(new Error('O arquivo do emulador excede o limite de tamanho permitido.'));
          return;
        }
        hash.update(chunk);
        callback(null, chunk);
      },
    });
    await pipeline(
      Readable.fromWeb(response.body),
      boundedStream,
      fs.createWriteStream(temporaryPath, { mode: 0o700, flags: 'wx' }),
    );
    if (downloadedBytes === 0) throw new Error('O download do emulador está vazio.');
    if (download.expectedDigest && hash.digest('hex') !== download.expectedDigest) {
      throw new Error('A verificação SHA-256 do emulador falhou.');
    }
    verifyAppImage(temporaryPath);
    fs.chmodSync(temporaryPath, 0o700);
    fs.renameSync(temporaryPath, executablePath);
  } catch (error) {
    try {
      fs.unlinkSync(temporaryPath);
    } catch (cleanupError) {
      if (cleanupError.code !== 'ENOENT') {
        console.warn('[EmulatorInstaller] Não foi possível remover o download temporário:', cleanupError.message);
      }
    }
    throw error;
  }

  return {
    emulatorId: id,
    executablePath,
    romPath: path.join(gameRoot, installer.romSubfolder),
    biosPath: installer.biosSubfolder ? path.join(gameRoot, installer.biosSubfolder) : null,
    version: download.version,
  };
}

function getInstalledEmulatorPath(id, homePath) {
  const installer = INSTALLERS[id];
  if (!installer) throw new Error('Emulador não suportado.');
  if (!path.isAbsolute(homePath)) throw new Error('A pasta pessoal precisa ser um caminho absoluto.');
  return path.join(homePath, 'Games', 'WPS5', 'Emuladores', '.wps5-apps', installer.fileName);
}

module.exports = {
  getInstalledEmulatorPath,
  INSTALLERS,
  installEmulator,
  resolveDownload,
  verifyAppImage,
};
