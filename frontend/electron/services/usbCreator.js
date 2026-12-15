'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawn } = require('child_process');

const VENTOY_VERSION = '1.1.19';
const VENTOY_SHA256 = '7eaa775fc5ecaef75ee81b5f0e98c976560db8e1d4032190ea8d70144da1e4a9';
const VENTOY_URL = `https://github.com/ventoy/Ventoy/releases/download/v${VENTOY_VERSION}/ventoy-${VENTOY_VERSION}-linux.tar.gz`;
const MAX_VENTOY_ARCHIVE_SIZE = 32 * 1024 * 1024;
const MAX_CAPTURED_OUTPUT = 128 * 1024;

function isSupportedHost({ platform = process.platform, osReleasePath = '/etc/os-release' } = {}) {
  if (platform !== 'linux') return false;
  try {
    const contents = fs.readFileSync(osReleasePath, 'utf8');
    const fields = Object.fromEntries(contents.split(/\r?\n/).flatMap((line) => {
      const separator = line.indexOf('=');
      if (separator <= 0) return [];
      return [[line.slice(0, separator), line.slice(separator + 1).replace(/^"|"$/g, '')]];
    }));
    const ids = `${fields.ID || ''} ${fields.ID_LIKE || ''}`.toLowerCase().split(/\s+/);
    return ids.includes('arch') || ids.includes('debian');
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'EACCES') return false;
    throw error;
  }
}

function getMountpoints(device) {
  const mountpoints = [];
  if (Array.isArray(device.mountpoints)) mountpoints.push(...device.mountpoints.filter(Boolean));
  if (device.mountpoint) mountpoints.push(device.mountpoint);
  return mountpoints;
}

function flattenDevices(devices, ancestors = []) {
  const flattened = [];
  for (const device of devices || []) {
    flattened.push({ device, ancestors });
    flattened.push(...flattenDevices(device.children, [...ancestors, device]));
  }
  return flattened;
}

function parseUsbDevices(output) {
  let parsed;
  try {
    parsed = JSON.parse(output);
  } catch (error) {
    throw new Error(`Não foi possível interpretar a lista de discos: ${error.message}`);
  }
  if (!Array.isArray(parsed.blockdevices)) throw new Error('A lista de discos retornada pelo sistema é inválida.');

  return parsed.blockdevices
    .filter((device) => device.type === 'disk')
    .map((device) => {
      const descendants = flattenDevices(device.children || []);
      const mountpoints = [
        ...getMountpoints(device),
        ...descendants.flatMap(({ device: child }) => getMountpoints(child)),
      ];
      const removable = String(device.rm) === '1' || String(device.tran || '').toLowerCase() === 'usb';
      const pathValid = typeof device.path === 'string'
        && /^\/dev\/(?:sd[a-z]+|nvme\d+n\d+|mmcblk\d+|vd[a-z]+)$/.test(device.path);
      const inUse = mountpoints.some((mountpoint) => (
        mountpoint === '/' || mountpoint === '/run/archiso/bootmnt' || mountpoint.startsWith('/run/archiso/bootmnt/')
      ));
      return {
        path: device.path,
        name: device.name,
        model: String(device.model || '').trim() || 'USB storage',
        sizeBytes: Number(device.size) || 0,
        transport: String(device.tran || '').toLowerCase(),
        removable,
        readOnly: String(device.ro) === '1',
        mounted: mountpoints.length > 0,
        inUse,
        available: removable && pathValid && !inUse && mountpoints.length === 0 && String(device.ro) !== '1',
      };
    })
    .filter((device) => device.removable && device.path);
}

function execFileAsync(file, args, execFileImpl = execFile) {
  return new Promise((resolve, reject) => {
    execFileImpl(file, args, { encoding: 'utf8', maxBuffer: 1024 * 1024, timeout: 15_000 }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(String(stderr || error.message || `${file} failed`).trim()));
        return;
      }
      resolve(String(stdout || ''));
    });
  });
}

async function listUsbDevices({ execFileImpl = execFile, supportedHost = isSupportedHost() } = {}) {
  if (!supportedHost) throw new Error('O criador de pendrive ZPS5 funciona no Debian e no Arch Linux.');
  const output = await execFileAsync('/usr/bin/lsblk', [
    '--json', '--bytes', '--tree', '--output',
    'NAME,PATH,TYPE,SIZE,MODEL,TRAN,RM,RO,MOUNTPOINT,MOUNTPOINTS',
  ], execFileImpl);
  return parseUsbDevices(output);
}

