// seatlook.mjs [outDir] — THE PASSENGERS SEEN (2026-11-28): frames of getting in and out of another player's car, from
// fixed cameras beside it — B by the front right door (the clip mirrored), C by the back left; seen in the driver's
// game (A: his own car's doors opened for them) and in B's own (the other's car's door). Needs the server and the dev
// server.   env: PORT (5200), TIER (high)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const out = process.argv[2] ?? 'seatlook'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`, TIER = process.env.TIER || 'high'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const api = async (m, p, body, tok) => { const r = await fetch(BASE + p, { method: m, headers: { 'content-type': 'application/json', ...(tok ? { authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); return r.json() }
const acc = []
for (const n of ['A', 'B', 'C']) acc.push(await api('POST', '/v1/players', { name: n }))
const W = await api('POST', '/v1/worlds', { name: 'Seats' }, acc[0].token)
for (const a of acc.slice(1)) await api('POST', '/v1/worlds/join', { code: W.code }, a.token)
const pages = [], browsers = []
for (const a of acc) {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=960,540', '--mute-audio'], defaultViewport: { width: 960, height: 540 } })
  browsers.push(b)
  const p = await b.newPage()
  p.on('pageerror', (e) => console.log(`[${a.name} err]`, e.message))
  await p.evaluateOnNewDocument((x) => localStorage.setItem('overhill.player.v1', JSON.stringify(x)), a)
  await p.goto(`${BASE}/?coop=${W.id}&tier=${TIER}&save=0&hour=11`, { waitUntil: 'load' })
  pages.push(p)
}
for (const p of pages) await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop, { timeout: 240000, polling: 500 })
await sleep(7000)
const [A, B, C] = pages
const car = await A.evaluate(() => { const c = window.__oth.car; return { x: c.pos.x, y: c.pos.y, z: c.pos.z, h: c.sim.heading } })
// car space → world (forward −z)
const W2 = (lx, ly, lz) => [car.x + lx * Math.cos(car.h) + lz * Math.sin(car.h), car.y + ly, car.z - lx * Math.sin(car.h) + lz * Math.cos(car.h)]
const camRight = [...W2(5.5, 1.4, -1.5), ...W2(0.8, 0.9, 0.2)], camLeft = [...W2(-5.5, 1.4, 1.0), ...W2(-0.8, 0.9, 0.6)]
for (const [k, p] of [B, C].entries()) {
  await p.evaluate(() => window.__oth.foot())
  await p.waitForFunction(() => window.__oth.onFoot && window.__oth.hero.state === 'move', { timeout: 20000, polling: 200 }).catch(() => {})
  const at = W2(k ? -3.4 : 3.4, 0, k ? 1.2 : -0.4)
  await p.evaluate((x, z, h) => { window.__oth.hero.appear(x, z, h); window.__oth.footCam() }, at[0], at[2], car.h + (k ? -Math.PI / 2 : Math.PI / 2))
}
await sleep(1500)
const film = async (p, cam, name, n, every) => {
  await p.evaluate((c) => window.__oth.camAt(c), cam)
  for (let i = 0; i < n; i++) { await sleep(every); await p.screenshot({ path: `${out}/${name}_${i}.png` }) }
  await p.evaluate(() => window.__oth.camAt())
}
// B in by the front right (the mirrored clip): seen by A and by B
await B.evaluate(() => window.__oth.foot())
await Promise.all([film(A, camRight, 'A_sees_B_in', 6, 650), film(B, camRight, 'B_own_in', 6, 650)])
await B.waitForFunction(() => window.__oth.passenger?.phase === 'seated', { timeout: 20000, polling: 100 }).catch(() => {})
console.log('B', JSON.stringify(await B.evaluate(() => window.__oth.passenger)))
// C in by the back left (the clip as it is)
await C.evaluate(() => window.__oth.foot())
await film(A, camLeft, 'A_sees_C_in', 6, 650)
await C.waitForFunction(() => window.__oth.passenger?.phase === 'seated', { timeout: 20000, polling: 100 }).catch(() => {})
console.log('C', JSON.stringify(await C.evaluate(() => window.__oth.passenger)))
await A.evaluate((c) => window.__oth.camAt(c), [...W2(4.5, 2.2, -4.5), ...W2(0, 0.9, 0)]); await sleep(400)
await A.screenshot({ path: `${out}/A_two_aboard.png` })
await A.evaluate(() => window.__oth.camAt())
// B out by the front right
await B.evaluate(() => window.__oth.foot())
await film(A, camRight, 'A_sees_B_out', 6, 600)
console.log('B out', JSON.stringify(await B.evaluate(() => ({ p: window.__oth.passenger, foot: window.__oth.onFoot }))))
for (const b of browsers) await b.close()
