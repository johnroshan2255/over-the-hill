// treepop.mjs — THE FAR TREES' POPS (2026-12-08): the camera flown three ways past a forest, a frame shot at each small
// step — ORBIT (round it at 150 m up, 0.05° a step), CLIMB (70 → 100 m,
// 0.5 m a step: the elevations cross the 14° boundary) and RECEDE (0.5 m a step away from it, past `treeFar`: the rank cull) —
// and between each two frames the pixels that change > 40 levels IN A BLOB (≥ 15 of the 25 round them too — an edge
// stepping across pixels is a thin line, and moves in any arm alike; a pop is a patch): compare the arms' totals and their worst step (`p95`, `max`). Each arm its own page.
//   node scripts/harness/treepop.mjs "impblend=0&rankfade=0|"      env: PORT (5200), OUT, N (60 steps), AT ("260,640")
//   Needs `npm run dev`. TAG_path_worst.png: the worst step's changed pixels in red over its frame.
//   A shot takes ~0.15 s, so a timed dissolve (the LOD's, 0.35 s) shows as change in each step — RECEDE can't judge it.
//   2026-12-08 (WebGPU, ULTRA's ranges; old: impblend=0&rankfade=0&lodfade=0 → new), the worst step: orbit 0.013 →
//   0.006 %, climb 0.088 → 0.044 %.
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import os from 'node:os'
const arms = (process.argv[2] ?? 'impblend=0&rankfade=0|').split('|')
const OUT = process.env.OUT || `${os.tmpdir()}/treepop`
fs.mkdirSync(OUT, { recursive: true })
const N = Number(process.env.N || 60)
const [CX, CZ] = (process.env.AT || '260,640').split(',').map(Number)
const WIN = process.platform === 'win32'
const b = await puppeteer.launch({ executablePath: WIN ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${WIN ? 'd3d11' : 'metal'}`, '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const an = await b.newPage()
await an.setContent('<canvas id=c></canvas>')
// (a step's changed pixels: their count, and for the worst a map)
const diff = (a, z, map) => an.evaluate(async (a, z, map) => {
  const load = (s) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/png;base64,' + s })
  const [A, B] = await Promise.all([load(a), load(z)])
  const W = A.width, H = A.height, c = document.getElementById('c'); c.width = W; c.height = H
  const x = c.getContext('2d', { willReadFrequently: true })
  x.drawImage(A, 0, 0); const pa = x.getImageData(0, 0, W, H).data
  x.drawImage(B, 0, 0); const pb = x.getImageData(0, 0, W, H).data
  const L = (d, i) => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]
  const out = x.createImageData(W, H), o = out.data
  // (a pop is a BLOB: a changed pixel with ≥ 15 of the 25 round it changed too — an edge stepping is a thin line)
  const h = new Uint8Array(W * H), I = new Int32Array((W + 1) * (H + 1))
  for (let i = 0; i < W * H; i++) h[i] = Math.abs(L(pa, i * 4) - L(pb, i * 4)) > 40 ? 1 : 0
  for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) I[(y + 1) * (W + 1) + xx + 1] = h[y * W + xx] + I[y * (W + 1) + xx + 1] + I[(y + 1) * (W + 1) + xx] - I[y * (W + 1) + xx]
  const box = (xx, y) => { const x0 = Math.max(0, xx - 2), x1 = Math.min(W, xx + 3), y0 = Math.max(0, y - 2), y1 = Math.min(H, y + 3); return I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0] }
  let n = 0
  for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) {
    const i = y * W + xx, hit = h[i] && box(xx, y) >= 15, k = i * 4
    if (hit) n++
    if (map) { const g = L(pb, k) * 0.6; o[k] = hit ? 255 : h[i] ? 140 : g; o[k + 1] = hit ? 20 : h[i] ? 110 : g; o[k + 2] = hit ? 20 : h[i] ? 40 : g; o[k + 3] = 255 }
  }
  if (!map) return { n }
  x.putImageData(out, 0, 0)
  return { n, png: c.toDataURL('image/png').split(',')[1] }
}, a, z, map)
// (steps small enough that an edge moves under a pixel: the trees' random turns put ~1 in 10 across a view's boundary
//  in the orbit's 3°, the climb's 30 m takes the 14° boundary across the trees 280–400 m off)
const paths = {
  orbit: (k) => { const a = 0.6 + (k * 0.05 * Math.PI) / 180; return { x: CX + Math.cos(a) * 300, z: CZ + Math.sin(a) * 300, up: 150 } },
  climb: (k) => ({ x: CX + Math.cos(0.6) * 300, z: CZ + Math.sin(0.6) * 300, up: 70 + 0.5 * k }),
  recede: (k) => { const r = 380 + 0.5 * k; return { x: CX + Math.cos(0.6) * r, z: CZ + Math.sin(0.6) * r, up: 60 } },
}
const res = {}
for (const [ai, arm] of arms.entries()) {
  const tag = arm || 'base'
  const p = await b.newPage()
  p.on('pageerror', (e) => console.log('pageerror', e.message))
  await p.goto(`http://localhost:${process.env.PORT || 5200}/?at=plane&hour=12&weather=clear&time=0&sound=0&hud=0&tour=0&tips=0&save=0&freeze=1&deck=0&adaptive=0&${arm}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.plane?.ready, { timeout: 600000, polling: 500 })
  await wait(4000)
  for (const [name, at] of Object.entries(paths)) {
    const shots = []
    for (let k = 0; k < N; k++) {
      const v = at(k)
      await p.evaluate((v, cx, cz) => {
        const m = window.__oth.world.map, g = m.height(v.x, v.z), ty = m.height(cx, cz) + 8, d = Math.hypot(cx - v.x, cz - v.z)
        window.__oth.view(v.x, v.z, v.up, Math.atan2(-(cx - v.x), -(cz - v.z)), -Math.atan2(g + v.up - ty, d))
      }, v, CX, CZ)
      if (k === 0) await wait(2500)
      await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))))
      shots.push(await p.screenshot({ encoding: 'base64' }))
    }
    await an.bringToFront()
    const ns = []
    for (let k = 1; k < N; k++) ns.push((await diff(shots[k - 1], shots[k], false)).n)
    const worst = ns.indexOf(Math.max(...ns)) + 1
    const m = await diff(shots[worst - 1], shots[worst], true)
    fs.writeFileSync(`${OUT}/${tag.replace(/[^a-z0-9=]+/gi, '_')}_${name}_worst.png`, Buffer.from(m.png, 'base64'))
    fs.writeFileSync(`${OUT}/${tag.replace(/[^a-z0-9=]+/gi, '_')}_${name}_mid.png`, Buffer.from(shots[N >> 1], 'base64'))
    const s = [...ns].sort((u, v) => u - v), px = 1280 * 720
    res[`${name} ${tag}`] = ns
    console.log(name.padEnd(7), tag.padEnd(24), 'total', (ns.reduce((u, v) => u + v, 0) / px * 100 / ns.length).toFixed(3) + ' % a step', ' p95', (s[Math.floor(s.length * 0.95)] / px * 100).toFixed(3) + ' %', ' max', (s[s.length - 1] / px * 100).toFixed(3) + ' %')
    await p.bringToFront()
  }
  await p.close()
}
fs.writeFileSync(`${OUT}/steps.json`, JSON.stringify(res))
await b.close()
