// ZFIGHTCARS (2026-12-03, docs/ZFIGHT.md) — each car AS THE GAME DRAWS IT (loadModels.ts: the cabin cut, then
// coplanar.ts) checked for faces in one plane (scripts/oth/zfight.mjs, its body / cabin / wheels / doors each one
// mesh), with the pass on and off (?coplanar=0): FLUSH (under 0.3 mm — fight at any distance) and NEAR (0.3–2 mm — only
// from far off), and what the pass took.
//   node scripts/harness/zfightcars.mjs [car,car …]     env: PORT (5200)
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 5200
const CARS = (process.argv[2] ?? 'boar,gelande,eightyeight,offroader,squarebody,wagon63').split(',')
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 3600000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio'] })
const scan = async (car, q) => {
  const p = await b.newPage()
  await p.goto(`http://localhost:${PORT}/?save=0&sound=0&tour=0&tips=0&hour=12&release=0&lean=0&car=${car}${q}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready, { timeout: 300000, polling: 500 })
  await new Promise((r) => setTimeout(r, 2000))
  const r = await p.evaluate(async () => {
    const { zfights } = await import('/scripts/oth/zfight.mjs')
    let flush = 0, near = 0
    const seen = new Set()
    window.__oth.car.root.traverse((o) => {
      if (!o.isMesh || !o.geometry?.attributes?.position || seen.has(o.geometry)) return
      // (what writes no depth can't fight over it: the lamps' lit faces and halos on their lenses, the beams' cones —
      //  additive, drawn over by design. Counted, they were 6 m² of "flush" on a car from 2026-12-07: missing before,
      //  as every car's lamps were — underCabin.ts)
      if (o.material && o.material.depthWrite === false) return
      seen.add(o.geometry)
      const g = o.geometry, A = g.attributes.position.array
      if (!A || !A.length) return
      const idx = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: A.length / 3 }, (_, i) => i)
      for (const q of zfights([{ pos: Float64Array.from(A), idx }], 0.002, 2e-5)) { if (q.gap < 3e-4) flush += q.area; else near += q.area }
    })
    return { flush: flush * 1e4, near: near * 1e4, log: window.__oth.coplanar.cars, id: window.__oth.car.def?.id ?? window.__oth.car.id }
  })
  await p.close()
  return r
}
for (const car of CARS) {
  const a = await scan(car, '&coplanar=0'), n = await scan(car, '')
  const l = n.log.find((x) => x[0] === car) ?? n.log[n.log.length - 1]
  console.log(`${car.padEnd(12)} flush ${a.flush.toFixed(0).padStart(5)} → ${n.flush.toFixed(0).padStart(4)} cm²   0.3–2 mm ${a.near.toFixed(0).padStart(5)} → ${n.near.toFixed(0).padStart(4)} cm²   (${l?.[1]} pairs, ${l?.[2]} ms)`)
}
await b.close()
