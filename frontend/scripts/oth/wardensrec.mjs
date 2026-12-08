// wardensrec.mjs — THE WARDENS' COUNTRY RECORDED (2026-12-08, docs/HANDBAKE.md § The Wardens' country kept): the plan
// planWardens made, taken from a running game and written to public/oth/valley/wardens.pk (src/oth/wardenRec.ts — the
// form; the game loads it instead of planning). The plan in the file was made ONCE, by ff1e910 on the ground before
// the hand-bake: its 542 sites, ids, names and places are what the saves point at. Don't record it again from a newer
// ground — that is the very reshuffle it exists to prevent.
//   To make it again from ff1e910 (as it was made): a worktree of ff1e910 with its own `npm install`, two lines added —
//     Wardens.ts, before `for (const [x, z, r] of flat) map.keepOutcrops(x, z, r)`:
//       ;(globalThis as any).__wflat = flat.map((f) => [...f])
//     World.ts, after `const wplan = await step('wardens plan', …)`:
//       ;(globalThis as any).__wplan = JSON.stringify(wplan)
//   — `npx vite --port 5211` there, then here: node scripts/oth/wardensrec.mjs [port 5211] [WRITE=0: check only]
// Version 2 (later that day): the ground under each piece, collider, site, fire and keystone too, read there.
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { encodeWardens, decodeWardens } from '../../src/oth/wardenRec.ts'
const HERE = path.dirname(fileURLToPath(import.meta.url))
const OUT = path.join(HERE, '../../public/oth/valley/wardens.pk')
const port = process.argv[2] || 5211
const WIN = process.platform === 'win32'
const b = await puppeteer.launch({ executablePath: WIN ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', protocolTimeout: 600000, args: [`--use-angle=${WIN ? 'd3d11' : 'metal'}`, '--mute-audio'] })
const p = await b.newPage()
await p.goto(`http://localhost:${port}/?tier=low&hour=12&time=0&weather=clear&world=valley&sound=0&save=0`, { waitUntil: 'load' })
await p.waitForFunction(() => window.__oth?.ready && window.__wplan && window.__wflat, { timeout: 300000, polling: 250 })
const j = JSON.parse(await p.evaluate(() => {
  const o = window.__oth, m = o.map ?? o.world?.map, al = [], P = m.meta.paths
  if (P) P.lines.forEach((L, i) => { if (P.kind[i] === 'alley') al.push([L, P.to[i]]) })
  // (the ground each one was planned on — coarseHeight, as the plan read it: version 2)
  const plan = JSON.parse(window.__wplan), H = (x, z) => m.coarseHeight(x, z)
  for (const q of plan.pieces) q.g = H(q.x, q.z)
  for (const c of [...plan.cols, ...plan.vaults.flatMap((v) => [v.standing, v.fallen])]) c.g = H(c.x, c.z)
  const ground = { sites: plan.sites.map((l) => H(l.x, l.z)), fires: plan.fires.map((l) => H(l.x, l.z)), vaults: plan.vaults.map((v) => H(v.ax, v.az)) }
  return JSON.stringify({ plan, flat: window.__wflat, alleys: al, ground })
}))
await b.close()
const { plan, flat, alleys, ground } = j
// (the vaults' two colliders are entries of cols — the same objects: found again by their values)
const key = (c) => JSON.stringify(c), ci = new Map(plan.cols.map((c, i) => [key(c), i]))
plan.vaults = plan.vaults.map((v) => ({ ...v, standing: plan.cols[ci.get(key(v.standing))], fallen: plan.cols[ci.get(key(v.fallen))] }))
if (!plan.vaults.every((v) => v.standing && v.fallen)) throw new Error('a vault\'s collider not in cols')
const raw = encodeWardens({ plan, flat, alleys, ground })
// (read back: every site, writing, vault, floor and keep the same; the pieces and colliders within half a millimetre)
const d = decodeWardens(raw), same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
for (const k of ['sites', 'keep', 'texts', 'floors', 'regions', 'fires', 'mapId']) if (!same(plan[k], d.plan[k])) throw new Error(`${k} not read back`)
if (!same(flat, d.flat) || !same(alleys, d.alleys)) throw new Error('flat / alleys not read back')
for (const k of ['sites', 'fires', 'vaults']) if (ground[k].some((v, i) => Math.abs(v - d.ground[k][i]) > 6e-4)) throw new Error(`the ground under the ${k} not read back`)
let worst = 0
plan.pieces.forEach((q, i) => { const r = d.plan.pieces[i]; if (r.k !== q.k || (r.site ?? -1) !== (q.site ?? -1)) throw new Error(`piece ${i}`); worst = Math.max(worst, Math.abs(r.x - q.x), Math.abs(r.y - q.y), Math.abs(r.z - q.z)) })
plan.cols.forEach((c, i) => { const r = d.plan.cols[i]; worst = Math.max(worst, Math.abs(r.x - c.x), Math.abs(r.y - c.y), Math.abs(r.z - c.z), Math.abs(r.g - c.g)) })
plan.pieces.forEach((q, i) => { worst = Math.max(worst, Math.abs(d.plan.pieces[i].g - q.g)) })
const gz = zlib.gzipSync(raw, { level: 9 })
console.log(`${plan.sites.length} sites, ${plan.pieces.length} pieces, ${plan.cols.length} colliders, ${alleys.length} alleys — read back, worst ${(worst * 1000).toFixed(2)} mm; ${(gz.length / 1e6).toFixed(2)} MB`)
if (process.env.WRITE !== '0') { fs.writeFileSync(OUT, gz); console.log(`wrote ${OUT}`) }
