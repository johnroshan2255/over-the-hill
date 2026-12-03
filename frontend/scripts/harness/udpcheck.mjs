// udpcheck.mjs [outDir] — THE POSES OVER UDP, CHECKED (2026-12-03 — the user: "UDP-style transport, with a fallback
// that's always there, optimised, in every browser, no latency"; backend/src/udp.rs, src/net/Udp.ts,
// docs/MULTIPLAYER.md §13). Its own server on :5280 (UDP bound on :5290, the browsers told :5291), and between the
// browsers and it two BAD LINES run here, each set as the check goes:
//   - TCP :5281 → :5280 (the WebSocket, the HTTP): `lat` ms + up to `jit` more, each way, in order; a chunk "lost"
//     (`loss`) waits a retransmit more (2 × lat + 50 ms — TCP's fast retransmit, kind to TCP) and holds every chunk
//     behind it, as TCP does;
//   - UDP :5291 → :5290 (the data channels, one socket a browser as a NAT has): the same lat + jit (each datagram on
//     its own — they may pass each other), a lost one gone; and `block` — 'both', 'down' (server → game) or 'up'.
// Four players, each their own Chrome: A drives in circles; B and C watch; D's browser has no WebRTC at all.
//   1 · the channels come up beside the sockets; the poses go over them; D plays on its socket
//   2 · UDP blocked: everyone back on the socket at once — the longest gap in A's poses on B's screen; back when unblocked
//   3 · one way only (server → game blocked): never used
//   4 · a clean line and a bad one (40 ms + 20, 2 % lost), UDP against the WebSocket: the delay of A's poses on B's
//       screen (p50 / p95 / p99 / max above the quickest), the gaps, what was lost — and how far behind the game draws A
// Needs: the production build on :5200 (`npx vite build && npx vite preview --port 5200`), the server built
//   (SERVER, default ../backend/target/release/overhill-server).   env: PORT (5200), SECS (10 — each measure),
//   ONLY=open (stop after 1), NOLOOP=1 (Chrome without --allow-loopback-in-peer-connection)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import dgram from 'node:dgram'
import { spawn } from 'node:child_process'

