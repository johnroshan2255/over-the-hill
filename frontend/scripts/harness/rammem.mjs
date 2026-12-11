// rammem.mjs — NOTHING BUILDS UP AS CARS ARE RAMMED (2026-12-11 — the user: "check any build-up is happening and filling
// up RAM … any 4 GB RAM laptop can play it" — docs/PUSH.md §5). Solo, the friend in his car; ROUNDS rounds of RAMS rams
// each (your car set 12 m off his side and sent at him — his car a car of the physics for the blow, then his driving's
// again: the two solids swapped each time); after each round, a full GC and then
//   the physics world's bodies and colliders (a body or a collider left behind each meeting would show here first)
//   the JS heap (performance.memory, after GC), the GPU's memory (PlayCanvas's count — __oth.vram)
//   the RAM of this Chrome's processes — the page's renderer and the GPU process (ps: rss, MB) — where Rapier's WASM
//     memory is (it never shrinks: a leak there shows as a climb)
// Passes when the last round's are no higher than the second's (the first warms things: his sim made, the dents'
// pieces), a little slack — the browser's own.
//   node scripts/harness/rammem.mjs     env: PORT (5200), ROUNDS (6), RAMS (5), TIER (low), Q (more params, e.g. compkeep=0)
import puppeteer from 'puppeteer-core'
import { execSync } from 'node:child_process'
import os from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const ROUNDS = +(process.env.ROUNDS || 6), RAMS = +(process.env.RAMS || 5)
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'rammem-'))
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, userDataDir: prof, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio', '--enable-precise-memory-info'], defaultViewport: { width: 1280, height: 720 } })
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { try { await b.close() } catch {} process.exit(130) })
let ok = true
const check = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) ok = false }
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=${process.env.TIER || 'low'}&hour=14&time=0&save=0&sound=0&tips=0&tour=0&solorace=0&intro=0&companion=friend${process.env.Q ? `&${process.env.Q}` : ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.companion && window.__oth.car?.sim, { timeout: 240000, polling: 500 })
await sleep(3000)
const cdp = await p.createCDPSession()
await cdp.send('HeapProfiler.enable')
// (this Chrome's processes, by its own profile folder: the renderers and the GPU process)
const rss = () => {
  // (Windows has no ps: chrome.exe's processes by CIM — the working set, as rss — as "<KB> <command line>" lines)
  const out = process.platform === 'win32'
    ? [].concat(JSON.parse(execSync(`powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"Name='chrome.exe'\\" | Select-Object WorkingSetSize,CommandLine | ConvertTo-Json -Compress"`, { maxBuffer: 1 << 26 }).toString() || '[]'))
        .map((r) => `${Math.round(r.WorkingSetSize / 1024)} ${r.CommandLine || ''}`).filter((l) => l.includes(prof))
    : execSync('ps -axo rss=,command=', { maxBuffer: 1 << 26 }).toString().split('\n').filter((l) => l.includes(prof))
  let page = 0, gpu = 0
  for (const l of out) { const kb = +l.trim().split(/\s+/)[0]; if (l.includes('--type=renderer')) page += kb; else if (l.includes('--type=gpu-process')) gpu += kb }
  return { page: Math.round(page / 1024), gpu: Math.round(gpu / 1024) }
}
const measure = async () => {
  await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('HeapProfiler.collectGarbage'); await sleep(500)
  const m = await p.evaluate(() => { const o = window.__oth, w = o.physics.pw.world, c = o.companion; return { bodies: w.bodies.len(), colliders: w.colliders.len(), heap: Math.round(performance.memory.usedJSHeapSize / 1e6), vram: Math.round((o.vram?.total ?? o.vram ?? 0) / 1e6), sim: !!c.sim, kept: !!c.kept, kin: !!c.kin } })
  return { ...m, ...rss() }
}
const key = async (code, ms = 120) => { await p.keyboard.down(code); await sleep(ms); await p.keyboard.up(code) }
const look = () => p.evaluate(() => window.__oth.companion.mode)
const footIs = async (v) => { for (let i = 0; i < 100 && !(await p.evaluate((v) => { const o = window.__oth; return o.onFoot === v && (!v || o.hero.state === 'move') }, v)); i++) await sleep(250); await sleep(v ? 1500 : 600) }
// (to the bays' open turf; him into his own car)
const CAR = { x: -438.3, z: -1261.8, h: -1.919 }, F = [-Math.sin(CAR.h), -Math.cos(CAR.h)]
await p.evaluate((q) => { const o = window.__oth; o.car.physics.follow(q.x, q.z); o.car.placeAt(q.x, q.z, q.h) }, { x: CAR.x + F[0] * 40, z: CAR.z + F[1] * 40, h: CAR.h })
await sleep(4000)
await key('KeyF'); await footIs(true)
for (let i = 0; i < 40 && (await look()) !== 'foot'; i++) await sleep(500)
await sleep(1000)
await p.evaluate(() => { const o = window.__oth, y = o.youPos(); o.companion.standAt(y.x + 25, y.z + 18) })
await key('KeyF'); await footIs(false)
await p.keyboard.down('KeyW')
for (let i = 0; i < 30 && (await look()) !== 'car'; i++) await sleep(500)
await sleep(1500)
await p.keyboard.up('KeyW')
await p.keyboard.down('Space'); await sleep(1500); await p.keyboard.up('Space')
check((await look()) === 'car', `he is in his own car (${await look()})`)
const home = await p.evaluate(() => { const t = window.__oth.car.sim.body.translation(); return { x: t.x, z: t.z } })
const ram = () => p.evaluate((home) => {
  const o = window.__oth, b = o.car.sim.body, C = o.companion, H = C.car.root.position, t = b.translation(), hy = C.carYaw, fx = -Math.sin(hy), fz = -Math.cos(hy)
  // (from the side of his that is toward where this began — the two never wander off the turf)
  const s = (home.x - H.x) * -fz + (home.z - H.z) * fx >= 0 ? 1 : -1
  const x = H.x - fz * 12 * s, z = H.z + fx * 12 * s, ux = fz * s, uz = -fx * s, yaw = Math.atan2(-ux, -uz)
  b.setTranslation({ x, y: t.y - o.height(t.x, t.z) + o.height(x, z), z }, true); b.setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true); b.setLinvel({ x: ux * 12, y: 0, z: uz * 12 }, true)
}, home)
const rows = []
rows.push(await measure())
console.log(`start    ${JSON.stringify(rows[0])}`)
let sims = 0
for (let r = 1; r <= ROUNDS; r++) {
  for (let i = 0; i < RAMS; i++) {
    const pre = await p.evaluate(() => { const c = window.__oth.companion, P = c.carP; return { x: P.x, z: P.z, mode: c.mode, scriptT: +c.scriptT.toFixed(1), v: +c.carSpeed.toFixed(1), knockT: +c.knockT.toFixed(2) } })
    await ram()
    let seen = false, minV = 99
    for (let k = 0; k < 10; k++) { await sleep(150); const q = await p.evaluate(() => [!!window.__oth.companion.sim, Math.abs(window.__oth.car.speedKmh)]); seen ||= q[0]; minV = Math.min(minV, q[1]) }
    if (seen) sims++
    if (process.env.DBG) console.log('      ' + JSON.stringify({ ...pre, x: undefined, z: undefined, seen, yourLeast: +minV.toFixed(1), moved: +(await p.evaluate((pre) => { const P = window.__oth.companion.carP; return Math.hypot(P.x - pre.x, P.z - pre.z) }, pre)).toFixed(2) }))
    // (till his car is his driving's again — at rest, yours stopped)
    for (let k = 0; k < 30 && (await p.evaluate(() => !!window.__oth.companion.sim || Math.abs(window.__oth.car.speedKmh) > 1)); k++) await sleep(400)
  }
  rows.push(await measure())
  console.log(`round ${r}  ${JSON.stringify(rows[r])}`)
}
const a = rows[Math.min(2, ROUNDS)], z = rows[ROUNDS]
check(sims >= ROUNDS * RAMS * 0.8, `his car a car of the physics at the blows (${sims} of ${ROUNDS * RAMS})`)
check(z.bodies <= a.bodies + 2 && z.colliders <= a.colliders + 12, `no body or collider left behind: ${a.bodies} → ${z.bodies} bodies, ${a.colliders} → ${z.colliders} colliders (round ${Math.min(2, ROUNDS)} → ${ROUNDS})`)
check(z.heap <= a.heap + 8, `the JS heap level after GC: ${a.heap} → ${z.heap} MB`)
check(z.vram <= a.vram + 4, `the GPU's memory level: ${a.vram} → ${z.vram} MB`)
check(z.page <= a.page + 40, `the page's process level: ${a.page} → ${z.page} MB of RAM (the GPU process ${a.gpu} → ${z.gpu})`)
check(!errs.length, `no page errors${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`)
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
await b.close()
try { fs.rmSync(prof, { recursive: true, force: true }) } catch {}
process.exit(ok ? 0 : 1)
