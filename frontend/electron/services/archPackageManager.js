'use strict';

const fs = require('fs');
const { spawn, execFile } = require('child_process');

const PACMAN_PATH = '/usr/bin/pacman';
const PKEXEC_PATH = '/usr/bin/pkexec';
const MAX_PACKAGES_PER_OPERATION = 10;
const MAX_OUTPUT_LENGTH = 64 * 1024;
const PROTECTED_PACKAGES = new Set([
  'bash',
  'coreutils',
  'filesystem',
  'glibc',
  'grub',
  'linux',
  'linux-firmware',
  'linux-hardened',
  'linux-lts',
  'linux-zen',
  'mkinitcpio',
  'pacman',
  'polkit',
  'sudo',
  'systemd',
]);
const OFFICIAL_REPOSITORIES = new Set([
  'core',
  'extra',
  'multilib',
  'core-testing',
  'extra-testing',
  'multilib-testing',
  'gnome-unstable',
  'kde-unstable',
]);

function isArchLinux({
  platform = process.platform,
  osReleasePath = '/etc/os-release',
} = {}) {
  if (platform !== 'linux') return false;
  try {
    const contents = fs.readFileSync(osReleasePath, 'utf8');
    return contents.split(/\r?\n/).some((line) => {
      const value = line.trim();
      return value === 'ID=arch'
        || value === 'ID="arch"'
        || value === 'ID=cachyos'
        || value === 'ID="cachyos"';
    });
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'EACCES') return false;
    throw error;
  }
}

function getPackageManagerStatus(options = {}) {
  const archLinux = isArchLinux(options);
  const runningAsRoot = process.platform === 'linux' && typeof process.getuid === 'function' && process.getuid() === 0;
  const isExecutable = (filePath) => {
    try {
      fs.accessSync(filePath, fs.constants.X_OK);
      return true;
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'EACCES') return false;
      throw error;
    }
  };
  const canRunPacman = isExecutable(PACMAN_PATH);
  const canRequestAuthorization = isExecutable(PKEXEC_PATH);
  return {
    supported: archLinux && canRunPacman && !runningAsRoot,
    archLinux,
    runningAsRoot,
    canRunPacman,
    canRequestAuthorization,
    message: !archLinux
      ? 'O gerenciamento de pacotes WPS5 está disponível no Arch Linux e no CachyOS.'
      : runningAsRoot
        ? 'Por segurança, execute o WPS5 como usuário normal; as ações administrativas usam Polkit.'
      : !canRunPacman
        ? 'O pacman não foi encontrado em /usr/bin/pacman.'
        : !canRequestAuthorization
          ? 'O pkexec não foi encontrado. Instale e configure o Polkit no ambiente gráfico.'
          : 'As operações administrativas solicitarão autorização do sistema.',
  };
}

function validateSearchQuery(query) {
  if (typeof query !== 'string') throw new Error('Digite um termo para pesquisar pacotes.');
  const normalized = query.trim();
  if (
    !normalized
    || normalized.length > 80
    || normalized.startsWith('-')
    || !/^[a-zA-Z0-9@._+ -]+$/.test(normalized)
  ) {
    throw new Error('O termo de pesquisa contém caracteres inválidos ou é longo demais.');
  }
  return normalized;
}

function validatePackageNames(packageNames, operation) {
  if (!Array.isArray(packageNames) || packageNames.length === 0 || packageNames.length > MAX_PACKAGES_PER_OPERATION) {
    throw new Error(`Selecione entre 1 e ${MAX_PACKAGES_PER_OPERATION} pacotes por operação.`);
  }
  const names = packageNames.map((name) => {
    if (typeof name !== 'string' || name.length > 160) {
      throw new Error('A lista contém um nome de pacote inválido.');
    }
    if (operation === 'install') {
      const qualifiedName = name.match(/^([a-zA-Z0-9-]+)\/([a-zA-Z0-9@._+-]+)$/);
      if (!qualifiedName || !OFFICIAL_REPOSITORIES.has(qualifiedName[1])) {
        throw new Error('Instalação permitida somente de pacotes dos repositórios oficiais do Arch.');
      }
    } else if (!/^[a-zA-Z0-9@._+-]+$/.test(name)) {
      throw new Error('A lista contém um nome de pacote inválido.');
    }
    const packageName = name.split('/').at(-1).toLowerCase();
    if (operation === 'remove' && PROTECTED_PACKAGES.has(packageName)) {
      throw new Error(`O WPS5 bloqueia a remoção do pacote essencial “${packageName}”.`);
    }
    return name;
  });
  if (new Set(names).size !== names.length) throw new Error('A lista contém pacotes duplicados.');
  return names;
}

function buildPacmanArguments(operation, packageNames = []) {
  if (operation === 'upgrade') {
    if (packageNames.length !== 0) throw new Error('Atualização do sistema não recebe nomes de pacotes.');
    return ['--sync', '--refresh', '--sysupgrade', '--noconfirm'];
  }
  if (operation !== 'install' && operation !== 'remove') {
    throw new Error('Operação de pacotes não suportada.');
  }
  const names = validatePackageNames(packageNames, operation);
  if (operation === 'install') {
    return ['--sync', '--refresh', '--sysupgrade', '--needed', '--noconfirm', ...names];
  }
  if (operation === 'remove') {
    return ['--remove', '--noconfirm', ...names];
  }
}

function parsePackageSearch(output) {
  const packages = [];
  let current = null;
  for (const line of String(output || '').split(/\r?\n/)) {
    const match = line.match(/^([^/\s]+)\/([^\s]+)\s+([^\s]+)(?:\s+\[(installed)\])?\s*$/);
    if (match) {
      current = {
        repository: match[1],
        name: match[2],
        version: match[3],
        installed: !!match[4],
        description: '',
      };
      packages.push(current);
    } else if (current && /^\s+/.test(line)) {
      current.description = line.trim();
    } else {
      current = null;
    }
  }
  return packages;
}

function searchOfficialPackages(query, execFileImpl = execFile) {
  const normalized = validateSearchQuery(query);
  return new Promise((resolve, reject) => {
    execFileImpl(
      PACMAN_PATH,
      ['--sync', '--search', '--color', 'never', normalized],
      { encoding: 'utf8', timeout: 30_000, maxBuffer: 2 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error && (error.code !== 1 || String(stderr || '').trim())) {
          reject(new Error(String(stderr || error.message || 'Falha ao pesquisar nos repositórios oficiais.').trim()));
          return;
        }
        resolve(parsePackageSearch(stdout)
          .filter((item) => OFFICIAL_REPOSITORIES.has(item.repository))
          .slice(0, 40));
      },
    );
  });
}

function runPrivilegedOperation(operation, packageNames, onOutput, spawnImpl = spawn) {
  const args = buildPacmanArguments(operation, packageNames);
  const status = getPackageManagerStatus();
  if (!status.supported) throw new Error(status.message);
  if (!status.canRequestAuthorization) throw new Error(status.message);

  return new Promise((resolve, reject) => {
    const child = spawnImpl(PKEXEC_PATH, [PACMAN_PATH, ...args], {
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
    child.once('close', (exitCode, signal) => {
      resolve({ exitCode, signal, output });
    });
  });
}

module.exports = {
  buildPacmanArguments,
  getPackageManagerStatus,
  isArchLinux,
  parsePackageSearch,
  runPrivilegedOperation,
  searchOfficialPackages,
  validatePackageNames,
  validateSearchQuery,
  PACMAN_PATH,
  PKEXEC_PATH,
  PROTECTED_PACKAGES,
  OFFICIAL_REPOSITORIES,
};
