// gpuab2.mjs view[,view…] [rounds] [extra] — a bake's GPU A/B on the GPU's OWN CLOCK (WebGPU timestamp queries, as
// gpuprof.mjs): this checkout's server (PORT, 5210) beside another's (OLD, 5211 — e.g. the last commit's ground, a
// `git worktree add` with its own `npm install`); one browser, one page a side, brought to the front in turn (only the
// front tab draws), `rounds` windows of 120 frames each; the medians and new − old. Holds up on a busy machine far
// better than wall-clock (abq.mjs). PARTS=a,b: each of those parts hidden in turn, both sides — what it costs on each.
//   node scripts/harness/gpuab2.mjs mire,omeadow 5 "mobile=1"        PARTS=terrain,grass node scripts/harness/gpuab2.mjs mire
import puppeteer from 'puppeteer-core'
const views = (process.argv[2] || 'mire').split(',')
const rounds = Number(process.argv[3] || 5)
const extra = process.argv[4] ? `&${process.argv[4]}` : ''
const tier = process.env.TIER || 'ultra'
const ports = [process.env.PORT || 5210, process.env.OLD || 5211]
const parts = process.env.PARTS ? process.env.PARTS.split(',') : []
// (EXTRA_OLD: the second side's own switches instead — e.g. OLD=5210 EXTRA_OLD="mobile=1&tcut=relief": one server, two switch sets)
const extraOld = process.env.EXTRA_OLD !== undefined ? `&${process.env.EXTRA_OLD}` : null
const V = { spawn: [true], mire: [false, 3353.9, -2905.0, 9, 0.7, -0.2], omeadow: [false, 211.2, 3306.9, 2.4, 2.9, -0.06], orocks: [false, 3374.5, -52.7, 2.4, 2.6, -0.05], town: [false, 3025.3, -3161.7, 3, 0.785, -0.02],
  ocrop: [false, 4540, -1800, 3, 3.1, -0.1], oroad: [false, -4203.7, -4388.3, 3, 2.356, -0.08], canyon: [false, -3523.0, -2881.0, 6, 2.1396, -0.25], oair: [false, -1190, 3330, 400, 0, -0.55],
  osnow: [false, 2881.7, -4202.4, 6, 1.0, -0.1], obog: [false, -3509.3, 3156.4, 2.4, 2.6, -0.05], wtree: [false, 3801.6, 4848.2, 8, 2.2, 0.25], gorge: [false, -4520, -1600, 35, 2.35, -0.45], tarn: [false, 5430, -4020, 30, 2.356, -0.35] }
const CHROME = process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new',
  args: ['--disable-gpu-vsync', '--disable-frame-rate-limit', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--enable-dawn-features=allow_unsafe_apis', '--disable-dawn-features=timestamp_quantization', '--window-size=1920,1080', '--mute-audio'],
  defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: 1 } })
