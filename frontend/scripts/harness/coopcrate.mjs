// coopcrate.mjs [outDir] — THE DAILY CRATE'S RULES (docs/CRATE.md — 2026-12-04, the user: "it will reappear every day
// and in coop in each room with 4 people only one can get it and if a user got it then he can't get that in his solo
// world, but others who did not get the crate can get it from solo mode"):
//   1 a room of two (Asha, Ravi): both see the crate; Asha drives to it — +200 ◆, it's gone on both screens, Ravi told
//     who took it; Ravi at it: nothing (and the server refuses him if asked straight); a newcomer (Meera) sees it gone
//   2 Asha in ANOTHER room the same day: it's there for that room, but not hers — the server refuses her
//   3 SOLO, the same browsers: Asha's crate gone (she had today's); Ravi's there — +200 ◆ for him
// Each player in a browser of their own (its own profile: what's kept is theirs — not ?save=0, the rules live in what's
// kept). Needs the server (cd backend && cargo run) and the dev server.   env: BASE (http://localhost:5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'coopcrate'
fs.mkdirSync(out, { recursive: true })
const BASE = process.env.BASE ?? `http://localhost:${process.env.PORT || 5200}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const CRATE = JSON.parse(fs.readFileSync(new URL('../../../proto/crate.json', import.meta.url), 'utf8'))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false; return c }
const api = async (method, path, body, token) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  return { s: r.status, j: await r.json().catch(() => null) }
}
const errs = [], browsers = []
const page = async (acct, who) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=640,360', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 640, height: 360 } })
  browsers.push(b)
  const p = await b.newPage()
  p.on('pageerror', (e) => { if (/AudioContext/.test(e.message)) return; errs.push(`${who}: ${e.message}`); console.log(`[${who} pageerror]`, e.message) })
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  return p
}
const into = async (p, id) => {
  await p.goto(`${BASE}/?${id ? `coop=${id}&` : ''}tier=low&tips=0&tour=0&sound=0`, { waitUntil: 'load' })
  await p.waitForFunction((co) => window.__oth?.ready && window.__oth.car.sim && (!co || (window.__oth.coop && !window.__oth.coop.session.closed)), { timeout: 300000, polling: 500 }, !!id)
  await sleep(2500)
}
/** the car set down by the crate (a jump: told as a teleport), a few seconds for the take */
const toCrate = async (p) => {
  await p.evaluate((K) => { const o = window.__oth; o.drive(true); o.car.sim.place(K.x + 1.2, o.height(K.x + 1.2, K.z) + 0.7, K.z, 0) }, CRATE)
  await sleep(3500)
}
const see = (p) => p.evaluate(() => ({ coins: window.__oth.coins, ...window.__oth.crate }))

const [A, B, C] = await Promise.all(['Asha', 'Ravi', 'Meera'].map(async (name) => (await api('POST', '/v1/players', { name })).j))
const W = (await api('POST', '/v1/worlds', { name: 'Crate test', visibility: 'invite' }, A.token)).j
for (const a of [B, C]) await api('POST', '/v1/worlds/join', { code: W.code }, a.token)

console.log('\n— 1 · a room of two —')
const pa = await page(A, 'Asha'), pb = await page(B, 'Ravi')
await Promise.all([into(pa, W.id), into(pb, W.id)])
const a0 = await see(pa), b0 = await see(pb)
check(a0.shown && a0.drawn && b0.shown && b0.drawn, `the crate there for both (${JSON.stringify([a0, b0])})`)
await toCrate(pa)
const a1 = await see(pa)
check(a1.coins === a0.coins + CRATE.coins, `Asha took it: +${CRATE.coins} ◆ (${a0.coins} → ${a1.coins})`)
check(!a1.drawn && a1.mine, `gone on Asha's screen, hers today (${JSON.stringify(a1)})`)
await sleep(1000)
const b1 = await see(pb)
check(!b1.drawn && !b1.shown && b1.room?.name === 'Asha', `gone on Ravi's screen — Asha's, he's told (${JSON.stringify(b1.room)})`)
await toCrate(pb)
const b2 = await see(pb)
check(b2.coins === b0.coins, `Ravi at it: nothing (${b2.coins})`)
const refused = await pb.evaluate(async () => { try { await window.__oth.coop.session.takeCrate(window.__oth.crate.day); return null } catch (e) { return e.message } })
check(!!refused && /Asha/.test(refused), `… and the server refuses him if asked straight ("${refused}")`)
await pa.screenshot({ path: `${out}/1_asha.png` })
const pc = await page(C, 'Meera')
await into(pc, W.id)
const c1 = await see(pc)
check(!c1.drawn && c1.room?.name === 'Asha', `a newcomer sees it gone, Asha's (${JSON.stringify(c1.room)})`)

console.log('\n— 2 · Asha in another room, the same day —')
const W2 = (await api('POST', '/v1/worlds', { name: 'Crate test 2', visibility: 'invite' }, A.token)).j
await into(pa, W2.id)
const a2 = await see(pa)
check(a2.shown && a2.mine, `there for that room, but not hers (${JSON.stringify(a2)})`)
const coinsW2 = a2.coins
await toCrate(pa)
check((await see(pa)).coins === coinsW2, 'Asha at it: nothing')
const refused2 = await pa.evaluate(async () => { try { await window.__oth.coop.session.takeCrate(window.__oth.crate.day); return null } catch (e) { return e.message } })
check(!!refused2 && /today/.test(refused2), `the server refuses her too ("${refused2}")`)

console.log('\n— 3 · solo —')
await Promise.all([into(pa, null), into(pb, null)])
const a3 = await see(pa), b3 = await see(pb)
check(!a3.shown && !a3.drawn && a3.mine, `Asha's solo world: gone — she had today's (${JSON.stringify(a3)})`)
check(b3.shown && b3.drawn && !b3.mine, `Ravi's solo world: there (${JSON.stringify(b3)})`)
await toCrate(pa)
check((await see(pa)).coins === a3.coins, 'Asha at its spot solo: nothing')
await toCrate(pb)
const b4 = await see(pb)
check(b4.coins === b3.coins + CRATE.coins && !b4.drawn && b4.mine, `Ravi took it solo: +${CRATE.coins} ◆ (${b3.coins} → ${b4.coins})`)
await pb.screenshot({ path: `${out}/3_ravi_solo.png` })
check(errs.length === 0, `no page errors (${errs.slice(0, 3).join(' | ')})`)
for (const b of browsers) await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
