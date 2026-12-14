// benchcount.mjs — A SEAT AT EVERY CAMP AND EVERY VIEW POINT, TWO TO A BENCH AT MOST (Benches.ts — 2026-12-14, the user:
// "make sure all camps and view points has it … in a bench max 2 people can sit"):
//  1 the count: every campsite, the survey camp, every Wardens' camp (the start's outpost among them), every viewpoint
//    and every outland lookout has a seat; no seat has more than two places;
//  2 two to a bench: with another player sat on one place the other is offered, with both taken none is — a third
//    finds no button; a chair (one place) taken offers nothing; two who take one place at the same moment: one gets up;
//  3 the player's own camp: pitched, its two logs are seats, sat on; packed up they are gone;
//  4 one sat at each kind (a campsite, a Wardens' camp, a chair, a viewpoint, the lookouts that had none), shot → benchshots/count-*.png.
//   node scripts/harness/benchcount.mjs   (PORT=5200)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const BASE = `http://localhost:${process.env.PORT || 5200}`, OUT = 'benchshots'
fs.mkdirSync(OUT, { recursive: true })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${process.platform === 'darwin' ? 'metal' : 'd3d11'}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 300)))
await p.goto(`${BASE}/?save=0&hour=12&weather=clear&intro=0&tour=0&companion=off&solorace=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 240000, polling: 300 })
for (let i = 0; i < 60; i++) { if (await p.evaluate(() => window.__oth.outlandPlaced !== false)) break; await sleep(1000) }
await sleep(3000)
let fail = 0
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; return c }

console.log('— 1 · the count —')
const C = await p.evaluate(() => {
  const o = window.__oth, w = o.world, seats = w.landmarks.seats
  const n = (x, z, r) => seats.filter((s) => Math.hypot(s.x - x, s.z - z) < r).length
  const places = [...(w.landmarks.list ?? []), ...(w.places ?? [])].filter((l, i, a) => a.findIndex((m) => m.kind === l.kind && m.name === l.name && Math.abs(m.x - l.x) < 1 && Math.abs(m.z - l.z) < 1) === i)
  const of = (kind) => places.filter((l) => l.kind === kind).map((l) => ({ name: l.name, x: l.x, z: l.z, n: n(l.x, l.z, Math.max(18, (l.r ?? 0) + 6)) }))
  // (the Wardens' camps: every fire that is no place's — but the player's own slot, parked far under the land)
  const fires = w.props.fires.filter((f) => f.y > -1e4 && !places.some((l) => l.kind === 'camp' && Math.hypot(l.x - f.x, l.z - f.z) < 20)).map((f) => ({ name: `a Wardens' camp at ${Math.round(f.x)}, ${Math.round(f.z)}`, x: f.x, z: f.z, n: n(f.x, f.z, 4) }))
  const looks = (w.map.meta.outland?.places ?? []).filter((q) => q.kind === 'view' || q.kind === 'pass').map((q) => ({ name: q.name, x: q.x, z: q.z, n: n(q.x, q.z, 30) }))
  const places2 = seats.filter((s) => s.half >= 0.7).length, places1 = seats.length - places2
  return { seats: seats.length, two: places2, one: places1, camp: of('camp'), research: of('research'), view: of('view'), fires, looks, start: w.map.meta.spawn ?? null,
    list: seats.map((s) => ({ x: s.x, y: s.y, z: s.z, h: s.h, half: s.half })) }
})
console.log(`   ${C.seats} seats: ${C.two} for two, ${C.one} for one — ${C.two * 2 + C.one} places`)
for (const [what, L] of [['campsite', C.camp], ['survey camp', C.research], ["Wardens' camp", C.fires], ['viewpoint', C.view], ['outland lookout', C.looks]]) {
  const none = L.filter((l) => !l.n)
  ok(L.length > 0 && none.length === 0, `every ${what} has a seat (${L.length - none.length} of ${L.length}${none.length ? ' — none at: ' + none.map((l) => l.name).join(', ') : ''}; ${L.reduce((a, l) => a + l.n, 0)} seats)`)
}
ok(C.list.every((s) => s.half < 2), `no seat longer than a bench for two (the longest ${(Math.max(...C.list.map((s) => s.half)) * 2).toFixed(1)} m; two places at most by Benches.spots)`)

