/**
 * CHEAT CODES (2026-12-15 — the user: "in chat add a cheat code … to get all the cars unlocked for that user … and
 * … 1000000 game money. no other player should get that … even in coop … only user who know"): typed on the chat
 * line (C — Chat.ts), solo or co-op. A line that is a code is NEVER SENT — nobody else sees it, and what it gives goes
 * into this player's own journal (journal.ts, this browser) and nobody else's: main.ts applies it.
 *
 * The codes are not in the shipped game as text — only their hashes are, so reading the bundle doesn't give them away.
 * Read case- and space-blind ("cargetall", "INF MONEY"). To add one: its hash from `cheatHash('THECODE')`.
 */
export type Cheat = 'cars' | 'money'

/** What INFMONEY gives (◆), and the purse's ceiling (the journal is read back as a 32-bit int). */
export const CHEAT_MONEY = 1_000_000
export const PURSE_MAX = 1_999_999_999

const CODES: Record<number, Cheat> = {
  639408967169363: 'cars', // CARGETALL — every car owned
  4001004228642169: 'money', // INFMONEY — ◆ 1 000 000
}

/** A 53-bit hash of a string (cyrb53). */
export function cheatHash(s: string): number {
  let a = 0xdeadbeef ^ 7, b = 0x41c6ce57 ^ 7
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return 4294967296 * (2097151 & b) + (a >>> 0)
}

/** The code a typed line is, if it is one. */
export function cheatOf(text: string): Cheat | null {
  const t = text.replace(/\s+/g, '').toUpperCase()
  if (t.length < 4 || t.length > 24) return null
  return CODES[cheatHash(t)] ?? null
}
