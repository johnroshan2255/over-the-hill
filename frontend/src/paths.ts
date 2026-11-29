/**
 * A PUBLIC FILE's address, RELATIVE to the page (2026-11-29 — CrazyGames: "use only relative paths … absolute paths will
 * fail to load"): the game is served from a folder there, not a site's root. Resolved against the page itself, so a
 * worker (which resolves against its own script) is handed the full address.
 */
export const asset = (p: string): string => new URL(p.replace(/^\/+/, ''), document.baseURI).href
