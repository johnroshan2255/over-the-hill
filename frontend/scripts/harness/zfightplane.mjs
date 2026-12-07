// THE PLANE AS DRAWN (2026-12-07 — the user: "the z-fighting is still there inside the plane"): every mesh of the
// Kestrel the game is drawing now (visible, its parents visible), in the plane's own frame, checked together for faces
// in one plane, facing the same way, overlapping (scripts/oth/zfight.mjs) — what a model check can't see: a part and
// its variant both shown, a collider drawn, two copies. Parked, then boarded (first person).
//   node scripts/harness/zfightplane.mjs     env: EPS (0.002 m), Q
import puppeteer from 'puppeteer-core'
const EPS = Number(process.env.EPS || 0.002)
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', protocolTimeout: 900000, args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio'], defaultViewport: { width: 1280, height: 720 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('pageerror', e.message))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
await p.goto(`http://localhost:5200/?at=plane&hour=12&weather=clear&sound=0&tour=0&tips=0&save=0${process.env.Q ?? ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.plane?.ready, { timeout: 600000, polling: 500 })
await wait(4000)
const scan = (label) => p.evaluate(async (eps, label) => {
  const { zfights } = await import('/scripts/oth/zfight.mjs')
  const pl = window.__oth.plane, root = pl.root, scene = window.__oth.scene
  root.updateMatrixWorld(true)
  const inv = root.matrixWorld.clone().invert()
  const shown = (o) => { for (let q = o; q; q = q.parent) { if (!q.visible) return false; if (q === scene) return true } return true }
  const prims = [], names = []
  // (the plane's own meshes, and anything else drawn within 12 m of it: a second copy, the hero, a co-op plane)
  const c = root.position
  scene.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !o.geometry?.attributes?.position || !shown(o)) return
    const g = o.geometry
    if (!g.boundingSphere) g.computeBoundingSphere()
    const wc = g.boundingSphere.center.clone().applyMatrix4(o.matrixWorld)
    if (wc.distanceTo(c) > 12) return
    const m = inv.clone().multiply(o.matrixWorld), e = m.elements, P = g.attributes.position.array, n = P.length / 3
    const pos = new Float64Array(n * 3)
    for (let i = 0; i < n; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; pos[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; pos[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14] }
    const idx = g.index ? g.index.array : Uint32Array.from({ length: n }, (_, i) => i)
    prims.push({ pos, idx }); names.push((o.name || o.parent?.name || '?') + (o.material?.transparent ? '(t)' : ''))
  })
  const z = zfights(prims, eps, 2e-5)
  const by = new Map()
  for (const q of z) { const k = [names[q.s.p], names[q.t.p]].join(' × '); const r = by.get(k) ?? { area: 0, n: 0, at: q.s.A }; r.area += q.area; r.n++; by.set(k, r) }
  return { label, meshes: names.length, names: names.join(' '), pairs: z.length, keys: Object.keys(z[0] ?? {}), sKeys: Object.keys(z[0]?.s ?? {}), rows: [...by].sort((a, b) => b[1].area - a[1].area).slice(0, 30).map(([k, r]) => `${(r.area * 1e4).toFixed(0).padStart(7)} cm²  ${String(r.n).padStart(4)}  ${k}  at ${r.at.map((v) => v.toFixed(2))}`) }
}, EPS, label)
const show = (r) => { console.log(`== ${r.label}: ${r.meshes} meshes drawn, ${r.pairs} pairs within ${EPS * 1000} mm`); console.log('   pair keys', r.keys.join(','), '| s', r.sKeys.join(',')); for (const l of r.rows) console.log('  ', l); if (process.env.NAMES) console.log(r.names) }
show(await scan('parked'))
await p.evaluate(() => window.__oth.boardPlane())
await wait(3000)
await p.keyboard.press('KeyV'); await wait(1500)
show(await scan('aboard, first person'))
await b.close()
