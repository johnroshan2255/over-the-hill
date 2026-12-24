// THE BAKES PACKED INTO ONE OUTPUT ON DIRECT3D (src/oth/PackBake.ts) ARE THE SAME, TO THE LAST ROUNDING (1 / 255): the ground cache's four
// textures and the grass field's two baked whole at several places, the old way (?packbake=0) then the packed one,
// read back and compared byte by byte (a difference over 1 fails); and a small step's strip after it. A devtools build's preview (PORT=4185).
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT ?? 4185
const PLACES = [[0, 0], [2600, -2100], [-5200, 900], [5200, 4300]]
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 300000, args: ['--use-angle=d3d11', '--mute-audio'] })
let bad = 0
for (const on of [0, 1]) {
  const p = await b.newPage()
  p.on('pageerror', (e) => { bad++; console.log('PAGE ERROR', e.message) })
  await p.goto(`http://localhost:${PORT}/?play=1&save=0&intro=0&tour=0&tips=0&sound=0&quality=ultra${on ? '' : '&packbake=0'}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && performance.getEntriesByName('oth:shown').length, { timeout: 200000, polling: 300 })
  const out = await p.evaluate(async (on, places) => {
    const o = window.__oth.world ?? window.__oth, cache = o.terrain.cache, field = o.grass.field, frame = () => new Promise((r) => requestAnimationFrame(r))
    const box = await caches.open('packbake'), res = [`packed: ${!!cache.pack} ${!!field.pack}`]
    const read = async (rt, name) => {
      for (let k = 0; k < rt.textures.length; k++) {
        const t = rt.textures[k].pcTexture(), gl = t.device.gl, w = t.width, h = t.height, f = gl.createFramebuffer(), was = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING)
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, f); gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.impl._glTexture, 0)
        const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, was); gl.deleteFramebuffer(f)
        const key = `/${name}-${k}`
        if (!on) { await box.put(key, new Response(px)); continue }
        const old = new Uint8Array(await (await box.match(key)).arrayBuffer()); let n = 0, max = 0, lit = 0, far = 0
        for (let i = 0; i < px.length; i++) { const d = Math.abs(px[i] - old[i]); if (px[i]) lit++; if (d) { n++; if (d > max) max = d; if (d > 1) far++ } }
        res.push(`${name} output ${k}: ${px.length} bytes, ${(100 * lit / px.length).toFixed(0)}% not zero, ${n} differ (${(100 * n / px.length).toFixed(4)}%), ${far} by more than 1, the most ${max}`)
      }
    }
    const cu = cache.update.bind(cache), fu = field.update.bind(field); cache.update = () => {}; field.update = () => {}
    for (const [i, [x, z]] of places.entries()) for (const step of [0, 1]) {
      const X = x + step * 7.3, Z = z - step * 5.1
      if (!step) { cache.invalidate(); field.refresh() }
      for (let j = 0; j < 40; j++) { await frame(); cu(X, Z); fu(X, Z) }
      if (step || i === 0) { await read(cache.rt, `ground ${i}.${step}`); await read(field.rt, `grass ${i}.${step}`) }
    }
    return res
  }, !!on, PLACES)
  console.log(out.join('\n'))
  if (on) for (const l of out) { const m = /, (\d+) by more than 1/.exec(l); if (m && +m[1]) bad++ }
  await p.close()
}
console.log(bad ? `FAIL (${bad})` : 'ALL PASS'); await b.close(); process.exit(bad ? 1 : 0)
