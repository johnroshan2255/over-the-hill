// winchtest.mjs [outDir] — THE WINCH FROM THE SEAT, solo (Winch.ts, 2026-12-10 — the user: "click a key and the mouse
// pointer becomes a small circle and we can point it at trees and tree stumps, so the rope ties a knot there, and we
// click the same button to pull"). At the wheel, by a wood's edge:
//   E: the pointer is out (the circle shown, the mouse off the camera) — nothing hooked yet
//   the mouse over a tree's trunk: the circle closes on it ("Tree · n m"); over one past 25 m: "too far"; over grass: nothing
//   a click: hooked — the knot's ring round the trunk, the line from the winch
//   E: winching in — the car is pulled to the tree (the handbrake off, no throttle); all in: unhooked by itself
//   again, then HOLD E: unhooked
//   a sawn stump the same way (if the woods here have one in reach)
//   Esc with the pointer out: put away, the game not paused
//   node scripts/harness/winchtest.mjs <outdir>   env: PORT (5200), TIER (low), AT=x,z
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'winchshots'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false }
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => { errs.push(e.message); console.log('[pageerror]', e.message) })
await p.goto(`${BASE}/?hour=12&time=0&weather=clear&sound=0&tour=0&tips=0&save=0&tier=${process.env.TIER || 'low'}&solorace=0&intro=0&dpr=fixed`, { waitUntil: 'load', timeout: 120000 })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 600000, polling: 500 })
await sleep(3000)
const wait = async (f, arg, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await p.evaluate(f, arg)) return true; await sleep(120) } return false }
const key = async (code, holdMs = 60) => { await p.keyboard.down(code); await sleep(holdMs); await p.keyboard.up(code) }

// A PLACE: a tree 12 m ahead of the car on easy ground, nothing between (the nearest tree to the car's nose is it)
const spot = await p.evaluate((AT) => {
  const o = window.__oth, T = o.world.trees, d = T.data, m = o.world.map, c = AT ? { x: AT[0], z: AT[1] } : o.car.pos
  let best = null
  for (let i = 0; i < T.count; i++) {
    const x = d[i * 8], z = d[i * 8 + 2], h = d[i * 8 + 3]
    const far = Math.hypot(x - c.x, z - c.z)
    if (far > 900 || h < 6 || T.gone.has(i)) continue
    for (let a = 0; a < 8; a++) {
      const ang = a * 0.785, sx = x + Math.sin(ang) * 12, sz = z + Math.cos(ang) * 12
      // (level, dry, off the trees: no other within 5 m of the car or of the line)
      let flat = Math.abs(m.height(sx, sz) - m.height(x, z)) < 0.7 && m.waterAt(sx, sz) === null
      for (let q = 0; q < 6 && flat; q++) flat = Math.abs(m.height(sx + Math.sin(q) * 7, sz + Math.cos(q) * 7) - m.height(sx, sz)) < 0.35
      for (let k = 1; k < 6 && flat; k++) flat = Math.abs(m.height(x + (sx - x) * k / 6, z + (sz - z) * k / 6) - m.height(x, z)) < 0.8
      if (!flat) continue
      let clear = true
      for (let j = 0; j < T.count && clear; j++) {
        if (j === i) continue
        const jx = d[j * 8], jz = d[j * 8 + 2]
        if (Math.abs(jx - x) > 20 || Math.abs(jz - z) > 20) continue
        for (let k = 1; k <= 6 && clear; k++) if (Math.hypot(jx - (x + (sx - x) * k / 6), jz - (z + (sz - z) * k / 6)) < 4) clear = false
      }
      if (clear && (!best || far < best.far)) best = { far, i, tx: x, tz: z, h, sx, sz, heading: Math.atan2(sx - x, sz - z) }
    }
  }
  return best
}, process.env.AT ? process.env.AT.split(',').map(Number) : null)
if (!spot) { console.log('no place found'); await b.close(); process.exit(1) }
console.log(`  the tree ${spot.i} at (${spot.tx.toFixed(0)}, ${spot.tz.toFixed(0)}), ${spot.h.toFixed(1)} m tall; the car 12 m off`)
const place = (s) => p.evaluate((s) => { const o = window.__oth; o.car.physics.follow(s.sx, s.sz); o.car.placeAt(s.sx, s.sz, s.heading) }, s)
await place(spot)
await sleep(2500)
console.log('  the car stands:', JSON.stringify(await p.evaluate(() => ({ kmh: +window.__oth.car.speedKmh.toFixed(1), gear: window.__oth.car.gearLabel ?? null }))))
// (where a world point is on the screen)
const scr = (x, y, z) => p.evaluate((x, y, z) => { const o = window.__oth, c = o.camera, M = c.matrixWorldInverse.elements, P = c.projectionMatrix.elements
  const vx = M[0] * x + M[4] * y + M[8] * z + M[12], vy = M[1] * x + M[5] * y + M[9] * z + M[13], vz = M[2] * x + M[6] * y + M[10] * z + M[14], w = -vz
  return { x: (P[0] * vx + P[8] * vz) / w * 0.5 * innerWidth + innerWidth / 2, y: -(P[5] * vy + P[9] * vz) / w * 0.5 * innerHeight + innerHeight / 2, front: vz < 0 } }, x, y, z)
