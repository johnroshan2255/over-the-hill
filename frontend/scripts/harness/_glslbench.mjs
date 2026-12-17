// (scratch) one program's compile timed in a blank page — VS / FS from a dumped source (split at the second #version),
// with edits: node _glslbench.mjs file.glsl [label=js-function-body-that-maps-fs ...]
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const src = fs.readFileSync(process.argv[2], 'utf8'), at = src.indexOf('#version', 10)
const vs = src.slice(0, at), fs0 = src.slice(at)
const variants = [['base', 'return fs'], ...process.argv.slice(3).map((a) => { const i = a.indexOf('='); return [a.slice(0, i), a.slice(i + 1)] })]
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-gpu-shader-disk-cache'] })
const p = await b.newPage()
await p.goto('about:blank')
for (const [label, body] of variants) {
  const f = new Function('fs', body)(fs0) + `\n// ${Math.random()}`
  const r = await p.evaluate((vs, f) => {
    const gl = (window.__gl ??= document.createElement('canvas').getContext('webgl2'))
    const mk = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o }
    const t0 = performance.now()
    const v = mk(gl.VERTEX_SHADER, vs), fr = mk(gl.FRAGMENT_SHADER, f), pr = gl.createProgram()
    gl.attachShader(pr, v); gl.attachShader(pr, fr); gl.linkProgram(pr)
    const ok = gl.getProgramParameter(pr, gl.LINK_STATUS)
    return { ms: Math.round(performance.now() - t0), ok, log: ok ? '' : (gl.getShaderInfoLog(fr) || gl.getProgramInfoLog(pr)).slice(0, 300) }
  }, vs, f)
  console.log(label, r.ms, r.ok ? '' : r.log)
}
await b.close()
