/**
 * THE QUICK PHRASES (2026-11-30 — docs/NEXT_coop.md §3; the user's open choice, taken as the hand-off's "safest for
 * CrazyGames' young players"): all that's said between strangers. A phrase goes over the wire as its NUMBER (`say` /
 * `said` — the server knows how many there are: backend proto.rs PHRASES), so nothing typed ever reaches another
 * player in a public session, and each screen can show it in its own words. Keep the order: a number is a meaning.
 */
export const PHRASES = [
  'Hello!',
  'Follow me',
  'Wait for me',
  'I’m stuck — tow me?',
  'On my way',
  'Nice driving!',
  'Thanks!',
  'Sorry!',
  'Race you there',
  'Look at this view',
  'Need a repair kit',
  'Good game',
] as const