const out = process.argv[2] ?? 'udpcheck'
fs.mkdirSync(out, { recursive: true })
const PORT = process.env.PORT || 5200, BASE = `http://localhost:${PORT}`, SECS = Number(process.env.SECS || 10)
const SERVER = process.env.SERVER || '../backend/target/release/overhill-server'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ok = true
const check = (c, what) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${what}`); if (!c) ok = false; return c }

// ---- the lines
const line = { lat: 0, jit: 0, loss: 0, block: 'none' }
const later = (ms, f) => (ms <= 0 ? f() : setTimeout(f, ms))
// TCP: in order; a lost chunk waits a retransmit and holds the rest
const tcpPipe = (from, to) => {
  let last = 0
  from.on('data', (chunk) => {
    const now = Date.now()
    let at = now + line.lat + Math.random() * line.jit
    if (Math.random() < line.loss) at += 2 * line.lat + 50
    at = Math.max(last, at)
    last = at
    later(at - now, () => { if (!to.destroyed) to.write(chunk) })
  })
  from.on('close', () => setTimeout(() => to.destroy(), line.lat + line.jit + 50))
  from.on('error', () => {})
}
const tcp = net.createServer((c) => {
  c.setNoDelay(true)
  const s = net.connect(5280, '127.0.0.1')
  s.setNoDelay(true)
  tcpPipe(c, s)
  tcpPipe(s, c)
}).listen(5281, '127.0.0.1')
// UDP: one socket a browser (a NAT's), each datagram on its own
const udp = dgram.createSocket('udp4')
const nat = new Map()
let udpIn = 0, udpOut = 0
const udpSend = (sock, b, port, addr, dir) => {
  if (line.block === 'both' || line.block === dir) return
  if (Math.random() < line.loss) return
  later(line.lat + Math.random() * line.jit, () => { try { sock.send(b, port, addr) } catch { /* (closed) */ } })
}
udp.on('message', (b, from) => {
  const key = `${from.address}:${from.port}`
  let s = nat.get(key)
  if (!s) {
    s = dgram.createSocket('udp4')
    s.on('message', (b2) => { udpOut++; udpSend(udp, b2, from.port, from.address, 'down') })
    s.bind(0, '127.0.0.1')
    nat.set(key, s)
  }
  udpIn++
  udpSend(s, b, 5290, '127.0.0.1', 'up')
})
udp.bind(5291, '127.0.0.1')

// ---- the server
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'oth-udp-'))
const server = spawn(SERVER, [], { env: { ...process.env, OVERHILL_ADDR: '127.0.0.1:5280', OVERHILL_UDP: '127.0.0.1:5290', OVERHILL_UDP_PUBLIC: '127.0.0.1:5291', OVERHILL_DB: path.join(tmp, 'game.db'), OVERHILL_MAPS: path.resolve('public/oth'), OVERHILL_DRAIN_SECS: '0', RUST_LOG: 'warn' }, stdio: ['ignore', 'inherit', 'inherit'] })
process.on('exit', () => { try { server.kill('SIGKILL') } catch { /* (gone) */ } })
for (let i = 0; i < 100; i++) { try { if ((await fetch('http://127.0.0.1:5280/health')).ok) break } catch { /* (not up yet) */ } await sleep(100) }
const status = async () => (await (await fetch('http://127.0.0.1:5280/v1/status')).json()).udp
check((await status())?.on, 'the server has its UDP port')

const api = async (method, p, body, token) => {
  const r = await fetch('http://127.0.0.1:5280' + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(`${method} ${p}: ${r.status} ${JSON.stringify(j)}`)
  return j
}
const names = ['Asha', 'Ravi', 'Chen', 'Dara']
const accts = []
for (const n of names) accts.push(await api('POST', '/v1/players', { name: n }))
const world = await api('POST', '/v1/worlds', { name: 'UDP valley', map: 'valley' }, accts[0].token)
for (const a of accts.slice(1)) await api('POST', '/v1/worlds/join', { code: world.code }, a.token)

const errs = [], browsers = []
const open = async (who, noRtc = false) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 240000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--window-size=640,360', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...(process.env.NOLOOP ? [] : ['--allow-loopback-in-peer-connection'])], defaultViewport: { width: 640, height: 360 } })
  browsers.push(b)
  const page = await b.newPage()
  page.on('pageerror', (e) => { errs.push(`${who.name}: ${e.message}`); console.log(`[${who.name} pageerror]`, e.message) })
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) { errs.push(`${who.name}: ${m.text().slice(0, 200)}`); console.log(`[${who.name}]`, m.text().slice(0, 300)) } })
  await page.evaluateOnNewDocument((acct) => localStorage.setItem('overhill.player.v1', JSON.stringify(acct)), { id: who.id, name: who.name, token: who.token })
  // (a browser without WebRTC — an old one, or one with it turned off)
  if (noRtc) await page.evaluateOnNewDocument(() => { delete window.RTCPeerConnection; delete window.webkitRTCPeerConnection })
  await page.goto(`${BASE}/?coop=${world.id}&server=http://127.0.0.1:5281&tier=low&hour=12&time=0&save=0&dpr=fixed&tour=0`, { waitUntil: 'load', timeout: 120_000 })
  await page.waitForFunction(() => window.__oth?.ready && window.__oth.coop?.session, { timeout: 180_000, polling: 250 })
  return page
}
const [pa, pb, pc, pd] = await Promise.all([open(accts[0]), open(accts[1]), open(accts[2]), open(accts[3], true)])
const P = { A: pa, B: pb, C: pc, D: pd }
const u = (p) => p.evaluate(() => window.__oth.coop.session.udp.debug())