async function downloadVentoyArchive(cacheDirectory, { fetchImpl = globalThis.fetch } = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('O runtime não oferece suporte a downloads HTTPS.');
  fs.mkdirSync(cacheDirectory, { recursive: true, mode: 0o700 });
  const archivePath = path.join(cacheDirectory, `ventoy-${VENTOY_VERSION}-linux.tar.gz`);
  if (fs.existsSync(archivePath) && await sha256File(archivePath) === VENTOY_SHA256) return archivePath;

  const response = await fetchImpl(VENTOY_URL, { redirect: 'follow' });
  if (!response.ok) throw new Error(`Não foi possível baixar Ventoy (${response.status}).`);
  const archive = Buffer.from(await response.arrayBuffer());
  if (archive.length === 0 || archive.length > MAX_VENTOY_ARCHIVE_SIZE) {
    throw new Error('O arquivo baixado do Ventoy tem um tamanho inesperado.');
  }
  const digest = crypto.createHash('sha256').update(archive).digest('hex');
  if (digest !== VENTOY_SHA256) throw new Error('A verificação SHA-256 do Ventoy falhou; nenhum comando administrativo foi executado.');

  const temporaryPath = `${archivePath}.${process.pid}.tmp`;
  fs.writeFileSync(temporaryPath, archive, { mode: 0o600, flag: 'w' });
  fs.renameSync(temporaryPath, archivePath);
  return archivePath;
}

async function sha256File(filePath) {
  const digest = crypto.createHash('sha256');
  await new Promise((resolve, reject) => {
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => digest.update(chunk));
    stream.once('error', reject);
    stream.once('end', resolve);
  });
  return digest.digest('hex');
}

function createUsb({
  device,
  archivePath,
  isoPath,
  helperPath,
  onOutput,
  spawnImpl = spawn,
  pkexecPath = '/usr/bin/pkexec',
  runningAsRoot = typeof process.getuid === 'function' && process.getuid() === 0,
}) {
  if (!/^\/dev\/(?:sd[a-z]+|nvme\d+n\d+|mmcblk\d+|vd[a-z]+)$/.test(device || '')) {
    throw new Error('Dispositivo USB inválido.');
  }
  if (!path.isAbsolute(archivePath || '') || !path.isAbsolute(isoPath || '') || !path.isAbsolute(helperPath || '')) {
    throw new Error('Caminho inválido para criar o pendrive.');
  }
  if (!fs.statSync(isoPath).isFile()) throw new Error('O arquivo selecionado não é uma ISO.');
  if (runningAsRoot) {
    throw new Error('Por segurança, execute o WPS5 como usuário normal para autorizar a operação via Polkit.');
  }
  if (!fs.existsSync(pkexecPath)) throw new Error('pkexec não está instalado. Instale o Polkit no Debian ou no Arch Linux.');

  return new Promise((resolve, reject) => {
    const child = spawnImpl(pkexecPath, [
      helperPath, 'write-ventoy-usb', device, archivePath, isoPath,
    ], { stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
    let output = '';
    const capture = (chunk) => {
      const text = String(chunk);
      output = `${output}${text}`.slice(-MAX_CAPTURED_OUTPUT);
      if (typeof onOutput === 'function') onOutput(text);
    };
    child.stdout.on('data', capture);
    child.stderr.on('data', capture);
    child.once('error', reject);
    child.once('close', (exitCode, signal) => {
      if (exitCode === 0) resolve({ success: true, output });
      else reject(new Error(output.trim() || `A gravação do pendrive falhou (código ${exitCode ?? signal ?? 'desconhecido'}).`));
    });
  });
}

function getVentoyCacheDirectory(userDataPath = os.tmpdir()) {
  return path.join(userDataPath, 'ZPS5', 'usb-writer');
}

module.exports = {
  MAX_VENTOY_ARCHIVE_SIZE,
  VENTOY_SHA256,
  VENTOY_URL,
  VENTOY_VERSION,
  createUsb,
  downloadVentoyArchive,
  getVentoyCacheDirectory,
  isSupportedHost,
  listUsbDevices,
  parseUsbDevices,
  sha256File,
};
