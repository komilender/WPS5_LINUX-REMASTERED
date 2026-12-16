const test = require('node:test');
const assert = require('node:assert/strict');
const { selectConsoleStartupProfile } = require('./consoleProfile');

test('restores the last WPS5 profile in console mode', () => {
  const users = [{ id: 'guest' }, { id: 'main' }];

  assert.equal(selectConsoleStartupProfile(users, 'main'), users[1]);
});

test('uses the first profile when this is the first console launch', () => {
  const users = [{ id: 'first' }, { id: 'second' }];

  assert.equal(selectConsoleStartupProfile(users, null), users[0]);
});

test('falls back to the first profile when the saved profile was removed', () => {
  const users = [{ id: 'remaining' }];

  assert.equal(selectConsoleStartupProfile(users, 'deleted'), users[0]);
  assert.equal(selectConsoleStartupProfile([], null), null);
});
