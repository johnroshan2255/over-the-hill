// (scratch) the load A/B on the dev server: per config, a first visit then RETURNING visits in one profile — the time
// to oth:shown, and the 20 s after it: frames over 50 / 100 ms, the worst. env: CFGS ("name=qs;name=qs"), VISITS (3)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const CFGS = (process.env.CFGS || 'old=&warmall=1&stagewarm=0&late=0;new=').split(';').map((c) => c.split('='))
const VISITS = Number(process.env.VISITS || 3), AFTER = Number(process.env.AFTER || 20)
for (const [name, ...rest] of CFGS) {
  const qs = rest.join('=')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-ab-'))
  for (let v = 1; v <= VISITS; v++) {
    const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 600000, userDataDir: dir, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
    const p = await b.newPage()
    const t0 = Date.now()
    await p.goto(`http://localhost:5200/?intro=0&tour=0&tips=0${qs}`, { waitUntil: 'domcontentloaded' })
    const isPlay = () => [...document.querySelectorAll('button.oh-item')].find((e) => /^(Play|New start|Continue)/i.test(e.textContent.trim()))
    await p.waitForFunction(`(${isPlay})()`, { timeout: 400000, polling: 50 })
    await p.evaluate(`(${isPlay})().click()`)
    await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length, { timeout: 400000, polling: 50 })
    const shown = (Date.now() - t0) / 1000
    const f = await p.evaluate((secs) => new Promise((res) => { const d = []; let last = performance.now(); const end = last + secs * 1000; const t = () => { const n = performance.now(); d.push(n - last); last = n; if (n < end) requestAnimationFrame(t); else res(d) }; requestAnimationFrame(t) }), AFTER)
    const over = (ms) => f.filter((x) => x > ms).length, worst = [...f].sort((a, b) => b - a).slice(0, 4).map((x) => Math.round(x)).join(', ')
    const marks = await p.evaluate(() => performance.getEntriesByType('mark').filter((m) => /world-start|world-built|warm-start|warm-shaders|^oth:play$|shown/.test(m.name)).map((m) => m.name.slice(4) + ' ' + (m.startTime / 1000).toFixed(1)).join(' | '))
    console.log(`${name.padEnd(5)} visit ${v}: SHOWN ${shown.toFixed(2)} s · next ${AFTER} s: ${f.length} frames, >50 ms ${over(50)}, >100 ms ${over(100)}, worst ${worst}  [${marks}]`)
    await new Promise((q) => setTimeout(q, 3000))
    await b.close()
  }
  fs.rmSync(dir, { recursive: true, force: true })
}