const W = () => p.evaluate(() => { const w = window.__oth.winch, c = window.__oth.car; return { state: w.state, len: +w.len.toFixed(2), reel: w.reel, pointed: w.pointed, hooked: w.hooked, lines: w.lines.filter((l) => l.mesh.visible).length, loops: w.loops.filter((l) => l.mesh.visible).length, hooks: w.hooks.filter((m) => m.visible).length, x: c.pos.x, z: c.pos.z, kmh: c.speedKmh, aimClass: document.querySelector('.oth-winch-aim').className, label: document.querySelector('.oth-winch-aim span').textContent, prompt: w.prompt() } })
const gy = await p.evaluate((s) => window.__oth.height(s.tx, s.tz), spot)

// 1. E: the pointer out
await key('KeyE')
await sleep(400)
let w = await W()
check(w.state === 'aim' && /\bon\b/.test(w.aimClass), `E: the pointer is out (${w.state}, "${w.aimClass}"; the prompt: "${w.prompt?.join(' ')}")`)
check(await p.evaluate(() => getComputedStyle(document.querySelector('canvas')).cursor === 'none' && !document.pointerLockElement), 'the system cursor hidden over the game, the mouse off the camera')
// (ITS COST while the pointer is out: what the line could go on looked for every 220 ms — every tree's place read —,
//  the pointer matched to them every frame; nothing of it when the winch is put away)
console.log('  ' + await p.evaluate(() => { const w = window.__oth.winch, T = window.__oth.world.trees; let t0 = performance.now(); for (let i = 0; i < 40; i++) w.gather(); const g = (performance.now() - t0) / 40; t0 = performance.now(); for (let i = 0; i < 400; i++) w.point(); const pt = (performance.now() - t0) / 400; return `the pointer's cost: the look round ${g.toFixed(2)} ms (${T.count} trees; 4.5 times a second = ${(g * 4.5 / 60).toFixed(3)} ms a frame at 60), the match ${pt.toFixed(3)} ms a frame (${w.cands.length} things in reach)` }))
// over the grass, well off anything
await p.mouse.move(640, 700)
await sleep(350)
w = await W()
check(!w.pointed && !/ok|far/.test(w.aimClass), `over the ground: nothing (${JSON.stringify(w.pointed)})`)
// over the trunk
const t1 = await scr(spot.tx, gy + 1.0, spot.tz)
await p.mouse.move(t1.x, t1.y, { steps: 6 })
await sleep(400)
w = await W()
check(w.pointed?.what === 'Tree' && w.pointed.ok && /\bok\b/.test(w.aimClass), `over the trunk: the circle closes on it ("${w.label}", ${JSON.stringify(w.pointed)})`)
await p.screenshot({ path: `${out}/1-aim-tree.png` })
// a tree too far (26–36 m from the winch), if one is in view
const farTree = await p.evaluate(() => { const o = window.__oth, w = o.winch; return w.cands.filter((c) => c.what === 'Tree' && c.run > 26.5).map((c) => ({ x: c.x, y: c.y + 1, z: c.z, run: c.run })) })
let saidFar = null
for (const f of farTree) { const s = await scr(f.x, f.y, f.z); if (!s.front || s.x < 20 || s.x > 1260 || s.y < 20 || s.y > 700) continue; await p.mouse.move(s.x, s.y, { steps: 4 }); await sleep(350); const q = await W(); if (q.pointed && !q.pointed.ok) { saidFar = q; break } }
if (saidFar) check(/\bfar\b/.test(saidFar.aimClass) && /too far/i.test(saidFar.label), `a tree past the line's length: "${saidFar.label}"`)
else console.log('  (no tree past 25 m in view here — the "too far" not shown)')
// 2. the click: hooked, the knot
await p.mouse.move(t1.x, t1.y, { steps: 4 })
await sleep(300)
await p.mouse.down(); await sleep(40); await p.mouse.up()
await sleep(900)
w = await W()
// (the tree it took: the one under the pointer nearest the camera — another may stand before the one aimed at)
if (w.hooked) { const t = await p.evaluate((h) => window.__oth.treeNear(h.x, h.z, 3, -1, 0), w.hooked); if (t && Math.hypot(t.x - spot.tx, t.z - spot.tz) > 1) { console.log(`  (a nearer tree stood under the pointer: that one, ${Math.hypot(t.x - spot.tx, t.z - spot.tz).toFixed(1)} m from the one aimed at)`); spot.tx = t.x; spot.tz = t.z } }
const gy2 = await p.evaluate((s) => window.__oth.height(s.tx, s.tz), spot)
check(w.state === 'hooked' && w.hooked?.kind === 'tree' && Math.hypot(w.hooked.x - spot.tx, w.hooked.z - spot.tz) < 1.2 && w.len < 25, `a click: hooked round the tree (${JSON.stringify(w.hooked)}, the line ${w.len} m)`)
check(w.lines === 1 && w.loops === 1 && w.hooks === 1, `drawn: the line, the knot's ring, the hook (${w.lines} / ${w.loops} / ${w.hooks})`)
check(!/\bon\b/.test(w.aimClass), 'the pointer put away')
await p.screenshot({ path: `${out}/2-hooked.png` })
// (the knot close: from beside the trunk)
await p.evaluate((s, gy) => { const o = window.__oth; o.camAt([s.tx + 1.6, gy + 1.5, s.tz + 1.6, s.tx, gy + 0.8, s.tz]) }, spot, gy2)
await sleep(500)
await p.screenshot({ path: `${out}/2b-knot.png` })
await p.evaluate(() => window.__oth.camAt())
// 3. E: winch in — the car pulled to the tree
const before = await W()
await key('KeyE')
await sleep(300)
check((await W()).reel, 'E: the drum pulls in')
await sleep(6000)
w = await W()
const moved = Math.hypot(w.x - before.x, w.z - before.z), nearer = Math.hypot(before.x - spot.tx, before.z - spot.tz) - Math.hypot(w.x - spot.tx, w.z - spot.tz)
check(nearer > 2.5, `6 s of winch: the car pulled ${nearer.toFixed(2)} m nearer the tree (moved ${moved.toFixed(2)} m, the line ${w.len} m)`)
await p.screenshot({ path: `${out}/3-winching.png` })
// all in: lets go by itself
const off = await wait(() => window.__oth.winch.state === 'stowed' || !window.__oth.winch.reel, null, 20000)
w = await W()
check(off && (w.state === 'stowed' ? w.lines === 0 && w.loops === 0 : !w.reel), `all in: unhooked by itself — or stalled against it, the drum stopped (${w.state}, the line ${w.len} m, ${w.lines} lines, ${w.loops} rings, ${w.hooks} hook)`)
if (w.state !== 'stowed') { await key('KeyE', 800); await sleep(300) }
check(Math.hypot(w.x - spot.tx, w.z - spot.tz) < 7, `the car is at the tree (${Math.hypot(w.x - spot.tx, w.z - spot.tz).toFixed(1)} m from its trunk)`)
// 4. again from 12 m, then HOLD E: unhooked
await place(spot)
await sleep(2500)
await key('KeyE')
await sleep(300)
const t2 = await scr(spot.tx, gy + 1.0, spot.tz)
await p.mouse.move(t2.x, t2.y, { steps: 4 })
await sleep(350)
await p.mouse.down(); await sleep(40); await p.mouse.up()
await sleep(700)
check((await W()).state === 'hooked', 'hooked again')
await key('KeyE', 800)
await sleep(300)
w = await W()
check(w.state === 'stowed' && !w.reel, `E held: unhooked (${w.state})`)
// 5. Esc with the pointer out: put away, not paused
await key('KeyE')
await sleep(300)
await key('Escape')
await sleep(400)
check((await W()).state === 'stowed' && !(await p.evaluate(() => !!document.querySelector('.oh-front'))), 'Esc: the pointer put away, the game not paused')
// 6. a sawn stump, if the woods have one near: the car put 8 m from it
const stump = await p.evaluate((s) => { const o = window.__oth, S = o.world.clutter?.stumpsNear(s.tx, s.tz, 260, []) ?? [], m = o.world.map, T = o.world.trees, d = T.data
  let best = null
  for (let i = 0; i < S.length; i += 4) for (let a = 0; a < 8; a++) {
    const x = S[i], z = S[i + 2], sx = x + Math.sin(a * 0.785) * 8, sz = z + Math.cos(a * 0.785) * 8
    if (Math.abs(m.height(sx, sz) - S[i + 1]) > 0.6) continue
    let clear = true
    for (let j = 0; j < T.count && clear; j++) { const jx = d[j * 8], jz = d[j * 8 + 2]; if (Math.abs(jx - x) > 14 || Math.abs(jz - z) > 14) continue; for (let k = 0; k <= 5 && clear; k++) if (Math.hypot(jx - (x + (sx - x) * k / 5), jz - (z + (sz - z) * k / 5)) < 3.2) clear = false }
    const far = Math.hypot(x - s.tx, z - s.tz)
    if (clear && (!best || far < best.far)) best = { far, tx: x, tz: z, y: S[i + 1], k: S[i + 3], sx, sz, heading: Math.atan2(sx - x, sz - z) }
  }
  return best }, spot)
