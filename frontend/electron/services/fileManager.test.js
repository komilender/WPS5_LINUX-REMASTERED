'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  createFolder,
  getParentDirectory,
  listDirectory,
  openItemPath,
  renameItem,
  trashItem,
} = require('./fileManager');

test('lists and navigates user files while keeping symlinks out of the listing', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wps5-files-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'Games'));
  fs.writeFileSync(path.join(root, 'notes.txt'), 'hello');
  fs.symlinkSync(os.tmpdir(), path.join(root, 'outside-link'));

  const result = listDirectory(root, root);
  assert.deepEqual(result.entries.map((entry) => entry.name), ['Games', 'notes.txt']);
  assert.equal(getParentDirectory(root, path.join(root, 'Games')), root);
});

test('creates and renames files only inside the selected directory', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wps5-files-write-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const folder = createFolder(root, root, 'New Folder');
  fs.writeFileSync(path.join(folder, 'old.txt'), 'data');
  const renamed = renameItem(root, folder, 'old.txt', 'new.txt');

  assert.equal(renamed, path.join(folder, 'new.txt'));
  assert.equal(openItemPath(root, folder, 'new.txt'), renamed);
  assert.throws(() => createFolder(root, root, '../outside'), /inválido/);
  assert.throws(() => listDirectory(root, os.tmpdir()), /fora da sua pasta pessoal/);
  assert.throws(() => renameItem(root, folder, 'new.txt', 'existing/escape'), /inválido/);
  assert.equal(trashItem(root, folder, 'new.txt'), renamed);
});
