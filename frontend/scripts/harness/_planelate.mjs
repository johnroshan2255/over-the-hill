// after PLAY: frame times for 10 s (the plane arrives at ~1.5 s), the plane ready, the sounds loaded; per renderer
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
for (const api of ['webgpu', 'webgl2']) for (const late of ['1', '0']) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-pl-'))
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, userDataDir: dir, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--autoplay-policy=no-user-gesture-required'], defaultViewport: { width: 1280, height: 720 } })
  const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()) })
  await p.goto(`http://localhost:4173/?save=0&api=${api}&planelate=${late}`, { waitUntil: 'load' })
  await p.waitForFunction(() => performance.getEntriesByName('oth:warm-done').length, { timeout: 300000, polling: 100 })
  await p.evaluate(() => [...document.querySelectorAll('button.oh-item')].find((x) => /^(Play|New start)/i.test(x.textContent))?.click())
  await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length, { timeout: 120000, polling: 50 })
  const r = await p.evaluate(() => new Promise((res) => { const ft = []; let last = performance.now(); const t0 = last; const f = () => { const n = performance.now(); ft.push(n - last); last = n; if (n - t0 < 10000) requestAnimationFrame(f); else res(ft) }; requestAnimationFrame(f) }))
  const st = await p.evaluate(() => ({ plane: !!window.__oth?.plane?.ready, beds: window.__oth?.audio?.debug?.()?.beds ? 'ok' : 'n/a' }))
  const s = [...r].sort((a, b) => b - a)
  console.log(`${api} planelate=${late}: frames ${r.length}, worst ${s.slice(0, 3).map((x) => x.toFixed(0)).join('/')} ms, >50 ms ${r.filter((x) => x > 50).length}, >100 ms ${r.filter((x) => x > 100).length} · plane ready ${st.plane} · errors ${errs.length}${errs.length ? ' — ' + errs.slice(0, 2).join(' | ') : ''}`)
  await b.close(); fs.rmSync(dir, { recursive: true, force: true })
}
