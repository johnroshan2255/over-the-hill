// (scratch) a FIRST visit's programs: when each finished linking (KHR_parallel_shader_compile, polled), its sources' size
// and a tag — the gaps between finishes ≈ each one's compile in the GPU process (it compiles one at a time)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const GAME = process.env.GAME || 'http://localhost:4175'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-lk-'))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 600000, userDataDir: dir, args: ['--use-angle=d3d11', '--enable-unsafe-webgpu', '--window-size=1920,1080'] })
const p = await b.newPage()
await p.evaluateOnNewDocument(() => {
  const P = WebGL2RenderingContext.prototype, src = new WeakMap(), att = new WeakMap(), rec = []
  window.__links = rec
  const ss = P.shaderSource; P.shaderSource = function (s, t) { src.set(s, t); return ss.call(this, s, t) }
  const as = P.attachShader; P.attachShader = function (pr, s) { const a = att.get(pr) ?? []; a.push(s); att.set(pr, a); return as.call(this, pr, s) }
  const lp = P.linkProgram
  P.linkProgram = function (pr) {
    const ext = this.getExtension('KHR_parallel_shader_compile')
    const ts = (att.get(pr) ?? []).map((s) => src.get(s) ?? '')
    const fs = ts.find((t) => /gl_FragColor|pc_fragColor|out\s+highp\s+vec4/.test(t)) ?? ts[1] ?? ''
    const vs = ts.find((t) => t !== fs) ?? ''
    const r = { t0: performance.now(), t1: 0, vs: vs.length, fs: fs.length, tag: (fs.match(/(?:\/\/|#define)\s*([A-Za-z_][\w ]{3,40})/g) ?? []).slice(0, 4).join(' ¦ '), uni: (fs.match(/uniform\s+\w+\s+(\w+)/g) ?? []).slice(0, 6).map((u) => u.split(/\s+/).pop()).join(','), loops: (fs.match(/\bfor\s*\(/g) ?? []).length + (vs.match(/\bfor\s*\(/g) ?? []).length }
    if (fs.length > 60000) { r.fsrc = fs; r.vsrc = vs }
    rec.push(r)
    lp.call(this, pr)
    if (ext) { const gl = this; const poll = () => { if (gl.getProgramParameter(pr, ext.COMPLETION_STATUS_KHR)) r.t1 = performance.now(); else setTimeout(poll, 5) }; setTimeout(poll, 0) }
  }
})
await p.goto(`${GAME}/`, { waitUntil: 'domcontentloaded' })
const isPlay = () => [...document.querySelectorAll('button.oh-item')].find((e) => /^(Play|New start|Continue)/i.test(e.textContent.trim()))
await p.waitForFunction(`(${isPlay})()`, { timeout: 400000, polling: 50 })
await p.evaluate(`(${isPlay})().click()`)
await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length, { timeout: 600000, polling: 100 })
await new Promise((r) => setTimeout(r, 3000))
const rec = await p.evaluate(() => window.__links.map((r) => ({ ...r })))
const marks = await p.evaluate(() => performance.getEntriesByType('mark').filter((m) => /world-start|warm-start|warm-shaders|oth:play$|shown/.test(m.name)).map((m) => m.name.slice(4) + ' ' + (m.startTime / 1000).toFixed(2)).join(' | '))
console.log(marks)
const done = rec.filter((r) => r.t1).sort((a, c) => a.t1 - c.t1)
let last = 0
for (const r of done) { r.gap = r.t1 - Math.max(last, r.t0); last = r.t1 }
console.log('programs', rec.length, 'finished', done.length, 'sum of gaps', (done.reduce((s, r) => s + r.gap, 0) / 1000).toFixed(1), 's')
for (const r of [...done].sort((a, c) => c.gap - a.gap).slice(0, Number(process.env.N || 30))) console.log(`${(r.gap / 1000).toFixed(2).padStart(6)} s  at ${(r.t1 / 1000).toFixed(1)}  vs ${r.vs} fs ${r.fs} loops ${r.loops}  ${r.uni}  ${r.tag.slice(0, 90)}`)
fs.writeFileSync('C:/Users/johnr/.claude/jobs/282f2242/tmp/links.json', JSON.stringify(rec))
await b.close()
