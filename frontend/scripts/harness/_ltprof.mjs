// (scratch) loadtime's returning visit with a V8 CPU profile: self time by function, and per 1 s slice of the load
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const GAME = process.env.GAME || 'http://localhost:4175'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-ltp-'))
for (let visit = 1; visit <= 2; visit++) {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 600000, userDataDir: dir, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
  const p = await b.newPage(), c = await p.createCDPSession()
  if (visit === Number(process.env.PROFV || 2)) { await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 200 }); await c.send('Profiler.start') }
  const t0 = Date.now()
  await p.goto(`${GAME}/`, { waitUntil: 'domcontentloaded' })
  const isPlay = () => [...document.querySelectorAll('button.oh-item')].find((e) => /^(Play|New start|Continue)/i.test(e.textContent.trim()))
  await p.waitForFunction(`(${isPlay})()`, { timeout: 400000, polling: 50 })
  await p.evaluate(`(${isPlay})().click()`)
  await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length, { timeout: 400000, polling: 50 })
  const shown = Date.now() - t0
  const marks = await p.evaluate(() => performance.getEntriesByType('mark').filter((m) => /^oth:/.test(m.name)).map((m) => `${m.name.slice(4)} ${(m.startTime / 1000).toFixed(2)}`).join(' | '))
  console.log(`visit ${visit}: shown ${(shown / 1000).toFixed(2)} s\n  ${marks}`)
  if (visit === Number(process.env.PROFV || 2)) {
    const { profile } = await c.send('Profiler.stop')
    fs.writeFileSync(process.env.OUT || 'ltprof.cpuprofile', JSON.stringify(profile))
    const byId = new Map(profile.nodes.map((n) => [n.id, n]))
    const self = new Map()
    const dt = profile.timeDeltas
    const slices = new Map()
    let t = profile.startTime
    for (let i = 0; i < profile.samples.length; i++) {
      t += dt[i]
      const n = byId.get(profile.samples[i]), cf = n.callFrame
      const k = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop().split('?')[0]}:${cf.lineNumber + 1}`
      self.set(k, (self.get(k) ?? 0) + dt[i])
      const s = Math.floor((t - profile.startTime) / 1e6)
      if (!slices.has(s)) slices.set(s, new Map())
      const m = slices.get(s); m.set(k, (m.get(k) ?? 0) + dt[i])
    }
    const top = [...self].filter(([k]) => !/^\((idle|program|garbage collector)\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 45)
    console.log('  self time:'); for (const [k, v] of top) console.log(`   ${(v / 1000).toFixed(0).padStart(6)} ms  ${k}`)
    for (const k of ['(idle)', '(program)', '(garbage collector)']) console.log(`   ${k} ${((self.get(k + ' :0') ?? [...self].filter(([x]) => x.startsWith(k)).reduce((s, [, v]) => s + v, 0)) / 1000).toFixed(0)} ms`)
    console.log('  per second (busy ms, top 3):')
    for (const [s, m] of [...slices].sort((a, b) => a[0] - b[0])) {
      const busy = [...m].filter(([k]) => !k.startsWith('(idle)')).reduce((a, [, v]) => a + v, 0)
      const t3 = [...m].filter(([k]) => !/^\((idle|program)\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k.slice(0, 50)} ${(v / 1000).toFixed(0)}`).join(' · ')
      console.log(`   ${String(s).padStart(3)} s  ${(busy / 1000).toFixed(0).padStart(4)}  ${t3}`)
    }
  }
  await new Promise((q) => setTimeout(q, 4000))
  await b.close()
}
fs.rmSync(dir, { recursive: true, force: true })
