// (the look work) how much road runs past a rise on its side — the length a "wall by rule" would line, by height
import puppeteer from 'puppeteer-core'
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'] })
const p = await b.newPage()
await p.goto(`http://localhost:5200/?sound=0&tour=0&tips=0&save=0&intro=0&solorace=0&tier=low`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready, { timeout: 600000, polling: 500 })
await wait(2000)
console.log(JSON.stringify(await p.evaluate(() => {
  const m = window.__oth.world.map, H = (x, z) => m.height(x, z)
  const out = { valley: { road: 0 }, outland: { road: 0 } }
  const lines = [...m.meta.trails.lines.map((l) => [l, 'valley']), ...(m.meta.outland?.trails?.lines ?? []).map((l) => [l, 'outland'])]
  for (const [l, w] of lines) for (let i = 0; i < l.length - 1; i++) {
    const [x, z] = l[i], [nx, nz] = l[i + 1], seg = Math.hypot(nx - x, nz - z), hd = Math.atan2(-(nx - x), -(nz - z)), sx = Math.cos(hd), sz = -Math.sin(hd), y = H(x, z)
    out[w].road += seg
    for (const s of [-1, 1]) {
      const rise = Math.max(H(x + sx * 9 * s, z + sz * 9 * s), H(x + sx * 15 * s, z + sz * 15 * s)) - y
      for (const t of [3, 5, 8]) if (rise > t) out[w][`side>${t}m`] = (out[w][`side>${t}m`] ?? 0) + seg
    }
  }
  for (const w of Object.values(out)) for (const k in w) w[k] = Math.round(w[k])
  return out
})))
await b.close()