// ---- what B sees of A: every pose of A's as it arrives (whichever way), and how far behind the game draws A
for (const p of [pb, pd]) {
  await p.evaluate(() => {
    const S = window.__oth.coop.session
    const L = (window.__uc = { log: [], delay: [] })
    const orig = S.message
    let via = 0
    const of = S.udp.onFrame
    S.udp.onFrame = (b) => { via = 1; try { of(b) } finally { via = 0 } }
    S.message = function (b) {
      if (b[0] === 2) {
        const now = performance.now(), dv = new DataView(b.buffer, b.byteOffset, b.byteLength)
        let o = 6
        for (let i = 0; i < b[5]; i++) { const sid = dv.getUint16(o, true), t = dv.getUint16(o + 2, true), k = b[o + 4]; L.log.push([Date.now(), now, sid, t, via]); o += 5 + k * 17 }
      }
      return orig.call(this, b)
    }
    setInterval(() => { const r = [...S.remotes.values()].find((r) => r.name === 'Asha'); if (r && !Number.isNaN(r.clock.off)) L.delay.push([Date.now(), r.clock.delay]) }, 100)
  })
}
// (each page's channel, every 20 ms: when it stopped being live, and why — the harness's own record)
for (const p of [pa, pb]) await p.evaluate(() => {
  const U = window.__oth.coop.session.udp, F = (window.__flips = [])
  let was = U.live
  setInterval(() => { const l = U.live; if (l !== was) { F.push([Date.now(), l, U.state, Math.round(performance.now() - U.heard)]); was = l } }, 20)
})
const sidOf = async (p, name) => p.evaluate((n) => [...window.__oth.coop.session.remotes.values()].find((r) => r.name === n)?.sid, name)
const aOnB = await sidOf(pb, 'Asha'), aOnD = await sidOf(pd, 'Asha')
// A ON A CIRCLE, 30 poses a second exactly as the game sends them while driving (its own sends swallowed: a car
// driven by held keys in a headless page runs into a tree and stops — a still player sends one a second)
await pa.evaluate(async () => {
  const S = window.__oth.coop.session, L = (window.__ua = { sent: [] }), orig = S.sendPose.bind(S)
  let tpl = null
  S.sendPose = (ents) => { tpl ??= ents[0] }
  while (!tpl) await new Promise((r) => setTimeout(r, 50))
  const [x0, y0, z0] = tpl.p
  let a = 0, at = performance.now()
  const step = () => {
    const now = performance.now()
    a += ((now - at) / 1000) * 0.5 // (0.5 rad/s on a 20 m circle: 10 m/s)
    at = now
    orig([{ slot: 0, kind: tpl.kind, flags: 0, p: [x0 + 20 * Math.cos(a) - 20, y0, z0 + 20 * Math.sin(a)], q: [0, Math.sin(a / 2), 0, Math.cos(a / 2)] }])
    L.sent.push(Date.now())
  }
  // (paced on the clock, not a timer's whims: every 33.3 ms)
  let next = performance.now()
  const tick = () => { const now = performance.now(); while (next <= now) { step(); next += 1000 / 30 } setTimeout(tick, Math.max(0, next - performance.now())) }
  tick()
})

/** A's poses on `p` between Date.now() `t0` and `t1`: the delay of each (first arrival, above the quickest — ms), the
 *  gaps between new ones, what was lost, the game's drawing delay. */
const measure = async (p, sid, t0, t1) => {
  const L = await p.evaluate(() => window.__uc)
  const sent = (await pa.evaluate(() => window.__ua.sent)).filter((d) => d >= t0 && d <= t1)
  const log = L.log.filter(([d, , s]) => s === sid && d >= t0 && d <= t1)
  const viaUdp = log.filter((l) => l[4]).length
  const seen = new Map()
  let base = null, last16 = null, newest = -Infinity, lastNew = null, twice = 0
  const gaps = [], delays = []
  for (const [, now, , t] of log) {
    if (last16 === null) { base = t; last16 = t } else { let d = t - last16; if (d < -32768) d += 65536; else if (d > 32768) d -= 65536; base += d; last16 = t }
    if (seen.has(base)) { twice++; continue }
    seen.set(base, now)
    delays.push(now - base)
    if (base > newest) { if (lastNew !== null) gaps.push(now - lastNew); lastNew = now; newest = base }
  }
  const min = Math.min(...delays)
  const q = (a, f) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(f * s.length))] : NaN }
  const d = delays.map((x) => x - min)
  const got = seen.size
  const draw = L.delay.filter(([t]) => t >= t0 && t <= t1).map(([, v]) => v)
  return { n: seen.size, udp: log.length ? viaUdp / log.length : 0, sent: sent.length, lost: sent.length ? Math.max(0, 1 - got / sent.length) : NaN, twice, p50: q(d, 0.5), p95: q(d, 0.95), p99: q(d, 0.99), max: Math.max(...d), gap99: q(gaps, 0.99), gapMax: Math.max(...gaps), draw: draw.reduce((a, b) => a + b, 0) / (draw.length || 1) }
}
const fmt = (m) => `${m.n} poses (${Math.round(m.udp * 100)} % over UDP, ${m.sent} sent, ${(m.lost * 100).toFixed(1)} % lost, ${m.twice} twice) · delay p50 ${m.p50.toFixed(1)} · p95 ${m.p95.toFixed(1)} · p99 ${m.p99.toFixed(1)} · max ${m.max.toFixed(1)} ms · gaps p99 ${m.gap99.toFixed(0)} max ${m.gapMax.toFixed(0)} ms · drawn ${m.draw.toFixed(0)} ms behind`
const waitFor = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return Date.now() - t; await sleep(50) } return -1 }


