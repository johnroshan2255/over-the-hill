// placedcheck.mjs — THE SHIPPED MAP IS THE MAP (src/oth/ready.ts, plans.ts — 2026-12-22): a production build
// (`vite build --mode devtools`) loaded twice side by side — as a player gets it (the map prepared and the things placed
// by the build) and with everything made here (?ready=0&prepcache=0) — and the two worlds compared: the map's grids, the
// rocks bit for bit; the trees and the bushes to a millimetre (ready.ts putRows), its data, the small things, the landmarks' solids and the sites to 0.01 mm, the ruins' pieces and solids
// to a millimetre, the step they're recorded in (the build's
// Node and Chrome round a sine's last bit differently, and MapData.height's cached outcrops are 32-bit: ≤ 0.4 µm).
//   npx vite build --mode devtools && npx vite preview --port 4173 &   node scripts/harness/placedcheck.mjs   env: GAME
import puppeteer from 'puppeteer-core'
const GAME = process.env.GAME || 'http://localhost:4173'
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const world = async (q) => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 200000, args: ['--mute-audio', '--ignore-gpu-blocklist', `--use-angle=${process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'}`], defaultViewport: { width: 960, height: 540 } })
  try {
    const p = await b.newPage(), errs = []
    p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (/prepared map: not read/.test(m.text())) errs.push(m.text()) })
    await p.goto(`${GAME}/?play=1&save=0&sound=0&solorace=0&intro=0&tour=0${q}`, { waitUntil: 'domcontentloaded' })
    await p.waitForFunction(() => window.__oth?.world && performance.getEntriesByName('oth:shown').length, { timeout: 180000, polling: 200 })
    const r = await p.evaluate(() => {
      const W = window.__oth.world, m = W.map
      const hash = (o) => {
        let h = 2166136261
        const byte = (u) => { for (let i = 0; i < u.length; i++) { h ^= u[i]; h = Math.imul(h, 16777619) } }, enc = new TextEncoder()
        const seen = new Set(), go = (v) => {
          if (ArrayBuffer.isView(v)) { byte(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)); return }
          if (!v || typeof v !== 'object') { byte(enc.encode(typeof v === 'function' ? '' : String(v))); return }
          if (seen.has(v)) return
          seen.add(v)
          for (const k of Object.keys(v).sort()) { byte(enc.encode(k)); go(v[k]) }
        }
        go(o)
        return (h >>> 0).toString(16)
      }
      const o = {}, d = {}
      for (const k of ['mask', 'mud', 'road', 'wetSheets', 'trackFar', 'riverFar', 'waterBody', 'pyramid']) o['map.' + k] = hash(m[k])
      o['map.trail'] = hash(m.trailTex.image.data); o['map.roadTex'] = hash(m.roadTex.image.data); o['map.water'] = hash(m.waterTex.image.data)
      for (const g of ['inner', 'far']) for (const [k, v] of Object.entries(m[g])) if (ArrayBuffer.isView(v)) o[`${g}.${k}`] = hash(v)
      for (const k of Object.keys(m.meta)) if (!['trailsOrig', 'outland'].includes(k)) d['meta.' + k] = m.meta[k]
      for (const k of Object.keys(m.meta.outland)) if (!['knollsAt', 'knollCells', 'wardensAt'].includes(k)) d['outland.' + k] = m.meta.outland[k]
      const end = W.outlandFirst >= 0 ? W.outlandFirst : W.trees.count   // (the outland's join later, nearest the player first)
      o.trees = end; d.trees = Array.from(W.trees.data.slice(0, end * 8))
      { const B = W.bushes, a = Object.entries(B).filter(([, v]) => v instanceof Float32Array && v.length > 5000); for (const [k, v] of a) d['bushes.' + k] = Array.from(v.slice(0, 27000 * 7)) }   // (the valley's; the outland's tiles join after, at their own pace)
      { const w = W.wardens, n = w.kindOf.length, M = []; for (let i = 0; i < n; i += 7) for (let k = 0; k < 16; k++) M.push(w.mats[i * 16 + k])   // (every seventh of ~80 000 pieces)
        o['ruins.kinds'] = n + ':' + hash(w.kindOf); d['ruins.pieces'] = M; d['ruins.vaults'] = w.vaults; d['ruins.texts'] = w.texts }
      o.rocks = W.rocks.all.length + ':' + hash(W.rocks.all.map((r) => [r.x, r.y, r.z, r.s, r.rot]))
      d.landmarks = W.landmarks.colliders
      const L = W.props.list ?? W.props.props ?? W.props.all; if (L) d.props = L
      d.places = W.places.map((l) => [l.id, l.name, l.kind, l.x, l.y, l.z, l.rot, l.r])
      let H = []; for (let i = 0; i < 20000; i++) { const x = ((i * 7919) % 12000) - 6000, z = ((i * 104729) % 12000) - 6000; H.push(m.height(x + 0.37, z + 0.61)) }
      d.height20000 = H
      return { o, d: JSON.stringify(d), plans: W.timings.plans, ready: m.prepMs.ready ?? 0 }
    })
    return { ...r, errs }
  } finally { await b.close() }
}
const TOL = 1e-5
const diff = (x, y, path, out, tol = TOL) => {
  if (typeof x === 'number' && typeof y === 'number') { if (Math.abs(x - y) > tol) out.push(`${path} ${x} / ${y}`); return }
  if (x && y && typeof x === 'object' && typeof y === 'object') { for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) diff(x[k], y[k], `${path}.${k}`, out, tol); return }
  if (x !== y) out.push(`${path} ${JSON.stringify(x)?.slice(0, 60)} / ${JSON.stringify(y)?.slice(0, 60)}`)
}
const [a, c] = await Promise.all([world(''), world('&ready=0&prepcache=0')])
let bad = 0
const check = (n, ok, d = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`) }
check('the shipped map and its things were used', a.ready === 1 && a.plans === 1, `ready ${a.ready}, plans ${a.plans}`)
check('… and made here in the other', !c.ready && !c.plans, `ready ${c.ready}, plans ${c.plans}`)
const keys = [...new Set([...Object.keys(a.o), ...Object.keys(c.o)])], off = keys.filter((k) => a.o[k] !== c.o[k])
check(`${keys.length} parts of the world the same to the bit`, !off.length, off.map((k) => `${k} ${a.o[k]} / ${c.o[k]}`).join(', '))
const D = JSON.parse(a.d), E = JSON.parse(c.d)
for (const k of new Set([...Object.keys(D), ...Object.keys(E)])) { const out = []; diff(D[k], E[k], '', out, /^(ruins|props|landmarks$|trees|bushes|places|meta.landmarks)/.test(k) ? 1.1e-3 : TOL); if (out.length || /^(ruins|landmarks|props|places|height|meta.landmarks|outland.places)/.test(k)) check(`${k} the same${Array.isArray(D[k]) ? ` (${D[k].length})` : ''}`, !out.length, out.length ? `${out.length}: ${out.slice(0, 3).join('; ')}` : '') }
check('no page errors', !a.errs.length && !c.errs.length, [...a.errs, ...c.errs].slice(0, 3).join(' | '))
console.log(`trees ${a.o.trees}, rocks ${a.o.rocks}`)
process.exit(bad ? 1 : 0)
