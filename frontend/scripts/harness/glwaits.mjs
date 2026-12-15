// glwaits.mjs — THE MAIN THREAD WAITING ON THE GL DRIVER (2026-12-15, the low-end load freeze — docs/PERF.md): every
// WebGL call over 30 ms from the first byte (a fresh profile, behind the title) — what was asked (getProgramParameter's
// LINK / ACTIVE_ATTRIBUTES …, a bufferData of n bytes), the program by its size and uniforms, the game's stack; and the
// programs FIRST DRAWN in the 1.5 s before the longest (on ANGLE / D3D11 a big program's real compile is its first draw).
//   node scripts/harness/glwaits.mjs        env: CPU (1: × slower), PLAY (1: on into play, 8 s), Q (URL params) — dev server :5200
import puppeteer from 'puppeteer-core'
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--window-size=1280,720'], defaultViewport: { width: 1280, height: 720 } })
const ctx = await b.createBrowserContext(); const p = await ctx.newPage()
const cdp = await p.target().createCDPSession(); await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.CPU || 1) })
await p.evaluateOnNewDocument(() => {
  window.__sw = []
  const P = WebGL2RenderingContext.prototype
  const src = new WeakMap(), att = new WeakMap()
  let cur = null; const up = P.useProgram; P.useProgram = function (pr) { cur = pr; return up.call(this, pr) }; window.__cur = () => cur
  window.__first = []; const seenP = new WeakSet()
  for (const dn of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const g = P[dn]; P[dn] = function (...a) { if (cur && !seenP.has(cur)) { seenP.add(cur); window.__first.push({ at: Math.round(performance.now()), prog: window.__progName(cur), stack: new Error().stack.split('\n').slice(2, 40).map((l) => l.trim().replace(/^at /, '').replace(/\(?https?:\/\/[^/]+\//, '').replace(/\?[^:]*/, '')).filter((l) => /src\/oth|src\/main|src\/ui/.test(l)).slice(0, 4).join(' < ') }) } return g.apply(this, a) } }
  const ss = P.shaderSource; P.shaderSource = function (sh, t) { src.set(sh, t); return ss.call(this, sh, t) }
  const as = P.attachShader; P.attachShader = function (pr, sh) { const l = att.get(pr) ?? []; l.push(sh); att.set(pr, l); return as.call(this, pr, sh) }
  window.__progName = (pr) => { const l = att.get(pr) ?? []; const t = l.map((x) => src.get(x) ?? '').join('\n'); const u = [...new Set([...t.matchAll(/uniform\s+\w+\s+(u[A-Z]\w+)/g)].map((m) => m[1]))]; return `${(t.length / 1024).toFixed(0)}KB ${u.slice(0, 6).join(',')}` }
  for (const name of ['getProgramParameter', 'getUniformLocation', 'getActiveUniform', 'getShaderParameter', 'getError', 'readPixels', 'getParameter', 'clientWaitSync', 'getExtension', 'getSyncParameter', 'bufferData', 'bufferSubData', 'texImage2D', 'texSubImage2D', 'texStorage2D', 'drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'compileShader', 'linkProgram', 'useProgram', 'flush', 'texImage3D', 'texSubImage3D', 'generateMipmap']) {
    const f = P[name]
    P[name] = function (...a) { const t = performance.now(); const r = f.apply(this, a); const dt = performance.now() - t
      if (dt > 30) window.__sw.push({ at: Math.round(t), dt: Math.round(dt), prog: name === 'getProgramParameter' ? window.__progName(a[0]) : /^draw/.test(name) ? window.__progName(window.__cur()) : /buffer|tex/.test(name) ? String(a.find((x) => x && x.byteLength)?.byteLength ?? '') : '', call: name + (name === 'getProgramParameter' ? '/' + (a[1] === 0x8B82 ? 'LINK' : a[1] === 0x91B1 ? 'COMPLETION' : a[1].toString(16)) : ''), stack: new Error().stack.split('\n').slice(2, 30).map((l) => l.trim().replace(/^at /, '').replace(/\(?https?:\/\/[^/]+\//, '').replace(/\?[^:]*/, '')).filter((l) => /src\/oth|src\/main|src\/ui/.test(l)).slice(0, 5).join(' < ') })
      return r }
  }
})
await p.goto(`http://localhost:5200/?${process.env.Q ?? ''}`, { waitUntil: 'load', timeout: 900000 })
await p.waitForFunction(() => window.__othGarageReady, { timeout: 900000, polling: 1000 })
if (process.env.PLAY === '1') { await p.evaluate(() => [...document.querySelectorAll('.oh-item')].find((e) => /^(Play|Continue)/.test(e.textContent ?? ''))?.click()); await p.waitForFunction(() => window.__oth?.ready && !document.body.classList.contains('oth-behind'), { timeout: 900000, polling: 500 }).catch(() => {}); await new Promise((r) => setTimeout(r, 8000)) }
const sw = await p.evaluate(() => window.__sw)
const marks = await p.evaluate(() => performance.getEntriesByType('mark').filter((m) => m.name.startsWith('oth:')).map((m) => [m.name.slice(4), Math.round(m.startTime)]))
console.log(marks.map(([n, t]) => `${n} ${t}`).join(' · '))
console.log(`GL calls over 30 ms: ${sw.length}, ${sw.reduce((a, e) => a + e.dt, 0)} ms in all`)
for (const e of sw.sort((a, b) => b.dt - a.dt).slice(0, 30)) console.log(`${String(e.dt).padStart(6)} ms at ${e.at} ${e.call} {${e.prog}}  — ${e.stack}`)
const first = await p.evaluate(() => window.__first)
const big = sw.sort((a, b) => b.dt - a.dt)[0]
if (big) { console.log(`\nfirst draws in the 1.5 s before the longest (${big.dt} ms at ${big.at}):`); for (const e of first.filter((e) => e.at > big.at - 1500 && e.at <= big.at + 5)) console.log(`  ${e.at} {${e.prog}} — ${e.stack}`) }
await b.close()