const gpu = (p, n = 120) => p.evaluate((n) => new Promise((res) => {
  const pr = window.__pc.AppBase.getApplication().graphicsDevice.gpuProfiler, f = []
  let k = 0
  const tick = () => {
    if (++k > 4) { const t = pr.frameTime; if (t) f.push(t) }
    if (f.length < n) requestAnimationFrame(tick)
    else { f.sort((a, b) => a - b); res(f[f.length >> 1]) }
  }
  requestAnimationFrame(tick)
}), n)
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1] }
const show = (part, on) => (p) => p.evaluate((n, on) => { const o = window.__oth.parts()[n]; if (o) o.visible = on }, part, on)
// RAND=n (SEED=s, UP=m — 2.4): n spots spread over the outland (out of the box by 200 m, in from the play's edge by
// 250 m), a car's height over each side's own ground, a random bearing, looking a little down: the same spots on both,
// interleaved, the GPU's median of 90 frames each; then the mean, the median, and how many spots cost more by > 0.02 ms.
// The fair test of a reshaped ground: a fixed camera over a new shape sees other things.
if (process.env.RAND) {
  let s = Number(process.env.SEED || 1) >>> 0
  const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
  const spots = []
  while (spots.length < Number(process.env.RAND)) {
    const x = (rnd() * 2 - 1) * 5894, z = (rnd() * 2 - 1) * 5894
    if (Math.max(Math.abs(x), Math.abs(z)) < 2248) continue
    spots.push([x, z, rnd() * 6.283, -0.03 - rnd() * 0.12])
  }
  const pages = []
  for (const port of ports) {
    const p = await b.newPage()
    p.on('pageerror', (e) => console.log(`  [${port}] page error: ${e.message.slice(0, 200)}`))
    await p.goto(`http://localhost:${port}/?tier=${tier}&hour=12&dpr=fixed&time=0&weather=clear&world=valley&sound=0&save=0&api=webgpu${extra}`, { waitUntil: 'load' })
    await p.bringToFront()
    await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 180000, polling: 250 })
    await p.waitForFunction(() => window.__oth.outlandPlaced !== false, { timeout: 300000, polling: 250 })
    await p.evaluate(() => { window.__pc.AppBase.getApplication().graphicsDevice.gpuProfiler.enabled = true })
    pages.push(p)
  }
  const up = Number(process.env.UP || 2.4), d = []
  for (const [k, [x, z, yaw, pitch]] of spots.entries()) {
    const t = [0, 0]
    for (let r = 0; r < 2; r++) for (let i = 0; i < 2; i++) {
      await pages[i].bringToFront()
      if (r === 0) await pages[i].evaluate((x, z, up, yaw, pitch) => window.__oth.view(x, z, up, yaw, pitch), x, z, up, yaw, pitch)
      await new Promise((res) => setTimeout(res, r === 0 ? 3000 : 600))
      t[i] += (await gpu(pages[i], 90)) / 2
    }
    d.push(t[0] - t[1])
    console.log(`spot ${String(k).padStart(3)} ${x.toFixed(0).padStart(6)},${z.toFixed(0).padStart(6)}  new ${t[0].toFixed(3)}  old ${t[1].toFixed(3)}  ${t[0] - t[1] >= 0 ? '+' : ''}${(t[0] - t[1]).toFixed(3)}`)
  }
  const mean = d.reduce((a, b) => a + b, 0) / d.length
  console.log(`${d.length} spots: mean ${mean >= 0 ? '+' : ''}${mean.toFixed(4)} ms, median ${med(d) >= 0 ? '+' : ''}${med(d).toFixed(4)}; dearer by > 0.02: ${d.filter((x) => x > 0.02).length}, cheaper by > 0.02: ${d.filter((x) => x < -0.02).length}; worst +${Math.max(...d).toFixed(3)}, best ${Math.min(...d).toFixed(3)}`)
  await b.close()
  process.exit(0)
}
for (const view of views) {
  // (a view may be x:z:up:yaw:pitch — e.g. one of RAND's spots)
  const v = V[view] ?? [false, ...view.split(':').map(Number)]
  const pages = []
  for (const [pi, port] of ports.entries()) {
    const p = await b.newPage()
    p.on('pageerror', (e) => console.log(`  [${port}] page error: ${e.message.slice(0, 200)}`))
    await p.goto(`http://localhost:${port}/?tier=${tier}&hour=12&dpr=fixed&time=0&weather=clear&world=valley&sound=0&save=0&api=webgpu${pi && extraOld !== null ? extraOld : extra}`, { waitUntil: 'load' })
    await p.bringToFront()
    await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 180000, polling: 250 })
    await p.waitForFunction(() => window.__oth.outlandPlaced !== false, { timeout: 300000, polling: 250 })
    await p.evaluate((v) => { const o = window.__oth; if (v[0]) o.drive(true); else o.view(v[1], v[2], v[3], v[4], v[5]) }, v)
    await p.evaluate(() => { window.__pc.AppBase.getApplication().graphicsDevice.gpuProfiler.enabled = true })
    pages.push(p)
  }
  const run = async (label, before) => {
    const res = [[], []]
    for (let r = 0; r < rounds; r++) for (let i = 0; i < 2; i++) {
      await pages[i].bringToFront()
      if (before) await before(pages[i])
      await new Promise((res) => setTimeout(res, r === 0 ? 2500 : 700))
      res[i].push(await gpu(pages[i]))
    }
    const [n, o] = res.map(med)
    console.log(`${view.padEnd(8)} ${label.padEnd(16)} new ${n.toFixed(3)}  old ${o.toFixed(3)}  new−old ${n - o >= 0 ? '+' : ''}${(n - o).toFixed(3)} ms   [${res[0].map((x) => x.toFixed(2)).join(' ')} | ${res[1].map((x) => x.toFixed(2)).join(' ')}]`)
    return [n, o]
  }
  const all = await run('all', null)
  // (each render pass's GPU time, averaged over 120 frames, each side — PASSES=1)
  if (process.env.PASSES) {
    const pt = []
    for (const p of pages) {
      await p.bringToFront(); await new Promise((r) => setTimeout(r, 1500))
      pt.push(await p.evaluate(() => new Promise((res) => {
        const pr = window.__pc.AppBase.getApplication().graphicsDevice.gpuProfiler, acc = {}
        let k = 0, n = 0
        const tick = () => { if (++k > 4) { n++; for (const [a, v] of pr.passTimings) acc[a] = (acc[a] ?? 0) + v } if (n < 120) requestAnimationFrame(tick); else { for (const a in acc) acc[a] /= n; res(acc) } }
        requestAnimationFrame(tick)
      })))
    }
    for (const a of new Set([...Object.keys(pt[0]), ...Object.keys(pt[1])])) { const n = pt[0][a] ?? 0, o = pt[1][a] ?? 0; if (Math.max(n, o) > 0.005) console.log(`${''.padEnd(8)} pass ${a.padEnd(28)} new ${n.toFixed(3)}  old ${o.toFixed(3)}  Δ ${(n - o).toFixed(3)}`) }
  }
  // (what each side draws: the draws, triangles, the ground's patches, the grass's blades)
  const st = []
  for (const p of pages) { await p.bringToFront(); await new Promise((r) => setTimeout(r, 500)); st.push(await p.evaluate(() => { const s = window.__oth.stats(); return `draws ${s.draws}  tris ${(s.tris / 1000).toFixed(0)}k  patches ${s.patches}  blades ${(s.blades / 1000).toFixed(0)}k` })) }
  console.log(`${''.padEnd(8)} new: ${st[0]}   old: ${st[1]}`)
  for (const part of parts) {
    const [n, o] = await run(`-${part}`, show(part, false))
    for (const p of pages) await show(part, true)(p)
    console.log(`${''.padEnd(8)} ${part.padEnd(16)} costs new ${(all[0] - n).toFixed(3)}  old ${(all[1] - o).toFixed(3)}  Δ ${((all[0] - n) - (all[1] - o)).toFixed(3)} ms`)
  }
  for (const p of pages) await p.close()
}
await b.close()
