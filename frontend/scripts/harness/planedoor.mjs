// THE KESTREL'S DOOR (fight.py SET=plane — main.ts boardPlane / leavePlane): stood by its door, F — walked there, up
// the step, into the seat; then F — down the step, stood beside it. Prints where he is through each; shots to OUT.
//   node scripts/harness/planedoor.mjs [OUT=dir] [URL=http://localhost:5200] [VIEW=side]
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const arg = Object.fromEntries(process.argv.slice(2).map((a) => a.split('=')))
const OUT = arg.OUT ?? '/tmp/planedoor', BASE = arg.URL ?? 'http://localhost:5200'
fs.mkdirSync(OUT, { recursive: true })
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : 'metal'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
const errs = []
p.on('pageerror', (e) => { errs.push(e.message); console.log('pageerror', e.message) })
p.on('console', (m) => { if (m.type() === 'error' || /plane|clip/i.test(m.text())) console.log('console', m.text().slice(0, 200)) })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
await p.goto(`${BASE}/?x=5150&z=-1665&hour=11&weather=clear&sound=0&tour=0&tips=0&save=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.plane?.ready, { timeout: 600000, polling: 500 })
await wait(3000)
const st = () => p.evaluate(() => { const o = window.__oth, h = o.hero, d = o.plane.doorOutside(); return { cut: o.cut, onFoot: o.onFoot, flying: o.flying, has: h.has('plane_enter'), state: h.state, prog: +(h.progress ?? -1).toFixed(2), x: +h.pos.x.toFixed(2), y: +h.pos.y.toFixed(2), z: +h.pos.z.toFixed(2), door: [+d.x.toFixed(1), +d.z.toFixed(1)], dl: +o.plane.doorTo.toFixed(2) } })
const shot = async (n) => { await p.screenshot({ path: `${OUT}/${n}.png` }); console.log('  shot', n) }
await p.evaluate(() => window.__oth.foot())
await wait(1500)
for (let t = 0; t < 40 && (await p.evaluate(() => window.__oth.cut)); t++) await wait(250)
await p.evaluate(() => { const o = window.__oth, d = o.plane.doorOutside(), h = o.plane.heading; o.hero.appear(d.x - Math.cos(h) * 1.5, d.z + Math.sin(h) * 1.5, h + Math.PI / 2, undefined, d.y + 2); o.footCam() })
await wait(800)
console.log('by the door', await st())
await p.keyboard.down('KeyF'); await wait(60); await p.keyboard.up('KeyF')
for (let i = 0; i < 14; i++) { await wait(400); const s = await st(); console.log('in', i, JSON.stringify(s)); if (i % 2 === 1) await shot(`in_${i}`); if (s.flying && !s.cut) break }
await wait(1000)
await shot('in_seated')
await p.keyboard.down('KeyF'); await wait(60); await p.keyboard.up('KeyF')
for (let i = 0; i < 14; i++) { await wait(400); const s = await st(); console.log('out', i, JSON.stringify(s)); if (i % 2 === 1) await shot(`out_${i}`); if (!s.cut && s.onFoot) break }
await wait(800)
await shot('out_stood')
console.log('errors', errs.length)
await b.close()
