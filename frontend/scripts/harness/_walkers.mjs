// _walkers.mjs <code> — three players join the room by its code and walk about on foot (headless), till killed
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const CODE = process.argv[2], BASE = 'http://localhost:5200'
const api = async (m, p, body, tok) => { const r = await fetch(BASE + p, { method: m, headers: { 'content-type': 'application/json', ...(tok ? { authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); return r.json() }
const names = ['Asha', 'Ravi', 'Meera']
const P = []
for (const [i, name] of names.entries()) {
  const a = await api('POST', '/v1/players', { name })
  const W = await api('POST', '/v1/worlds/join', { code: CODE }, a.token)
  const dir = `C:/Users/johnr/.claude/jobs/282f2242/tmp/walker${i}`
  fs.rmSync(dir, { recursive: true, force: true })
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', userDataDir: dir, protocolTimeout: 900000, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=640,360', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] })
  const p = await b.newPage(); await p.setViewport({ width: 640, height: 360 })
  p.on('pageerror', (e) => { if (!/AudioContext/.test(e.message)) console.log(`[${name} err]`, e.message) })
  await p.evaluateOnNewDocument((x) => localStorage.setItem('overhill.player.v1', JSON.stringify(x)), a)
  await p.goto(`${BASE}/?coop=${(W.world ?? W).id}&tier=low&sound=0`, { waitUntil: 'load', timeout: 300000 })
  P.push({ p, name })
  console.log(name, 'joining', (W.world ?? W).id)
}
for (const { p, name } of P) { await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop, { timeout: 600000, polling: 1000 }); console.log(name, 'in') }
await sleep(5000)
for (const { p } of P) { try { await p.evaluate(() => window.__oth.foot()) } catch {} }
console.log('walking')
let t = 0
for (;;) {
  for (const { p, name } of P) {
    try {
      const s = await p.evaluate(() => ({ onFoot: window.__oth.onFoot, x: Math.round(window.__oth.hero.pos.x), z: Math.round(window.__oth.hero.pos.z) }))
      if (!s.onFoot) await p.evaluate(() => window.__oth.foot())
      const turn = Math.random() < 0.5 ? 'KeyA' : 'KeyD'
      await p.keyboard.down('KeyW'); if (Math.random() < 0.4) await p.keyboard.down(turn)
      await sleep(300 + Math.random() * 500)
      await p.keyboard.up(turn); await p.keyboard.up('KeyW')
      if (t % 20 === 0) console.log(name, JSON.stringify(s))
    } catch (e) { console.log(name, 'step err', e.message.slice(0, 120)) }
  }
  t++
  await sleep(500)
}
