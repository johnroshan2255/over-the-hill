// (scratch) a FIRST visit traced from oth:warm-start to oth:shown — the GPU process's longest slices
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
const GAME = process.env.GAME || 'http://localhost:4175'
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-gt-'))
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 600000, userDataDir: dir, args: ['--use-angle=d3d11', '--enable-unsafe-webgpu', '--window-size=1920,1080'] })
const p = await b.newPage()
await p.goto(`${GAME}/`, { waitUntil: 'domcontentloaded' })
const isPlay = () => [...document.querySelectorAll('button.oh-item')].find((e) => /^(Play|New start|Continue)/i.test(e.textContent.trim()))
await p.waitForFunction(`(${isPlay})()`, { timeout: 400000, polling: 50 })
await p.evaluate(`(${isPlay})().click()`)
await p.waitForFunction(() => performance.getEntriesByName('oth:warm-start').length, { timeout: 600000, polling: 50 })
const OUT = 'C:/Users/johnr/.claude/jobs/282f2242/tmp/gputrace.json'
await p.tracing.start({ path: OUT, categories: ['gpu', 'viz', 'cc', 'skia', 'toplevel', 'disabled-by-default-gpu.service', 'disabled-by-default-gpu.decoder', 'blink', 'v8.execute', 'devtools.timeline'] })
await p.waitForFunction(() => performance.getEntriesByName('oth:shown').length, { timeout: 600000, polling: 100 })
await p.tracing.stop()
console.log(await p.evaluate(() => performance.getEntriesByType('mark').filter((m) => /warm-start|warm-shaders|oth:play$|shown/.test(m.name)).map((m) => m.name.slice(4) + ' ' + (m.startTime / 1000).toFixed(2)).join(' | ')))
await b.close()
const t = JSON.parse(fs.readFileSync(OUT, 'utf8'))
const ev = t.traceEvents ?? t
const names = new Map(); for (const e of ev) if (e.ph === 'M' && e.name === 'process_name') names.set(e.pid, e.args.name)
const tn = new Map(); for (const e of ev) if (e.ph === 'M' && e.name === 'thread_name') tn.set(e.pid + ':' + e.tid, e.args.name)
const long = ev.filter((e) => e.ph === 'X' && e.dur > 300000).sort((a, c) => c.dur - a.dur).slice(0, 40)
const t0 = Math.min(...ev.filter((e) => e.ts > 0).map((e) => e.ts))
for (const e of long) console.log(`${(e.dur / 1e6).toFixed(2).padStart(6)} s at ${((e.ts - t0) / 1e6).toFixed(2).padStart(6)}  ${names.get(e.pid) ?? e.pid} / ${tn.get(e.pid + ':' + e.tid) ?? e.tid}  ${e.cat}  ${e.name}  ${JSON.stringify(e.args ?? {}).slice(0, 120)}`)