if (!stump) console.log('  (no sawn stump with a clear way to it within 260 m — not tried)')
else {
  await place(stump)
  await sleep(2500)
  await key('KeyE')
  await sleep(400)
  const s1 = await scr(stump.tx, stump.y + 0.25, stump.tz)
  await p.mouse.move(s1.x, s1.y, { steps: 4 })
  await sleep(400)
  w = await W()
  check(w.pointed?.what === 'Stump' && w.pointed.ok, `over a sawn stump: "${w.label}"`)
  await p.screenshot({ path: `${out}/6-aim-stump.png` })
  await p.mouse.down(); await sleep(40); await p.mouse.up()
  await sleep(900)
  w = await W()
  check(w.state === 'hooked' && w.hooked?.kind === 'stump' && w.loops === 1, `hooked round the stump (${JSON.stringify(w.hooked)}, rings ${w.loops})`)
  await p.evaluate((s) => window.__oth.camAt([s.tx + 1.3, s.y + 0.9, s.tz + 1.3, s.tx, s.y + 0.2, s.tz]), stump)
  await sleep(500)
  await p.screenshot({ path: `${out}/6b-stump-knot.png` })
  await p.evaluate(() => window.__oth.camAt())
  await key('KeyE', 800)
  await sleep(300)
  check((await W()).state === 'stowed', 'unhooked from the stump')
}
check(errs.length === 0, `no page errors (${errs.length})`)
await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
