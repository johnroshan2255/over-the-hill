// (scratch) which programs the first visit's compile waits on: every WebGL2 call that blocks on a program (link status,
// uniforms' locations, …) timed, by program; a fresh profile
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = fs.mkdtempSync('C:/Users/johnr/AppData/Local/Temp/claude/s/644626161815/scratchpad/prof-')
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', userDataDir: dir, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
await p.evaluateOnNewDocument(() => {
  const P = WebGL2RenderingContext.prototype, src = new WeakMap(), att = new WeakMap(), T = (window.__sp = [])
  const oShader = P.shaderSource; P.shaderSource = function (s, t) { src.set(s, t); return oShader.call(this, s, t) }
  const oAttach = P.attachShader; P.attachShader = function (pr, s) { const a = att.get(pr) ?? []; a.push(src.get(s) ?? ''); att.set(pr, a); return oAttach.call(this, pr, s) }
  const name = (pr) => { const a = att.get(pr) ?? []; const f = a.join('\n'); const m = f.match(/\/\/ *(\w[\w .-]{2,40})/); return (f.length + ' ' + (m ? m[1] : '') + ' ' + (f.match(/uniform \w+ (\w+)/g) ?? []).slice(0, 4).join(',')).slice(0, 140) }
  for (const fn of ['getProgramParameter', 'getUniformLocation', 'getActiveUniform', 'getAttribLocation', 'useProgram', 'getProgramInfoLog']) {
    const o = P[fn]
    P[fn] = function (pr, ...r) { const t0 = performance.now(); const v = o.call(this, pr, ...r); const d = performance.now() - t0; if (d > 20) T.push([Math.round(d), fn, name(pr)]); return v }
  }
})
await p.goto(`http://localhost:${process.env.PORT || 4174}/?save=0&intro=0&tour=0&tips=0`, { waitUntil: 'domcontentloaded' })
await new Promise((r) => setTimeout(r, 1500))
await p.keyboard.press('Enter')
await p.waitForFunction(() => window.__oth?.ready, { timeout: 300000, polling: 200 })
const T = await p.evaluate(() => window.__sp)
const sum = T.reduce((a, t) => a + t[0], 0)
console.log('blocked', sum, 'ms in', T.length, 'calls')
for (const t of T.sort((a, c) => c[0] - a[0]).slice(0, 25)) console.log(t.join(' | '))
await b.close()
