// ZFIGHTMODELS (2026-12-03, docs/ZFIGHT.md) — the Blender models AS THE GAME LOADS THEM (places.glb's buildings, kit.glb's
// pieces — after Pieces.ts separateParts) checked for faces in one plane (scripts/oth/zfight.mjs), every material of one
// model together, with the pass on and off (?coplanar=0). Near models at EPS (4 mm), the far LOD at 1.5 cm.
//   node scripts/harness/zfightmodels.mjs        env: PORT (5200), TOP (20)
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 5200, TOP = Number(process.env.TOP || 20)
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 3600000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio'] })
const scan = async (q) => {
  const p = await b.newPage()
  await p.goto(`http://localhost:${PORT}/?save=0&sound=0&tour=0&tips=0&hour=12&release=0&lean=0&zeps=${process.env.EPS ?? 0.004}${q}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready, { timeout: 300000, polling: 500 })
  const r = await p.evaluate(async () => {
    const { zfights } = await import('/scripts/oth/zfight.mjs')
    await new Promise((r) => { const w = () => (globalThis.__othModels?.places ? r() : setTimeout(w, 300)); w() })
    const M = globalThis.__othModels, sets = { places: M.places.parts, ...(M.kit ? { kit: M.kit.parts } : {}) }
    const rows = []
    for (const [file, parts] of Object.entries(sets)) for (const [name, list] of Object.entries(parts)) {
      const prims = list.map(({ geo }) => ({ pos: Float64Array.from(geo.getAttribute('position').array), idx: geo.getIndex() ? Uint32Array.from(geo.getIndex().array) : Uint32Array.from({ length: geo.getAttribute('position').count }, (_, i) => i) }))
      const z = zfights(prims, name.endsWith('__far') ? 0.015 : Number(new URLSearchParams(location.search).get('zeps') ?? 0.004), 2e-5)
      if (z.length) rows.push({ k: `${file} ${name}`, cm2: z.reduce((a, q) => a + q.area, 0) * 1e4, n: z.length })
    }
    return { rows, ms: M.places.ms, kit: !!M.kit }
  })
  await p.close()
  return r
}
for (const [tag, q] of [['?coplanar=0 (as built)', '&coplanar=0'], ['separateParts (now)', '']]) {
  const r = await scan(q)
  r.rows.sort((a, b) => b.cm2 - a.cm2)
  console.log(`\n${tag}: ${(r.rows.reduce((a, x) => a + x.cm2, 0) / 1e4).toFixed(3)} m² in ${r.rows.length} models — the places' pass ${r.ms.toFixed(0)} ms${r.kit ? '' : ' (the kit not loaded)'}`)
  for (const x of r.rows.slice(0, TOP)) console.log(`  ${x.cm2.toFixed(0).padStart(6)} cm²  ${String(x.n).padStart(4)} pairs  ${x.k}`)
}
await b.close()
