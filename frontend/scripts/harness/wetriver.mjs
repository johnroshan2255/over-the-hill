// WETLANDS OFF THE RIVERS (2026-12-14 — the user's picture: a wetland's water sheet lay in the river, a second, darker,
// square-edged water under it): every point of the river, its run past the box and the streams asked whether a
// wetland's water (MapData.wetLevel) or its clay (wetAt) is drawn there or within 20 m. node scripts/harness/wetriver.mjs [out]
// env: PORT (5201), EXTRA ("&wetriver=0" — as it was)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const PORT = process.env.PORT || 5201, BASE = `http://localhost:${PORT}`, EXTRA = process.env.EXTRA ?? ''
const out = process.argv[2] || 'wetriver'
fs.mkdirSync(out, { recursive: true })
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--window-size=1280,720'] })
const p = await b.newPage()
await p.setViewport({ width: 1280, height: 720 })
await p.goto(`${BASE}/?tier=low&save=0&intro=0&tips=0&tour=0&companion=off${EXTRA}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 300000, polling: 500 })
const r = await p.evaluate(() => {
  const m = typeof window.__oth.map === "function" ? window.__oth.map() : window.__oth.map, W = m.meta.water, hits = []
  const lines = [['river', W.river], ['riverOut', W.riverOut], ...(W.streams ?? []).map((s, i) => ['stream' + i, s])].filter((l) => l[1])
  let n = 0
  for (const [name, L] of lines) for (let i = 0; i < L.x.length; i++) {
    n++
    const x = L.x[i], z = L.z[i]
    let wet = false
    for (const [dx, dz] of [[0, 0], [20, 0], [-20, 0], [0, 20], [0, -20]]) if (m.wetLevel(x + dx, z + dz, -0.2) !== null || m.wetAt(x + dx, z + dz)[0] > 0.05) wet = true
    if (wet) hits.push([name, Math.round(x), Math.round(z)])
  }
  // (clustered: one a 150 m)
  const spots = []
  for (const h of hits) if (!spots.some((s) => Math.hypot(s[1] - h[1], s[2] - h[2]) < 150)) spots.push(h)
  return { points: n, hits: hits.length, spots, sheets: m.wetSheets.length }
})
console.log(JSON.stringify(r))
fs.writeFileSync(`${out}/wetriver.json`, JSON.stringify(r))
console.log(r.hits === 0 ? 'PASS  no wetland on or within 20 m of a river or a stream' : `FAIL  ${r.hits} river / stream points with a wetland on or by them (${r.spots.length} places)`)
await b.close()
