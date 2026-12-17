// dentcost.mjs — WHAT A DENT COSTS (2026-12-13 — the user: "I hit another player's car and the fps dropped to 60 from
// 143"; a profile: Damage.dent / facing — 10–26 ms a blow, on your car AND on the other's copy): CAR (offroader) built,
// the same 12 blows round it — each one's time, the first's (the facing field) apart — and a FINGERPRINT of the shell
// after (its positions and normals summed): the same before and after a change means the dents are the same in every
// game. env: GAME (http://localhost:5200), CAR
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const GAME = process.env.GAME || 'http://localhost:5200'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-dc-'))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, userDataDir: dir, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--window-size=960,540', '--mute-audio'], defaultViewport: { width: 960, height: 540 } })
const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message))
await p.goto(`${GAME}/?save=0&intro=0&sound=0&report=0&tier=low&tips=0&tour=0&solorace=0&companion=0${process.env.CAR ? `&car=${process.env.CAR}` : ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => performance.getEntriesByName('oth:warm-done').length, { timeout: 400000, polling: 200 })
await p.evaluate(() => [...document.querySelectorAll('button.oh-item')].find((x) => /^(Play|New start|Continue)/i.test(x.textContent))?.click())
await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length, { timeout: 200000, polling: 200 })
await new Promise((r) => setTimeout(r, 4000))
const cdp = process.env.PROF ? await p.target().createCDPSession() : null
if (cdp) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 50 }); await cdp.send('Profiler.start') }
const first = await p.evaluate(async () => { const o = window.__oth, d = o.car.damage; const out = []; for (const dv of [14, 16, 18]) { const g = []; let t0 = performance.now(); d.hit(0, 0.6, -2.1, 0, 0, 1, dv, "crash"); await new Promise((res) => { let n = 0; const f = (t) => { g.push(t - t0); t0 = t; if (++n < 90) requestAnimationFrame(f); else res() }; requestAnimationFrame(f) }); out.push(+Math.max(...g).toFixed(1)); d.repair(); await new Promise((r) => setTimeout(r, 800)) } return out })
console.log("the longest frame after the 1st, 2nd, 3rd blow of the game:", JSON.stringify(first))
const r = await p.evaluate(async () => {
  const o = window.__oth, d = o.car.damage
  d.repair()
  // (the field built while idle — or not yet: given a second)
  await new Promise((res) => setTimeout(res, 1500))
  const M = d.meshes, verts = M.reduce((s, m) => s + m.pos.length / 3, 0)
  const blows = [[0, 0.6, -2.1, 0, 0, 1, 14], [0.9, 0.7, -1.2, -1, 0, 0.2, 12], [-0.9, 0.7, 0.3, 1, 0, 0, 16], [0, 0.6, 2.2, 0, 0, -1, 10], [0.9, 1.1, 0.9, -1, -0.2, 0, 22], [-0.8, 0.5, -1.6, 0.7, 0, 0.7, 9], [0, 1.6, 0, 0, -1, 0, 18], [0.95, 0.6, 1.8, -0.8, 0, -0.6, 25], [-0.95, 0.9, -0.5, 1, 0, 0, 30], [0, 0.6, -2.1, 0, 0, 1, 20], [0.5, 0.8, -2.0, -0.3, 0, 1, 8], [-0.5, 0.8, 2.1, 0.3, 0, -1, 13]]
  const t = []
  for (const [x, y, z, dx, dy, dz, dv] of blows) { const l = Math.hypot(dx, dy, dz), t0 = performance.now(); d.hit(x, y, z, dx / l, dy / l, dz / l, dv, 'crash'); t.push(+(performance.now() - t0).toFixed(2)) }
  // (2026-12-13: the dents are worked through over frames — CarDamage.work: the frames till they're done, the longest)
  const gaps = []; let drainF = 0
  if (d.jobs) await new Promise((res) => { let t0 = performance.now(); const f = (tt) => { gaps.push(tt - t0); t0 = tt; drainF++; if (d.jobs.length && drainF < 2000) requestAnimationFrame(f); else res() }; requestAnimationFrame(f) })
  gaps.shift()
  let sp = 0, sn = 0
  for (const m of M) { for (let i = 0; i < m.pos.length; i++) sp += m.pos[i] * ((i % 7) + 1); for (let i = 0; i < m.nor.length; i++) if (!m.gone?.[(i / 3) | 0]) sn += m.nor[i] * ((i % 5) + 1) }
  const out = { meshes: M.length, verts, times: t, sum: +t.reduce((a, b) => a + b, 0).toFixed(1), drainFrames: drainF, longest: +Math.max(0, ...gaps).toFixed(1), pos: sp.toFixed(3), nor: sn.toFixed(2) }
  d.repair()
  return out
})
console.log(JSON.stringify(r))
if (cdp) {
  const { profile } = await cdp.send('Profiler.stop')
  const byId = new Map(profile.nodes.map((n) => [n.id, n])), parent = new Map()
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id)
  const key = (n) => { const fr = n.callFrame; return `${fr.functionName || '(anon)'} ${(fr.url || '').split('/').pop().split('?')[0]}:${fr.lineNumber + 1}` }
  // (inclusive, only samples under CarDamage.hit)
  const incl = new Map(), self = new Map()
  profile.samples.forEach((id, i) => {
    const d = profile.timeDeltas[i] ?? 0, chain = []; let n = id
    while (n != null) { chain.push(key(byId.get(n))); n = parent.get(n) }
    if (!chain.some((k) => k.startsWith('hit Damage.ts'))) return
    self.set(chain[0], (self.get(chain[0]) ?? 0) + d)
    for (const k of new Set(chain)) incl.set(k, (incl.get(k) ?? 0) + d)
  })
  // (the stretches of work over 12 ms — a long frame — and what they went on, inclusive)
  { const idle = (id) => /^\((idle|program)\)$/.test(byId.get(id).callFrame.functionName), runs = []; let cur = null
    profile.samples.forEach((id, k) => { const d = profile.timeDeltas[k] ?? 0; if (idle(id)) { if (cur) { runs.push(cur); cur = null } return } (cur ??= { ms: 0, ids: [] }); cur.ms += d / 1000; cur.ids.push([id, d]) })
    for (const r of runs.filter((r) => r.ms > 12).sort((x, y) => y.ms - x.ms).slice(0, 2)) {
      const inc = new Map()
      for (const [id, d] of r.ids) { const seen = new Set(); let n = id; while (n != null) { const k = key(byId.get(n)); if (!seen.has(k)) { seen.add(k); inc.set(k, (inc.get(k) ?? 0) + d) } n = parent.get(n) } }
      console.log(`a stretch of ${r.ms.toFixed(1)} ms:`); for (const [k, v] of [...inc].filter(([k]) => !/^\(root\)/.test(k)).sort((x, y) => y[1] - x[1]).slice(0, 18)) console.log(`  ${(v / 1000).toFixed(1).padStart(6)}  ${k}`)
    } }
  console.log('inclusive under hit:'); for (const [k, v] of [...incl].sort((x, y) => y[1] - x[1]).slice(0, 25)) console.log(`  ${(v / 1000).toFixed(1).padStart(6)}  ${k}`)
  console.log('self under hit:'); for (const [k, v] of [...self].sort((x, y) => y[1] - x[1]).slice(0, 15)) console.log(`  ${(v / 1000).toFixed(1).padStart(6)}  ${k}`)
}
console.log('errors', errs.length, errs.slice(0, 3).join(' | '))
await b.close()
