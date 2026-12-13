// wetshots.mjs — THE WETLANDS (2026-12-12, docs/PLAN_wetland.md): where they are and how they look. The game asked
// for its wetland at a grid of points (MapData.wetZone / wetAt — the ground's own), the share of the low country and
// of the whole map that is wet printed; then the free camera put at the wettest spots found (in the valley and the
// outland), low (a driver's eye) and from above, a shot of each.
//   node scripts/harness/wetshots.mjs <outPrefix>
//   env: PORT (5200), Q (extra switches — "wet=0": the A/B), N (spots: 6), W (weather: clear), TIER (high)
import puppeteer from 'puppeteer-core'
const pre = process.argv[2] || 'vg/wet/w'
const win = process.platform === 'win32'
const b = await puppeteer.launch({ executablePath: win ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new', protocolTimeout: 900000, args: [...(win ? ['--use-angle=d3d11'] : []), '--mute-audio', '--window-size=1280,720'] })
const p = await b.newPage(); await p.setViewport({ width: 1280, height: 720 })
const errs = []
p.on('console', (m) => { const t = m.text(); if (m.type() === 'error' || /shader|GLSL|WGSL|compile/i.test(t)) errs.push(t.slice(0, 300)) })
p.on('pageerror', (e) => errs.push(String(e).slice(0, 300)))
await p.goto(`http://localhost:${process.env.PORT || 5200}/?weather=${process.env.W || 'clear'}&${process.env.Q ?? ''}&tier=${process.env.TIER || 'high'}&hour=${process.env.HOUR || 12}&time=0&sound=0&save=0&tour=0&tips=0&hud=0&intro=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 300000, polling: 250 })
// the census: every 32 m over the playable land — the zone, the water drawn, the bank
const cen = await p.evaluate(() => {
  const m = typeof window.__oth.map === "function" ? window.__oth.map() : window.__oth.map, play = m.play, half = m.half, S = 32
  let lowB = 0, lowWetB = 0, all = 0, zone = 0, water = 0, bank = 0, inBox = 0, wetBox = 0, low = 0, lowWet = 0, lowZone = 0
  const hist = new Array(10).fill(0)
  const spots = []
  for (let z = -play + 100; z < play - 100; z += S) for (let x = -play + 100; x < play - 100; x += S) {
    all++
    const box = Math.abs(x) < half && Math.abs(z) < half
    if (box) inBox++
    const zn = m.wetZone(x, z), w = m.wetAt(x, z)
    // (the LOW COUNTRY: gentle (under ~14°), under 560 m and not over the land round it — what the user meant by the lower areas)
    const h = m.height(x, z), sl = Math.hypot(m.height(x + 8, z) - m.height(x - 8, z), m.height(x, z + 8) - m.height(x, z - 8)) / 16
    let ring = 0
    for (let q = 0; q < 8; q++) ring += m.height(x + Math.cos(q * 0.785) * 400, z + Math.sin(q * 0.785) * 400)
    const isLow = h < 560 && sl < 0.25 && ring / 8 - h > -6 && m.waterLevel(x, z) === null   // (the lakes and rivers — not the wetlands' own water: waterAt has it since 2026-12-13)
    if (isLow) { low++; if (w[1] > 0.5) lowWet++; if (zn > 0.5) lowZone++; if (box) { lowB++; if (w[1] > 0.5) lowWetB++ } }
    if (zn > 0.05) { zone++; hist[Math.min(9, Math.floor(zn * 10))]++ }
    if (w[1] > 0.5) { bank++; if (box) wetBox++ }
    if (w[0] > 0.5) { water++; if (zn > 0.6) spots.push([x, z, zn, box ? 1 : 0]) }
  }
  // (every landmark, camp and site — placed after the wetlands are made: any of their ground in the water or on the clay)
  const wetPlaces = []
  for (const L of m.meta.landmarks ?? []) {
    let n = 0, t = 0
    for (const f of [0, 0.5, 1]) for (let a = 0; a < 8; a++) { t++; if (m.drowned(L.x + Math.cos(a * 0.785) * L.r * f, L.z + Math.sin(a * 0.785) * L.r * f)) n++ }
    if (n) wetPlaces.push(`${L.kind} ${L.name ?? L.id} (${Math.round(L.x)}, ${Math.round(L.z)}) r${Math.round(L.r)}: ${n}/${t}`)
  }
  // (the ROADS kept dry: every 4 m along every track, road and narrow way — the mud under it, the worst)
  let roadN = 0, roadWet = 0, roadWorst = 0, roadAt = null
  const lines = [...(m.meta.trails?.lines ?? []), ...(m.meta.outland?.trails?.lines ?? [])]
  for (const L of lines) for (let k = 1; k < L.length; k++) {
    const [ax, az] = L[k - 1], [bx, bz] = L[k], d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / 4))
    for (let s = 0; s < n; s++) { const x = ax + (bx - ax) * s / n, z = az + (bz - az) * s / n, u = m.mudAt(x, z); roadN++; if (u > 0.05) roadWet++; if (u > roadWorst) { roadWorst = u; roadAt = [Math.round(x), Math.round(z)] } }
  }
  return { lowB, lowWetB, roadN, roadWet, roadWorst, roadAt, all, zone, water, bank, inBox, wetBox, low, lowWet, lowZone, hist, spots, wetPlaces, places: (m.meta.landmarks ?? []).length }
})
console.log(`the roads: ${cen.roadWet} of ${cen.roadN} points (every 4 m) with mud over 0.05 — the worst ${cen.roadWorst.toFixed(2)} at ${JSON.stringify(cen.roadAt)}`)
console.log(`places with wet ground: ${cen.wetPlaces.length} of ${cen.places}${cen.wetPlaces.length ? "\n  " + cen.wetPlaces.join("\n  ") : ""}`)
const pc = (a, b) => ((100 * a) / Math.max(1, b)).toFixed(1) + ' %'
console.log(`the low country ${pc(cen.low, cen.all)} of the land; wetland (zone > 0.5) in it ${pc(cen.lowZone, cen.low)}, water+clay in it ${pc(cen.lowWet, cen.low)} · the zone by tenths ${cen.hist.join(" ")}`)
console.log(`map: wetland zone ${pc(cen.zone, cen.all)} of the land · water ${pc(cen.water, cen.all)} · water+clay ${pc(cen.bank, cen.all)} · the valley's water+clay ${pc(cen.wetBox, cen.inBox)}`)
console.log(`the valley's low country: water+clay ${pc(cen.lowWetB, cen.lowB)} of it · the outland's: ${pc(cen.lowWet - cen.lowWetB, cen.low - cen.lowB)}`)
// the spots: spread out — the valley's first, then the outland's, each ≥ 900 m from the rest
const N = +(process.env.N ?? 6), pick = []
for (const box of [1, 0]) for (const s of cen.spots.filter((q) => q[3] === box).sort((a, c) => c[2] - a[2])) {
  if (pick.length >= (box ? Math.ceil(N / 3) : N)) break
  if (pick.every((q) => Math.hypot(q[0] - s[0], q[1] - s[1]) > 900)) pick.push(s)
}
for (const [x, z, zn, box] of pick) {
  for (const [nm, up, pitch, back] of [['low', 1.7, -0.12, 14], ['high', 26, -0.75, 30]]) {
    const yaw = 0.8
    const vx = x - Math.sin(yaw) * back, vz = z - Math.cos(yaw) * back
    await p.evaluate((a) => window.__oth.view(...a), [vx, vz, up, yaw, pitch])
    await new Promise((r) => setTimeout(r, 3500))
    const f = `${pre}_${box ? 'valley' : 'out'}_${Math.round(x)}_${Math.round(z)}_${nm}.png`
    await p.screenshot({ path: f }); console.log(f, `zone ${zn.toFixed(2)}`)
  }
}
console.log(errs.length ? `ERRORS (${errs.length}):\n` + [...new Set(errs)].slice(0, 8).join('\n') : 'no errors')
await b.close()
