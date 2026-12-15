'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const test = require('node:test');
const {
  VENTOY_SHA256,
  VENTOY_URL,
  createUsb,
  downloadVentoyArchive,
  isSupportedHost,
  listUsbDevices,
  parseUsbDevices,
  sha256File,
} = require('./usbCreator');

test('USB inventory only enables unmounted removable USB disks', () => {
  const devices = parseUsbDevices(JSON.stringify({
    blockdevices: [
      {
        name: 'sda', path: '/dev/sda', type: 'disk', size: '64000000000',
        model: 'USB Drive', tran: 'usb', rm: '0', ro: '0',
        children: [{ name: 'sda1', path: '/dev/sda1', type: 'part', mountpoints: [null] }],
      },
      {
        name: 'sdb', path: '/dev/sdb', type: 'disk', size: '32000000000',
        model: 'Mounted USB', tran: 'usb', rm: '0', ro: '0',
        children: [{ name: 'sdb1', path: '/dev/sdb1', type: 'part', mountpoints: ['/media/user/USB'] }],
      },
      {
        name: 'sdc', path: '/dev/sdc', type: 'disk', size: '16000000000',
        model: 'Boot USB', tran: 'usb', rm: '1', ro: '0',
        children: [{ name: 'sdc1', path: '/dev/sdc1', type: 'part', mountpoints: ['/run/archiso/bootmnt'] }],
      },
      {
        name: 'nvme0n1', path: '/dev/nvme0n1', type: 'disk', size: '512000000000',
        model: 'Internal disk', tran: 'nvme', rm: '0', ro: '0',
      },
    ],
  }));

  assert.equal(devices.length, 3);
  assert.deepEqual(devices.map((device) => device.available), [true, false, false]);
  assert.equal(devices[2].inUse, true);
});

test('USB host support accepts Debian and Arch IDs', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zps5-os-release-'));
  try {
    const osReleasePath = path.join(directory, 'os-release');
    fs.writeFileSync(osReleasePath, 'ID=debian\n');
    assert.equal(isSupportedHost({ osReleasePath }), true);
    fs.writeFileSync(osReleasePath, 'ID=arch\n');
    assert.equal(isSupportedHost({ osReleasePath }), true);
    fs.writeFileSync(osReleasePath, 'ID=fedora\n');
    assert.equal(isSupportedHost({ osReleasePath }), false);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('USB inventory runs lsblk with a fixed argument list', async () => {
  const expected = '{"blockdevices":[]}';
  let command;
  const devices = await listUsbDevices({
    supportedHost: true,
    execFileImpl: (file, args, _options, callback) => {
      command = { file, args };
      callback(null, expected, '');
    },
  });
  assert.deepEqual(devices, []);
  assert.equal(command.file, '/usr/bin/lsblk');
  assert.deepEqual(command.args.slice(0, 4), ['--json', '--bytes', '--tree', '--output']);
});

test('Ventoy download is pinned and rejects a hash mismatch', async () => {
  assert.match(VENTOY_URL, /ventoy-1\.1\.19-linux\.tar\.gz$/);
  assert.equal(VENTOY_SHA256.length, 64);
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zps5-ventoy-download-'));
  try {
    await assert.rejects(
      downloadVentoyArchive(directory, {
        fetchImpl: async () => ({ ok: true, arrayBuffer: async () => Buffer.from('not ventoy') }),
      }),
      /SHA-256/,
    );
    assert.deepEqual(fs.readdirSync(directory), []);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('USB writer passes only the validated selected device to the fixed helper', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zps5-usb-writer-'));
  try {
    const isoPath = path.join(directory, 'ZPS5.iso');
    const archivePath = path.join(directory, 'ventoy.tar.gz');
    const helperPath = path.join(directory, 'zps5-usb-helper');
    const pkexecPath = path.join(directory, 'pkexec');
    fs.writeFileSync(isoPath, 'ISO');
    fs.writeFileSync(archivePath, 'archive');
    fs.writeFileSync(helperPath, 'helper');
    fs.writeFileSync(pkexecPath, 'pkexec');
    let invocation;
    const output = [];
    const result = await createUsb({
      device: '/dev/sdb',
      isoPath,
      archivePath,
      helperPath,
      pkexecPath,
      runningAsRoot: false,
      onOutput: (chunk) => output.push(chunk),
      spawnImpl: (command, args) => {
        invocation = { command, args };
        const child = new EventEmitter();
        child.stdout = new EventEmitter();
        child.stderr = new EventEmitter();
        process.nextTick(() => {
          child.stdout.emit('data', 'ISO copiada\n');
          child.emit('close', 0, null);
        });
        return child;
      },
    });

    assert.equal(result.success, true);
    assert.deepEqual(output, ['ISO copiada\n']);
    assert.equal(invocation.command, pkexecPath);
    assert.deepEqual(invocation.args, [helperPath, 'write-ventoy-usb', '/dev/sdb', archivePath, isoPath]);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('USB writer rejects partition paths and root execution before spawning', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zps5-usb-invalid-'));
  try {
    const isoPath = path.join(directory, 'ZPS5.iso');
    fs.writeFileSync(isoPath, 'ISO');
    const common = {
      archivePath: path.join(directory, 'ventoy.tar.gz'),
      isoPath,
      helperPath: path.join(directory, 'helper'),
      pkexecPath: path.join(directory, 'pkexec'),
      spawnImpl: () => assert.fail('must not launch a privileged process'),
    };
    assert.throws(() => createUsb({ ...common, device: '/dev/sdb1', runningAsRoot: false }), /inválido/);
    assert.throws(() => createUsb({ ...common, device: '/dev/sdb', runningAsRoot: true }), /usuário normal/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('SHA-256 helper returns the exact digest for a file', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zps5-sha256-'));
  try {
    const filePath = path.join(directory, 'file');
    fs.writeFileSync(filePath, 'fixture');
    const expected = crypto.createHash('sha256').update('fixture').digest('hex');
    assert.equal(await sha256File(filePath), expected);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
