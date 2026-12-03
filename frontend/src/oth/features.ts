/**
 * WHAT'S IN THE GAME (2026-11-29, the user: "no trailers in the game, and no guns or fights — comment those"): switched
 * off whole, their code kept. Off: no weapon is found, given or loaded from an old save; no pick-ups in the ruins; the
 * wheel has no weapons ring; the companion is never an enemy (SETTINGS › PLAY offers Off / Companion); the touch pads
 * for firing never show. (The TRAILER was already taken off every car, 2026-11-28 — main.ts.) The server's weapons
 * (backend/src/weapons.rs) stay: nothing sends them a shot.
 */
export const WEAPONS_ON = false

/**
 * THE MOTORBIKE (2026-12-04, the user: "temporarily disable motorbikes from the game — the garage, vehicle selection,
 * purchasing and spawning; don't delete the models, physics or code; a feature flag so they can come back"): off, its
 * code, model and physics kept (MotoSim.ts, Bike.ts, moto.glb). Off: not offered in the garage or the menus, never
 * taken out (a key, the wheel, a harness's ?ride=moto), its model never downloaded — ours or another player's avatar's
 * — and an old save that chose it starts in its car. Back on: true here (or ?moto=1 for a test).
 */
export const MOTO_ON = false || (typeof location !== 'undefined' && new URLSearchParams(location.search).get('moto') === '1')
