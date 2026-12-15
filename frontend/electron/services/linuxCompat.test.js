'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  expandDesktopExec,
  findProcessesInGroup,
  findProcessesUnderDirectory,
  parseDesktopEntry,
  resolveExecutable,
} = require('./linuxCompat');

test('parses only visible application desktop entries', () => {
  const entry = parseDesktopEntry([
    '[Desktop Entry]',
    'Type=Application',
    'Name=My Game',
    'Exec="/opt/my game/game" --fullscreen %U',
    '',
    '[Desktop Action Play]',
    'Name=Ignored action',
  ].join('\n'));

  assert.equal(entry.Name, 'My Game');
  assert.equal(entry.Exec, '"/opt/my game/game" --fullscreen %U');
  assert.equal(parseDesktopEntry('[Desktop Entry]\nHidden=true\nExec=game'), null);
  assert.equal(parseDesktopEntry('[Desktop Entry]\nNoDisplay=true\nExec=game'), null);
});

test('expands desktop Exec arguments without invoking a shell', () => {
  const entry = { Name: 'My Game', Icon: 'my-game', _desktopFile: '/apps/game.desktop' };
  assert.deepEqual(
    expandDesktopExec('"/opt/my game/game" --name=%c %i %U %%', entry),
    ['/opt/my game/game', '--name=My Game', '--icon', 'my-game', '%'],
  );
  assert.equal(expandDesktopExec('"unterminated', entry), null);
});

test('resolves executable names through an explicit PATH', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wps5-linux-compat-'));
  try {
    const executable = path.join(directory, 'game');
    fs.writeFileSync(executable, '#!/bin/sh\n');
    fs.chmodSync(executable, 0o755);
    assert.equal(resolveExecutable('game', directory), executable);
    assert.equal(resolveExecutable('missing-game', directory), null);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('matches running processes only under the requested path boundary', () => {
  const procPath = fs.mkdtempSync(path.join(os.tmpdir(), 'wps5-proc-'));
  try {
    for (const [pid, executable, workingDirectory, commandLine] of [
      ['101', '/games/test/bin/game', '/home/user', '/games/test/bin/game\0'],
      ['102', '/games/test-extra/bin/game', '/home/user', '/games/test-extra/bin/game\0'],
      ['103', '/usr/bin/wine', '/home/user', 'wine\0/games/test/game.exe\0'],
    ]) {
      const processDir = path.join(procPath, pid);
      fs.mkdirSync(processDir);
      fs.symlinkSync(executable, path.join(processDir, 'exe'));
      fs.symlinkSync(workingDirectory, path.join(processDir, 'cwd'));
      fs.writeFileSync(path.join(processDir, 'cmdline'), commandLine);
    }

    assert.deepEqual(findProcessesUnderDirectory('/games/test', procPath), [101, 103]);
  } finally {
    fs.rmSync(procPath, { recursive: true, force: true });
  }
});

test('finds live descendants in the launched process group', () => {
  const procPath = fs.mkdtempSync(path.join(os.tmpdir(), 'wps5-proc-group-'));
  try {
    for (const [pid, state, group] of [
      ['201', 'S', 200],
      ['202', 'Z', 200],
      ['203', 'S', 300],
    ]) {
      const processDir = path.join(procPath, pid);
      fs.mkdirSync(processDir);
      fs.writeFileSync(path.join(processDir, 'stat'), `${pid} (game process) ${state} 1 ${group} ${group} 0\n`);
    }

    assert.deepEqual(findProcessesInGroup(200, procPath), [201]);
  } finally {
    fs.rmSync(procPath, { recursive: true, force: true });
  }
});
