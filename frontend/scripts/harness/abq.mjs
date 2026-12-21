// abq.mjs "<variant A>|<variant B>|…" [views] [reps] — THE A/B TOOL (docs/PERF.md): each variant (extra URL params,
// e.g. "" | "tcut=flat" | "aa=0") loaded ONCE in its own tab; then, rep after rep, each tab in turn brought to the front
// (only the front tab renders — a hidden tab's rAF stops, so the GPU is never shared) and its frame timed GPU-drained.
// Interleaved, so the machine's drift (heat, clocks) falls on every variant alike. ULTRA, 1920 × 1080, uncapped.
//   node scripts/harness/abq.mjs "|tcut=flat" spawn,lake 4          node scripts/harness/abq.mjs "|hide=water|hide=trees" lake
// a variant "@5211&…" loads from that port (another checkout's server: a bake's A/B — the last commit's ground beside this one's)
// env TIER (ultra), CPU (n: each tab's CPU n× slower once loaded — a phone's), PORT (5200), BASE (the server's address instead — e.g. https://localhost:5300, the LAN one), API (webgpu | webgl2: the default backend when unset)
import puppeteer from 'puppeteer-core'
import { PACE } from './pace.mjs'
const variants = (process.argv[2] ?? '').split('|')
const views = (process.argv[3] || 'spawn,lake').split(',')
const reps = Number(process.argv[4] || 3)
const tier = process.env.TIER || 'ultra'
const V = { spawn: ['valley', true], oroad: ['valley', false, -4203.7, -4388.3, 3, 2.356, -0.08], wtree: ['valley', false, 3801.6, 4848.2, 8, 2.2, 0.25], wtfar: ['valley', false, 3250, 4640, 20, -2.248, 0.12], wtair: ['valley', false, 3400, 5200, 160, -0.802, -0.12], osnow: ['valley', false, 2881.7, -4202.4, 6, 1.0, -0.1], canyon: ['valley', false, -3523.0, -2881.0, 6, 2.1396, -0.25], orocks: ['valley', false, 3374.5, -52.7, 2.4, 2.6, -0.05], obog: ['valley', false, -3509.3, 3156.4, 2.4, 2.6, -0.05], omeadow: ['valley', false, 211.2, 3306.9, 2.4, 2.9, -0.06],   // (the outland: on a road, the World Tree, the early snow — scripts/oth/wilds.py)
  town: ['valley', false, 3025.3, -3161.7, 3, 0.785, -0.02], townair: ['valley', false, 3103, -3084, 80, 0.785, -0.5],   // (a ruined town from its street, and from over it — 2026-11-12)
  mire: ['valley', false, 3353.9, -2905.0, 9, 0.7, -0.2], court: ['valley', false, -617, -4756, 14, 0.69, -0.3], hand: ['valley', false, 4118, 838, 8, 2.5, 0.0],   // (2026-11-12: a mire on a road, a sunken court, the Hand in Mirror Pool)
  boxedge: ['valley', false, 672, -2015, 2.5, 0, -0.08], gorge: ['valley', false, -4520, -1600, 35, 2.35, -0.45], tarn: ['valley', false, 5430, -4020, 30, 2.356, -0.35], giant: ['valley', false, 2200, 250, 3, 2.3, 0.0], ring: ['valley', false, -330, -4190, 3, 0.4, -0.02],   // (the box's rim on a road; a gorge's walls — 2026-11-11)
  forest: ['valley', false, 260, 640, 2.2, 0.6, -0.05], fortGate: ['valley', false, 4160.0, -1155.3, 3, 0.0915, -0.12],   // (a Warden fort's gate from inside: the masonry, its camp, a watchtower — the look, 2026-11-13)
  lake: ['valley', false, -160, -1320, 3, -1.2, -0.04],
  bluff: ['valley', false, -188, -1040, 2, 0.386, -0.02], bluffair: ['valley', false, -170, -1062, 40, 1.44, -0.9],   // (THE GREY BANK — bluff.ts, 2026-12-19: from the track, its wall ahead on the left; from over it)
  // (the light shafts — Glow.ts, 2026-12-18: the open gold hillside by Fork Lookout, the user's save, looking INTO a low sun
  //  (yaw 'sun': turned to it in the page) — run with HOUR=17.5; '?shafts=0' / '?shafts=old' the A/B)
  sunhill: ['valley', false, -647, -227, 12, 'sun', -0.12], sunwood: ['valley', false, 260, 640, 2.2, 'sun', -0.05],
  sungap: ['valley', false, -700, -300, 2.5, 'sun', 0.0], sungap2: ['valley', false, -500, -250, 2.5, 'sun', 0.0],
  // (GREYWATER MARSH — 2026-12-17: from a car's height and from 40 m over it)
  // (THE SNOWLAND — snowland.ts, 2026-12-21: by Long Mere from a car's height, in the fringe's patches, 40 m over the core,
  //  and 400 m up over the basin — '?snowland=0' the A/B)
  snow: ['valley', false, -3190, 420, 3, 2.2, -0.06], snowfr: ['valley', false, -3000, 1860, 3, 3.0, -0.06],
  snowair: ['valley', false, -3300, 250, 40, 0.8, -0.4], snowhigh: ['valley', false, -2300, -700, 400, 2.4, -0.35],
  marsh: ['valley', false, 3900, 2600, 3, 0.8, -0.08], marshair: ['valley', false, 3700, 2400, 40, 0.8, -0.4],
  // (THE WAYS — ways.ts, 2026-12-17: a pass from a car's height and from 60 m over it — '?ways=0' the A/B)
  ghat: ['valley', false, 2850, -1890, 3, 0.8, -0.08], ghatair: ['valley', false, 2700, -2100, 60, 0.8, -0.4],
  // (THE HIRED PILOT — Pilot.ts, 2026-12-15: his chair and his plane on Stillwater Field from 14 m, and the same place looking away — '?pilot=1' the A/B)
  pilot: ['valley', false, 5263.9, -1604.9, 2.5, -0.349, -0.05], pilotb: ['valley', false, 5263.9, -1604.9, 2.5, 2.793, -0.05],
  // (THE WETLANDS — 2026-12-12, docs/PLAN_wetland.md: one in the valley from a car's height, one in the outland from 26 m up, the
  //  valley's from a hill 90 m up — '?wet=0' the A/B)
  wet: ['valley', false, 186.0, -1125.8, 1.7, 0.8, -0.12], wetair: ['valley', false, 3500, 2300, 30, 0.8, -0.6], wetfar: ['valley', false, -231.6, -1252.6, 90, 0.8, -0.45],
  ocrop: ['valley', false, 4540, -1800, 3, 3.1, -0.1],   // (the outland's outcrops — ocrop.ts, 2026-12-08: the rock field by Stillwater Field from a car's height)
  hill: ['valley', false, -385, -171, 40, 0, -0.22], guardians: ['valley', false, 1110, -2369, 2.5, 3.1416, -0.06], top1: ['valley', false, 3400, -5000, 2.5, 0, -0.06], air400: ['valley', false, -1180, -645, 400, 0.5, -0.6],
  edge: ['valley', false, 6074, -4700, 3, -1.5708, -0.04],   // (the map's edge 30 m off, looking at it: the tint and the barrier — Edge.ts, 2026-12-07)
  isle: ['valley', false, -392, -1390, 3, -0.8, -0.06], ibridge: ['valley', false, -398, -1300, 3, 0.0, -0.04], ihill: ['valley', false, -336, -1583, 3, 0.4, -0.06],   // (the lake's island, 2026-12-04, twice the size 2026-12-05, from the user's heightmap later that day — isle.ts: on it past the bridge, the woods and the hut ahead; on the broken bridge, the island ahead; on Lookout Peak's plate)
  istart: ['valley', false, -407, -1242, 3, 0.05, -0.04],
  pump: ['valley', false, 4833.9, 1322.6, 2.5, -1.305, -0.06],   // (a petrol station from its road, 25 m out: the building, its pump, its circle — Eastern Fuel, 2026-12-12)   // (a new game's bays: the island, its woods and the shore's mounds ahead — 2026-12-05)
  boulders: ['valley', false, -1396, -44, 4, -0.785, -0.12],   // (the valley's thickest boulders)
  // (the flowing water — 2026-11-30, PlayCanvas's water recipe on it: a waterfall into its pool, a cascade, the river
  //  from its bank, a stream's rapids under falls)
  falls: ['valley', false, 1335, -127, 14, -1.307, 0.0], cascade: ['valley', false, 878.3, -1098.5, 19.3, -1.821, 0.0],
  river: ['valley', false, -117.6, 273.4, 3, -0.095, -0.25], rapids: ['valley', false, 768.9, -1145.1, 12.1, -1.944, 0.0], cliff: ['valley', false, 1102, -1700, 2.2, 0, -0.02], rockhill: ['valley', false, -864.6, -449.9, 2.4, 2.454, -0.05], pavedHut: ['valley', false, -721, 640, 4, 0, -0.25], pavedRuin: ['valley', false, 1925, -382, 4, 0, -0.25], oasis: ['desert', false, -330, 420, 3, -1.2, -0.02], plain: ['desert', false, -300, 1100, 2, 0.3, 0.02], air150: ['valley', false, -1180, -645, 150, 0.5, -0.12], oair: ['valley', false, -1190, 3330, 400, 0, -0.55] }
