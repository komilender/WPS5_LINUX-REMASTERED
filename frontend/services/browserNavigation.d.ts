export function resolveBrowserAddress(input: string): string;

export type BrowserFavorite = Readonly<{ title: string; url: string }>;
export type GameBrowserSite = Readonly<{
  id: 'crazygames' | 'poki' | 'itchio' | 'miniplay' | 'y8';
  name: string;
  url: string;
}>;
export type GameBrowserSiteId = GameBrowserSite['id'];

export const BROWSER_FAVORITES_KEY: string;
export const BROWSER_FAVORITES_EVENT: string;
export const BROWSER_PENDING_URL_KEY: string;
export const GAME_BROWSER_SITES_KEY: string;
export const MAX_BROWSER_FAVORITES: number;
export const MAX_GAME_BROWSER_SITES: number;
export const GAME_BROWSER_SITES: readonly GameBrowserSite[];

export function parseBrowserFavorites(value: unknown): BrowserFavorite[];
export function parseGameBrowserSiteIds(value: unknown): GameBrowserSiteId[];
export function isGameBrowserUrlAllowed(
  target: string,
  site: GameBrowserSite | undefined,
): boolean;
