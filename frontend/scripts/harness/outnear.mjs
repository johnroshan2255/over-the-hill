// outnear.mjs — THE OUTLAND'S WOODS NEAREST FIRST (2026-12-06 — the user: "the vegetation placement should be … wherever
// the user is … start from there"; World.outlandJob places 528 m tiles, the player's and those in view first):
//   1. a game started out by the airstrip (?at=plane — as a Continue out there): at the moment the loading ends, trees
//      and bushes stand round the car (counted within 300 m), and the time the loading took;
//   2. the same tiles placed in another order (a game started in the valley) give the SAME woods — every outland tree
//      and bush, by position, size and kind (an order-free hash of them all) — and co-op's names for them
//      (Trees.wireOf / fromWire) point at the same tree on both screens.
// Needs a server: PORT (4174 — a production preview, `npx vite build && npx vite preview --port 4174`).
import puppeteer from 'puppeteer-core'
const exe = process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const gl = process.platform === 'win32' ? '--use-angle=d3d11' : '--use-angle=metal'
const b = await puppeteer.launch({ executablePath: exe, headless: 'new', args: [gl, '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let fails = 0
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) fails++ }

async function run(extra, sample) {
  const p = await b.newPage(), errs = []
  p.on('pageerror', (e) => errs.push(e.message))
  await p.goto(`http://localhost:${process.env.PORT || 4174}/?tier=ultra&hour=12&time=0&weather=clear&sound=0&save=0&tour=0&${extra}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth && window.__oth.ready && performance.getEntriesByName('oth:shown').length, { timeout: 300000, polling: 20 })
  const atShown = await p.evaluate(() => {
    const o = window.__oth, t = o.world.trees, bu = o.world.bushes, c = o.car.root.position
    let tn = 0, bn = 0
    for (let i = 0; i < t.count; i++) if (Math.hypot(t.data[i * 8] - c.x, t.data[i * 8 + 2] - c.z) < 300) tn++
    for (let i = 0; i < bu.count; i++) if (Math.hypot(bu.data[i * 7] - c.x, bu.data[i * 7 + 2] - c.z) < 300) bn++
    return { tn, bn, x: Math.round(c.x), z: Math.round(c.z), shown: Math.round(performance.getEntriesByName('oth:shown')[0].startTime), early: Math.round(performance.getEntriesByName('oth:outland-early')[0]?.duration ?? 0) }
  })
  const t0 = Date.now()
  await p.waitForFunction(() => window.__oth.outlandPlaced, { timeout: 600000, polling: 500 })
  const all = await p.evaluate((sample) => {
    const o = window.__oth, t = o.world.trees, bu = o.world.bushes, half = o.map.half
    // (an order-free hash: each one's numbers rounded, mixed, summed and xored)
    const mix = (a) => { let h = 0x811c9dc5; for (const v of a) { h = Math.imul(h ^ Math.round(v * 100), 16777619); h ^= h >>> 15 } return h >>> 0 }
    const sum = (data, stride, n, first) => { let s = 0, x = 0, k = 0; for (let i = first; i < n; i++) { const a = data.subarray(i * stride, i * stride + stride); if (Math.abs(a[0]) < half - 60 && Math.abs(a[2]) < half - 60) continue; const h = mix(a); s = (s + h) >>> 0; x = (x ^ Math.imul(h, 2654435761)) >>> 0; k++ } return `${k}:${s.toString(16)}:${x.toString(16)}` }
    const first = o.world.outlandFirst
    const names = {}
    if (sample) for (const w of sample) { const i = t.fromWire(w); names[w] = i < 0 ? null : [Math.round(t.data[i * 8] * 10), Math.round(t.data[i * 8 + 2] * 10)] }
    else for (let k = 0; k < 400; k++) { const i = first + Math.floor(((k * 2654435761) >>> 0) / 4294967296 * (t.count - first)); const w = t.wireOf(i); names[w] = [Math.round(t.data[i * 8] * 10), Math.round(t.data[i * 8 + 2] * 10)] }
    return { trees: sum(t.data, 8, t.count, first), bushes: sum(bu.data, 7, bu.count, 0), names, timings: { outland: Math.round(o.world.timings.outland), steps: o.world.ojob } }
  }, sample)
  console.log(`  ${extra || '(the valley)'}: shown ${atShown.shown} ms (early ${atShown.early} ms) at ${atShown.x},${atShown.z} — ${atShown.tn} trees, ${atShown.bn} bushes within 300 m; all placed ${((Date.now() - t0) / 1000).toFixed(1)} s later (job ${all.timings.outland} ms, ${JSON.stringify(all.timings.steps)})`)
  if (errs.length) console.log('  errors:', [...new Set(errs)].join(' | ').slice(0, 400))
  await p.close()
  return { atShown, ...all, errs }
}

const A = await run('at=plane')
check(A.atShown.tn > 50 && A.atShown.bn > 20, `out by the airstrip, the woods stand round the car when the loading ends (${A.atShown.tn} trees, ${A.atShown.bn} bushes within 300 m)`)
const B = await run('', Object.keys(A.names).map(Number))
check(A.trees === B.trees, `the outland's trees the same in either order (${A.trees} / ${B.trees})`)
check(A.bushes === B.bushes, `the bushes the same (${A.bushes} / ${B.bushes})`)
const bad = Object.entries(A.names).filter(([w, v]) => JSON.stringify(B.names[w]) !== JSON.stringify(v))
check(bad.length === 0, `co-op's names: ${Object.keys(A.names).length - bad.length} of ${Object.keys(A.names).length} sampled outland trees the same tree on both screens${bad.length ? ' — ' + JSON.stringify(bad.slice(0, 3)) : ''}`)
check(!A.errs.length && !B.errs.length, 'no page errors')
await b.close()
console.log(fails ? `${fails} FAILED` : 'ALL PASS')
process.exit(fails ? 1 : 0)
