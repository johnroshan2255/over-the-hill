// A persistent headless game: POST /eval (body: an async function body, its return value JSON) · GET /shot?f=path ·
// GET /reload. Port 5299.
import puppeteer from 'puppeteer-core'
import http from 'node:http'
import fs from 'node:fs'
const URL0 = process.env.URL || 'http://localhost:5200/?save=0&intro=0&tour=0&tips=0&solorace=0&hour=15&weather=clear&rotate=0'
const W = Number(process.env.W || 1280), H = Number(process.env.H || 720)
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 600000,
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', `--window-size=${W},${H}`, ...(process.env.UNCAPPED ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])], defaultViewport: { width: W, height: H } })
let p = await b.newPage()
const log = []
const hook = (pg) => { pg.on('pageerror', (e) => log.push('[pageerror] ' + String(e).slice(0, 400))); pg.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') log.push(`[${m.type()}] ` + m.text().slice(0, 400)) }) }
hook(p)
const ready = async () => { await p.waitForFunction(() => window.__oth && window.__oth.ready && window.__oth.world, { timeout: 300000, polling: 300 }) }
const go = async (u) => { await p.goto(u, { waitUntil: 'load', timeout: 300000 }); await new Promise((r) => setTimeout(r, 2500)); await p.keyboard.press('Enter'); await ready() }
await go(URL0)
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x')
  try {
    if (u.pathname === '/eval') {
      let body = ''; for await (const c of req) body += c
      const r = await p.evaluate(`(async () => { ${body} })()`)
      res.end(JSON.stringify(r) ?? 'undefined')
    } else if (u.pathname === '/shot') {
      await p.screenshot({ path: u.searchParams.get('f'), type: 'jpeg', quality: 85 }); res.end('ok')
    } else if (u.pathname === '/go') {
      await go(u.searchParams.get('u') || URL0); res.end('ready')
    } else if (u.pathname === '/log') { res.end(log.splice(0).join('\n') || '(none)') }
    else if (u.pathname === '/quit') { res.end('bye'); await b.close(); process.exit(0) }
    else res.end('?')
  } catch (e) { res.statusCode = 500; res.end(String(e).slice(0, 1500)) }
}).listen(5299, () => console.log('drv on 5299'))
