// WARM-UP OF A DISPOSED MESH (2026-12-14 — the user's "camera got stuck": PlayCanvas "reading 'impl'" each frame, the picture held 2 s):
// a mesh with a program never seen added hidden, its geometry disposed while the warm draw waits for the link (WebGL2).
// Pass: errors 0 in every trial. node scripts/harness/warmdispose.mjs (dev server on :5200; N= trials)
import puppeteer from 'puppeteer-core'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 600000, args: ['--use-angle=d3d11', '--mute-audio', '--disable-background-timer-throttling'], defaultViewport: { width: 960, height: 540 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => errs.push(e.message))
await p.goto(`http://localhost:5200/?api=webgl2&tier=ultra&sound=0&save=0&tips=0&tour=0&solorace=0${process.env.QS ?? ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car?.sim, { timeout: 300000, polling: 500 })
await sleep(4000)
const r = await p.evaluate(async (N) => {
  const GFX = await import('/src/oth/gfx/index.ts')
  const o = window.__oth, scene = o.scene ?? o.world?.scene
  const frames = () => new Promise((res) => requestAnimationFrame(() => res()))
  let errors = 0
  addEventListener('error', () => errors++)
  const out = []
  for (let k = 0; k < N; k++) {
    // a program never seen: a big fragment shader (slow to link) with a unique constant
    let body = ''
    for (let i = 0; i < 400; i++) body += `c += sin(vec3(${i}.0 * ${(Math.random() + k).toFixed(6)}) + c.yzx * ${i % 7}.1);\n`
    const mat = new GFX.ShaderMaterial({ vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: `void main() { vec3 c = vec3(0.1); ${body} gl_FragColor = vec4(fract(c), 1.0); }` })
    const m = new GFX.Mesh(new GFX.SphereGeometry(1, 8, 6), mat)
    m.position.copy(o.car.pos); m.position.y += 30
    m.visible = false            // (hidden: only the warm-up draws it)
    scene.add(m)
    await frames(); await frames()
    m.geometry.dispose()          // (disposed while its warm instance is kept)
    scene.remove(m)
    const e0 = errors, t0 = performance.now()
    for (let f = 0; f < 400; f++) await frames()
    out.push({ errors: errors - e0, ms: Math.round(performance.now() - t0) })
  }
  return out
}, +(process.env.N ?? 3))
console.log(JSON.stringify(r)); console.log('page errors:', errs.length, errs.slice(0, 2))
await b.close()
