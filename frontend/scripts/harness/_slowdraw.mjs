// (scratch) a FIRST visit: from oth:overlays-done to oth:shown each draw timed with gl.finish() — the ones over 50 ms,
// their program's sources' size and uniforms (which draw makes ANGLE compile)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const GAME = process.env.GAME || 'http://localhost:4175'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-sd-'))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 600000, userDataDir: dir, args: ['--use-angle=d3d11', '--enable-unsafe-webgpu', '--window-size=1920,1080'] })
const p = await b.newPage()
await p.evaluateOnNewDocument((FROM) => {
  const P = WebGL2RenderingContext.prototype, src = new WeakMap(), att = new WeakMap(), rec = [], cur = new WeakMap()
  window.__slow = rec
  let on = false, n = 0, done = false
  window.__gaps = []; let lastR = 0; const raf = () => { const t = performance.now(); if (on && t - lastR > 200) window.__gaps.push([Math.round(lastR), Math.round(t - lastR)]); lastR = t; requestAnimationFrame(raf) }; requestAnimationFrame(raf)
  new PerformanceObserver((l) => { for (const e of l.getEntries()) { if (e.name === FROM) on = true; if (e.name === 'oth:shown') on = false } }).observe({ entryTypes: ['mark'] })
  const ss = P.shaderSource; P.shaderSource = function (s, t) { src.set(s, t); return ss.call(this, s, t) }
  const as = P.attachShader; P.attachShader = function (pr, s) { const a = att.get(pr) ?? []; a.push(s); att.set(pr, a); return as.call(this, pr, s) }
  const up = P.useProgram; P.useProgram = function (pr) { cur.set(this, pr); return up.call(this, pr) }
  const bf = P.bindFramebuffer; let fb = null; P.bindFramebuffer = function (t, f) { fb = f; return bf.call(this, t, f) }
  const vp = P.viewport; let vpv = ''; P.viewport = function (x, y, w, h) { vpv = `${w}x${h}`; return vp.call(this, x, y, w, h) }
  for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
    const f = P[k]
    P[k] = function (...a) {
      if (!on && !done && performance.getEntriesByName(FROM).length) on = true
      if (on && performance.getEntriesByName('oth:shown').length) { on = false; done = true }
      if (!on) return f.apply(this, a)
      this.finish()
      const t = performance.now()
      const r = f.apply(this, a)
      this.finish()
      const dt = performance.now() - t
      n++
      if (dt > 50) {
        const pr = cur.get(this), ts = (att.get(pr) ?? []).map((s) => src.get(s) ?? '')
        const fsrc = ts.find((t) => /pc_fragColor|gl_FragColor/.test(t)) ?? ts[1] ?? '', vsrc = ts.find((t) => t !== fsrc) ?? ''
        rec.push({ dt: Math.round(dt), k, at: Math.round(t), n, fb: fb ? 'target' : 'canvas', vp: vpv, vs: vsrc.length, fs: fsrc.length, uni: (fsrc.match(/uniform\s+\w+\s+\w+\s+(\w+)|uniform\s+\w+\s+(\w+)/g) ?? []).map((u) => u.split(/\s+/).pop()).filter((u) => !/^(uSun|uSky|uAmb|uFog|uCam|uLod|uLens|uTime|uNight|uRock|uWrap|uHead|uTail|uLamp|uFire|uCloud|uRain|uMarsh|uWet|uWind|uGlow|uMist|uHigh|uDeck|uHaze|uOth|tone)/.test(u)).slice(0, 10).join(','), attrs: (vsrc.match(/(?:in|attribute)\s+\w+\s+(\w+)\s*;/g) ?? []).map((u) => u.split(/\s+/).pop()).join(' ') })
      }
      return r
    }
  }
}, process.env.FROM || 'oth:overlays-done')
await p.goto(`${GAME}/`, { waitUntil: 'domcontentloaded' })
const isPlay = () => [...document.querySelectorAll('button.oh-item')].find((e) => /^(Play|New start|Continue)/i.test(e.textContent.trim()))
await p.waitForFunction(`(${isPlay})()`, { timeout: 400000, polling: 50 })
await p.evaluate(`(${isPlay})().click()`)
await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length, { timeout: 600000, polling: 100 })
console.log(await p.evaluate(() => performance.getEntriesByType('mark').filter((m) => /warm-shaders|oth:play$|overlays-done|shown/.test(m.name)).map((m) => m.name.slice(4) + ' ' + (m.startTime / 1000).toFixed(2)).join(' | ')))
console.log('rAF gaps', JSON.stringify(await p.evaluate(() => window.__gaps)))
for (const r of await p.evaluate(() => window.__slow)) console.log(JSON.stringify(r).slice(0, 400))
await b.close()