console.log('\n— 1 · the channels —')
const upIn = await waitFor(async () => (await Promise.all([pa, pb, pc].map(u))).every((s) => s.live), 10000)
check(upIn >= 0, `A, B and C on UDP within ${upIn} ms of asking: ${JSON.stringify(await u(pb))}`)
check((await waitFor(async () => (await status()).players === 3, 3000)) >= 0, `the server sends three players' poses over UDP: ${JSON.stringify(await status())}`)
const dState = await u(pd)
check(dState.state === 'none' && !dState.live, `D has no WebRTC: "${dState.why}" — on its socket`)
let t0 = Date.now()
await sleep(4000)
const [sa, sb] = [await u(pa), await u(pb)]
const mb = await measure(pb, aOnB, t0, Date.now()), md = await measure(pd, aOnD, t0, Date.now())
check(sa.sent > 100, `A's poses went over UDP (${sa.sent} sent on it)`)
check(mb.udp > 0.95 && md.udp === 0, `on B ${Math.round(mb.udp * 100)} % of them came over UDP, on D none`)
check(sb.got > 100, `B took the poses over UDP (${sb.got} frames)`)
// (as many as the socket brings: a page still loading sends in bursts, and two in one of the server's 17 ms flushes
//  are one — on either way)
check(mb.n >= md.n * 0.95 && mb.n > 0.5 * mb.sent, `A seen moving on B over UDP as on D on its socket (${mb.n} and ${md.n} of ${mb.sent} poses)`)

if (process.env.ONLY === 'open') { for (const b of browsers) await b.close().catch(() => {}); server.kill('SIGINT'); console.log(ok ? 'open: good' : 'SOMETHING FAILED'); process.exit(ok ? 0 : 1) }
console.log('\n— 2 · UDP blocked: the socket at once —')
await sleep(1000)
line.block = 'both'
const tb = Date.now()
const fellBack = await waitFor(async () => !(await u(pb)).live && !(await u(pa)).live, 4000)
check(fellBack >= 0 && fellBack < 1300, `A and B off UDP ${fellBack} ms after it's blocked`)
check((await waitFor(async () => (await status()).players === 0, 3000)) >= 0, 'the server sends nobody\'s poses over UDP')
await sleep(2500)
const mBlock = await measure(pb, aOnB, tb, Date.now())
console.log(`  on B, the 3.5 s from the block: ${fmt(mBlock)}`)
check(mBlock.gapMax < 1000, `the longest A went unseen on B: ${mBlock.gapMax.toFixed(0)} ms (the switch)`)
const tAfter = Date.now()
await sleep(2000)
const mAfter = await measure(pb, aOnB, tAfter, Date.now())
check(mAfter.n > 0.7 * mAfter.sent && mAfter.udp === 0, `then on the socket A comes as before (${mAfter.n} of ${mAfter.sent} poses in 2 s, the longest gap ${mAfter.gapMax.toFixed(0)} ms)`)
line.block = 'none'
const back = await waitFor(async () => (await Promise.all([pa, pb, pc].map(u))).every((s) => s.live), 4000)
check(back >= 0, `unblocked: all three back on UDP in ${back} ms`)

console.log('\n— 3 · one way only (server → game blocked) —')
await sleep(1000)
line.block = 'down'
const td = Date.now()
const off1 = await waitFor(async () => (await status()).players === 0 && !(await u(pb)).live, 4000)
check(off1 >= 0 && off1 < 1600, `nobody uses it: off UDP ${off1} ms after (the server hears the beats, but they say they don't hear it)`)
await sleep(2000)
const mDown = await measure(pb, aOnB, td, Date.now())
check(mDown.gapMax < 1200, `the longest A went unseen on B: ${mDown.gapMax.toFixed(0)} ms`)
line.block = 'none'
check((await waitFor(async () => (await Promise.all([pa, pb, pc].map(u))).every((s) => s.live), 4000)) >= 0, 'unblocked: back on UDP')

