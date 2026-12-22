// (scratch) every shader source the game hands WebGL, hashed, on two visits of one profile: which differ between them
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-sd-'))
const GAME = process.env.GAME || 'http://localhost:4175'
const seen = []
for (let v = 1; v <= 2; v++) {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 600000, userDataDir: dir, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
  const p = await b.newPage()
  await p.evaluateOnNewDocument(() => {
    window.__src = []
    const o = WebGL2RenderingContext.prototype.shaderSource
    WebGL2RenderingContext.prototype.shaderSource = function (s, src) { window.__src.push(src); return o.call(this, s, src) }
  })
  await p.goto(`${GAME}/`, { waitUntil: 'domcontentloaded' })
  const isPlay = () => [...document.querySelectorAll('button.oh-item')].find((e) => /^(Play|New start|Continue)/i.test(e.textContent.trim()))
  await p.waitForFunction(`(${isPlay})()`, { timeout: 400000, polling: 50 })
  await p.evaluate(`(${isPlay})().click()`)
  await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length, { timeout: 400000, polling: 200 })
  const src = await p.evaluate(() => window.__src)
  seen.push(src)
  console.log(`visit ${v}: ${src.length} shaders, ${(src.reduce((s, x) => s + x.length, 0) / 1e6).toFixed(2)} MB`)
  await new Promise((q) => setTimeout(q, 3000))
  await b.close()
}
const a = new Set(seen[0]), only2 = seen[1].filter((s) => !a.has(s))
console.log(`in visit 2 but not visit 1: ${only2.length} (${(only2.reduce((s, x) => s + x.length, 0) / 1e6).toFixed(2)} MB)`)
fs.mkdirSync(process.env.OUT || 'sd', { recursive: true })
// (each one's nearest from visit 1 — the lines that differ)
for (const [i, s] of only2.slice(0, 8).entries()) {
  const L = s.split('\n'), head = L.slice(0, 3).join(' | ')
  let best = null, bd = Infinity
  for (const t of seen[0]) { if (Math.abs(t.length - s.length) > 400) continue; const M = t.split('\n'); let d = 0; for (let k = 0; k < Math.max(L.length, M.length); k++) if (L[k] !== M[k]) d++; if (d < bd) { bd = d; best = M } }
  console.log(`-- #${i} ${s.length} chars; ${bd} lines differ from the nearest`)
  if (best) { let n = 0; for (let k = 0; k < L.length && n < 6; k++) if (L[k] !== best[k]) { console.log(`   2: ${String(L[k]).slice(0, 150)}\n   1: ${String(best[k]).slice(0, 150)}`); n++ } }
}
fs.rmSync(dir, { recursive: true, force: true })
