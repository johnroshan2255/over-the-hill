// (scratch) a RETURNING visit's main thread, profiled: one warm-up visit, then the profiled one — self time by function
// and by phase (the oth: marks)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const dir = fs.mkdtempSync('C:/Users/johnr/AppData/Local/Temp/claude/s/644626161815/scratchpad/prof-')
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', userDataDir: dir, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const URL = `http://localhost:${process.env.PORT || 4174}/?save=0&intro=0&tour=0&tips=0`
async function visit(prof) {
  const p = await b.newPage()
  const c = await p.createCDPSession()
  if (prof) { await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 500 }); await c.send('Profiler.start') }
  await p.goto(URL, { waitUntil: 'domcontentloaded' })
  await p.waitForFunction(() => /CONTINUE|PLAY THE VALLEY/.test(document.body.innerText.replace(/\s+/g, ' ')), { timeout: 60000, polling: 50 })
  await p.keyboard.press('Enter')
  await p.waitForFunction(() => window.__oth?.ready, { timeout: 300000, polling: 100 })
  if (prof) {
    const { profile } = await c.send('Profiler.stop')
    const self = new Map(), byId = new Map(profile.nodes.map((n) => [n.id, n]))
    const dt = profile.timeDeltas
    profile.samples.forEach((id, i) => { const n = byId.get(id), f = n.callFrame, k = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber}`; self.set(k, (self.get(k) ?? 0) + (dt[i] ?? 0) / 1000) })
    const tot = [...self.values()].reduce((a, v) => a + v, 0)
    console.log('sampled ms', Math.round(tot))
    for (const [k, v] of [...self].sort((a, c) => c[1] - a[1]).slice(0, 40)) console.log(Math.round(v), k.slice(0, 120))
  }
  await p.close()
}
await visit(false)
await visit(true)
await b.close()
