// savecheck.mjs — ONE PROGRESS, SOLO AND CO-OP (2026-12-14 — the user: "does co-op progress save in solo as well … all
// earnings in co-op and solo must be one progress; in solo when you continue you start from where you left, but in
// co-op the user spawns next to the host — other than that all is shared"). One player's browser, played in turn:
//  1 SOLO, a first game: money earned, the car driven off, the page left — the journey kept where the car stood;
//  2 SOLO, CONTINUE: back where it was left, the hour and the money with it;
//  3 CO-OP (a friend hosting somewhere else): set down BY THE HOST — not where solo was left —, the same wallet;
//    money earned and a region surveyed there; the page left — the solo journey's place untouched, the km counted;
//  4 SOLO, CONTINUE again: where SOLO was left (not where co-op was), with co-op's money and region;
//  5 a player who has only ever played CO-OP: the title offers CONTINUE (not only NEW GAME, which erases) — into a
//    solo game with what co-op earned.
//   node scripts/harness/savecheck.mjs   (PORT=5200 the dev server; the game server on :5280 — as coopsuite.sh)
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let fail = 0
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; return c }
const api = async (method, path, body, token) => { const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`); return j }
const browsers = []
const launch = async () => { const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${process.platform === 'darwin' ? 'metal' : 'd3d11'}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } }); browsers.push(b); return b }
const errs = []
const QS = 'tier=low&weather=clear&intro=0&tour=0&tips=0&companion=off&solorace=0&sound=0&damage=0&pick=0'
const inGame = (p, co) => p.waitForFunction((co) => window.__oth?.ready && window.__oth.car?.sim && !document.querySelector('.oh-title') && (!co || (window.__oth.coop && !window.__oth.coop.session.closed)), { timeout: 300000, polling: 400 }, co)
const state = (p) => p.evaluate(() => {
  const o = window.__oth, pr = JSON.parse(localStorage.getItem('overhill.progress.v1') ?? 'null'), j = JSON.parse(localStorage.getItem('overhill.journal.v1') ?? 'null')
  return { x: o.car.pos.x, z: o.car.pos.z, coins: o.coins, hour: o.hour, regions: [...o.regions.unlocked], kept: pr, keptCoins: j?.coins ?? null, keptRegions: JSON.parse(localStorage.getItem('oth.regions.valley') ?? '[]') }
})
const leave = (p) => p.evaluate(() => window.dispatchEvent(new Event('pagehide')))
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

// ---------------------------------------------------------------- the player's browser
const me = await (await launch()).newPage()
me.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push(e.message) })

console.log('— 1 · solo, a first game —')
await me.goto(`${BASE}/?${QS}&hour=9`, { waitUntil: 'load' })
await inGame(me, false)
await sleep(3000)
const s0 = await state(me)
ok(s0.coins === 100 && !s0.kept, `a new player: ◆ ${s0.coins}, no journey kept yet`)
// (driven off: to the lakeside shack's road, 1.3 km from the start; money earned)
const SOLO_AT = { x: -330, z: -1200, h: -1.9 }
await me.evaluate((s) => { const o = window.__oth; o.car.placeAt(s.x, s.z, s.h); o.giveCoins(250) }, SOLO_AT)
await sleep(4000)
await me.keyboard.down('KeyW'); await sleep(2500); await me.keyboard.up('KeyW'); await sleep(2500)
await leave(me)
const s1 = await state(me)
ok(s1.coins === 350 && s1.keptCoins === 350, `◆ 250 earned: ${s1.coins} in hand, ${s1.keptCoins} kept`)
ok(!!s1.kept && dist(s1.kept, s1) < 12 && dist(s1.kept, SOLO_AT) < 120, `the journey kept where the car stands (${s1.kept ? `${s1.kept.x.toFixed(0)}, ${s1.kept.z.toFixed(0)} — ${dist(s1.kept, s1).toFixed(1)} m from the car` : 'nothing kept'})`)
const soloKept = { ...s1.kept }

console.log('— 2 · solo, CONTINUE —')
await me.evaluate(() => sessionStorage.setItem('overhill.continue', '1'))
await me.goto(`${BASE}/`, { waitUntil: 'load' })
await inGame(me, false)
await sleep(4000)
const s2 = await state(me)
ok(dist(s2, soloKept) < 8, `back where it was left (${dist(s2, soloKept).toFixed(1)} m from the kept place)`)
ok(s2.coins === 350, `the money with it (◆ ${s2.coins})`)
ok(Math.abs(s2.hour - soloKept.hour) < 0.5, `the hour as it was left (${s2.hour.toFixed(2)} — kept ${soloKept.hour.toFixed(2)})`)
await leave(me)
const soloKept2 = (await state(me)).kept

console.log('— 3 · co-op: by the host, the same wallet —')
const accts = [await api('POST', '/v1/players', { name: 'Hosting' }), await api('POST', '/v1/players', { name: 'Player' })]
const W = await api('POST', '/v1/worlds', { name: 'Save check', visibility: 'invite' }, accts[0].token)
await api('POST', '/v1/worlds/join', { code: W.code }, accts[1].token)
const host = await (await launch()).newPage()
host.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push('host: ' + e.message) })
await host.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), { id: accts[0].id, name: accts[0].name, token: accts[0].token })
await host.goto(`${BASE}/?coop=${W.id}&${QS}&save=0`, { waitUntil: 'load' })
await inGame(host, true)
// (the host somewhere else again: 1.6 km from where solo was left, 0.9 km from the start)
const HOST_AT = { x: 424, z: 520, h: 0.4 }
await host.evaluate((s) => window.__oth.car.placeAt(s.x, s.z, s.h), HOST_AT)
await sleep(3000)
const H = await host.evaluate(() => ({ x: window.__oth.car.pos.x, z: window.__oth.car.pos.z }))
// (the journey as solo leaves it NOW — the solo page ran on while the host loaded)
await leave(me)
const soloLeft = (await state(me)).kept
await me.evaluate((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), { id: accts[1].id, name: accts[1].name, token: accts[1].token })
await me.goto(`${BASE}/?coop=${W.id}&${QS}`, { waitUntil: 'load' })
await inGame(me, true)
await sleep(12000)
const c0 = await state(me)
ok(dist(c0, H) < 30, `set down by the host (${dist(c0, H).toFixed(1)} m from them)`)
ok(dist(c0, soloLeft) > 500, `… not where solo was left (${dist(c0, soloLeft).toFixed(0)} m from there)`)
ok(c0.coins === 350, `the same wallet in co-op (◆ ${c0.coins})`)
// (earned in co-op: money, and a region surveyed — its tower climbed: Regions.unlock, as the climb does)
const reg = await me.evaluate(() => { const o = window.__oth; o.giveCoins(200); const r = o.regions.list.find((q) => !o.regions.unlocked.has(q.id)); o.regions.unlock(r.id, false); return r.id })
await me.keyboard.down('KeyW'); await sleep(3000); await me.keyboard.up('KeyW'); await sleep(2500)
// (the 20 s save in co-op and the page left)
await leave(me)
const c1 = await state(me)
ok(c1.coins === 350 + 200 + 250 && c1.keptCoins === c1.coins, `◆ 200 earned and a region surveyed (+250) in co-op: ${c1.coins} in hand, ${c1.keptCoins} kept`)
ok(c1.keptRegions.includes(reg), `the region kept (${JSON.stringify(c1.keptRegions)})`)
// (the hour: solo's own last save, as the page left for co-op, is a moment after the one read above)
ok(!!c1.kept && dist(c1.kept, soloLeft) < 0.01 && Math.abs(c1.kept.hour - soloLeft.hour) < 0.01 && c1.kept.savedAt - soloLeft.savedAt < 5000, `the solo journey's place and hour untouched by co-op (${c1.kept ? `${dist(c1.kept, soloLeft).toFixed(2)} m moved, the hour ${(Math.abs(c1.kept.hour - soloLeft.hour) * 3600).toFixed(1)} s on` : 'the journey gone'})`)
ok(!!c1.kept && c1.kept.travelled > soloLeft.travelled + 3 && c1.kept.playSeconds > soloLeft.playSeconds + 5, `co-op's driving and time counted in the journey (${soloLeft.travelled.toFixed(0)} → ${c1.kept?.travelled.toFixed(0)} m, ${soloLeft.playSeconds.toFixed(0)} → ${c1.kept?.playSeconds.toFixed(0)} s)`)

console.log('— 4 · solo, CONTINUE after co-op —')
await me.evaluate(() => { sessionStorage.setItem('overhill.continue', '1') })
await me.goto(`${BASE}/`, { waitUntil: 'load' })
await inGame(me, false)
await sleep(4000)
const s4 = await state(me)
ok(!(await me.evaluate(() => !!window.__oth.coop)), 'a solo game (no session)')
ok(dist(s4, soloLeft) < 8, `where SOLO was left (${dist(s4, soloLeft).toFixed(1)} m from it; ${dist(s4, H).toFixed(0)} m from where co-op was played)`)
ok(s4.coins === 800, `co-op's money in solo (◆ ${s4.coins})`)
ok(s4.regions.includes(reg), `co-op's region unlocked in solo (${JSON.stringify(s4.regions)})`)
await leave(me)

console.log('— 5 · only ever played co-op: the title —')
{
  const p = await (await (await launch()).createBrowserContext()).newPage()
  p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) errs.push('title: ' + e.message) })
  await p.evaluateOnNewDocument(() => {
    if (sessionStorage.getItem('t.seeded')) return
    sessionStorage.setItem('t.seeded', '1')
    localStorage.setItem('overhill.journal.v1', JSON.stringify({ v: 1, coins: 900, paints: [], cars: ['lynx'], kits: 2, cans: 1 }))
    localStorage.setItem('oth.regions.valley', '[0,1]')
    localStorage.setItem('overhill.settings.v1', JSON.stringify({ quality: 'low' }))
  })
  await p.goto(`${BASE}/`, { waitUntil: 'load' })
  await p.waitForSelector('.oh-item', { timeout: 300000 })
  await sleep(1500)
  const items = await p.evaluate(() => [...document.querySelectorAll('.oh-item')].map((e) => e.textContent))
  console.log('   the title: ' + items.join(' | '))
  const hasContinue = items.some((t) => /^continue/i.test(t))
  ok(hasContinue, 'CONTINUE offered (co-op earnings carried into solo without NEW GAME)')
  if (hasContinue) {
    await p.evaluate(() => [...document.querySelectorAll('.oh-item')].find((e) => /^continue/i.test(e.textContent)).click())
    await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim && !document.querySelector('.oh-item'), { timeout: 300000, polling: 400 })
    await sleep(4000)
    const t = await p.evaluate(() => ({ coins: window.__oth.coins, regions: [...window.__oth.regions.unlocked], cars: window.__oth.carsOwned, coop: !!window.__oth.coop }))
    ok(!t.coop && t.coins === 900 && t.regions.length === 2 && t.cars.includes('lynx'), `into a solo game with it all: ◆ ${t.coins}, ${t.regions.length} regions, cars ${t.cars.join(', ')}`)
  }
}
ok(errs.length === 0, `no page errors ${errs.join(' | ')}`)
console.log(fail ? `${fail} FAILED` : 'ALL PASS')
for (const b of browsers) await b.close()
process.exit(fail ? 1 : 0)
