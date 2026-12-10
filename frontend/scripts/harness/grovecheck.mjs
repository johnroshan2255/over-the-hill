// THE WORLD TREE'S GROVE (docs/REST.md, 2026-12-10): the six root pools dug at load hold water inside a dry rim, off
// the roads; the fireflies only in the lamps' hours; the place's own music there and the game's given way, neither
// with ?grove=0 — and NOTHING ELSE MOVED by the pools (the trees, the rocks, the ground away from the tree, the same
// with and without them).   node scripts/harness/grovecheck.mjs     (PORT=5200)
import puppeteer from 'puppeteer-core'
const mac = process.platform === 'darwin'
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? (mac ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'C:/Program Files/Google/Chrome/Application/chrome.exe'), headless: 'new', protocolTimeout: 900000,
  args: [`--use-angle=${mac ? 'metal' : 'd3d11'}`, '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'], defaultViewport: { width: 960, height: 540 },
})
const PORT = process.env.PORT ?? 5200
let fails = 0
const ok = (name, pass, note = '') => { console.log(`${pass ? 'ok  ' : 'FAIL'}  ${name}${note ? '  — ' + note : ''}`); if (!pass) fails++ }
async function load(q) {
  const page = await browser.newPage()
  page.on('pageerror', (e) => { console.log('[pageerror]', e.message); fails++ })
  await page.goto(`http://localhost:${PORT}/?drive=0&x=3760&z=5040&h=3&save=0&intro=0&tour=0&tier=low&hour=22&time=0${q}`, { waitUntil: 'load' })
  await page.waitForFunction(() => window.__oth && window.__oth.ready && window.__oth.outlandPlaced, { timeout: 600000, polling: 500 })
  await page.keyboard.press('KeyM'); await page.keyboard.press('KeyM')   // (a gesture: the sound wakes)
  await page.mouse.click(480, 300)
  await new Promise((r) => setTimeout(r, 6000))
  return page
}
const facts = (page) => page.evaluate(() => {
  const o = window.__oth, w = o.world, m = w.map ?? o.map, T = (m.meta.outland.places ?? []).find((p) => p.kind === 'worldtree')
  const hash = (a) => { let h = 2166136261; const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 16777619) >>> 0; return h }
  // the ground away from the tree: 4 000 points over the land, none within 200 m of it
  let s = 7, sum = 0, n = 0
  const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0) / 4294967296)
  const F = m.meta.far, span = F.step * (F.n - 1)
  while (n < 4000) { const x = F.origin + rnd() * span, z = F.origin + rnd() * span; if (Math.hypot(x - T.x, z - T.z) < 200) continue; sum += m.height(x, z); n++ }
  const pools = (m.meta.outland.lakes ?? []).filter((L) => L.grove).map((L) => {
    let dry = 0, rim = Infinity
    // (its shore the ground's, all round: at its reach's edge the ground stands over its water — no sheet cut off in a ring)
    for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2, h = m.height(L.x + Math.cos(a) * L.r, L.z + Math.sin(a) * L.r); rim = Math.min(rim, h); if (h > L.level) dry++ }
    return { x: L.x, z: L.z, r: L.r, level: L.level, deep: +(L.level - m.height(L.x, L.z)).toFixed(2), wet: m.lakeAt(L.x, L.z) !== null, dry, rim: +(rim - L.level).toFixed(2), road: +m.roadEdge(L.x, L.z).toFixed(1), tree: +Math.hypot(L.x - T.x, L.z - T.z).toFixed(0) }
  })
  const g = w.wonders?.grove
  return {
    lakes: (m.meta.outland.lakes ?? []).length, pools, ground: +sum.toFixed(3),
    trees: w.trees?.count, treesHash: w.trees?.data ? hash(w.trees.data) : 0, rocks: w.rocks?.all?.length ?? null, rocksHash: w.rocks?.all ? hash(new Float32Array(w.rocks.all.flatMap((r) => [r.x ?? r.pos?.x ?? 0, r.z ?? r.pos?.z ?? 0]))) : 0, bushes: (() => { let t = 0, c = 0; const d = w.bushes.data; for (let i = 0; i < w.bushes.count * 7; i += 7) if (Math.hypot(d[i] - T.x, d[i + 2] - T.z) > 200) { t += d[i] * 31 + d[i + 1] * 7 + d[i + 2] * 17 + d[i + 3]; c++ } return `${c}:${t.toFixed(1)}` })(),
    grove: g ? { flies: g.flies.visible, n: g.flies.geometry.instanceCount, pools: g.pools ? g.pools.geometry.instanceCount : 0 } : null,
    sound: o.audio?.().grove ?? null, state: o.sound, lamps: g ? g.flies.material.uniforms.uLamps.value : null,
  }
})
const A = await load('')
const a = await facts(A)
console.log(JSON.stringify(a.pools))
ok('six root pools', a.pools.length === 6, `${a.lakes} lakes in all`)
for (const [i, p] of a.pools.entries()) ok(`pool ${i + 1}: water in a dry rim, off the roads`, p.wet && p.deep >= 1.1 && p.dry === 24 && p.road >= 7.9, `${p.tree} m from the tree, ${p.deep} m deep, rim +${p.rim} m, road ${p.road} m`)
ok('the fireflies at 22:00', !!a.grove && a.grove.flies === true, a.grove ? `${a.grove.n} lights, ${a.grove.pools} lit pools, lamps ${a.lamps}` : 'none')
ok('the place\'s music heard, the game\'s given way', !!a.sound && a.sound.k > 0.99 && a.sound.heard > 0.9 && (a.sound.music === null || a.sound.music < 0.02), JSON.stringify(a.sound) + ' ' + a.state)
await A.evaluate(() => { window.__oth.hour = 12 })
await new Promise((r) => setTimeout(r, 1500))
const day = await facts(A)
ok('no fireflies at noon', !!day.grove && day.grove.flies === false)
await A.close()
const B = await load('&grove=0')
const b = await facts(B)
ok('?grove=0: no pools, no lights, no music', b.pools.length === 0 && b.grove === null && (!b.sound || (b.sound.k === 0 && b.sound.heard === null)), `${b.lakes} lakes; ${JSON.stringify(b.sound)}`)
ok('nothing else moved: the ground away from the tree', a.ground === b.ground, `${a.ground} / ${b.ground}`)
ok('nothing else moved: the trees', a.trees === b.trees && a.treesHash === b.treesHash, `${a.trees} / ${b.trees}`)
ok('nothing else moved: the rocks; the bushes past 200 m of the tree', a.rocks === b.rocks && a.rocksHash === b.rocksHash && a.bushes === b.bushes, `${a.rocks} / ${b.rocks} rocks, bushes ${a.bushes} / ${b.bushes}`)
await B.close()
await browser.close()
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS')
process.exit(fails ? 1 : 0)
