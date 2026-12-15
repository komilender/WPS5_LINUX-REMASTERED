const test = require('node:test');
const assert = require('node:assert/strict');
const {
  GAME_BROWSER_SITES,
  isGameBrowserUrlAllowed,
  parseBrowserFavorites,
  parseGameBrowserSiteIds,
  resolveBrowserAddress,
} = require('./browserNavigation');

test('resolves web addresses and local development hosts', () => {
  assert.equal(resolveBrowserAddress('example.com'), 'https://example.com/');
  assert.equal(resolveBrowserAddress('http://example.com/path'), 'http://example.com/path');
  assert.equal(resolveBrowserAddress('example.com:8443/path'), 'https://example.com:8443/path');
  assert.equal(resolveBrowserAddress('localhost:3000'), 'https://localhost:3000/');
  assert.equal(resolveBrowserAddress('127.0.0.1:8080'), 'https://127.0.0.1:8080/');
});

test('searches ordinary text and unsupported protocols instead of navigating them', () => {
  assert.equal(
    resolveBrowserAddress('hello world'),
    'https://duckduckgo.com/?q=hello%20world',
  );
  assert.equal(
    resolveBrowserAddress('file:///etc/passwd'),
    'https://duckduckgo.com/?q=file%3A%2F%2F%2Fetc%2Fpasswd',
  );
  assert.equal(
    resolveBrowserAddress('mailto:user@example.com'),
    'https://duckduckgo.com/?q=mailto%3Auser%40example.com',
  );
  assert.equal(
    resolveBrowserAddress('javascript:alert(1)'),
    'https://duckduckgo.com/?q=javascript%3Aalert(1)',
  );
});

test('rejects an empty address', () => {
  assert.throws(() => resolveBrowserAddress('  '), /website address or search term/i);
});

test('parses browser favorites as safe, unique web URLs with a fixed maximum', () => {
  const favorites = parseBrowserFavorites(JSON.stringify([
    { title: 'YouTube', url: 'https://www.youtube.com/' },
    { title: 'Duplicate', url: 'https://www.youtube.com/' },
    { title: 'Unsafe', url: 'file:///etc/passwd' },
    ...Array.from({ length: 35 }, (_, index) => ({
      title: `Site ${index}`,
      url: `https://site-${index}.example/`,
    })),
  ]));
  assert.equal(favorites.length, 30);
  assert.deepEqual(favorites[0], { title: 'YouTube', url: 'https://www.youtube.com/' });
  assert.deepEqual(parseBrowserFavorites('{invalid'), []);
});

test('limits game-browser choices to known sites and blocks external top-level navigation', () => {
  const selectedIds = parseGameBrowserSiteIds([
    'poki',
    'unknown',
    'crazygames',
    'poki',
    'itchio',
    'miniplay',
    'y8',
  ]);
  assert.deepEqual(selectedIds, ['poki', 'crazygames', 'itchio', 'miniplay', 'y8']);
  const crazyGames = GAME_BROWSER_SITES.find((site) => site.id === 'crazygames');
  assert.equal(isGameBrowserUrlAllowed('https://www.crazygames.com/game', crazyGames), true);
  assert.equal(isGameBrowserUrlAllowed('https://crazygames.com.evil.example/', crazyGames), false);
  assert.equal(isGameBrowserUrlAllowed('javascript:alert(1)', crazyGames), false);
});
