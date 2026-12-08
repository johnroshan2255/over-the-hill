// wardenground.mjs — THE WARDENS' COUNTRY ON ITS OWN GROUND (2026-12-08, docs/HANDBAKE.md § The Wardens' country kept):
// the recorded plan's pieces were set on the ground before the hand-bake. The ground's height under every piece and
// collider out of the box — the plan's (MapData.coarseHeight) and the drawn one (height(): the outcrops too) — on this
// checkout (PORT, 5210) against the one the plan was made on (OLD, 5211: a worktree of ff1e910). Also the sites, every
// id, name and place, the same on both. The worst places listed. Where the ground moved (the load's road grading) the
// pieces move with it (wardenRec.ts version 2): LIFT — each piece's own move against its ground's (0 everywhere: none
// left floating or buried); ALIKE — pieces within RAD m of each other (2: what touches) moved alike (a creeper by its
// wall, a roof on its walls).
//   node scripts/harness/wardenground.mjs         env PORT, OLD, TOL (m, 0.05: a piece "moved" past it), RAD, Q (this
//   side's switches — e.g. rgrade=0: what the roads' grading moves)
import puppeteer from 'puppeteer-core'
const ports = [process.env.PORT || 5210, process.env.OLD || 5211], TOL = Number(process.env.TOL || 0.05)
const WIN = process.platform === 'win32'
const b = await puppeteer.launch({ executablePath: WIN ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 900000, args: [`--use-angle=${WIN ? 'd3d11' : 'metal'}`, '--mute-audio'] })
let pts = null
const res = [], ys = []
for (const [pi, port] of ports.entries()) {
  const p = await b.newPage()
  p.on('pageerror', (e) => console.log(`  [${port}] page error: ${e.message.slice(0, 200)}`))
  await p.goto(`http://localhost:${port}/?tier=low&hour=12&time=0&weather=clear&world=valley&sound=0&save=0${!pi && process.env.Q ? `&${process.env.Q}` : ''}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.__oth?.ready && window.__oth.outlandPlaced !== false, { timeout: 300000, polling: 250 })
  // (the points: every site and every piece — their places from this checkout's game: world.places, and the pieces'
  //  matrices the Wardens keep (the plan's pieces are freed once built))
  if (!pts) pts = await p.evaluate(() => {
    const o = window.__oth, m = o.map ?? o.world?.map, out = []
    for (const s of o.world.places) if (s.kind === 'warden' && !m.inBox(s.x, s.z)) out.push(['site', s.id, s.x, s.z])
    const M = o.world.wardens.mats
    for (let i = 0; i + 15 < M.length; i += 16) if (!m.inBox(M[i + 12], M[i + 14])) out.push(['piece', 0, M[i + 12], M[i + 14]])
    return out
  })
  // (each piece's height as drawn, by its place — x z to the mm: the narrow ways may drop different pieces each side)
  ys.push(await p.evaluate(() => {
    const M = window.__oth.world.wardens.mats, out = {}
    for (let i = 0; i + 15 < M.length; i += 16) out[`${Math.round(M[i + 12] * 1000)}|${Math.round(M[i + 14] * 1000)}`] = M[i + 13]
    return out
  }))
  res.push(await p.evaluate((pts) => {
    const o = window.__oth, m = o.map ?? o.world?.map
    const sites = o.world.places.filter((s) => s.kind === 'warden').map((s) => `${s.id}|${s.name}|${s.x}|${s.z}`).sort()
    return { sites, coarse: pts.map(([, , x, z]) => m.coarseHeight(x, z)), drawn: pts.map(([, , x, z]) => m.height(x, z)) }
  }, pts))
  await p.close()
}
await b.close()
const [N, O] = res
console.log(`sites: ${N.sites.length} here, ${O.sites.length} before; ${N.sites.filter((s, i) => s !== O.sites[i]).length} differ`)
console.log(`points out of the box: ${pts.filter((q) => q[0] === 'site').length} sites, ${pts.filter((q) => q[0] === 'piece').length} pieces`)
for (const k of ['coarse', 'drawn']) for (const kind of ['site', 'piece']) {
  const d = pts.map((q, i) => [Math.abs(N[k][i] - O[k][i]), q]).filter(([, q]) => q[0] === kind)
  d.sort((a, b) => b[0] - a[0])
  const n = (t) => d.filter((x) => x[0] > t).length
  console.log(`${k.padEnd(6)} ${kind.padEnd(5)} ground under them, here − before: > ${TOL} m ${n(TOL)}, > 0.25 m ${n(0.25)}, > 1 m ${n(1)}; worst ${d.slice(0, 6).map(([v, q]) => `${v.toFixed(2)} m at ${q[2].toFixed(0)},${q[3].toFixed(0)}`).join('; ')}`)
}

// THE PIECES WITH THEIR GROUND: each one's move (here − before, as drawn) against the move of the ground under it
{
  const RAD = Number(process.env.RAD || 2), P = []
  pts.forEach((q, i) => {
    if (q[0] !== 'piece') return
    const k = `${Math.round(q[2] * 1000)}|${Math.round(q[3] * 1000)}`
    if (!(k in ys[0]) || !(k in ys[1])) return
    P.push([q[2], q[3], N.coarse[i] - O.coarse[i], ys[0][k] - ys[1][k]])
  })
  const lift = P.map((q) => [Math.abs(q[3] - q[2]), q]).sort((a, b) => b[0] - a[0])
  console.log(`LIFT  ${P.length} pieces matched: moved other than their ground > ${TOL} m ${lift.filter((x) => x[0] > TOL).length}; worst ${lift.slice(0, 4).map(([v, q]) => `${v.toFixed(3)} m at ${q[0].toFixed(0)},${q[1].toFixed(0)}`).join('; ')}`)
  const G = new Map(), key = (i, j) => i * 100000 + j
  P.forEach((q, k) => { const c = key(Math.floor(q[0] / RAD), Math.floor(q[1] / RAD)); (G.get(c) ?? G.set(c, []).get(c)).push(k) })
  let o10 = 0, o25 = 0, worst = 0, at = ''
  P.forEach((q) => {
    const ci = Math.floor(q[0] / RAD), cj = Math.floor(q[1] / RAD)
    let dm = 0
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const o of G.get(key(i, j)) ?? []) { const r = P[o]; if (Math.hypot(r[0] - q[0], r[1] - q[1]) < RAD) dm = Math.max(dm, Math.abs(r[3] - q[3])) }
    if (dm > 0.1) o10++
    if (dm > 0.25) o25++
    if (dm > worst) { worst = dm; at = `${q[0].toFixed(0)},${q[1].toFixed(0)}` }
  })
  console.log(`ALIKE within ${RAD} m of each other, moved differently by > 0.1 m: ${o10}, > 0.25 m: ${o25}; worst ${worst.toFixed(2)} m at ${at}`)
}
