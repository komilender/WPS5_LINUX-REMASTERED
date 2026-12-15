const SEARCH_URL = 'https://duckduckgo.com/?q=';
const BROWSER_FAVORITES_KEY = 'wps5_browser_favorites';
const BROWSER_FAVORITES_EVENT = 'wps5-browser-favorites-change';
const BROWSER_PENDING_URL_KEY = 'wps5_browser_pending_url';
const GAME_BROWSER_SITES_KEY = 'wps5_browser_game_sites';
const MAX_BROWSER_FAVORITES = 30;
const MAX_GAME_BROWSER_SITES = 5;
const GAME_BROWSER_SITES = Object.freeze([
  { id: 'crazygames', name: 'CrazyGames', url: 'https://www.crazygames.com/' },
  { id: 'poki', name: 'Poki', url: 'https://poki.com/' },
  { id: 'itchio', name: 'itch.io', url: 'https://itch.io/games/free' },
  { id: 'miniplay', name: 'Miniplay', url: 'https://www.miniplay.com/' },
  { id: 'y8', name: 'Y8 Games', url: 'https://www.y8.com/' },
]);

function isWebUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function isAddressLike(value) {
  if (/^localhost(?::\d+)?(?:\/|$)/i.test(value)) return true;
  if (/^(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?(?:\/|$)/.test(value)) return true;
  return value.includes('.') && !value.includes('@');
}

function resolveBrowserAddress(input) {
  const value = input.trim();
  if (!value) throw new Error('Enter a website address or search term.');

  const hasWebScheme = /^https?:\/\//i.test(value);
  const hasProtocol = /^[a-z][a-z\d+.-]*:(?!\d+(?:\/|$))/i.test(value);
  if (hasWebScheme && isWebUrl(value)) return new URL(value).toString();

  if (!hasProtocol && !/\s/.test(value) && isAddressLike(value)) {
    const candidate = `https://${value}`;
    if (isWebUrl(candidate)) return new URL(candidate).toString();
  }

  return `${SEARCH_URL}${encodeURIComponent(value)}`;
}

function parseBrowserFavorites(value) {
  let favorites;
  try {
    favorites = typeof value === 'string' ? JSON.parse(value) : value;
  } catch {
    return [];
  }
  if (!Array.isArray(favorites)) return [];

  const seen = new Set();
  return favorites
    .filter((favorite) => {
      if (!favorite || typeof favorite.url !== 'string' || typeof favorite.title !== 'string') return false;
      if (!isWebUrl(favorite.url) || !favorite.title.trim()) return false;
      const url = new URL(favorite.url).toString();
      if (seen.has(url)) return false;
      seen.add(url);
      return true;
    })
    .slice(0, MAX_BROWSER_FAVORITES)
    .map((favorite) => ({
      title: favorite.title.trim().slice(0, 100),
      url: new URL(favorite.url).toString(),
    }));
}

function parseGameBrowserSiteIds(value) {
  let siteIds;
  try {
    siteIds = typeof value === 'string' ? JSON.parse(value) : value;
  } catch {
    return [];
  }
  if (!Array.isArray(siteIds)) return [];
  const allowedIds = new Set(GAME_BROWSER_SITES.map((site) => site.id));
  return [...new Set(siteIds.filter((siteId) => allowedIds.has(siteId)))].slice(0, MAX_GAME_BROWSER_SITES);
}

function isGameBrowserUrlAllowed(target, site) {
  if (typeof target !== 'string' || !site || typeof site.url !== 'string') return false;
  try {
    const targetUrl = new URL(target);
    const siteUrl = new URL(site.url);
    if (targetUrl.protocol !== 'https:' && targetUrl.protocol !== 'http:') return false;
    return targetUrl.hostname === siteUrl.hostname || targetUrl.hostname.endsWith(`.${siteUrl.hostname}`);
  } catch {
    return false;
  }
}

module.exports = {
  BROWSER_FAVORITES_KEY,
  BROWSER_FAVORITES_EVENT,
  BROWSER_PENDING_URL_KEY,
  GAME_BROWSER_SITES,
  GAME_BROWSER_SITES_KEY,
  MAX_BROWSER_FAVORITES,
  MAX_GAME_BROWSER_SITES,
  isGameBrowserUrlAllowed,
  parseBrowserFavorites,
  parseGameBrowserSiteIds,
  resolveBrowserAddress,
};
