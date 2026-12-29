// EVERY LEVEL OF SYSTEM (2026-12-29): a new player's PLAY -> a car taken -> W held; the fps, the level drawn, what the resolution did by
// itself (SlowCard.ts), errors. A `--mode devtools` build served, a quiet machine:  PORT=4181 node scripts/harness/levels.mjs <out> [regex of names]
// (one GPU here: a weak PROCESSOR is played by throttling; a weak GPU by a huge picture, ?maxdpr=4 at 1920x1080 and device scale 4)
import { createRequire } from 'node:module'
import fs from 'node:fs'
const puppeteer = createRequire(import.meta.url)('puppeteer-core'), sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const out = process.argv[2], only = process.argv[3]; fs.mkdirSync(out, { recursive: true })
const PC = { w: 1920, h: 1080, d: 1 }, LAP = { w: 1366, h: 768, d: 1 }, PH = { w: 844, h: 390, d: 2, touch: true }
const L = [
  ['01 strong PC, 1080p', PC, '', 1], ['02 strong PC, 4K', { w: 1920, h: 1080, d: 2 }, '', 1], ['03 strong PC, WebGL2', PC, 'api=webgl2', 1],
  ['04 high (Iris Xe class)', LAP, 'pcgpu=high&api=webgl2', 2], ['05 medium (UHD class)', LAP, 'pcgpu=medium&api=webgl2', 3], ['06 low (old HD), slow CPU', LAP, 'pcgpu=low&api=webgl2', 4],
  ['07 4 GB Chromebook', LAP, 'gpu=weak&pcgpu=low&mem=4&api=webgl2', 4], ['08 phone, flagship', PH, 'mobile=1&phonegpu=strong', 2], ['09 phone, mid', PH, 'mobile=1&phonegpu=mid&api=webgl2', 4], ['10 phone, entry', PH, 'mobile=1&phonegpu=weak&api=webgl2', 5],
  ['11 picked ULTRA', PC, 'tier=ultra', 1], ['12 picked HIGH', PC, 'tier=high', 1], ['13 picked MEDIUM', PC, 'tier=medium', 1], ['14 picked LOW', PC, 'tier=low', 1],
  ['15 no graphics card (software)', { w: 800, h: 450, d: 1 }, 'api=webgl2', 1, 'swiftshader'],
]
let bad = 0
for (const [name, v, q, cpu, angle] of L) {
  if (only && !new RegExp(only).test(name)) continue
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 280000, args: [`--use-angle=${angle ?? 'd3d11'}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: v.w, height: v.h, deviceScaleFactor: v.d, hasTouch: !!v.touch, isMobile: !!v.touch, isLandscape: true } })
  const errs = []; let P
  try {
    const p = await b.newPage(), c = await p.createCDPSession(); P = p; p.on('pageerror', (e) => errs.push(e.message))
    await c.send('Network.enable'); await c.send('Network.setBlockedURLs', { urls: ['*/v1/*'] })
    if (cpu > 1) { await c.send('Emulation.setCPUThrottlingRate', { rate: cpu }); await c.send('Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency: 4 }) }
    const pick = /tier=(\w+)/.exec(q)?.[1]; if (pick) await p.evaluateOnNewDocument((k) => { if (!localStorage.getItem('overhill.settings.v1')) localStorage.setItem('overhill.settings.v1', JSON.stringify({ quality: k })) }, pick)
    await p.goto(`http://localhost:${process.env.PORT || 4181}/?sound=0&daily=0&intro=0&report=0&slowcard=1&${pick ? '' : q}`, { waitUntil: 'domcontentloaded' })
    const play = "[...document.querySelectorAll('button.oh-item')].find((e) => /^Play/.test(e.textContent.trim()))"
    await p.waitForFunction(play, { timeout: 60000, polling: 100 }); await p.evaluate(play + '.click()')
    await p.waitForSelector('.sp.on .sp-tag', { timeout: angle ? 200000 : 60000 }); await sleep(2500); await p.evaluate(() => document.querySelectorAll('.sp-tag')[1].click()); await sleep(900)
    const t = Date.now(); await p.evaluate(() => document.querySelector('.sp-take').click())
    await p.waitForFunction(() => !document.querySelector('.sp.on') && window.__oth.car.sim, { timeout: 200000 }); const took = Date.now() - t
    await p.evaluate(() => { window.__n = 0; window.__w = 0; let l = 0; const f = (t) => { window.__n++; if (l) window.__w = Math.max(window.__w, t - l); l = t; requestAnimationFrame(f) }; requestAnimationFrame(f); const c = window.__oth.car.pos; window.__s = [c.x, c.z] })
    await sleep(1000); await p.keyboard.down('KeyW'); const N = () => p.evaluate(() => window.__n)
    const secs = angle ? 48 : 34, a = await N(); await sleep(8000); const m = await N(); await sleep((secs - 8) * 1000); const z = await N(); await p.keyboard.up('KeyW')
    const r = await p.evaluate(() => { const o = window.__oth, s = o.slowCard, cv = document.querySelector('canvas'), g = cv.getBoundingClientRect(), c = o.car.pos; return { level: (o.tier?.name ?? o.tier) || '?', px: `${cv.width}x${cv.height}`, drove: Math.round(Math.hypot(c.x - window.__s[0], c.z - window.__s[1])), steps: s?.steps.join('>') || '-', last: s?.last, worst: Math.round(window.__w), look: getComputedStyle(document.querySelector('.oth-lookbtn')).display !== 'none', bar: document.querySelector('.oth-coins .nx').style.transform } })
    await p.screenshot({ path: `${out}/${name.slice(0, 2)}.jpg`, type: 'jpeg', quality: 78 })
    const ok = !errs.length && r.drove > 15; if (!ok) bad++
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name} · CPU ÷${cpu} · car in ${(took / 1000).toFixed(1)} s · fps ${((m - a) / 8).toFixed(0)} then ${((z - m) / (secs - 8)).toFixed(0)} ·`, JSON.stringify(r), errs.length ? 'ERRORS ' + [...new Set(errs)].join(' | ').slice(0, 300) : '')
  } catch (e) { bad++; await P?.screenshot({ path: `${out}/${name.slice(0, 2)}-fail.jpg`, type: 'jpeg' }).catch(() => {}); console.log(await P?.evaluate(() => [document.body.className, [...document.querySelectorAll('button')].map((b) => b.textContent.trim().slice(0, 20)).join(',').slice(0, 300), location.href].join(' # ')).catch((x) => x.message)); console.log('FAIL', name, e.message.slice(0, 200), errs.slice(0, 2).join(' | ')) }
  await b.close()
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS')
