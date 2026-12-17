// _driver.mjs — a headless DRIVER for watching from a real browser (2026-12-13): makes two accounts and a room on the
// server behind PORT's dev server, prints the passenger's account (to put into the watching browser's localStorage) and
// the room, waits until the passenger is in the room, puts its car by the shore road and, once someone sits in it, drives
// curves for MINUTES. env: PORT (5201), MINUTES (3), EXTRA (switches for the driver's page)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const PORT = process.env.PORT || 5201, BASE = `http://localhost:${PORT}`, MIN = Number(process.env.MINUTES || 3)
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (method, path, body, token) => {
  const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${JSON.stringify(j)}`)
  return j
}
const a = await api('POST', '/v1/players', { name: 'Driver' }), b = await api('POST', '/v1/players', { name: 'Rider' })
const W = await api('POST', '/v1/worlds', { name: 'Ride along', visibility: 'invite' }, a.token)
await api('POST', '/v1/worlds/join', { code: W.code }, b.token)
fs.writeFileSync(process.argv[2] || 'rider.json', JSON.stringify({ acct: b, world: W.id }))
console.log('RIDER', JSON.stringify({ acct: b, world: W.id }))
const br = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const p = await br.newPage()
await p.evaluateOnNewDocument((x) => localStorage.setItem('overhill.player.v1', JSON.stringify(x)), a)
await p.goto(`${BASE}/?coop=${W.id}&tier=low&save=0&intro=0&tips=0&tour=0${process.env.EXTRA ?? ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 240000, polling: 500 })
console.log('DRIVER IN')
await p.waitForFunction(() => window.__oth.coop.session.remotes.size > 0, { timeout: 600000, polling: 1000 })
await sleep(6000)
const CAR = { x: -438.3, z: -1261.8, h: -1.919 }
await p.evaluate((c) => { const o = window.__oth; o.car.physics.follow(c.x, c.z); o.car.sim.place(c.x, o.height(c.x, c.z) + 0.6, c.z, c.h) }, CAR)
console.log('CAR PLACED', JSON.stringify(CAR))
// (seated for 3 s running — a boarding begun and dropped is no rider)
await p.waitForFunction(() => { const S = window.__oth.coop.session, w = (window.__seatT ??= { t: 0 }); if (S.seats.size > 0) { w.t ||= Date.now() } else w.t = 0; return w.t && Date.now() - w.t > 3000 }, { timeout: 600000, polling: 300 })
console.log('RIDER SEATED — driving')
await sleep(2000)
const t0 = Date.now()
while (Date.now() - t0 < MIN * 60000) {
  await p.keyboard.down('KeyW'); await sleep(3000)
  await p.keyboard.down('KeyD'); await sleep(3500); await p.keyboard.up('KeyD')
  await sleep(2000)
  await p.keyboard.down('KeyA'); await sleep(3500); await p.keyboard.up('KeyA')
  await sleep(1500)
}
await p.keyboard.up('KeyW')
console.log('DONE')
await br.close()