const CHROME = process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const ANGLE = process.platform === 'win32' ? 'd3d11' : 'metal'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new',
  args: ['--disable-gpu-vsync', '--disable-frame-rate-limit', `--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--window-size=1920,1080', '--mute-audio', '--ignore-certificate-errors'], acceptInsecureCerts: true,
  defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: 1 } })
// (pace.mjs: the slope between two drained windows — the constant ~0.6 s `gpuDone` takes on the release build cancels)
const drained = (p) => p.evaluate(PACE)
const api = process.env.API ? `&api=${process.env.API}` : ''
for (const view of views) {
  const v = V[view]
  const pages = []
  for (const q of variants) {
    // (one browser context: a second context is a second window, drawing too — never measure with two)
    const p = await b.newPage()
    p.on('pageerror', (e) => console.log(`  [${q}] page error: ${e.message.slice(0, 200)}`))
    // (a shader that fails to compile only logs: say so — a variant measured without its draw is no measurement)
    p.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) console.log(`  [${q}] console error: ${m.text().slice(0, 200)}`) })
    // (a variant's port=N: that server — e.g. a second `npm run dev` with another build, PCDEBUG=1)
    const port = new URLSearchParams(q).get('port') || process.env.PORT || 5200
    // (a variant "@5211&…": that port's server — another checkout, e.g. the last commit's ground beside this one's)
    const at = /^@(\d+)&?/.exec(q), qq = at ? q.slice(at[0].length) : q
    await p.goto(`${at ? `http://localhost:${at[1]}` : process.env.BASE ?? `http://localhost:${port}`}/?tier=${tier}&hour=${process.env.HOUR || 12}&dpr=fixed&time=0&weather=clear&world=${v[0]}&sound=0&save=0${api}${qq ? `&${qq}` : ''}`, { waitUntil: 'load' })
    await p.bringToFront() // (a page in a background tab draws no frames: the game never gets ready)
    await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 180000, polling: 250 })
    // (the outland's woods placed after the start — World.outlandJob: measured with them)
    await p.waitForFunction(() => window.__oth.outlandPlaced !== false, { timeout: 300000, polling: 250 })
    await p.evaluate((v) => { const o = window.__oth; if (v[1]) o.drive(true); else { let yaw = v[5]; if (yaw === 'sun') { const [sx, , sz] = o.sunDir(); yaw = Math.atan2(-sx, -sz) } o.view(v[2], v[3], v[4], yaw, v[6]) } }, v)
    // (a variant's hide=a+b: those parts of the world not drawn — what they cost; trees.2: only the part's 3rd child)
    const hide = new URLSearchParams(q).get('hide')
    if (hide) await p.evaluate((h) => { const parts = window.__oth.parts(); for (const k of h.split('+')) { const [n, i] = k.split('.'); const o = parts[n]; if (!o) continue; if (i === undefined) o.visible = false; else if (o.children[+i]) o.children[+i].visible = false } }, hide)
    // (CPU=n: the tab's CPU slowed n× once it's loaded and placed — a phone's CPU, docs/PERF.md; its frames then
    //  the CPU's, the load itself unthrottled so the outland's placing doesn't take ten minutes a tab)
    if (Number(process.env.CPU) > 1) await (await p.target().createCDPSession()).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.CPU) })
    pages.push(p)
  }
  const res = variants.map(() => [])
  for (let r = 0; r < reps; r++) for (let i = 0; i < pages.length; i++) {
    await pages[i].bringToFront()
    await new Promise((res) => setTimeout(res, r === 0 ? 2500 : 600))
    res[i].push(await drained(pages[i]))
  }
  const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] }
  const base = med(res[0])
  variants.forEach((q, i) => {
    const m = med(res[i])
    console.log(`${view.padEnd(6)} ${(q || '(base)').padEnd(34)} ${m.toFixed(3)} ms ${String(Math.round(1000 / m)).padStart(5)} fps  ${i ? `${m - base >= 0 ? '+' : ''}${(m - base).toFixed(3)}` : '      '}   [${res[i].map((x) => x.toFixed(2)).join(' ')}]`)
  })
  // (SHOT=dir: each variant's frame saved there — <view>_<variant>.png — to see what was measured)
  if (process.env.SHOT) for (let i = 0; i < pages.length; i++) {
    await pages[i].bringToFront(); await new Promise((res) => setTimeout(res, 800))
    await pages[i].screenshot({ path: `${process.env.SHOT}/${view}_${(variants[i] || 'base').replace(/[^\w.-]+/g, '_')}.png` })
  }
  for (const p of pages) await p.close()
}
await b.close()