console.log('\n— 4 · the line, UDP against the WebSocket —')
// (C and D done: closed — four Chromes drawing on one machine stall each other's pages 50–90 ms, on either way alike)
await pc.browser().close(); await pd.browser().close()
const rows = []
const run = async (label, setup) => {
  Object.assign(line, setup)
  // (on the way it's to be measured on: off UDP at once; back onto it after a long block can take a few seconds —
  //  both ends' SCTP back off their resends through an outage — the socket carrying everything meanwhile)
  const want = setup.block === 'none'
  const took = await waitFor(async () => (await u(pb)).live === want, 10000)
  if (want && took > 1500) console.log(`    (back on UDP ${took} ms after the line came back)`)
  await sleep(1500)
  const via = await u(pb)
  const t = Date.now()
  await sleep(SECS * 1000)
  const m = await measure(pb, aOnB, t, Date.now())
  const flips = async (p) => (await p.evaluate(() => window.__flips)).filter(([d]) => d >= t)
  const [fa, fb] = [await flips(pa), await flips(pb)]
  if (fa.length || fb.length) console.log(`    flips — A: ${JSON.stringify(fa.map(([d, l, st, h]) => [d - t, l, st, h]))} B: ${JSON.stringify(fb.map(([d, l, st, h]) => [d - t, l, st, h]))}`)
  rows.push({ label, live: via.live, ...m })
  console.log(`  ${label.padEnd(36)} ${fmt(m)}`)
  return m
}
// (each line twice each way, taken in turn: what the machine was doing then falls on both)
const pair = async (name, set) => {
  const U = [], W = []
  for (let i = 0; i < 2; i++) {
    U.push(await run(`${name} · UDP`, { ...set, block: 'none' }))
    W.push(await run(`${name} · WebSocket`, { ...set, block: 'both' }))
  }
  const avg = (a, k) => (a[0][k] + a[1][k]) / 2
  return { U: Object.fromEntries(Object.keys(U[0]).map((k) => [k, avg(U, k)])), W: Object.fromEntries(Object.keys(W[0]).map((k) => [k, avg(W, k)])) }
}
const clean = await pair('clean', { lat: 0, jit: 0, loss: 0 })
const bad = await pair('40 ms + 20, 2 % lost', { lat: 40, jit: 20, loss: 0.02 })
const worse = await pair('40 ms + 20, 5 % lost', { lat: 40, jit: 20, loss: 0.05 })
Object.assign(line, { lat: 0, jit: 0, loss: 0, block: 'none' })
console.log('\n  the two runs averaged —                 delay p50 / p95 / p99 / max · the longest gap · drawn behind')
for (const [n, r] of [['clean', clean], ['40 ms + 20, 2 % lost', bad], ['40 ms + 20, 5 % lost', worse]]) for (const [w, m] of [['UDP', r.U], ['WebSocket', r.W]]) console.log(`  ${`${n} · ${w}`.padEnd(36)} ${m.p50.toFixed(1)} / ${m.p95.toFixed(1)} / ${m.p99.toFixed(1)} / ${m.max.toFixed(0)} ms · ${m.gapMax.toFixed(0)} ms · ${m.draw.toFixed(0)} ms`)
check(rows.filter((r) => r.label.endsWith('UDP')).every((r) => r.live) && rows.filter((r) => r.label.endsWith('WebSocket')).every((r) => !r.live), 'each run on the way it says')
check(clean.U.p50 <= clean.W.p50 + 3, `a clean line: UDP no slower (p50 ${clean.U.p50.toFixed(1)} against ${clean.W.p50.toFixed(1)} ms)`)
check(bad.U.p99 < bad.W.p99, `2 % lost: UDP's worst delays lower (p99 ${bad.U.p99.toFixed(0)} against ${bad.W.p99.toFixed(0)} ms)`)
check(worse.U.p99 < worse.W.p99, `5 % lost: UDP's worst delays lower (p99 ${worse.U.p99.toFixed(0)} against ${worse.W.p99.toFixed(0)} ms)`)
check(worse.U.draw <= worse.W.draw, `5 % lost: the game draws A no further behind over UDP (${worse.U.draw.toFixed(0)} against ${worse.W.draw.toFixed(0)} ms)`)

// (the server's sends: B's resent still poses, the counts)
console.log(`\nthe server: ${JSON.stringify(await status())} · the line carried ${udpIn} datagrams up, ${udpOut} down`)
fs.writeFileSync(path.join(out, 'udpcheck.json'), JSON.stringify({ rows, clean, bad, worse, fellBack, back, upIn }, null, 1))
check(errs.length === 0, `no page errors${errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''}`)
for (const b of browsers) await b.close().catch(() => {})
server.kill('SIGINT')
tcp.close(); udp.close(); for (const s of nat.values()) s.close()
console.log(ok ? '\nthe poses over UDP: all good' : '\nSOMETHING FAILED')
process.exit(ok ? 0 : 1)
