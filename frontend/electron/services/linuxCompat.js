'use strict';

const fs = require('fs');
const path = require('path');

function unescapeDesktopValue(value) {
  return value.replace(/\\([snrt\\])/g, (_match, escaped) => ({
    s: ' ',
    n: '\n',
    r: '\r',
    t: '\t',
    '\\': '\\',
  })[escaped]);
}

function parseDesktopEntry(contents) {
  let inDesktopEntry = false;
  const values = {};

  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      inDesktopEntry = trimmed === '[Desktop Entry]';
      continue;
    }
    if (!inDesktopEntry || !trimmed || trimmed.startsWith('#')) continue;

    const separator = trimmed.indexOf('=');
    if (separator <= 0) continue;
    const key = trimmed.slice(0, separator);
    if (key.includes('[')) continue;
    values[key] = unescapeDesktopValue(trimmed.slice(separator + 1));
  }

  if (values.Type && values.Type !== 'Application') return null;
  if (values.Hidden === 'true' || values.NoDisplay === 'true' || !values.Exec) return null;
  return values;
}

function tokenizeDesktopExec(execLine) {
  const args = [];
  let current = '';
  let quoted = false;
  let escaped = false;

  for (const character of execLine) {
    if (escaped) {
      current += character;
      escaped = false;
    } else if (character === '\\') {
      escaped = true;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (/\s/.test(character) && !quoted) {
      if (current) {
        args.push(current);
        current = '';
      }
    } else {
      current += character;
    }
  }

  if (escaped || quoted) return null;
  if (current) args.push(current);
  return args;
}

function expandDesktopExec(execLine, entry) {
  const parsed = tokenizeDesktopExec(execLine);
  if (!parsed || parsed.length === 0) return null;

  const args = [];
  for (const argument of parsed) {
    if (argument === '%i') {
      if (entry.Icon) args.push('--icon', entry.Icon);
      continue;
    }
    if (/^%[fFuUdDnNickvm]$/.test(argument)) continue;

    const expanded = argument.replace(/%%|%[fFuUdDnNickvm]/g, (fieldCode) => {
      if (fieldCode === '%%') return '%';
      if (fieldCode === '%c') return entry.Name || '';
      if (fieldCode === '%k') return entry._desktopFile || '';
      return '';
    });
    if (expanded) args.push(expanded);
  }

  return args.length > 0 ? args : null;
}

function resolveExecutable(executable, pathValue = process.env.PATH || '') {
  if (!executable) return null;
  const candidates = path.isAbsolute(executable) || executable.includes(path.sep)
    ? [executable]
    : pathValue.split(path.delimiter).filter(Boolean).map((directory) => path.join(directory, executable));

  for (const candidate of candidates) {
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      if (fs.statSync(candidate).isFile()) return path.resolve(candidate);
    } catch {
      // Continue through PATH entries; a missing or inaccessible executable is not a match.
    }
  }
  return null;
}

function findProcessesUnderDirectory(directory, procPath = '/proc') {
  if (!directory) return [];
  const normalizedDirectory = path.resolve(directory);
  if (normalizedDirectory === path.parse(normalizedDirectory).root) return [];
  const boundaryPath = `${normalizedDirectory}${path.sep}`;
  const matchingPids = [];

  let entries;
  try {
    entries = fs.readdirSync(procPath, { withFileTypes: true });
  } catch (error) {
    console.warn('[LinuxProcesses] No se pudo leer /proc:', error.message);
    return matchingPids;
  }

  for (const entry of entries) {
    if (!entry.isDirectory() || !/^\d+$/.test(entry.name) || Number(entry.name) === process.pid) continue;
    const processDir = path.join(procPath, entry.name);
    try {
      const executable = fs.readlinkSync(path.join(processDir, 'exe'));
      const workingDirectory = fs.readlinkSync(path.join(processDir, 'cwd'));
      const commandLine = fs.readFileSync(path.join(processDir, 'cmdline'), 'utf8').replace(/\0/g, ' ');
      if (
        executable.startsWith(boundaryPath) ||
        workingDirectory.startsWith(boundaryPath) ||
        commandLine.includes(boundaryPath)
      ) {
        matchingPids.push(Number(entry.name));
      }
    } catch {
      // Processes can exit or become inaccessible while /proc is being scanned.
    }
  }

  return matchingPids;
}

function findProcessesInGroup(groupId, procPath = '/proc') {
  if (!Number.isInteger(groupId) || groupId <= 1) return [];
  let entries;
  try {
    entries = fs.readdirSync(procPath, { withFileTypes: true });
  } catch (error) {
    console.warn('[LinuxProcesses] No se pudo leer /proc:', error.message);
    return [];
  }

  const matchingPids = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^\d+$/.test(entry.name) || Number(entry.name) === process.pid) continue;
    try {
      const stat = fs.readFileSync(path.join(procPath, entry.name, 'stat'), 'utf8');
      const commandEnd = stat.lastIndexOf(')');
      if (commandEnd < 0) continue;
      const fields = stat.slice(commandEnd + 1).trim().split(/\s+/);
      const state = fields[0];
      const processGroup = Number(fields[2]);
      if (state !== 'Z' && processGroup === groupId) matchingPids.push(Number(entry.name));
    } catch {
      // Processes can exit or become inaccessible while /proc is being scanned.
    }
  }
  return matchingPids;
}

module.exports = {
  expandDesktopExec,
  findProcessesInGroup,
  findProcessesUnderDirectory,
  parseDesktopEntry,
  resolveExecutable,
};
