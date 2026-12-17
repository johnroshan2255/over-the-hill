// (scratch) every WebGL2 call over 150 ms on a first visit: which, and the program bound
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = fs.mkdtempSync('C:/Users/johnr/AppData/Local/Temp/claude/s/644626161815/scratchpad/prof-')
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', userDataDir: dir, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
await p.evaluateOnNewDocument(() => {
  const P = WebGL2RenderingContext.prototype, src = new WeakMap(), att = new WeakMap(), T = (window.__gb = [])
  let cur = null
  const oS = P.shaderSource; P.shaderSource = function (s, t) { src.set(s, t); return oS.call(this, s, t) }
  const oA = P.attachShader; P.attachShader = function (pr, s) { const a = att.get(pr) ?? []; a.push(src.get(s) ?? ''); att.set(pr, a); return oA.call(this, pr, s) }
  const oU = P.useProgram; P.useProgram = function (pr) { cur = pr; return oU.call(this, pr) }
  const nm = (pr) => { if (!pr) return '-'; const f = (att.get(pr) ?? []).join('\n'); return f.length + ' ' + (f.match(/uniform \w+ (u[A-Z]\w+)/g) ?? []).map((x) => x.split(' ').pop()).filter((x) => !/OthToneMap|OthSRGB|OthGrade|OthWarm|OthDim|Time\b|View\b/.test(x)).slice(0, 6).join(',') }
  for (const k of Object.getOwnPropertyNames(P)) {
    const d = Object.getOwnPropertyDescriptor(P, k)
    if (!d || typeof d.value !== 'function' || k === 'constructor') continue
    const o = d.value, wrapped = P[k]
    P[k] = function (...a) { const t0 = performance.now(); const v = wrapped.apply(this, a); const dt = performance.now() - t0; if (dt > 150) T.push([Math.round(dt), k, nm(a[0] instanceof WebGLProgram ? a[0] : cur), Math.round(t0)]); return v }
  }
})
await p.goto(`http://localhost:${process.env.PORT || 5200}/?save=0&intro=0&tour=0&tips=0`, { waitUntil: 'domcontentloaded' })
await new Promise((r) => setTimeout(r, 1500))
await p.keyboard.press('Enter')
await p.waitForFunction(() => window.__oth?.ready, { timeout: 300000, polling: 200 })
const T = await p.evaluate(() => window.__gb)
console.log('sum', T.reduce((a, t) => a + t[0], 0))
for (const t of T) console.log(t.join(' | '))
await b.close()
