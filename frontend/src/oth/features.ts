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
/**
 * THE OPENING FILM (2026-12-10, the user: "CrazyGames needs a player to start the game as soon as it loads, so showing
 * the video is bad — comment it, don't load it too"): off, its code kept (Intro.ts, IntroScore.ts — docs/PLAN_intro.md).
 * Off: a new game starts at once in play's first view (the knoll), Hank's helper after; the film's code is never
 * downloaded (Intro and its score are imported only when it plays — main.ts beginFilm, Audio.score). Back on: true
 * here. `?intro=1` plays it for a test — and the benchmark (Bench.ts), which measures through it.
 */
// (the benchmark's own switch read too: src/main.ts adds its intro=1 to the address after this is read)
export const FILM_ON = false || (typeof location !== 'undefined' && (new URLSearchParams(location.search).get('intro') === '1' || new URLSearchParams(location.search).has('benchmark')))

export const MOTO_ON = false || (typeof location !== 'undefined' && new URLSearchParams(location.search).get('moto') === '1')
