import type { MapData } from './MapData'
import { marshK, seaDist } from './lakeland'
import type { WardenPlan } from './Wardens'

/** WHAT OF THE WARDENS' PLAN STANDS NOWHERE NOW, taken off it — out of World.build (2026-12-22: the build runs it too,
 *  planBake.ts, and ships what's left): the roads' walls in GREYWATER MARSH, the old roads' walls, theirs in the sea.
 *  (The sealed vaults' door and keystone are known by their place in the list: moved with it.) */
export function cullWardens(map: MapData, wplan: WardenPlan): void {
  const bits = wplan.vaults.map((v) => [wplan.pieces[v.door], wplan.pieces[v.key]] as const)
  { const WALLS = new Set(['drywall', 'drywall2', 'creeper', 'kerb', 'kerb2', 'rubble', 'block', 'stone'])
    const gone = wplan.pieces.filter((p) => WALLS.has(p.k) && marshK(p.x, p.z) > 0)
    if (gone.length) {
      wplan.pieces = wplan.pieces.filter((p) => !(WALLS.has(p.k) && marshK(p.x, p.z) > 0))
      const kept = wplan.pieces.filter((p) => marshK(p.x, p.z) > 0)
      wplan.cols = wplan.cols.filter((c) => marshK(c.x, c.z) <= 0 || kept.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < 4))
    } }
  // (… and THE OLD ROADS' WALLS — 2026-12-18, the roads re-routed (scripts/oth/reroute.mjs): the recorded plan's walls,
  //  kerbs and rubble lined the old roads; where one now crosses or stands on a road (any way: tracks, roads, paths), its
  //  solid and every piece inside that solid taken off — trackdrive SET=outland stalled on them)
  if (map.meta.trailsRerouted) {
    const onWay = (c: { x: number; z: number; rot: number; hx: number; hz: number }) => {
      const L = Math.max(c.hx, c.hz), ax = c.hx >= c.hz ? Math.cos(c.rot) : Math.sin(c.rot), az = c.hx >= c.hz ? -Math.sin(c.rot) : Math.cos(c.rot)
      for (let t = -1; t <= 1.001; t += 0.25) if (map.wayEdge(c.x + ax * L * t, c.z + az * L * t) < 0.6) return true
      return false
    }
    const inside = (c: { x: number; z: number; rot: number; hx: number; hz: number }, x: number, z: number) => {
      const dx = x - c.x, dz = z - c.z, co = Math.cos(c.rot), si = Math.sin(c.rot), u = dx * co - dz * si, v = dx * si + dz * co
      return Math.abs(u) < c.hx + 0.6 && Math.abs(v) < c.hz + 0.6
    }
    const gone = wplan.cols.filter((c) => c.hx * c.hz < 40 && onWay(c))
    if (gone.length) {
      const G = new Set(gone)
      wplan.cols = wplan.cols.filter((c) => !G.has(c))
      // (the solids taken off, in a 32 m grid — each in every cell its reach touches —, so a piece asks its own cell's
      //  and not every one of them: 2026-12-18, the load — every piece against every solid was 1.3 s of it, 5 s on a
      //  phone; the same pieces go)
      const CELL = 32, grid = new Map<number, typeof gone>()
      for (const c of gone) {
        const r = Math.max(c.hx, c.hz) + 1
        for (let i = Math.floor((c.x - r) / CELL); i <= Math.floor((c.x + r) / CELL); i++) for (let j = Math.floor((c.z - r) / CELL); j <= Math.floor((c.z + r) / CELL); j++) {
          const h = i * 65536 + j, l = grid.get(h)
          if (l) l.push(c); else grid.set(h, [c])
        }
      }
      wplan.pieces = wplan.pieces.filter((p) => {
        const l = grid.get(Math.floor(p.x / CELL) * 65536 + Math.floor(p.z / CELL))
        return !l || !l.some((c) => (p.x - c.x) ** 2 + (p.z - c.z) ** 2 < (Math.max(c.hx, c.hz) + 1) ** 2 && inside(c, p.x, p.z))
      })
    }
  }
  // (… and NOTHING OF THEIRS IN THE SEA — 2026-12-18: the recorded plan's sites, walls and solids whose ground went under
  //  the sea, gone with them; mapPrep took the sites themselves off the map)
  if (map.meta.sea) {
    const dry = (x: number, z: number) => seaDist(x, z) < -6
    wplan.pieces = wplan.pieces.filter((p) => dry(p.x, p.z))
    wplan.cols = wplan.cols.filter((c) => dry(c.x, c.z))
    wplan.keep = wplan.keep.filter(([x, z]) => dry(x, z))
    wplan.sites = wplan.sites.filter((l) => dry(l.x, l.z))
  }
  // (a vault whose door or keystone went — the first, a re-routed road past its door — is no vault now: open, and its door's
  //  solid gone with it: left standing, it was a wall nobody could see)
  const at = new Map(wplan.pieces.map((p, i) => [p, i])), open = new Set<unknown>()
  wplan.vaults = wplan.vaults.filter((v, i) => {
    const door = at.get(bits[i][0]), key = at.get(bits[i][1])
    if (door === undefined || key === undefined) { open.add(v.standing); open.add(v.fallen); return false }
    v.door = door; v.key = key
    return true
  })
  if (open.size) wplan.cols = wplan.cols.filter((c) => !open.has(c))
}
