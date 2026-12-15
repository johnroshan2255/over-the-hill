// treerock.mjs — NO TREE ON ROCK (2026-12-15 — the user's picture by Stag Ridge Lookout: "some place has trees on rocky
// texture, no tree should be only rocky"): every tree the game places, valley and outland (Trees.ts placeTrees, run
// whole in the page), each read against the ground's rock where it stands — the box's mask (MapData.placeMask) or the
// outland's (outlandMaskAt — the CPU's copy of what Terrain.ts paints). Counts those over ROCK_BARE, by species, and
// lists the worst. `?wettrees=` etc. pass through QS.  env: BASE (http://localhost:5200), QS
import puppeteer from 'puppeteer-core'

const BASE = process.env.BASE ?? `http://localhost:${process.env.PORT || 5200}`
const CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
const ANGLE = process.platform === 'win32' ? 'd3d11' : process.platform === 'darwin' ? 'metal' : 'gl'
const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${ANGLE}`, '--ignore-gpu-blocklist', '--mute-audio', '--window-size=640,360'], defaultViewport: { width: 640, height: 360 } })
const p = await b.newPage()
p.on('pageerror', (e) => console.log('[pageerror]', e.message))
await p.goto(`${BASE}/?save=0&tier=low&tips=0&tour=0&sound=0&${process.env.QS ?? ''}`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__oth.car.sim, { timeout: 300000, polling: 500 })
const NEAR = process.env.NEAR ? process.env.NEAR.split(',').map(Number) : null   // (x,z,r: the ones on rock round a place listed)
const r = await p.evaluate(async (NEAR) => {
  const { placeTrees } = await import('/src/oth/Trees.ts')
  const { ROCK_BARE } = await import('/src/oth/MapData.ts')
  const w = window.__oth.world, map = w.map, out = []
  for (const _ of placeTrees(map, w.rocks, out, 'all'));
  const mk = [0, 0, 0, 0], half = map.half, bad = [], bySp = {}
  let n = 0
  for (let i = 0; i < out.length; i += 8) {
    const x = out[i], z = out[i + 2], sp = out[i + 5]
    n++
    const inBox = Math.abs(x) < half && Math.abs(z) < half
    // (in the box's last 300 m its mask is handed over to the outland's as Terrain.ts boxRim does — the outland's alone
    //  within ~80 m of its edge; its noise jitter left out)
    const sm = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k) }
    const rim = inBox ? sm(half - 300, half - 80, Math.max(Math.abs(x), Math.abs(z))) : 1
    const rock = inBox ? (map.placeMask(x, z, mk), mk[0]) * (1 - rim) + map.outlandMaskAt(x, z, [0, 0, 0, 0])[0] * rim : map.outlandMaskAt(x, z, mk)[0]
    if (rock > ROCK_BARE) { bad.push([Math.round(x), Math.round(z), sp, +rock.toFixed(2), inBox ? 'box' : 'out', +map.outlandMaskAt(x, z, [0, 0, 0, 0])[0].toFixed(2), +(half - Math.max(Math.abs(x), Math.abs(z))).toFixed(1)]); bySp[sp] = (bySp[sp] ?? 0) + 1 }
  }
  bad.sort((a, b) => b[3] - a[3])
  const edge = bad.filter((t) => t[6] < 40).length, ys = bad.map((t) => t[6]).sort((a, b) => a - b)
  return { n, bad: bad.length, bySp, worst: bad.slice(0, 15), onFull: bad.filter((t) => t[3] > 0.6).length, edge, inset: [ys[0], ys[ys.length >> 1], ys[ys.length - 1]], half, notEdge: bad.filter((t) => t[6] >= 40).slice(0, 10), near: NEAR ? bad.filter((t) => Math.hypot(t[0] - NEAR[0], t[1] - NEAR[1]) < NEAR[2]) : [] }
}, NEAR)
if (NEAR) console.log(`on rock within ${NEAR[2]} m of (${NEAR[0]}, ${NEAR[1]}): ${r.near.length}`, JSON.stringify(r.near.slice(0, 40)))
console.log(`trees ${r.n}: on rock (over ROCK_BARE) ${r.bad}, on full rock (> 0.6) ${r.onFull}; by species ${JSON.stringify(r.bySp)}`)
console.log('worst [x, z, species, rock, where, the outland mask there, m inside the box edge]:', JSON.stringify(r.worst))
console.log(`within 40 m of the box's edge (half ${r.half}): ${r.edge} — inset min/median/max ${JSON.stringify(r.inset)}; elsewhere: ${JSON.stringify(r.notEdge)}`)
// (a tree at a patch's very edge — rock a hair over ROCK_BARE, the noise's own rounding — is on grass: over 0.25 fails)
const onRock = r.worst.filter((t) => t[3] > 0.25).length
console.log(onRock === 0 ? `PASS  no tree on rock (${r.bad} at a patch's edge, ≤ 0.25)` : `FAIL  ${onRock}+ trees on rock`)
await b.close()
process.exit(onRock === 0 ? 0 : 1)
