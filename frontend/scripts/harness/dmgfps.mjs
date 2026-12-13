// dmgfps.mjs — WHAT A CRASH COSTS THE FRAME (2026-12-13 — the user: "I hit another player's car in co-op and the fps
// dropped to 60 from 143"): at the player's tier (TIER, ultra), uncapped, the chase camera behind the car standing:
// the frame times whole; in the second after a hard blow (the debris, the glass, the dust); with the engine smoking
// (each stage); hit after hit for 4 s (a car held against another). Interleaved twice. env: GAME, TIER, W/H (1920×1080)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const GAME = process.env.GAME || 'http://localhost:5200', TIER = process.env.TIER || 'ultra'
const Wd = +(process.env.W || 1920), Hd = +(process.env.H || 1080)
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-df-'))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, userDataDir: dir, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--disable-gpu-vsync', '--disable-frame-rate-limit', `--window-size=${Wd},${Hd}`, '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], defaultViewport: { width: Wd, height: Hd } })
const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message))
await p.goto(`${GAME}/?save=0&intro=0&sound=0&report=0&tier=${TIER}&tips=0&tour=0&solorace=0&companion=0`, { waitUntil: 'load' })
await p.waitForFunction(() => performance.getEntriesByName('oth:warm-done').length, { timeout: 400000, polling: 200 })
await p.evaluate(() => [...document.querySelectorAll('button.oh-item')].find((x) => /^(Play|New start|Continue)/i.test(x.textContent))?.click())
await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length, { timeout: 200000, polling: 200 })
await new Promise((r) => setTimeout(r, 5000))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const frames = (ms, during) => p.evaluate((ms, during) => new Promise((res) => {
  const g = []; let t0 = performance.now(), end = t0 + ms, k = 0
  const d = window.__oth.car.damage
  const f = (t) => { g.push(t - t0); t0 = t; if (during === 'hits' && (k++ % 6) === 0) d.hit(0, 0.6, -2.1, 0, 0, 1, 7, 'crash'); if (t < end) requestAnimationFrame(f); else { g.shift(); g.sort((a, b) => a - b); const fx = window.__oth.damageCounts?.() ?? null; res({ fps: +(1000 / (g.reduce((a, b) => a + b, 0) / g.length)).toFixed(0), p50: +g[g.length >> 1].toFixed(2), p95: +g[Math.floor(g.length * 0.95)].toFixed(2), max: +g[g.length - 1].toFixed(1), fx }) } }
  requestAnimationFrame(f)
}), ms, during)
const reset = () => p.evaluate(() => { const d = window.__oth.car.damage; d.repair() })
const rows = []
for (let round = 0; round < 2; round++) {
  await reset(); await sleep(1500)
  rows.push(['whole', await frames(3000)])
  await p.evaluate(() => window.__oth.car.damage.hit(0, 0.6, -2.1, 0, 0, 1, 14, 'crash'))
  rows.push(['the second after a hard blow', await frames(1000)])
  await sleep(2500)
  rows.push(['after it, settled', await frames(3000)])
  await reset(); await sleep(1500)
  rows.push(['hit after hit, 4 s', await frames(4000, 'hits')])
  for (const stage of [1, 2, 3]) {
    await reset(); await sleep(800)
    await p.evaluate((st) => { const d = window.__oth.car.damage; for (let i = 0; i < 60 && d.smoke < st && !d.dead; i++) d.hit(0, 0.6, -2.1, 0, 0, 1, 9, 'crash') }, stage)
    await sleep(2500)
    const s = await p.evaluate(() => ({ smoke: window.__oth.car.damage.smoke, pct: Math.round(window.__oth.car.damage.percent * 100) }))
    rows.push([`engine smoke ${s.smoke} (${s.pct} %)`, await frames(3000)])
  }
}
for (const [k, v] of rows) console.log(`${k.padEnd(32)} ${String(v.fps).padStart(5)} fps  p50 ${v.p50}  p95 ${v.p95}  max ${v.max}${v.fx ? '  ' + JSON.stringify(v.fx) : ''}`)
await p.screenshot({ path: path.join(process.env.OUT || '.', 'dmgfps.png') })
console.log('errors', errs.length, errs.slice(0, 3).join(' | '))
await b.close()
