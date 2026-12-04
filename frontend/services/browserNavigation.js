const SEARCH_URL = 'https://duckduckgo.com/?q=';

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

module.exports = { resolveBrowserAddress };
