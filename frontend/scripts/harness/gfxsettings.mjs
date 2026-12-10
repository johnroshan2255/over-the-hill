// gfxsettings.mjs — SETTINGS › GRAPHICS KEPT AS SET (2026-12-10 — the user: "proper settings, don't auto adjust it, add
// an auto option … anti-aliasing to be set, and fixed settings. Now it automatically reduced"): a fresh player's
// game on a SLOW machine (the CPU ×6 — under 52 fps, where the dynamic resolution used to step in) —
//   1  the defaults (Grass thinning AUTO): the resolution never moves — the grass alone is thinned
//   2  Grass thinning OFF: nothing moves
//   3  a frame-rate limit of 30: ~30 frames a second drawn
//   4  the GRAPHICS tab lists every setting
// (a dev server — PORT, 5200)
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 5200
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling'], defaultViewport: { width: 1280, height: 720 } })
let fails = 0
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) fails++ }
async function run(settings, cpu, secs) {
  const p = await b.newPage()
  const errs = []
  p.on('pageerror', (e) => errs.push(e.message))
  await p.evaluateOnNewDocument((s) => { localStorage.setItem('overhill.settings.v1', JSON.stringify(s)) }, settings)
  await p.goto(`http://localhost:${PORT}/?save=0&intro=0&tour=0&sound=0&tips=0&solorace=0`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready, { timeout: 900000, polling: 250 })
  await sleep(3000)
  const cdp = await p.createCDPSession()
  if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })
  const d0 = await p.evaluate(() => window.__oth.drawn()), dpr0 = d0.dpr
  // frames drawn, counted by rAF — and the frames the game ran (its perf frame clock: __oth.stats().fps is smoothed)
  await p.evaluate(() => { window.__fr = 0; const f = () => { window.__fr++; requestAnimationFrame(f) }; requestAnimationFrame(f) })
  const t0 = Date.now(), dprs = [], grass = []
  while (Date.now() - t0 < secs * 1000) { await sleep(1000); const d = await p.evaluate(() => window.__oth.drawn()); dprs.push(d.dpr); grass.push(d.grass) }
  const fps = await p.evaluate(() => window.__oth.stats().fps)
  const raf = (await p.evaluate(() => window.__fr)) / secs
  await p.close()
  return { dpr0, dprs, grass, aa: d0.aa, api: d0.api, min: Math.min(...dprs), fps, raf, errs }
}
const r1 = await run({}, 6, 20)
check(r1.dprs.every((d) => Math.abs(d - r1.dpr0) < 0.01), `the defaults, the CPU ×6 (${r1.fps.toFixed(0)} fps): the resolution held — ${r1.dpr0} → ${r1.dprs.join(' ')}`)
check(Math.min(...r1.grass) < 0.9, `… and the grass thinned by itself — ${r1.grass.join(' ')}`)
const r2 = await run({ autoGrass: false }, 6, 14)
check(r2.dprs.every((d) => Math.abs(d - r2.dpr0) < 0.01) && r2.grass.every((g) => g === 1), `Grass thinning OFF, the CPU ×6 (${r2.fps.toFixed(0)} fps): nothing moved — the resolution ${r2.dpr0}, the grass ${[...new Set(r2.grass)].join(' ')}`)
const r3 = await run({ fpsCap: '30' }, 1, 8)
check(r3.fps > 26 && r3.fps < 32.5, `a limit of 30: the game ran at ${r3.fps.toFixed(1)} fps (the screen's rAF ${r3.raf.toFixed(0)} a second)`)
const r4 = await run({ antialias: '2', resolution: '75', api: 'webgl2' }, 1, 2)
check(Math.abs(r4.dpr0 - r1.dpr0 * 0.75) < 0.02, `Resolution 75 %: ${r4.dpr0} (100 %: ${r1.dpr0})`)
check(r4.aa === 2 && r4.api === 'webgl2', `Anti-aliasing 2× on WebGL 2 as set: ${r4.aa}× on ${r4.api} (the default: ${r1.aa}× on ${r1.api})`)
const r5 = await run({ antialias: 'off', quality: 'low' }, 1, 2)
check(r5.aa === 0, `Anti-aliasing OFF: ${r5.aa}`)
// the menu's GRAPHICS tab
const p = await b.newPage()
await p.goto(`http://localhost:${PORT}/?save=0&sound=0`, { waitUntil: 'load' })
await p.waitForFunction(() => [...document.querySelectorAll('button.oh-item')].some((x) => /^Settings/i.test(x.textContent)), { timeout: 600000, polling: 300 })
await p.evaluate(() => [...document.querySelectorAll('button.oh-item')].find((x) => /^Settings/i.test(x.textContent)).click())
await sleep(800)
const txt = await p.evaluate(() => document.body.innerText)
const want = ['Quality', 'Anti-aliasing', 'Resolution', 'Grass thinning', 'Frame-rate limit', 'Renderer']
check(want.every((w) => txt.includes(w)) && !txt.includes('Upscaling'), `the GRAPHICS tab (no Upscaling): ${want.filter((w) => txt.includes(w)).join(' · ')}`)
await p.screenshot({ path: process.env.OUT || 'gfxsettings.png' })
const errs = [r1, r2, r3, r4, r5].flatMap((r) => r.errs)
check(!errs.length, `no page errors${errs.length ? ': ' + errs[0].slice(0, 120) : ''}`)
await b.close()
console.log(fails ? 'SOME FAILED' : 'ALL PASS')
