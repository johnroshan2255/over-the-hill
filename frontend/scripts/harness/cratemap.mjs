/**
 * THE LESSON'S CRATE ON THE MAP (2026-12-27): its task up → the GPS's way to it and the pin; driven far off → Hank says so, the
 * way there again; brought to its circle and away again → again; opened → the way gone. node cratemap.mjs [outdir] · PORT
 */
import puppeteer from 'puppeteer-core'
const out = process.argv[2], b = await puppeteer.launch({ executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), O = (f, ...a) => p.evaluate(f, ...a)
let bad = 0
const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'PASS' : 'FAIL', n, x) }
p.on('pageerror', (e) => { bad++; console.log('PAGEERROR', e.message.slice(0, 200)) })
await p.goto(`http://localhost:${process.env.PORT ?? 4181}/?play=1&save=0&tour=1&intro=0&sound=0&tier=low&weather=clear&time=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.tutorial, { timeout: 90000 })
const st = () => O(() => { const o = window.__oth, m = o.tutMark, g = o.guide, c = o.car.pos; return { mark: m, wp: g?.waypoint, len: g?.route ? Math.round(g.remaining) : 0, d: m ? Math.hypot(m.x - c.x, m.z - c.z) : -1, task: o.tutorial?.task, plate: document.querySelector('.oth-radar-plate, .oth-radar .plate')?.textContent ?? '' } })
const until = async (f, ms = 25000) => { const t = Date.now(); for (;;) { const s = await st(); if (f(s)) return s; if (Date.now() - t > ms) return null; await O(() => [...document.querySelectorAll('button')].find((x) => /^got it/i.test(x.textContent.trim()) && x.offsetParent)?.click()); await sleep(400) } }
const real = () => O(() => { const q = window.__oth.crates.spots.find((s) => s.id >= 900000); return q && { x: q.x, z: q.z } })
const same = (s) => s.mark && s.wp && Math.hypot(s.wp.x - s.mark.x, s.wp.z - s.mark.z) < 1 && s.len > 0
let s = await until((s) => s.mark?.label === 'Crate' && same(s), 40000)
ok('the crate\'s task: its way on the map', !!s, `${s?.len} m`); const C = await real()
ok('the pin is where the crate stands', Math.hypot(C.x - s.wp.x, C.z - s.wp.z) < 1.5, `${Math.hypot(C.x - s.wp.x, C.z - s.wp.z).toFixed(1)} m apart`)
if (out) { await sleep(1500); await p.screenshot({ path: `${out}/crate-1.jpg`, type: 'jpeg', quality: 85 }); await p.keyboard.press('KeyM'); await sleep(1800); await p.screenshot({ path: `${out}/crate-2.jpg`, type: 'jpeg', quality: 85 }); await p.keyboard.press('KeyM'); await sleep(900) }
const put = (x, z) => O((x, z) => { const o = window.__oth; o.physics.follow(x, z); o.car.placeAt(x, z, 0) }, x, z)
const spawn = await O(() => [window.__oth.car.pos.x, window.__oth.car.pos.z])
await put(spawn[0] + 150, spawn[1] + 120)
s = await until((s) => same(s) && s.d > 180 && s.len > 180, 15000); ok('driven off elsewhere: still the way there', !!s, s && `${s.len} m by the way, ${s.d | 0} m off`)
let said = false; for (let i = 0; i < 40 && !said; i++) { said = await O(() => /away from the crate/i.test(document.body.innerText)); await sleep(400) }
ok('Hank says so', said); if (out) await p.screenshot({ path: `${out}/crate-3.jpg`, type: 'jpeg', quality: 85 })
await put(C.x, C.z + 1); s = await until((s) => !s.wp, 15000); ok('at its circle: the way let go', !!s)
await put(spawn[0], spawn[1]); s = await until((s) => s.mark?.label === 'Crate' && same(s), 20000); ok('left again unopened: the way there again', !!s, s && `${s.len} m`)
await put(C.x, C.z + 3.2); await sleep(2500)
for (let i = 0; i < 12 && await O(() => window.__oth.tutMark?.label === 'Crate'); i++) { await p.keyboard.press('KeyE'); await sleep(900) }
s = await until((s) => s.mark?.label !== 'Crate' && !(s.wp && Math.hypot(s.wp.x - C.x, s.wp.z - C.z) < 1), 8000); ok('opened: the way gone, the lesson on', !!s, s?.task)
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); await b.close(); process.exit(bad ? 1 : 0)
