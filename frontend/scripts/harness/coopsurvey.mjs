// coopsurvey.mjs [outDir] — EXPLORE TOGETHER: THE CREW'S ONE SURVEY NOTE (docs/NEXT_coop.md §4), played in browsers:
//   1 three players in one room, every region under fog on every screen
//   2 ASHA DRIVES THE FORK'S LAND: Ravi's note fills as she goes (he hasn't moved) — the land explored is the crew's
//   3 Asha visits two of its places: Ravi and Meera have them too, and are paid
//   4 the note done for one is done for all ("your survey notes are done" on Ravi's screen)
//   5 ASHA SURVEYS FROM THE TOWER: Ravi, stopped within 400 m of it, gets the full reveal in the world (the camera
//     taken, the places shown); Meera, far off, a short card and the minimap's burn; both the region and its pay
//   6 A LATE JOINER (Dev) SEES the room's state: the region, the note, the places — not paid for it, not his own
//     (2026-12-14: in a session the map is the host's — coopmap.mjs), said in one line
//   7 AN OLD HAND HOSTS a new crew: Asha, who knows the Fork's land and places already, in a new room of hers with a
//     fresh player (Wren) — her region and places show to Wren from the start; she drives the land again: Wren's fills
//   8 the room's survey outlives the server (restarted: a newcomer is told the same)
// It runs the server itself (a scratch database): SERVER=<the binary> (../backend/target/debug/overhill-server), on
// :5280. Needs the dev server.   env: PORT (5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

const out = process.argv[2] ?? 'coopsurvey'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const SERVER = process.env.SERVER || '../backend/target/debug/overhill-server'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false; return c }
const FORK = 2 // (The Fork: the region by the start — its note asks 2 places, 15 % of its land)

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-survey-'))
let server = null
const startServer = async () => {
  server = spawn(SERVER, [], { env: { ...process.env, OVERHILL_ADDR: '127.0.0.1:5280', OVERHILL_DB: path.join(tmp, 'game.db'), OVERHILL_MAPS: path.resolve('public/oth'), OVERHILL_DRAIN_SECS: '0', RUST_LOG: 'warn' }, stdio: ['ignore', 'inherit', 'inherit'] })
  for (let i = 0; i < 100; i++) { try { if ((await fetch('http://127.0.0.1:5280/health')).ok) return } catch { /* (not up yet) */ } await sleep(100) }
  throw new Error('the server did not start')
}
const stopServer = (signal = 'SIGINT') => new Promise((res) => { if (!server) return res(); server.once('exit', res); server.kill(signal) })
await startServer()
process.on('exit', () => { try { server?.kill('SIGKILL') } catch { /* (gone) */ } })

const api = async (method, p, body, token) => {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(`${method} ${p}: ${r.status} ${JSON.stringify(j)}`)
  return j
}
const errs = [], browsers = []
const launch = async (w = 960, h = 540) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', `--window-size=${w},${h}`, '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: w, height: h } })
  browsers.push(b)
  return b
}
/** A player straight into world `id` — every toast kept in window.__toasts. `more`: the URL's rest (&save=0 …). */
const direct = async (b, acct, id, who, more = '&save=0') => {
  const p = await b.newPage()
  p.on('pageerror', (e) => { if (/AudioContext/.test(e.message)) return; errs.push(`${who}: ${e.message}`); console.log(`[${who} pageerror]`, e.message) })
  p.on('console', (m) => { if (m.type() === 'error') { const t = m.text(); if (!/favicon|ERR_|404|502|500|503|WebSocket|AudioContext/.test(t)) { errs.push(`${who}: ${t.slice(0, 200)}`); console.log(`[${who}]`, t.slice(0, 240)) } } })
  await p.evaluateOnNewDocument((a) => {
    localStorage.setItem('overhill.player.v1', JSON.stringify(a))
    window.__toasts = []
    let last = ''
    new MutationObserver(() => { const t = document.querySelector('.oth-toast'); const s = t?.classList.contains('on') ? t.textContent : ''; if (s && s !== last) window.__toasts.push(s); last = s ?? '' }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] })
  }, acct)
  await p.goto(`${BASE}/?coop=${id}&tier=low&tour=0${more}`, { waitUntil: 'load' })
  return p
}
const inGame = (p, ms = 180000) => p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: ms, polling: 500 })
const up = async (p) => { await inGame(p).catch(async () => { await p.reload({ waitUntil: 'load' }); await inGame(p, 240000) }) }
const sawToast = async (p, re, ms = 6000) => { for (let t = 0; t < ms; t += 200) { if ((await p.evaluate(() => window.__toasts.slice())).some((x) => re.test(x))) return true; await sleep(200) } return false }
const note = (p, id = FORK) => p.evaluate((id) => { const s = window.__oth.survey.state(id); return { explored: s.explored, need: s.need, found: s.found, placesDone: s.placesDone, exploreDone: s.exploreDone, done: s.done } }, id)
const pct = (x) => `${(x * 100).toFixed(1)} %`
/** The car set down at (x, z), and left there `ms` (the survey looks twice a second). */
const put = async (p, x, z, ms = 700) => { await p.evaluate((x, z) => window.__oth.car.placeAt(x, z, 0), x, z); await sleep(ms) }
/** A PLACE FOUND (2026-12-10 — PlaceMarks.ts: "to discover, you go into its circle"): by it, its circle settled, then
 *  into the circle (none: coming near was enough, as before). */
