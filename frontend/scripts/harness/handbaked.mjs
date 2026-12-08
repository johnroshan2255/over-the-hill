// THE OUTLAND AGAINST THE VALLEY'S HAND-BAKED GROUND (2026-12-08 — the user: "make sure it's like the valley, like
// hand-baked"): the same numbers for both, sampled on a jittered grid of the land (no water, no road, no place) —
//   slope        the share of the land in each slope band (over 8 m — the outland grid's own)
//   rock|slope   the share PAINTED ROCK (the mask's rock ≥ 0.5, as paint.ts's g.rock ~0.5) in each band
//   rock         all of it; rock<20: the rock on ground under 20° (what the slope alone can't explain)
//   relief4      rms of the ground less the mean of a 4 m ring round it (cm): the small bumps
//   relief12     the same at 12 m
//   gold         the share of open ground (not rock, not wood) that's gold (dryness ≥ 0.5)
//   patch        mean length (m) of a run of rock along x at 2 m steps — how big the rock's pieces are
//   node scripts/harness/handbaked.mjs   env: PORT (5200), Q (extra switches), STEP (61)
import puppeteer from 'puppeteer-core'
const WIN = process.platform === 'win32'
const b = await puppeteer.launch({ executablePath: WIN ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${WIN ? 'd3d11' : 'metal'}`, '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 640, height: 360 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('pageerror', e.message))
await p.goto(`http://localhost:${process.env.PORT || 5200}/?hour=12&time=0&sound=0&hud=0&tour=0&tips=0&save=0&freeze=1&deck=0&adaptive=0&quality=low${process.env.Q || ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 600000, polling: 500 })
const r = await p.evaluate((STEP) => {
  const m = window.__oth.world.map, half = 2048, mo = [0, 0, 0, 0]
  const BANDS = [0, 10, 20, 26, 32, 38, 45, 90]
  const mk = () => ({ n: 0, band: BANDS.slice(1).map(() => [0, 0]), rock: 0, rockLow: 0, low: 0, r4: 0, r12: 0, open: 0, gold: 0, runs: 0, runLen: 0 })
  const S = { valley: mk(), outland: mk() }
  let s = 12345
  const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296)
  const H = (x, z) => m.height(x, z)
  const maskOf = (x, z) => (m.inBox(x, z) ? m.maskAt(x, z, mo) : m.outlandMaskAt(x, z, mo))
  const ringMean = (x, z, R) => { let a = 0; for (let k = 0; k < 8; k++) { const t = (k * Math.PI) / 4; a += H(x + R * Math.cos(t), z + R * Math.sin(t)) } return a / 8 }
  for (let gz = -m.play + 150; gz < m.play - 150; gz += STEP) for (let gx = -m.play + 150; gx < m.play - 150; gx += STEP) {
    const x = gx + rnd() * STEP, z = gz + rnd() * STEP, c = Math.max(Math.abs(x), Math.abs(z))
    const inV = c < half - 320, inO = c > half + 400
    if (!inV && !inO) continue
    if (m.waterAt(x, z) !== null || m.wayEdge(x, z) < 2) continue
    const T = inV ? S.valley : S.outland
    const h = H(x, z), sl = Math.hypot(H(x + 4, z) - H(x - 4, z), H(x, z + 4) - H(x, z - 4)) / 8, deg = (Math.atan(sl) * 180) / Math.PI
    const k = BANDS.findIndex((v, i) => deg >= v && deg < BANDS[i + 1])
    const mm = maskOf(x, z), rock = mm[0] >= 0.5
    T.n++; T.band[k][0]++; if (rock) { T.band[k][1]++; T.rock++ }
    if (deg < 20) { T.low++; if (rock) T.rockLow++ }
    const d4 = h - ringMean(x, z, 4), d12 = h - ringMean(x, z, 12)
    T.r4 += d4 * d4; T.r12 += d12 * d12
    if (!rock && mm[3] < 0.5) { T.open++; if (mm[1] >= 0.5) T.gold++ }
    // (a run of rock along x from here, if rock: its length in 2 m steps, at most 200 m)
    if (rock && rnd() < 0.25) { let L = 0; for (let t = 2; t <= 200; t += 2) { if (maskOf(x + t, z)[0] < 0.5) break; L = t } let B = 0; for (let t = 2; t <= 200; t += 2) { if (maskOf(x - t, z)[0] < 0.5) break; B = t } T.runs++; T.runLen += L + B + 2 }
  }
  const out = {}
  for (const [k, T] of Object.entries(S)) out[k] = {
    n: T.n,
    slope: T.band.map((b) => +((100 * b[0]) / T.n).toFixed(1)),
    rockBySlope: T.band.map((b) => (b[0] ? +((100 * b[1]) / b[0]).toFixed(0) : null)),
    rock: +((100 * T.rock) / T.n).toFixed(1), rockLow20: +((100 * T.rockLow) / T.low).toFixed(1),
    relief4cm: +(100 * Math.sqrt(T.r4 / T.n)).toFixed(1), relief12cm: +(100 * Math.sqrt(T.r12 / T.n)).toFixed(1),
    gold: +((100 * T.gold) / T.open).toFixed(1), patchM: +(T.runLen / Math.max(1, T.runs)).toFixed(1),
  }
  return out
}, Number(process.env.STEP || 61))
console.log('bands (deg):', '0-10 10-20 20-26 26-32 32-38 38-45 45+')
for (const [k, v] of Object.entries(r)) console.log(k.padEnd(8), JSON.stringify(v))
await b.close()
