// posejump.mjs — A JUMP SEEN BY THE OTHERS (2026-12-11: coophill saw Ravi on the hill's top on his own screen and at its
// foot, 340 m away, on Asha's, seconds after — and coopevent's convoy a player stuck short of a waypoint): two players in
// one session; A is put 340 m away (as a reset, CALL VEHICLE, a drop race's start, a harness's placeAt do); B's view of A
// sampled every 100 ms for 6 s, then a second jump back, then a run of short jumps (12 m every 400 ms, 30 m/s — a
// harness's drive). PASS: B sees A within 3 m of where A is, 1.5 s after each jump at most; the short ones followed.
//   node scripts/harness/posejump.mjs     env: PORT (5200), UDP (1: the poses over UDP as the game does; 0: the socket)
// Needs the server on :5280 (with its UDP — bound to 127.0.0.1) and the dev server.
import puppeteer from 'puppeteer-core'
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`, UDP = process.env.UDP !== '0'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false }
const api = async (method, path, body, token) => (await fetch(BASE + path, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })).json()
const browsers = []
const open = async (acct, id) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], defaultViewport: { width: 640, height: 360 } })
  browsers.push(b)
  const p = await b.newPage()
  await p.evaluateOnNewDocument((a) => localStorage.setItem('overhill.player.v1', JSON.stringify(a)), acct)
  await p.goto(`${BASE}/?coop=${id}&tier=low&tips=0&tour=0&sound=0&save=0${UDP ? '' : '&udp=0'}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.coop && !window.__oth.coop.session.closed, { timeout: 300000, polling: 500 })
  return p
}
const a = await api('POST', '/v1/players', { name: 'Asha' }), b = await api('POST', '/v1/players', { name: 'Ravi' })
const W = await api('POST', '/v1/worlds', { name: 'Jump test', visibility: 'invite' }, a.token)
await api('POST', '/v1/worlds/join', { code: W.code }, b.token)
const [A, B] = await Promise.all([open(a, W.id), open(b, W.id)])
await sleep(4000)
console.log(`   (UDP: A ${await A.evaluate(() => !!window.__oth.coop.session.udp.live)}, B ${await B.evaluate(() => !!window.__oth.coop.session.udp.live)})`)
const mine = () => A.evaluate(() => { const c = window.__oth.car.pos; return [c.x, c.z] })
const seen = () => B.evaluate(() => { const r = window.__oth.coop.remotes.list.find((q) => q.name === 'Asha'); return r ? [r.x, r.z] : null })
const put = (x, z) => A.evaluate((x, z) => window.__oth.car.placeAt(x, z, 0), x, z)
/** after a jump: how long till B sees A within 3 m (ms; Infinity: never in 6 s) */
const follow = async (label) => {
  const t0 = Date.now(); let at = Infinity
  while (Date.now() - t0 < 6000) {
    const m = await mine(), s = await seen()
    if (s && Math.hypot(m[0] - s[0], m[1] - s[1]) < 3) { at = Date.now() - t0; break }
    await sleep(100)
  }
  const m = await mine(), s = await seen()
  check(at <= 1500, `${label}: B sees A there after ${at === Infinity ? 'never (6 s)' : `${at} ms`} (A at ${m.map((v) => v.toFixed(0))}, B draws ${s?.map((v) => v.toFixed(0))})`)
}
const [x0, z0] = await mine()
await put(-334 + 5, -1587 + 2); await follow('a jump of ~340 m')
await sleep(1500)
await put(-400, -1243); await follow('and back')
await sleep(1500)
// (a harness's drive: 12 m every 400 ms along a line)
let worst = 0
for (let k = 1; k <= 25; k++) {
  await put(-400 + k * 12, -1243); await sleep(400)
  const m = await mine(), s = await seen()
  if (s) worst = Math.max(worst, Math.hypot(m[0] - s[0], m[1] - s[1]))
}
check(worst < 20, `a drive of 12 m every 400 ms: B never more than ${worst.toFixed(1)} m behind`)
for (const b of browsers) await b.close()
console.log(ok ? 'ALL PASS' : 'SOME FAILED')
process.exit(ok ? 0 : 1)