const visit = async (p, l, ms = 1400) => {
  await put(p, l.x + 6, l.z + 6, ms)
  const m = await p.evaluate((id) => { const k = window.__oth.placeMarks?.marks.get(id); return k ? { x: k.x, z: k.z } : null }, l.id)
  if (m) await put(p, m.x, m.z, ms)
}
/** The land of region `id` driven over: set down every 180 m across it, nearest the tower first, till `want` of it is
 *  explored on `p`'s own note (or the spots run out) → how many spots. */
const driveLand = async (p, id, want) => {
  const spots = await p.evaluate((id) => {
    const t = window.__oth.towerOf(id), out = []
    for (let dz = -900; dz <= 900; dz += 180) for (let dx = -900; dx <= 900; dx += 180) {
      const x = t.x + dx, z = t.z + dz
      if (Math.abs(x) < 1950 && Math.abs(z) < 1950 && window.__oth.regionAt(x, z) === id && Math.hypot(dx, dz) > 150) out.push({ x, z, d: Math.hypot(dx, dz) })
    }
    return out.sort((a, b) => a.d - b.d)
  }, id)
  let n = 0
  for (const s of spots) {
    await put(p, s.x, s.z)
    n++
    if ((await note(p, id)).explored >= want) break
  }
  return n
}

// ================================================================================================ 1 three in a room
console.log('\n— 1 · three players, every region under fog —')
const mk = async (n) => api('POST', '/v1/players', { name: n })
const [asha, ravi, meera, dev, wren] = [await mk('Asha'), await mk('Ravi'), await mk('Meera'), await mk('Dev'), await mk('Wren')]
const W = await api('POST', '/v1/worlds', { name: 'The crew', visibility: 'invite' }, asha.token)
for (const a of [ravi, meera, dev]) await api('POST', '/v1/worlds/join', { code: W.code }, a.token)
// (Asha's own progress is kept in her browser — &save=1: she is the old hand of part 7)
const A = await direct(await launch(), asha, W.id, 'Asha', '')
const B = await direct(await launch(), ravi, W.id, 'Ravi')
const C = await direct(await launch(), meera, W.id, 'Meera')
for (const p of [A, B, C]) await up(p)
await sleep(5000)
{
  const un = await Promise.all([A, B, C].map((p) => p.evaluate(() => window.__oth.unlocked)))
  check(un.every((u) => u.length === 0), 'nobody has a region yet')
  const crew = await B.evaluate(() => window.__oth.coop.session.crew)
  check(crew && crew.side === 192 &&  crew.regions.length === 0, `told the crew's survey on joining (a ${crew?.side}-cell grid — the whole country's, 2026-12-02, ${crew?.runs.length ? 'the start already explored' : 'nothing explored'})`)
}
// (Ravi parked 150 m from the Fork's tower — near enough for the reveal, clear of its note; Meera far off, 1.6 km)
const T = await A.evaluate((id) => window.__oth.towerOf(id), FORK)
// (on the flattest ground 130–170 m from it: due east is a 0.69 slope, where his car rolled on at 7 m/s and the reveal —
//  which waits for a car at rest — never came)
const R = await A.evaluate(([T, id]) => {
  const m = window.__oth.world.map, h = (x, z) => m.height(x, z); let best = null
  for (let r = 130; r <= 170; r += 10) for (let a = 0; a < 6.283; a += 0.13) {
    const x = T.x + Math.cos(a) * r, z = T.z + Math.sin(a) * r
    const s = Math.hypot(h(x + 3, z) - h(x - 3, z), h(x, z + 3) - h(x, z - 3)) / 6
    if (m.inBox(x, z) && window.__oth.regionAt(x, z) === id && (!best || s < best.s)) best = { x, z, s }
  }
  return best
}, [T, FORK])
await put(B, R.x, R.z, 300)
await put(C, T.x + 1100, T.z + 1200, 300)
await sleep(2500)
const before = { b: await note(B), c: await note(C), bCoins: await B.evaluate(() => window.__oth.coins), cCoins: await C.evaluate(() => window.__oth.coins) }
console.log(`   Ravi's note before: ${pct(before.b.explored)} explored (his own spot), ${before.b.found.length} places`)

