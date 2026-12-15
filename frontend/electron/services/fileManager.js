'use strict';

const fs = require('fs');
const path = require('path');

function isWithinRoot(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

function resolveDirectory(rootPath, directoryPath) {
  const root = fs.realpathSync(rootPath);
  const requested = path.resolve(directoryPath || root);
  const actual = fs.realpathSync(requested);
  if (!isWithinRoot(root, actual) || !fs.statSync(actual).isDirectory()) {
    throw new Error('A pasta solicitada está fora da sua pasta pessoal ou não é válida.');
  }
  return { root, directory: actual };
}

function validateName(name) {
  if (typeof name !== 'string' || !name.trim() || name === '.' || name === '..' || /[\\/\0]/.test(name)) {
    throw new Error('Nome de arquivo ou pasta inválido.');
  }
  return name.trim();
}

function resolveChild(rootPath, directoryPath, name) {
  const safeName = validateName(name);
  const { root, directory } = resolveDirectory(rootPath, directoryPath);
  const target = path.join(directory, safeName);
  if (path.dirname(target) !== directory || !isWithinRoot(root, target)) {
    throw new Error('O item solicitado não é válido.');
  }
  return { root, directory, target };
}

function pathEntryExists(target) {
  try {
    fs.lstatSync(target);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

function listDirectory(rootPath, directoryPath) {
  const { root, directory } = resolveDirectory(rootPath, directoryPath);
  const entries = fs.readdirSync(directory, { withFileTypes: true })
    .filter((entry) => !entry.isSymbolicLink())
    .map((entry) => {
      const fullPath = path.join(directory, entry.name);
      const stats = fs.statSync(fullPath);
      return {
        name: entry.name,
        path: fullPath,
        isDirectory: entry.isDirectory(),
        size: entry.isFile() ? stats.size : 0,
        modifiedAt: stats.mtimeMs,
      };
    })
    .sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name));

  return { path: directory, root, entries };
}

function getParentDirectory(rootPath, directoryPath) {
  const { root, directory } = resolveDirectory(rootPath, directoryPath);
  return directory === root ? root : path.dirname(directory);
}

function openItemPath(rootPath, directoryPath, name) {
  const { target } = resolveChild(rootPath, directoryPath, name);
  const stats = fs.lstatSync(target);
  if (stats.isSymbolicLink() || (!stats.isFile() && !stats.isDirectory())) {
    throw new Error('Este tipo de item não pode ser aberto pelo gerenciador.');
  }
  return target;
}

function createFolder(rootPath, directoryPath, name) {
  const { target } = resolveChild(rootPath, directoryPath, name);
  fs.mkdirSync(target);
  return target;
}

function renameItem(rootPath, directoryPath, name, newName) {
  const source = resolveChild(rootPath, directoryPath, name);
  const destination = resolveChild(rootPath, directoryPath, newName);
  const stats = fs.lstatSync(source.target);
  if (stats.isSymbolicLink() || (!stats.isFile() && !stats.isDirectory())) {
    throw new Error('Este tipo de item não pode ser renomeado pelo gerenciador.');
  }
  if (pathEntryExists(destination.target)) {
    throw new Error('Já existe um arquivo ou pasta com esse nome.');
  }
  fs.renameSync(source.target, destination.target);
  return destination.target;
}

function trashItem(rootPath, directoryPath, name) {
  const { root, directory, target } = resolveChild(rootPath, directoryPath, name);
  if (target === root || target === directory) {
    throw new Error('Não é possível enviar esta pasta para a lixeira.');
  }
  const stats = fs.lstatSync(target);
  if (stats.isSymbolicLink() || (!stats.isFile() && !stats.isDirectory())) {
    throw new Error('Este tipo de item não pode ser removido pelo gerenciador.');
  }
  return target;
}

module.exports = {
  createFolder,
  getParentDirectory,
  listDirectory,
  openItemPath,
  renameItem,
  resolveDirectory,
  trashItem,
};
