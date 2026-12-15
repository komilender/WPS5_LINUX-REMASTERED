'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { getInstalledEmulatorPath, installEmulator } = require('./emulatorInstaller');

const appImage = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x01, 0x02, 0x03]);
const digest = crypto.createHash('sha256').update(appImage).digest('hex');
const release = {
  tag_name: 'v1.2.3',
  assets: [{
    name: 'PPSSPP-v1.2.3-anylinux-x86_64.AppImage',
    digest: `sha256:${digest}`,
    browser_download_url: 'https://github.com/hrydgard/ppsspp/releases/download/v1.2.3/ppsspp.AppImage',
  }],
};

function createFetchMock({ releaseResponse = release, binaryResponse = appImage } = {}) {
  return async (url) => {
    if (String(url).includes('/releases/latest')) {
      return new Response(JSON.stringify(releaseResponse), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(binaryResponse, {
      status: 200,
      headers: { 'Content-Type': 'application/vnd.appimage' },
    });
  };
}

test('downloads and configures the official PPSSPP AppImage in the game folders', async () => {
  const homePath = fs.mkdtempSync(path.join(os.tmpdir(), 'wps5-emulator-install-'));
  try {
    const result = await installEmulator('psp', homePath, createFetchMock());
    assert.equal(result.version, 'v1.2.3');
    assert.equal(result.romPath, path.join(homePath, 'Games', 'WPS5', 'Emuladores', 'Sony', 'PlayStation Portable'));
    assert.equal(fs.readFileSync(result.executablePath).equals(appImage), true);
    assert.equal(fs.statSync(result.executablePath).mode & 0o777, 0o700);
  } finally {
    fs.rmSync(homePath, { recursive: true, force: true });
  }
});

test('rejects a failed integrity check without replacing an installed emulator', async () => {
  const homePath = fs.mkdtempSync(path.join(os.tmpdir(), 'wps5-emulator-integrity-'));
  try {
    const targetPath = path.join(homePath, 'Games', 'WPS5', 'Emuladores', '.wps5-apps', 'PPSSPP.AppImage');
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, 'existing');

    await assert.rejects(
      installEmulator('psp', homePath, createFetchMock({
        releaseResponse: {
          ...release,
          assets: [{ ...release.assets[0], digest: `sha256:${'0'.repeat(64)}` }],
        },
      })),
      /SHA-256/,
    );
    assert.equal(fs.readFileSync(targetPath, 'utf8'), 'existing');
    assert.deepEqual(fs.readdirSync(path.dirname(targetPath)), ['PPSSPP.AppImage']);
  } finally {
    fs.rmSync(homePath, { recursive: true, force: true });
  }
});

test('rejects HTML responses and unknown emulator IDs', async () => {
  const homePath = fs.mkdtempSync(path.join(os.tmpdir(), 'wps5-emulator-invalid-'));
  try {
    const html = Buffer.from('<html>blocked</html>');
    await assert.rejects(
      installEmulator('psp', homePath, createFetchMock({
        binaryResponse: html,
        releaseResponse: {
          ...release,
          assets: [{ ...release.assets[0], digest: `sha256:${crypto.createHash('sha256').update(html).digest('hex')}` }],
        },
      })),
      /ELF válido/,
    );
    await assert.rejects(installEmulator('retroarch', homePath, createFetchMock()), /não suportado/);
  } finally {
    fs.rmSync(homePath, { recursive: true, force: true });
  }
});

test('resolves only the configured install path for supported emulators', () => {
  const homePath = path.join(os.tmpdir(), 'wps5-emulator-home');
  assert.equal(
    getInstalledEmulatorPath('ps3', homePath),
    path.join(homePath, 'Games', 'WPS5', 'Emuladores', '.wps5-apps', 'RPCS3.AppImage'),
  );
  assert.throws(() => getInstalledEmulatorPath('../custom', homePath), /não suportado/);
});
