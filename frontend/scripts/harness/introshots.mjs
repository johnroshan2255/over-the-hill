// introshots.mjs — THE OPENING FILM, A CONTACT SHEET (docs/PLAN_intro.md §8): a new game with the film (?intro=1),
// its clock held, each second asked for drawn (`__oth.intro.seek`) and shot — then one sheet of them, for the eye.
//   node scripts/harness/introshots.mjs <out dir> [t,t,…]      (a dev server — PORT, 5200; TIER, ultra)
// Also PLAY=1: the film played through in real time (its frame times per shot), and the hand-off checked — the
// film's last frame and play's first the same view. With SNAP=t,t,… pictures as its clock passes each.
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import path from 'node:path'
const [OUT = 'introshots', LIST] = process.argv.slice(2)
fs.mkdirSync(OUT, { recursive: true })
const PORT = process.env.PORT || 5200
const TIMES = (LIST || '2.5,5,7.5,9,12,15,17.5,20.5,23.5,25,27.5,31,32.1,34.5,37.5,38.6,41,43.6,44.6,47,49.9,51,53,55.4,56,57.4,58.8,59.6,61.5,63.5,65,67,70,73,76,79,82,84,85.6').split(',').map(Number)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`, '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling'], defaultViewport: { width: 1280, height: 640 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => { errs.push(e.message); console.log('[pageerror]', e.message.slice(0, 160)) })
await p.goto(`http://localhost:${PORT}/?tier=${process.env.TIER || 'ultra'}&sound=0&save=0&intro=1&tour=0${process.env.Q ? "&" + process.env.Q : ""}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.intro?.on, { timeout: 900000, polling: 250 })
if (process.env.PLAY) {
  // in real time: each frame's time by the film's clock
  // (each frame: the film's clock, the frame's time, the camera — and 20 frames on past the film's end: the hand-off)
  await p.evaluate(() => { const o = window.__oth, out = (window.__ft = []); let last = performance.now(), after = 20; const f = () => { const n = performance.now(), c = o.camera.position; out.push([o.intro.on ? o.intro.t : 99, n - last, c.x, c.y, c.z]); last = n; if (o.intro.on || after-- > 0) requestAnimationFrame(f) }; requestAnimationFrame(f) })
  // (SNAP=53,53.3,…: a picture as the film's clock passes each — what MOVES in a shot, the wipers; they cost frames)
  for (const t of (process.env.SNAP || '').split(',').filter(Boolean).map(Number)) {
    await p.waitForFunction((t) => !window.__oth.intro.on || window.__oth.intro.t >= t, { timeout: 200000, polling: 'raf' }, t)
    await p.screenshot({ path: path.join(OUT, `play_${t.toFixed(2)}.png`) })
  }
  await p.waitForFunction(() => !window.__oth.intro.on, { timeout: 200000, polling: 200 })
  await sleep(800)
  const ft = await p.evaluate(() => window.__ft)
  const shots = [[0, 8, 'dawn'], [8, 15.5, 'tower'], [15.5, 24, 'falls'], [24, 31.5, 'island'], [31.5, 38, 'hill climb'], [38, 44, 'king'], [44, 50.25, 'tow'], [50.25, 55.75, 'rain in'], [55.75, 59, 'rain out'], [59, 65.25, 'plane'], [65.25, 72.25, 'tree'], [72.25, 87, 'home']]
  for (const [a, z, n] of shots) {
    const d = ft.filter((q) => q[0] >= a && q[0] < z).map((q) => q[1]).sort((x, y) => x - y)
    const worst = ft.filter((q) => q[0] >= a && q[0] < z).reduce((m, q) => (q[1] > m[1] ? q : m), [0, 0])
    if (d.length) console.log(`${n.padEnd(9)} ${d.length} frames  p50 ${d[d.length >> 1].toFixed(1)}  p99 ${d[Math.floor(d.length * 0.99)].toFixed(1)}  max ${d[d.length - 1].toFixed(1)} ms  over 70 ms: ${d.filter((x) => x > 70).length}  (the worst at ${worst[0].toFixed(2)} s)`)
  }
  // THE HAND-OFF: the camera's step from the film's last frame to play's first, and on over the next few
  const k = ft.findIndex((q) => q[0] === 99), lastF = ft[k - 1], steps = ft.slice(k - 1, k + 6).map((q, i, A) => (i ? Math.hypot(q[2] - A[i - 1][2], q[3] - A[i - 1][3], q[4] - A[i - 1][4]) : 0))
  console.log(`the hand-off: the film's last frame at ${lastF[0].toFixed(2)} s — the camera's steps on (m): ${steps.slice(1).map((x) => x.toFixed(3)).join(' ')}`)
  console.log('after it — HUD back:', await p.evaluate(() => !document.body.classList.contains('oth-cine-on') && !document.body.classList.contains('oth-film')), '· the veil gone:', await p.evaluate(() => !document.querySelector('.oth-intro-veil')))
  await p.screenshot({ path: path.join(OUT, 'play_first.png') })
  await b.close()
  process.exit(errs.length ? 1 : 0)
}
await p.evaluate(() => { window.__oth.intro.paused = true })
await sleep(4000) // (the film's cars and plane loaded)
for (const t of TIMES) {
  await p.evaluate((t) => window.__oth.intro.seek(t), t)
  await sleep(+(process.env.WAIT || 900))
  await p.screenshot({ path: path.join(OUT, `t${t.toFixed(1).padStart(4, '0')}.png`) })
}
// THE DRIVE HOME's pace: the film's car every quarter second of its shot (72.25 s on) — how far, how fast
{ const at = []
  for (let t = 72.35; t <= 83.35; t += 0.25) { await p.evaluate((t) => window.__oth.intro.seek(t), t); await sleep(60); at.push([t, await p.evaluate(() => window.__oth.intro.car)]) }
  const sp = []
  let len = 0
  for (let i = 1; i < at.length; i++) if (at[i][1] && at[i - 1][1]) { const d = Math.hypot(at[i][1][0] - at[i - 1][1][0], at[i][1][2] - at[i - 1][1][2]); len += d; sp.push(d / 0.25) }
  if (sp.length) console.log(`the drive home: ${len.toFixed(0)} m — its pace ${(len / (sp.length * 0.25) * 3.6).toFixed(0)} km/h on average, ${(Math.max(...sp) * 3.6).toFixed(0)} km/h at most`)
  else console.log('the drive home: no car (the glide in)') }
await b.close()
console.log(`${TIMES.length} shots → ${OUT}${errs.length ? ` · ${errs.length} page errors` : ''}`)
