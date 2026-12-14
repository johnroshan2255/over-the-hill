// coopsteer.mjs — ANOTHER PLAYER'S FRONT WHEELS TURNED AS THEIRS ARE (2026-12-14 — the user: "when B turns right while
// moving forward, A's screen shows his wheels turned left, and vice versa"): B drives forward steering right, then left,
// then backs up steering each way; A's drawn wheels (RemoteCar.steer) must turn the same way as B's own (its sim's).
//   env: PORT (5201), TIER (low), CAR (bronc)
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 5201, BASE = `http://localhost:${PORT}`, CAR = process.env.CAR || 'bronc'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false }
const api = async (method, path, body, token) => { const r = await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); const j = await r.json().catch(() => null); if (!r.ok) throw new Error(`${method} ${path}: ${r.status}`); return j }
const accts = [await api('POST', '/v1/players', { name: 'Asha' }), await api('POST', '/v1/players', { name: 'Ravi' })]
const world = await api('POST', '/v1/worlds', { name: 'Steer', map: 'valley' }, accts[0].token)
await api('POST', '/v1/worlds/join', { code: world.code }, accts[1].token)
const browsers = []
const open = async (who) => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--ignore-gpu-blocklist', '--window-size=1000,600', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 1000, height: 600 } })
  browsers.push(b)
  const p = await b.newPage()
  p.on('pageerror', (e) => console.log(`[${who.name}]`, e.message))
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), { id: who.id, name: who.name, token: who.token })
  await p.goto(`${BASE}/?coop=${world.id}&tier=${process.env.TIER || 'low'}&hour=12&time=0&save=0&dpr=fixed&weaponsites=0&weather=clear&sound=0&tour=0&tips=0&companion=off&solorace=0&intro=0&car=${CAR}`, { waitUntil: 'load', timeout: 180000 })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop, { timeout: 240000, polling: 250 })
  return p
}
const A = await open(accts[0]), B = await open(accts[1])
await sleep(4000)
const sB = await B.evaluate(() => window.__oth.coop.session.me.sid)
// (both on the first airstrip — flat and open: B in the middle, A 25 m to its side, watching)
const strip = await A.evaluate(async () => { const m = await import('/src/oth/Airstrips.ts'); return JSON.parse(JSON.stringify(m.STRIPS[0])) })
for (const [p, side] of [[B, 0], [A, 25]]) await p.evaluate((s, side) => { const o = window.__oth, c = o.car, h = (s.heading * Math.PI) / 180, x = s.x + Math.cos(h) * side, z = s.z - Math.sin(h) * side; c.physics.follow(x, z); c.placeAt(x, z, h) }, strip, side)
await sleep(5000)
const drive = async (gas, turn, label) => {
  await B.bringToFront()
  await B.keyboard.down(gas)
  await sleep(1500)
  await B.keyboard.down(turn)
  const pairs = []
  for (let i = 0; i < 10; i++) {
    await sleep(150)
    const own = await B.evaluate(() => { const w = window.__oth.car.sim.wheels; return (w[0].steer + w[1].steer) / 2 })
    const drawn = await A.evaluate((sB) => window.__oth.coop.remotes.carOf(sB)?.steer ?? NaN, sB)
    const v = await B.evaluate(() => window.__oth.car.sim.speed)
    pairs.push([own, drawn, v])
  }
  await B.keyboard.up(turn); await B.keyboard.up(gas)
  await B.keyboard.down('Space'); await sleep(1500); await B.keyboard.up('Space')
  const late = pairs.slice(4), own = late.reduce((s, p) => s + p[0], 0) / late.length, drawn = late.reduce((s, p) => s + p[1], 0) / late.length, v = late.reduce((s, p) => s + p[2], 0) / late.length
  check(Math.abs(own) > 0.03 && Math.sign(own) === Math.sign(drawn) && Math.abs(drawn) > 0.02, `${label} (B at ${(v * 3.6).toFixed(0)} km/h): B's own wheels ${own.toFixed(3)} rad, drawn on A's screen ${drawn.toFixed(3)} rad`)
}
await drive('KeyW', 'KeyD', 'forward, D')
await drive('KeyW', 'KeyA', 'forward, A')
await sleep(1500)
await drive('KeyS', 'KeyD', 'back, D')
await drive('KeyS', 'KeyA', 'back, A')
console.log(ok ? '\nALL PASS' : '\nSOME FAILED')
for (const b of browsers) await b.close()
process.exit(ok ? 0 : 1)
