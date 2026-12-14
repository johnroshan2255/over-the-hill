// coopmap.mjs — IN A SESSION THE MAP IS THE HOST'S (2026-12-14 — the user: "there will be a host so only his findings
// will show, even if you have a lot of findings or unlocked a lot … you unlock nothing but in the host's room he
// unlocked all, so you can see all — but once you go back and play solo or become host, his unlocked won't be in
// yours"). Two players' browsers, each with a map of their own:
//  1 the HOST (regions 0 1 2, two places found) enters: the room gets the host's own;
//  2 the JOINER (region 3, one other place, ◆ 400) enters: SEES the host's regions and places — not their own region 3 —,
//    nothing paid for it, nothing of it kept as theirs;
//  3 the joiner surveys a region THEMSELVES in the room: paid, theirs (kept), the host sees it, is paid, and has it;
//  4 the host surveys another, the joiner in the room: the joiner sees it and is paid — it is NOT theirs;
//    the same for a place the host finds; a place of the joiner's own found again in the room: for the crew, not paid;
//  5 the joiner back in SOLO: their own regions and places only (3, and the one of step 3) — none of the host's;
//  6 the joiner HOSTS a room of their own: their own map there, none of the first host's.
//   node scripts/harness/coopmap.mjs   (PORT=5200 the dev server; the game server on :5280 — as coopsuite.sh)
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let fail = 0
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; return c }
const api = async (method, path, body, token) => { const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`); return j }
const browsers = [], errs = []
const launch = async () => { const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${process.platform === 'darwin' ? 'metal' : 'd3d11'}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } }); browsers.push(b); return b }
const QS = 'tier=low&weather=clear&hour=12&intro=0&tour=0&tips=0&companion=off&solorace=0&sound=0&damage=0'
const inGame = (p, co) => p.waitForFunction((co) => window.__oth?.ready && window.__oth.car?.sim && (!co || (window.__oth.coop && !window.__oth.coop.session.closed && window.__oth.coop.session.host !== 0)), { timeout: 300000, polling: 400 }, co)
const sorted = (a) => [...a].sort((x, y) => x - y)
const eq = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b))
const look = (p) => p.evaluate(() => {
  const o = window.__oth, towers = new Set(o.regions.list.map((r) => r.tower)), nt = (s) => [...s].filter((id) => !towers.has(id))
  return { shows: [...o.regions.unlocked], own: [...o.regions.own], kept: JSON.parse(localStorage.getItem('oth.regions.valley') ?? '[]'),
    found: nt(o.world.landmarks.found), foundOwn: nt(o.world.landmarks.own), foundKept: nt(JSON.parse(localStorage.getItem('oth.found.valley') ?? '[]')),
    coins: o.coins, crew: o.crew, host: o.coop ? o.coop.session.host === o.coop.session.me.sid : null, land: o.survey ? null : null }
})
const page = async (seed, acct) => {
  const p = await (await launch()).newPage()
  p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })
  await p.evaluateOnNewDocument((seed, acct) => {
    if (sessionStorage.getItem('t.seeded')) return
    sessionStorage.setItem('t.seeded', '1')
    for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v)
    localStorage.setItem('overhill.player.v1', JSON.stringify(acct))
  }, seed, acct)
  return p
}

// (the places' ids: read from a game — the first six that are no region's tower, near the middle of the valley)
const accts = [await api('POST', '/v1/players', { name: 'Hosting' }), await api('POST', '/v1/players', { name: 'Joining' })]
const A = (i) => ({ id: accts[i].id, name: accts[i].name, token: accts[i].token })
const jn = await page({ 'overhill.settings.v1': JSON.stringify({ quality: 'low' }) }, A(1))
await jn.goto(`${BASE}/?${QS}`, { waitUntil: 'load' })
await inGame(jn, false)
const ids = await jn.evaluate(() => { const o = window.__oth, towers = new Set(o.regions.list.map((r) => r.tower)); return o.world.places.filter((l) => !towers.has(l.id) && l.kind !== 'shop' && l.kind !== 'fuel' && l.kind !== 'warden').slice(0, 6).map((l) => l.id) })
const [P1, P2, P3, P4, P5] = ids
// THE JOINER'S OWN: region 3, place P3, ◆ 400 — written now, read by the next load
await jn.evaluate((P3) => {
  localStorage.setItem('oth.regions.valley', '[3]')
  localStorage.setItem('oth.found.valley', JSON.stringify([P3]))
  localStorage.setItem('overhill.journal.v1', JSON.stringify({ v: 1, coins: 400, paints: [], kits: 2, cans: 1 }))
}, P3)

console.log('— 1 · the host enters: the room gets the host\'s own —')
const W = await api('POST', '/v1/worlds', { name: 'Map check', visibility: 'invite' }, accts[0].token)
await api('POST', '/v1/worlds/join', { code: W.code }, accts[1].token)
const host = await page({ 'overhill.settings.v1': JSON.stringify({ quality: 'low' }), 'oth.regions.valley': '[0,1,2]', 'oth.found.valley': JSON.stringify([P1, P2]), 'overhill.journal.v1': JSON.stringify({ v: 1, coins: 1000, paints: [], kits: 2, cans: 1 }) }, A(0))
await host.goto(`${BASE}/?coop=${W.id}&${QS}`, { waitUntil: 'load' })
await inGame(host, true)
await sleep(6000)
const h1 = await look(host)
ok(h1.host === true && eq(h1.shows, [0, 1, 2]) && eq(h1.found, [P1, P2]), `the host sees their own map (regions ${sorted(h1.shows)}, ${h1.found.length} places)`)
ok(eq(h1.crew.regions, [0, 1, 2]) && [P1, P2].every((p) => h1.crew.found.includes(p)), `… and has brought it into the room (the room: regions ${sorted(h1.crew.regions)}, ${h1.crew.found.length} places)`)
ok(h1.coins === 1000, `nothing paid for it (◆ ${h1.coins})`)

console.log('— 2 · the joiner enters: the host\'s map shows, not their own —')
await jn.goto(`${BASE}/?coop=${W.id}&${QS}`, { waitUntil: 'load' })
await inGame(jn, true)
await sleep(8000)
const j2 = await look(jn)
ok(j2.host === false && eq(j2.shows, [0, 1, 2]), `the joiner sees the host's regions — ${sorted(j2.shows)} — and not their own region 3`)
ok(eq(j2.found, [P1, P2]), `… and the host's places, not their own (${j2.found.length} shown; their own ${j2.foundOwn.length})`)
ok(eq(j2.own, [3]) && eq(j2.kept, [3]) && eq(j2.foundKept, [P3]), `their own map as it was: region ${j2.kept}, ${j2.foundKept.length} place kept`)
ok(j2.coins === 400, `nothing paid for seeing it (◆ ${j2.coins})`)
await jn.screenshot({ path: 'benchshots/coopmap-joiner.png' }).catch(() => {})

console.log('— 3 · the joiner surveys a region themselves —')
await jn.evaluate(() => { const o = window.__oth; o.regions.unlock(4, false); o.coop.session.unlock(0, 4) })
await sleep(3000)
const j3 = await look(jn), h3 = await look(host)
ok(j3.coins === 650 && j3.own.includes(4) && j3.kept.includes(4) && j3.shows.includes(4), `the joiner: paid (◆ ${j3.coins}), theirs and kept (${sorted(j3.kept)})`)
ok(h3.shows.includes(4) && h3.coins === 1250 && h3.kept.includes(4), `the host: sees it, paid (◆ ${h3.coins}), theirs — it is their map (${sorted(h3.kept)})`)

console.log('— 4 · the host surveys and finds, the joiner in the room —')
await host.evaluate((P4) => { const o = window.__oth; o.regions.unlock(5, false); o.coop.session.unlock(0, 5); o.world.landmarks.discover(o.world.places.find((l) => l.id === P4)) }, P4)
await sleep(3000)
const j4 = await look(jn), h4 = await look(host)
ok(h4.coins > 1500 && h4.kept.includes(5) && h4.foundKept.includes(P4), `the host: paid, theirs (◆ ${h4.coins})`)
ok(j4.shows.includes(5) && j4.found.includes(P4), `the joiner sees the host's new region and place`)
ok(j4.coins > 650 + 250, `… and is paid as one of the crew (◆ ${j4.coins})`)
ok(!j4.own.includes(5) && !j4.kept.includes(5) && !j4.foundKept.includes(P4), `… but they are NOT the joiner's own (kept: regions ${sorted(j4.kept)}, ${j4.foundKept.length} place)`)
// (the joiner's own place P3, found again in the room that hadn't it: for the crew, not paid twice)
await jn.evaluate((P3) => { const o = window.__oth; o.world.landmarks.discover(o.world.places.find((l) => l.id === P3)) }, P3)
await sleep(2500)
const j4b = await look(jn), h4b = await look(host)
ok(j4b.coins === j4.coins && j4b.found.includes(P3), `a place of the joiner's own, reached in the room: shown now, nothing paid twice (◆ ${j4b.coins})`)
ok(h4b.found.includes(P3) && h4b.coins > h4.coins, `… the host gets it and is paid (◆ ${h4.coins} → ${h4b.coins})`)
// (a place the joiner finds for the first time: theirs, paid)
await jn.evaluate((P5) => { const o = window.__oth; o.world.landmarks.discover(o.world.places.find((l) => l.id === P5)) }, P5)
await sleep(2500)
const j4c = await look(jn)
ok(j4c.coins > j4b.coins && j4c.foundKept.includes(P5), `a place the joiner finds first: paid and theirs (◆ ${j4b.coins} → ${j4c.coins})`)
const wallet = j4c.coins

console.log('— 5 · the joiner back in solo —')
await jn.evaluate(() => window.dispatchEvent(new Event('pagehide')))
await jn.goto(`${BASE}/?${QS}`, { waitUntil: 'load' })
await inGame(jn, false)
await sleep(3000)
const j5 = await look(jn)
ok(eq(j5.shows, [3, 4]), `their own regions only — ${sorted(j5.shows)} — none of the host's (0 1 2 5)`)
ok(eq(j5.found, [P3, P5]), `their own places only (${j5.found.length}: the one they had, the one they found) — none of the host's`)
ok(j5.coins === wallet, `the money earned in the room with them (◆ ${j5.coins})`)

console.log('— 6 · the joiner hosts a room of their own —')
const W2 = await api('POST', '/v1/worlds', { name: 'Their own', visibility: 'invite' }, accts[1].token)
await jn.goto(`${BASE}/?coop=${W2.id}&${QS}`, { waitUntil: 'load' })
await inGame(jn, true)
await sleep(6000)
const j6 = await look(jn)
ok(j6.host === true && eq(j6.shows, [3, 4]) && eq(j6.found, [P3, P5]), `their own map there (regions ${sorted(j6.shows)}, ${j6.found.length} places) — none of the first host's`)
ok(eq(j6.crew.regions, [3, 4]), `… brought into their room (${sorted(j6.crew.regions)})`)
ok(j6.coins === wallet, `nothing paid for it (◆ ${j6.coins})`)
ok(errs.length === 0, `no page errors ${errs.join(' | ')}`)
console.log(fail ? `${fail} FAILED` : 'ALL PASS')
for (const b of browsers) await b.close()
process.exit(fail ? 1 : 0)