console.log("— 2 · the player's own camp —")
let own = null
{
  // (still in the car, where the game set it down: CAMP pitches it beside the car; again by it: its menu — PACK UP)
  await sleep(1500)
  const n0 = await p.evaluate(() => window.__oth.world.landmarks.seats.length)
  // (pitching opens the camp's menu: BACK ON THE ROAD closes it)
  const camp = async () => { await p.evaluate(() => window.__oth.openCamp()); await sleep(900); await p.evaluate(() => [...document.querySelectorAll('.oh-item')].find((x) => /back on the road/i.test(x.textContent))?.click()); await sleep(500) }
  const pack = async () => { await p.evaluate(() => window.__oth.openCamp()); await sleep(1200); const hit = await p.evaluate(() => { const e = [...document.querySelectorAll('.oh-item')].find((x) => /pack up/i.test(x.textContent)); e?.click(); return !!e }); await sleep(900); return hit }
  await camp(); await sleep(1200)
  const n1 = await p.evaluate(() => window.__oth.world.landmarks.seats.length)
  ok(n1 === n0 + 2, `pitched: its two logs are seats (${n0} → ${n1} seats)`)
  const packed = await pack()
  const n2 = await p.evaluate(() => window.__oth.world.landmarks.seats.length)
  ok(packed && n2 === n0, `packed up: its seats gone (${n1} → ${n2})`)
  await camp(); await sleep(1200)
  const n3 = await p.evaluate(() => window.__oth.world.landmarks.seats.length)
  ok(n3 === n0 + 2, `pitched again: two seats, not four (${n3 - n0})`)
  own = await p.evaluate(() => window.__oth.world.landmarks.seats.slice(-2).map((s) => ({ x: s.x, y: s.y, z: s.z, h: s.h, half: s.half })))
}

// on foot
await p.evaluate(() => window.__oth.foot())
await p.waitForFunction(() => window.__oth.onFoot && window.__oth.hero.state === 'move', { timeout: 20000 })
await sleep(800)
/** a seat's places (as Benches.spots) and a step before place k */
const placesOf = (s) => { const fx = Math.sin(s.h), fz = Math.cos(s.h), off = s.half >= 0.7 ? Math.min(0.45, s.half - 0.3) : 0; return (off ? [-off, off] : [0]).map((u) => ({ x: s.x + fz * u + fx * 0.22, z: s.z - fx * u + fz * 0.22, y: s.y - 0.45, h: s.h })) }
const standBy = async (pl, back = 0.8) => { await p.evaluate((s, back) => { const o = window.__oth; o.hero.appear(s.x + Math.sin(s.h) * back, s.z + Math.cos(s.h) * back, s.h + Math.PI, undefined, s.y + 1.5); o.footCam?.() }, pl, back); await sleep(1400) }
const offered = () => p.evaluate(() => { const B = window.__oth.benches, a = B.at; return a ? { x: a.x, z: a.z } : null })
const others = (L) => p.evaluate((L) => { const B = window.__oth.benches; B.__others ??= B.h.others; B.h.others = L ? () => L : B.__others }, L)
const sitShot = async (pl, name) => {
  await standBy(pl)
  const up = await p.evaluate(() => window.__oth.benches.state.at)
  if (!ok(up, `${name}: the button up`)) { await p.screenshot({ path: `${OUT}/count-${name.replace(/\W+/g, '_')}.png` }); return false }
  await p.evaluate(() => window.__oth.benches.sit())
  await p.waitForFunction(() => window.__oth.benches.state.phase === 'rest', { timeout: 8000 }).catch(() => {})
  await sleep(900)
  const st = await p.evaluate(() => ({ ...window.__oth.benches.state, playing: window.__oth.hero.playing }))
  ok(st.phase === 'rest' && st.playing === 'sit_rest', `${name}: sat and resting (${st.phase}, ${st.playing})`)
  // (looked at from before him, a little to one side)
  await p.evaluate(() => window.__oth.chase.turn(620, -40))
  await sleep(700)
  await p.screenshot({ path: `${OUT}/count-${name.replace(/\W+/g, '_')}.png` })
  await p.evaluate(() => window.__oth.benches.up())
  await p.waitForFunction(() => window.__oth.benches.state.phase === null, { timeout: 8000 }).catch(() => {})
  await sleep(500)
  return true
}

