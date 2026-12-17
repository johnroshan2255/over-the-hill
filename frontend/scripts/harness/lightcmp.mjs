// lightcmp.mjs — THE LIGHT MEASURED AGAINST REFERENCE FRAMES (2026-12-17 — the user: "we need the light like in Over
// the Hill"): each image's mean colour, luminance, saturation and spread in bands (top / upper middle / lower middle /
// bottom quarters), and its shaded vs lit split (the darkest and brightest fifth of the bottom half); our frame shot
// first, when SHOT is given, from the camera CAM at HOUR.
//   node scripts/harness/lightcmp.mjs ref1.png ref2.png …   env: SHOT (ours.png: shoot it) CAM (x,y,z,tx,ty,tz) HOUR (13) QS PORT
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import path from 'node:path'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new',
  args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : 'metal'}`, '--ignore-gpu-blocklist', '--window-size=1280,720', '--mute-audio', '--allow-file-access-from-files'] })
const files = process.argv.slice(2)
try {
  if (process.env.SHOT) {
    const p = await b.newPage()
    await p.setViewport({ width: 1280, height: 720 })
    await p.goto(`http://localhost:${process.env.PORT || 5200}/?tier=ultra&hour=${process.env.HOUR || 13}&time=0&weather=clear&world=valley&sound=0&save=0&intro=0&tour=0&tips=0&hud=0${process.env.QS ? '&' + process.env.QS : ''}`, { waitUntil: 'load' })
    await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 240000, polling: 250 })
    const cam = (process.env.CAM || '').split(',').map(Number)
    await p.evaluate((c) => { const o = window.__oth; o.car.placeAt(c[3] + 40, c[5] + 40, 0); o.camAt(c) }, cam)
    await sleep(9000)
    await p.evaluate((c) => window.__oth.camAt(c), cam)
    await sleep(2500)
    // (the HUD off: its panels are not the light)
    await p.evaluate(() => { for (const e of document.querySelectorAll('body > div:not(#app):not(canvas)')) if (!e.querySelector('canvas')) e.style.visibility = 'hidden' })
    await p.screenshot({ path: process.env.SHOT })
    files.unshift(process.env.SHOT)
  }
  const q = await b.newPage()
  for (const f of files) {
    const data = 'data:image/png;base64,' + fs.readFileSync(f).toString('base64')
    const r = await q.evaluate(async (data) => {
      const im = new Image(); im.src = data; await im.decode()
      const c = document.createElement('canvas'); c.width = im.width; c.height = im.height
      const g = c.getContext('2d'); g.drawImage(im, 0, 0)
      const d = g.getImageData(0, 0, c.width, c.height).data, W = c.width, H = c.height
      const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b
      const band = (y0, y1) => {
        let n = 0, R = 0, G = 0, B = 0, L = 0, L2 = 0, S = 0
        for (let y = Math.floor(y0 * H); y < Math.floor(y1 * H); y += 2) for (let x = 0; x < W; x += 2) {
          const k = (y * W + x) * 4, r = d[k], gg = d[k + 1], bb = d[k + 2], l = lum(r, gg, bb), mx = Math.max(r, gg, bb), mn = Math.min(r, gg, bb)
          n++; R += r; G += gg; B += bb; L += l; L2 += l * l; S += mx ? (mx - mn) / mx : 0
        }
        const m = L / n
        return { rgb: [R / n, G / n, B / n].map(Math.round), lum: Math.round(m), sd: Math.round(Math.sqrt(L2 / n - m * m)), sat: +(S / n).toFixed(2) }
      }
      // the shaded and the lit fifth of the bottom half
      const ls = []
      for (let y = Math.floor(H / 2); y < H; y += 3) for (let x = 0; x < W; x += 3) { const k = (y * W + x) * 4; ls.push([lum(d[k], d[k + 1], d[k + 2]), d[k], d[k + 1], d[k + 2]]) }
      ls.sort((a, c) => a[0] - c[0])
      const avg = (a) => [1, 2, 3].map((i) => Math.round(a.reduce((s, v) => s + v[i], 0) / a.length))
      return { size: [W, H], top: band(0, 0.25), upper: band(0.25, 0.5), lower: band(0.5, 0.75), bottom: band(0.75, 1), shade: avg(ls.slice(0, ls.length / 5)), lit: avg(ls.slice(-ls.length / 5)) }
    }, data)
    console.log(path.basename(f), JSON.stringify(r))
  }
} finally { await b.close() }
