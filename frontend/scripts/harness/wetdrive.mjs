// wetdrive.mjs — DRIVING INTO A WETLAND (2026-12-12, docs/PLAN_wetland.md — the user: "if users get stuck in those
// places then others with powerful cars can help them climb"): a wetland found with dry ground beside it, the car set
// down on the dry facing the water, W held 14 s; its speed, the mud under it (MapData.mudAt — the tyres'), the water
// and clay under it, how far it got and whether it stalled — for each car in CARS. Then the same car backed out (S).
//   node scripts/harness/wetdrive.mjs        env: PORT (5200), CARS ("e30,offroader,powerline"), Q, SPOT ("x,z,heading")
import puppeteer from 'puppeteer-core'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const win = process.platform === 'win32'
const cars = (process.env.CARS || 'e30,offroader,powerline').split(',')
const b = await puppeteer.launch({ executablePath: win ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new', protocolTimeout: 900000, args: [...(win ? ['--use-angle=d3d11'] : []), '--mute-audio', '--window-size=1280,720'] })
let spot = process.env.SPOT ? process.env.SPOT.split(',').map(Number) : null
const res = []
for (const car of cars) {
  const p = await b.newPage(); await p.setViewport({ width: 1280, height: 720 })
  const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)))
  await p.goto(`http://localhost:${process.env.PORT || 5200}/?car=${car}&tier=low&hour=12&time=0&weather=clear&sound=0&save=0&tour=0&tips=0&intro=0&solorace=0&companion=off&${process.env.Q ?? ''}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 300000, polling: 250 })
  if (!spot) {
    // a wetland with 30 m of water ahead of 25 m of dry, level ground (the valley first), no road on the way
    spot = await p.evaluate(() => {
      const m = window.__oth.world?.map ?? (typeof window.__oth.map === 'function' ? window.__oth.map() : window.__oth.map)
      const why = { cand: 0, road: 0, ahead: 0, behind: 0, level: 0 }
      for (let r = 0; r < 4000; r += 40) for (let a = 0; a < 6.283; a += 0.04) {
        const x = Math.cos(a) * r, z = Math.sin(a) * r
        if (m.wetAt(x, z)[0] < 0.95) continue
        why.cand++
        if (m.roadEdge(x, z) < 7.9 || m.trailDist(x, z) < 7.9) { why.road++; continue }   // (both capped at 8 m)
        for (let q = 0; q < 16; q++) {
          const dx = Math.cos(q * 0.3927), dz = Math.sin(q * 0.3927)
          let ok = true
          for (let d = 0; d <= 18 && ok; d += 3) if (m.wetAt(x + dx * d, z + dz * d)[0] < 0.5) ok = false   // (water on ahead)
          for (let d = 15; d <= 36 && ok; d += 3) if (m.wetAt(x - dx * d, z - dz * d)[1] > 0.3) ok = false   // (dry behind)
          if (!ok) { why.ahead++; continue }
          const sx = x - dx * 30, sz = z - dz * 30, h0 = m.height(sx, sz), h1 = m.height(x + dx * 30, z + dz * 30)
          if (Math.abs(h1 - h0) > 5 || m.waterAt(sx, sz) !== null || m.drowned(sx, sz)) { why.level++; continue }
          // (nothing standing on the way: a trunk, a stone)
          const T = window.__oth.world.trees
          let clear = true
          for (let d = -30; d <= 20 && clear; d += 2.5) { const px = x + dx * d, pz = z + dz * d; if ((T?.standingNear?.(px, pz, 3.5, 0.5)?.length ?? 0) > 0) clear = false }
          if (!clear) { why.level++; continue }
          return [sx, sz, Math.atan2(-dx, -dz)]
        }
      }
      return JSON.stringify(why)
    })
    if (typeof spot === 'string') { console.log('no wetland found', spot); process.exit(1) }
    console.log(`the spot: (${spot[0].toFixed(0)}, ${spot[1].toFixed(0)}) heading ${spot[2].toFixed(2)}`)
  }
  await p.evaluate((s) => { const o = window.__oth; o.car.physics.follow(s[0], s[1]); o.car.placeAt(s[0], s[1], s[2]) }, spot)
  await sleep(2500)
  const read = () => p.evaluate(() => {
    const o = window.__oth, m = o.world?.map ?? (typeof o.map === 'function' ? o.map() : o.map), P = o.car.pos
    const w = m.wetAt(P.x, P.z)
    return { x: P.x, z: P.z, kmh: Math.abs(o.car.speedKmh), mud: m.mudAt(P.x, P.z), water: w[0], bank: w[1] }
  })
  const s0 = await read()
  await p.keyboard.down('KeyW')
  let maxIn = 0, minIn = 1e9, inWater = 0, stall = 0, last = s0
  const tr = []
  for (let t = 0; t < (+process.env.T || 28); t++) {
    await sleep(500)
    const s = await read(); tr.push(s)
    if (s.water > 0.5) { inWater++; maxIn = Math.max(maxIn, s.kmh); minIn = Math.min(minIn, s.kmh) }
    stall = Math.hypot(s.x - last.x, s.z - last.z) < 0.4 ? stall + 1 : 0
    last = s
  }
  await p.keyboard.up('KeyW')
  const far = Math.hypot(last.x - s0.x, last.z - s0.z)
  // backed out
  await p.keyboard.down('KeyS'); await sleep(6000); await p.keyboard.up('KeyS')
  const back = await read()
  const out = Math.hypot(back.x - last.x, back.z - last.z)
  const r = { car, far: far.toFixed(0), waterS: (inWater / 2).toFixed(1), kmhIn: inWater ? `${minIn.toFixed(0)}–${maxIn.toFixed(0)}` : '-', mudPeak: Math.max(...tr.map((q) => q.mud)).toFixed(2), stuck: stall >= 4, backedOut: out.toFixed(1), errs: errs.length }
  console.log(JSON.stringify(r)); res.push(r)
  console.log('   ' + tr.filter((_, i) => i % 3 === 0).map((q) => `${q.kmh.toFixed(0)}km/h mud${q.mud.toFixed(2)}`).join(' · '))
  await p.screenshot({ path: `vg/wet/drive_${car}.png` })
  await p.close()
}
await b.close()