// ================================================================================================ 2 the land
console.log('\n— 2 · Asha drives the land: Ravi\'s note fills —')
{
  const spots = await driveLand(A, FORK, 0.17)
  const a = await note(A)
  // (the last cells Asha explored go after her last pose — Coop.tell — and the crew's arrive a moment later: up to 5 s)
  let b = await note(B), c = await note(C)
  for (let t = 0; t < 25 && (b.explored < a.explored - 1e-9 || c.explored < a.explored - 1e-9); t++) { await sleep(200); b = await note(B); c = await note(C) }
  if (b.explored < a.explored - 1e-9) {
    const [ac, bc] = await Promise.all([A, B].map((p) => p.evaluate(() => window.__oth.survey.cells())))
    const has = new Set(bc.map((c) => c[0])), miss = ac.filter((c) => !has.has(c[0]))
    console.log(`   (Asha's cells Ravi lacks: ${miss.map((c) => `#${c[0]} at ${c[1]},${c[2]}`).join('; ')})`)
  }
  check(a.exploreDone, `Asha: ${pct(a.explored)} of the Fork explored, over ${spots} stops (its note asks ${pct(a.need.explore)})`)
  check(b.explored >= a.explored - 1e-9 && b.exploreDone, `Ravi, who never moved: ${pct(b.explored)} (was ${pct(before.b.explored)})`)
  check(c.explored >= a.explored - 1e-9, `Meera, 1.6 km off: ${pct(c.explored)}`)
  const srv = await (await fetch('http://127.0.0.1:5280/v1/status')).json()
  check(srv.players === 3, `(the server: ${srv.players} players, a message's wait p99 ${srv.running.queue.p99.toFixed(2)} ms)`)
}

// ================================================================================================ 3 the places
console.log('\n— 3 · Asha visits two places —')
let visited = [], placesPay = 0, placesFound = 0
{
  const places = (await A.evaluate((id) => window.__oth.placesOf(id), FORK)).filter((l) => !l.found)
  check(places.length >= 2, `the Fork has ${places.length} places to find: ${places.map((l) => l.name).join(', ')}`)
  for (const l of places.slice(0, 2)) { await visit(A, l); visited.push(l) }
  await sleep(1500)
  const a = await note(A), b = await note(B), c = await note(C)
  check(visited.every((l) => a.found.includes(l.name)), `Asha found ${a.found.join(', ')}`)
  check(visited.every((l) => b.found.includes(l.name)), `Ravi has them too: ${b.found.join(', ')}`)
  check(visited.every((l) => c.found.includes(l.name)), 'and Meera')
  placesPay = (await B.evaluate(() => window.__oth.coins)) - before.bCoins
  placesFound = b.found.length
  check(placesPay >= 120, `Ravi is paid for them (+${placesPay} ◆ — ${placesFound} places: one more stood by the way)`)
  check(await sawToast(B, /Asha found /), 'and told ("Asha found …")')
}

// ================================================================================================ 4 done for all
console.log('\n— 4 · done for one, done for all —')
{
  const b = await note(B)
  check(b.done, `Ravi's note for the Fork is done: ${b.found.length} / ${b.need.places} places, ${pct(b.explored)} / ${pct(b.need.explore)} land`)
  check(await sawToast(B, /your survey notes are done/i, 3000), 'he is told so')
}

// ================================================================================================ 5 the tower
console.log('\n— 5 · Asha surveys from the tower —')
{
  // (Ravi still there, stopped — his handbrake on, as a parked player's)
  await put(B, R.x, R.z, 300)
  await B.bringToFront()
  await B.keyboard.down('Space')
  await B.waitForFunction(() => Math.abs(window.__oth.car.speedKmh) < 1, { timeout: 15000, polling: 100 }).catch(() => {})
  await sleep(800)
  const coins = { b: await B.evaluate(() => window.__oth.coins), c: await C.evaluate(() => window.__oth.coins) }
  // (each page watches for its own moment: the card is up 5 s)
  const cardSeen = C.waitForFunction(() => document.querySelector('.oth-crew-card')?.textContent, { timeout: 8000, polling: 100 }).then((h) => h.jsonValue(), () => '')
  await A.evaluate((id) => window.__oth.unlockRegion(id), FORK)
  await B.waitForFunction(() => window.__oth.camHeld, { timeout: 5000, polling: 100 }).catch(() => {})
  await B.keyboard.up('Space')
  const held = await B.evaluate(() => ({ cam: window.__oth.camHeld, speed: window.__oth.car.speedKmh, busy: window.__oth.busy }))
  check(held.cam, `Ravi, stopped 150 m from the tower: the reveal in the world (his camera taken)${held.cam ? '' : ` — ${JSON.stringify(held)}`}`)
  const title = await B.evaluate(() => document.querySelector('.oth-cine div')?.textContent ?? '')
  check(/Surveyed by Asha/.test(title), `its title: "${title}"`)
  const card = await cardSeen
  check(/The Fork/.test(card) && /Surveyed by Asha/.test(card) && /\+250/.test(card), `Meera, far off: a card — "${card}"`)
  check(!(await C.evaluate(() => window.__oth.camHeld)), 'her camera is her own')
  await C.bringToFront(); await sleep(300)
  await C.screenshot({ path: `${out}/5b_card_far.png` })
  await B.bringToFront(); await sleep(1500)
  await B.screenshot({ path: `${out}/5a_reveal_near.png` })
  for (const [p, who, was] of [[B, 'Ravi', coins.b], [C, 'Meera', coins.c]]) {
    const s = await p.evaluate(() => ({ un: window.__oth.unlocked, coins: window.__oth.coins }))
    check(s.un.includes(FORK) && s.coins - was === 250, `${who} has the Fork, +${s.coins - was} ◆`)
  }
  await B.waitForFunction(() => !window.__oth.camHeld, { timeout: 30000, polling: 250 }).catch(() => {})
  check(!(await B.evaluate(() => window.__oth.camHeld)), 'the reveal ends and Ravi has his camera back')
}

// ================================================================================================ 6 a late joiner
console.log('\n— 6 · a late joiner —')
{
  const D = await direct(await launch(), dev, W.id, 'Dev')
  await up(D)
  await sleep(7500) // (whose map it is: said 5 s in, after the room's own line)
  const s = await D.evaluate(() => ({ un: window.__oth.unlocked, coins: window.__oth.coins, crew: window.__oth.crew }))
  const n = await note(D)
  check(s.un.includes(FORK), 'Dev has the Fork')
  check(visited.every((l) => n.found.includes(l.name)) && n.exploreDone, `and its note as the crew left it: ${n.found.join(', ')} · ${pct(n.explored)}`)
  // (a new player's own ◆ 100 since 2026-12-11 — journal.ts NEW_COINS — on top)
  // (2026-12-14 — the user: "only [the host's] findings will show … his unlocked won't be in yours": the room's map SHOWS
  //  to a late joiner; it is not paid for and not kept as theirs — coopmap.mjs plays that through)
  check(s.coins === 100, `shown, not paid for (${s.coins} ◆: his own 100)`)
  const own = await D.evaluate(() => ({ regions: [...window.__oth.regions.own], kept: localStorage.getItem('oth.regions.valley') }))
  check(own.regions.length === 0, `and not his own (his own regions: ${own.regions.length})`)
  const line = (await D.evaluate(() => window.__toasts.slice())).find((t) => /The map here is/.test(t)) ?? ''
  check(/1 \/ \d+ regions/.test(line), `said in one line: "${line}"`)
  await D.screenshot({ path: `${out}/6_late_joiner.png` })
  await D.browser().close()
}

// ================================================================================================ 7 an old hand
console.log('\n— 7 · an old hand in a new crew —')
{
  const W2 = await api('POST', '/v1/worlds', { name: 'A new crew', visibility: 'invite' }, asha.token)
  await api('POST', '/v1/worlds/join', { code: W2.code }, wren.token)
  // (Asha's browser keeps her land, her places, her region; Wren is new)
  await A.goto(`${BASE}/?coop=${W2.id}&tier=low&tour=0`, { waitUntil: 'load' })
  const E = await direct(await launch(), wren, W2.id, 'Wren')
  for (const p of [A, E]) await up(p)
  await sleep(4000)
  const a0 = await note(A), e0 = await note(E)
  check(a0.done && (await A.evaluate(() => window.__oth.unlocked)).includes(FORK), `Asha knows the Fork: ${pct(a0.explored)}, ${a0.found.length} places, surveyed`)
  // (2026-12-14: Asha HOSTS this room — the map in it is hers: Wren sees her region and her places from the start; her
  //  land the server takes cell by cell as she drives it again — below)
  check(!e0.exploreDone && e0.found.length === a0.found.length && (await E.evaluate(() => window.__oth.unlocked)).includes(FORK), `Wren sees the host's map: the Fork surveyed, ${e0.found.length} places; its land ${pct(e0.explored)} till Asha drives it`)
  await driveLand(A, FORK, 2) // (every stop again: nothing of it is new to her)
  const l = visited[0]
  await put(A, l.x + 6, l.z + 6, 1600)
  await sleep(1500)
  const e1 = await note(E)
  check(e1.exploreDone, `Asha drives the same land again: Wren's note fills — ${pct(e1.explored)}`)
  check(e1.found.includes(l.name), `and passes ${l.name}: Wren has it`)
  await E.browser().close()
}

// ================================================================================================ 8 kept
console.log('\n— 8 · the room\'s survey outlives the server —')
{
  await stopServer()
  await startServer()
  // (a socket of our own into the first room: the first frames it is sent)
  const told = await B.evaluate((world, token) => new Promise((res) => {
    const ws = new WebSocket(`ws://${location.host}/v1/worlds/${world}/ws?token=${token}`)
    ws.binaryType = 'arraybuffer'
    const got = []
    ws.onmessage = (m) => { got.push(new Uint8Array(m.data)[0]); if (got.length >= 4) { ws.close(); res(got) } }
    setTimeout(() => res(got), 5000)
  }), W.id, dev.token)
  check(told.includes(71), `a newcomer after the restart is told the survey (frames ${told.join(', ')})`)
  await B.waitForFunction(() => !window.__oth.coop.session.reconnecting && window.__oth.coop.session.epoch > 0, { timeout: 40000, polling: 300 }).catch(() => {})
  const crew = await B.evaluate(() => window.__oth.coop.session.crew)
  check(crew.regions.includes(FORK) && crew.found.length >= 2 && crew.runs.length > 0, `Ravi, back in on his own: the room still has ${crew.regions.length} region, ${crew.found.length} places, its land`)
}

for (const b of browsers) await b.close().catch(() => {})
await stopServer()
fs.rmSync(tmp, { recursive: true, force: true })
console.log(errs.length ? `\n${errs.length} page errors:\n${errs.slice(0, 12).join('\n')}` : '\nno page errors')
console.log(ok ? 'the crew\'s survey: all good' : 'the crew\'s survey: FAILED')
process.exit(ok ? 0 : 1)