console.log('— 3 · two to a bench —')
{
  // a long seat: a campsite's log (the first for two near a campsite)
  const camp = C.camp[0], long = C.list.filter((s) => s.half >= 0.7).sort((a, c) => Math.hypot(a.x - camp.x, a.z - camp.z) - Math.hypot(c.x - camp.x, c.z - camp.z))[0]
  const [A, B2] = placesOf(long)
  const near = (o, q) => !!o && Math.hypot(o.x - q.x, o.z - q.z) < 0.1
  await others([]); await standBy(A, 0.7)
  let at = await offered()
  ok(near(at, A), `alone, by its first place: that place offered (${camp.name})`)
  await others([{ x: A.x, z: A.z, r: 0.4 }]); await sleep(500)
  at = await offered()
  ok(near(at, B2), `another player sat on the first place: the second offered, never the taken one (${at ? Math.hypot(at.x - A.x, at.z - A.z).toFixed(2) + ' m from the taken place' : 'nothing offered'})`)
  await others([{ x: A.x, z: A.z, r: 0.4 }, { x: B2.x, z: B2.z, r: 0.4 }]); await sleep(500)
  at = await offered()
  const btn = await p.evaluate(() => document.querySelector('.oth-crate-btn.on') ? [...document.querySelectorAll('.oth-crate-btn.on')].map((e) => e.textContent).join('|') : '')
  ok(!at && !/sit/i.test(btn), `both places taken: a third is offered nothing, no SIT button (${btn || 'no button'})`)
  ok(!(await p.evaluate(() => window.__oth.benches.sit())), '… and cannot sit there')
  // (two sat for real, each on their own place: he on the second while the first is taken)
  await others([{ x: A.x, z: A.z, r: 0.4 }]); await sleep(500)
  await p.evaluate(() => window.__oth.benches.sit())
  await p.waitForFunction(() => window.__oth.benches.state.phase === 'rest', { timeout: 8000 }).catch(() => {})
  const me = await p.evaluate(() => { const h = window.__oth.hero; return { x: h.pos.x, z: h.pos.z } })
  ok(Math.hypot(me.x - B2.x, me.z - B2.z) < 0.1 && Math.hypot(me.x - A.x, me.z - A.z) > 0.6, `sat beside the other, ${Math.hypot(me.x - A.x, me.z - A.z).toFixed(2)} m from them — side by side, not in one place`)
  await p.evaluate(() => window.__oth.benches.up())
  await p.waitForFunction(() => window.__oth.benches.state.phase === null, { timeout: 8000 }).catch(() => {})
  // (co-op, two pressing SIT on ONE place at the same moment, before either saw the other: the one who goes second —
  //  Benches' `rival`, main.ts: the higher session id — gets up again by himself)
  await others([]); await standBy(A, 0.7)
  await p.evaluate(() => window.__oth.benches.sit())
  await p.evaluate(() => { const B = window.__oth.benches; B.__rival = B.h.rival; B.h.rival = () => true })
  await p.waitForFunction(() => window.__oth.benches.state.phase === null, { timeout: 12000 }).catch(() => {})
  const yielded = await p.evaluate(() => { const o = window.__oth, B = o.benches; B.h.rival = B.__rival; return { phase: B.state.phase, state: o.hero.state } })
  ok(yielded.phase === null && yielded.state === 'move', `two on one place at once: the second gets up again by himself (${yielded.phase ?? 'stood'}, ${yielded.state})`)
  await sleep(600)
  // a chair: one place
  const chair = C.list.find((s) => s.half < 0.7)
  if (ok(!!chair, 'a seat for one (a camp chair) exists')) {
    const [K] = placesOf(chair)
    await others([]); await standBy(K, 0.7)
    ok(near(await offered(), K), 'a chair, free: offered')
    await others([{ x: K.x, z: K.z, r: 0.4 }]); await sleep(500)
    const o2 = await offered()
    ok(!near(o2, K), `a chair, taken: not offered (${o2 ? 'the next seat, ' + Math.hypot(o2.x - K.x, o2.z - K.z).toFixed(2) + ' m off, is' : 'nothing is'})`)
  }
  await others(null)
}

console.log('— 4 · one sat at each kind —')
{
  const nearest = (x, z, f = () => true) => C.list.filter(f).sort((a, c) => Math.hypot(a.x - x, a.z - z) - Math.hypot(c.x - x, c.z - z))[0]
  if (own?.length === 2) await sitShot(placesOf(own[0])[0], 'your own camp')
  await sitShot(placesOf(nearest(C.camp[0].x, C.camp[0].z))[0], 'a campsite')
  await sitShot(placesOf(nearest(C.fires[0].x, C.fires[0].z))[0], 'a Wardens camp')
  await sitShot(placesOf(nearest(C.research[0].x, C.research[0].z, (s) => s.half < 0.7))[0], 'the survey camp chair')
  await sitShot(placesOf(nearest(C.view[0].x, C.view[0].z))[0], 'a viewpoint')
  for (const nm of ['Old Sawmill Lookout', 'Hidden Falls Lookout 2', 'Lakeside Shack Lookout']) { const q = C.looks.find((l) => l.name === nm); if (q) await sitShot(placesOf(nearest(q.x, q.z))[0], nm) }
}

ok(errs.length === 0, `no page errors ${errs.join(' | ')}`)
console.log(fail ? `${fail} FAILED` : 'ALL PASS')
await b.close()
process.exit(fail ? 1 : 0)
