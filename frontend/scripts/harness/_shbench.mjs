// (scratch) compile + link + draw a captured program in a blank page, cold (a random comment defeats the cache): ms
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const [vsF, fsF] = process.argv.slice(2)
const vs = fs.readFileSync(vsF, 'utf8'), fsrc = fs.readFileSync(fsF, 'utf8')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-sb-'))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 600000, userDataDir: dir, args: ['--use-angle=d3d11', '--window-size=800,600'] })
const p = await b.newPage()
const r = await p.evaluate((vs, fsrc, tag) => {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64; document.body.appendChild(c)
  const gl = c.getContext('webgl2')
  const mk = (t, s) => { const sh = gl.createShader(t); gl.shaderSource(sh, s.replace('\n', `\n// ${tag}\n`)); gl.compileShader(sh); return sh }
  const t0 = performance.now()
  const v = mk(gl.VERTEX_SHADER, vs), f = mk(gl.FRAGMENT_SHADER, fsrc), pr = gl.createProgram()
  gl.attachShader(pr, v); gl.attachShader(pr, f); gl.linkProgram(pr)
  const ok = gl.getProgramParameter(pr, gl.LINK_STATUS)
  const t1 = performance.now()
  if (!ok) return { err: gl.getProgramInfoLog(pr) + ' | ' + gl.getShaderInfoLog(f) + ' | ' + gl.getShaderInfoLog(v) }
  gl.useProgram(pr)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  gl.finish()
  return { link: Math.round(t1 - t0), draw: Math.round(performance.now() - t1) }
}, vs, fsrc, String(Math.random()))
console.log(JSON.stringify(r).slice(0, 600))
await b.close()
