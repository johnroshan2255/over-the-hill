// (scratch) each program's compile on the GPU process: its link → its completion (KHR_parallel_shader_compile's status
// first true), the time it held the queue = completion − max(link, the previous completion); a fresh profile
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = fs.mkdtempSync('C:/Users/johnr/AppData/Local/Temp/claude/s/644626161815/scratchpad/prof-')
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', userDataDir: dir, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
await p.evaluateOnNewDocument(() => {
  const P = WebGL2RenderingContext.prototype, src = new WeakMap(), att = new WeakMap(), L = (window.__sl = []), info = new WeakMap()
  const oShader = P.shaderSource; P.shaderSource = function (s, t) { src.set(s, t); return oShader.call(this, s, t) }
  const oAttach = P.attachShader; P.attachShader = function (pr, s) { const a = att.get(pr) ?? []; a.push(src.get(s) ?? ''); att.set(pr, a); return oAttach.call(this, pr, s) }
  const oLink = P.linkProgram; P.linkProgram = function (pr) {
    const a = att.get(pr) ?? [], f = a.join('\n')
    const u = (f.match(/uniform \w+ (u[A-Z]\w+)/g) ?? []).map((x) => x.split(' ').pop()).filter((x) => !/OthToneMap|OthSRGB|Time|View/.test(x)).slice(0, 5).join(',')
    const e = { src: f, t: performance.now(), len: f.length, loops: (f.match(/\bfor\s*\(/g) ?? []).length, u, done: 0 }
    info.set(pr, e); L.push(e)
    return oLink.call(this, pr)
  }
  const oGet = P.getProgramParameter; P.getProgramParameter = function (pr, k) {
    const v = oGet.call(this, pr, k)
    const e = info.get(pr)
    if (e && !e.done && (k === 0x91b1 || k === this.LINK_STATUS) && v) e.done = performance.now()
    return v
  }
})
await p.goto(`http://localhost:${process.env.PORT || 4174}/?save=0&intro=0&tour=0&tips=0`, { waitUntil: 'domcontentloaded' })
await new Promise((r) => setTimeout(r, 1500))
await p.keyboard.press('Enter')
await p.waitForFunction(() => window.__oth?.ready, { timeout: 300000, polling: 200 })
const L = await p.evaluate(() => window.__sl)
L.sort((a, c) => a.done - c.done)
let prev = 0
for (const e of L) { e.held = e.done ? Math.round(e.done - Math.max(e.t, prev)) : -1; if (e.done) prev = e.done }
console.log('programs', L.length, 'held sum', L.reduce((a, e) => a + Math.max(0, e.held), 0), 'first link', Math.round(L[0]?.t), 'last done', Math.round(prev))
for (const e of [...L].sort((a, c) => c.held - a.held).slice(0, 30)) console.log(e.held, e.len, 'loops' + e.loops, e.u)
const big = [...L].sort((a, c) => c.held - a.held)[0]; fs.writeFileSync('C:/Users/johnr/AppData/Local/Temp/claude/s/644626161815/scratchpad/slow.glsl', big.src)
await b.close()
