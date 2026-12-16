'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  buildPacmanArguments,
  isArchLinux,
  parsePackageSearch,
  searchOfficialPackages,
  validatePackageNames,
  validateSearchQuery,
} = require('./archPackageManager');

test('enables privileged package control on Arch Linux and CachyOS', (t) => {
  const releasePath = path.join(os.tmpdir(), `wps5-test-os-release-${process.pid}`);
  t.after(() => fs.rmSync(releasePath, { force: true }));
  fs.writeFileSync(releasePath, 'ID=arch\n');
  assert.equal(isArchLinux({ platform: 'linux', osReleasePath: releasePath }), true);
  fs.writeFileSync(releasePath, 'ID=cachyos\nID_LIKE=arch\n');
  assert.equal(isArchLinux({ platform: 'linux', osReleasePath: releasePath }), true);
  assert.equal(isArchLinux({ platform: 'win32', osReleasePath: releasePath }), false);
  fs.writeFileSync(releasePath, 'ID=manjaro\nID_LIKE=arch\n');
  assert.equal(isArchLinux({ platform: 'linux', osReleasePath: releasePath }), false);
});

test('builds only fixed package manager commands and validates package names', () => {
  assert.deepEqual(buildPacmanArguments('upgrade'), [
    '--sync', '--refresh', '--sysupgrade', '--noconfirm',
  ]);
  assert.deepEqual(buildPacmanArguments('install', ['extra/firefox']), [
    '--sync', '--refresh', '--sysupgrade', '--needed', '--noconfirm', 'extra/firefox',
  ]);
  assert.deepEqual(buildPacmanArguments('remove', ['firefox']), [
    '--remove', '--noconfirm', 'firefox',
  ]);
  assert.throws(() => buildPacmanArguments('remove', ['pacman']), /bloqueia a remoção/);
  assert.throws(() => buildPacmanArguments('remove', ['linux']), /bloqueia a remoção/);
  assert.throws(() => validatePackageNames(['extra/firefox;rm'], 'install'), /oficiais/);
  assert.throws(() => buildPacmanArguments('arbitrary', []), /não suportada/);
});

test('rejects unsafe package searches and parses official repository results', () => {
  assert.equal(validateSearchQuery('browser tools'), 'browser tools');
  assert.throws(() => validateSearchQuery('--noconfirm'), /caracteres inválidos/);
  assert.throws(() => validateSearchQuery('x'.repeat(81)), /longo demais/);
  assert.deepEqual(parsePackageSearch([
    'extra/firefox 145.0-1 [installed]',
    '    Standalone web browser from Mozilla',
    'extra/firefox-i18n-en-us 145.0-1',
    '    English (US) language pack for Firefox',
  ].join('\n')), [
    {
      repository: 'extra',
      name: 'firefox',
      version: '145.0-1',
      installed: true,
      description: 'Standalone web browser from Mozilla',
    },
    {
      repository: 'extra',
      name: 'firefox-i18n-en-us',
      version: '145.0-1',
      installed: false,
      description: 'English (US) language pack for Firefox',
    },
  ]);
});

test('searches with argument-safe input and excludes non-official repositories', async () => {
  const packages = await searchOfficialPackages('firefox', (command, args, options, callback) => {
    assert.equal(command, '/usr/bin/pacman');
    assert.deepEqual(args, ['--sync', '--search', '--color', 'never', 'firefox']);
    assert.equal(options.timeout, 30_000);
    callback(null, [
      'extra/firefox 145.0-1',
      '    Browser',
      'community/untrusted-app 1.0-1',
      '    Not an Arch official repository',
    ].join('\n'), '');
  });
  assert.deepEqual(packages.map((item) => item.name), ['firefox']);
});
