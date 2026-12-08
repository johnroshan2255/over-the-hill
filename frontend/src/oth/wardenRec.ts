/**
 * THE WARDENS' COUNTRY, RECORDED (2026-12-08 — docs/HANDBAKE.md § The Wardens' country kept): the plan planWardens made
 * on the outland's ground as it was before the hand-bake (ff1e910), kept in a file (public/oth/valley/wardens.pk) and
 * loaded as it is — its 542 sites, their ids, names and places, every piece and collider —, so a save's beacons found,
 * stones read and vaults opened still point at them. The hand-bake (scripts/oth/handbake.mjs) holds the ground under
 * all of it as it was; and since version 2 each piece, collider, site, fire and keystone carries the ground it was
 * planned on (`g`, coarseHeight in ff1e910's game): where the load's shaping still moves the ground under one (the
 * roads' grading, a knoll made gentle by a road), it moves with it (Wardens.ts planWardens).
 *
 * Made by scripts/oth/wardensrec.mjs from a running game; read by Wardens.ts planWardens (World.ts fetches it).
 * Pure: no imports — the recorder (node, type stripping) uses this same file.
 *
 * The form (little-endian): 'OHWP', u32 version, u32 the header's length, the header (JSON — the sites, writings,
 * vaults, floors, keeps, regions, fires, the towns' flat ground, the alleys, the pieces' kinds, the rare fields), then
 * the columns, each as byte planes (high bytes together: gzip finds them): the pieces' kind, flags, x / y / z (mm,
 * as deltas from the piece before), turn (1e-5 rad, a delta too), sizes (mm), tilts (1e-4 rad), the far code; the colliders' x / y /
 * z (mm, deltas), turn, half sizes (mm), flags, their full turns (1 / 32767); version 2: the pieces' and the colliders'
 * height over the ground they were planned on (mm; the sites', fires' and keystones' in the header). Whole file gzipped.
 */
export interface RecPiece { k: string; x: number; y: number; z: number; rot: number; sx: number; sy: number; sz: number; tx?: number; tz?: number; site?: number; far?: number; always?: boolean; g?: number }
export interface RecCol { x: number; y: number; z: number; rot: number; hx: number; hy: number; hz: number; ground?: boolean; off?: boolean; q?: [number, number, number, number]; g?: number }
/** The plan as recorded: WardenPlan's own fields (pieces, cols — the vaults' standing / fallen ARE entries of cols),
 *  plus what planWardens did to the map — the towns' and lanes' ground kept flat (keepOutcrops) and the alleys laid. */
export interface WardenRec {
  plan: { [k: string]: unknown; pieces: RecPiece[]; cols: RecCol[]; vaults: { standing: RecCol; fallen: RecCol; [k: string]: unknown }[] }
  flat: [number, number, number][]
  alleys: [[number, number][], string][]
  /** (version 2) the ground under each site, fire and vault's keystone as planned — m, in their lists' order */
  ground?: { sites: number[]; fires: number[]; vaults: number[] }
}

const MAGIC = 0x5057484f // 'OHWP'
const zig = (v: number) => (v << 1) ^ (v >> 31)
const unzig = (u: number) => (u >>> 1) ^ -(u & 1)

/** The plan → the file's bytes (before the gzip). */
export function encodeWardens(rec: WardenRec): Uint8Array {
  const { pieces, cols } = rec.plan
  const np = pieces.length, nc = cols.length
  const kinds = [...new Set(pieces.map((p) => p.k))]
  const kIdx = new Map(kinds.map((k, i) => [k, i]))
  const farCodes = [undefined, 2, 9]
  const pSite: [number, number][] = [], pFar: [number, number][] = []
  const colIdx = new Map(cols.map((c, i) => [c, i]))
  const { pieces: _p, cols: _c, vaults, ...rest } = rec.plan
  const G = rec.ground, mm = (v: number) => Math.round(v * 1000)
  const header = JSON.stringify({
    ...rest, flat: rec.flat, alleys: rec.alleys, kinds, np, nc, nq: cols.filter((c) => c.q).length,
    ground: G ? { sites: G.sites.map(mm), fires: G.fires.map(mm), vaults: G.vaults.map(mm) } : undefined,
    vaults: vaults.map((v) => ({ ...v, standing: colIdx.get(v.standing), fallen: colIdx.get(v.fallen) })),
    pSite, pFar, // (filled below: stringified after)
  })
  // (the columns)
  const I32: Int32Array[] = [], U16: Uint16Array[] = [], U8: Uint8Array[] = []
  const pk = new Uint8Array(np), pf = new Uint8Array(np), pfar = new Uint8Array(np)
  const px = new Int32Array(np), py = new Int32Array(np), pz = new Int32Array(np), pr = new Int32Array(np)
  const ps = [new Uint16Array(np), new Uint16Array(np), new Uint16Array(np)], pt = [new Uint16Array(np), new Uint16Array(np)]
  let lx = 0, ly = 0, lz = 0, lr = 0
  pieces.forEach((p, i) => {
    pk[i] = kIdx.get(p.k)!
    pf[i] = (p.tx !== undefined ? 1 : 0) | (p.tz !== undefined ? 2 : 0) | (p.always ? 4 : 0)
    const X = Math.round(p.x * 1000), Y = Math.round(p.y * 1000), Z = Math.round(p.z * 1000)
    px[i] = zig(X - lx); py[i] = zig(Y - ly); pz[i] = zig(Z - lz); lx = X; ly = Y; lz = Z
    const R = Math.round(p.rot * 1e5); pr[i] = zig(R - lr); lr = R
    ps[0][i] = Math.round(p.sx * 1000); ps[1][i] = Math.round(p.sy * 1000); ps[2][i] = Math.round(p.sz * 1000)
    pt[0][i] = zig(Math.round((p.tx ?? 0) * 1e4)) & 0xffff; pt[1][i] = zig(Math.round((p.tz ?? 0) * 1e4)) & 0xffff
    const fc = farCodes.indexOf(p.far)
    if (fc >= 0) pfar[i] = fc
    else { pfar[i] = 3; pFar.push([i, p.far!]) }
    if (p.site !== undefined) pSite.push([i, p.site])
  })
  const cx = new Int32Array(nc), cy = new Int32Array(nc), cz = new Int32Array(nc), cr = new Int32Array(nc)
  const ch = [new Uint16Array(nc), new Uint16Array(nc), new Uint16Array(nc)], cf = new Uint8Array(nc)
  const nq = cols.filter((c) => c.q).length, cq = [new Uint16Array(nq), new Uint16Array(nq), new Uint16Array(nq), new Uint16Array(nq)]
  lx = ly = lz = lr = 0
  let qi = 0
  cols.forEach((c, i) => {
    const X = Math.round(c.x * 1000), Y = Math.round(c.y * 1000), Z = Math.round(c.z * 1000)
    cx[i] = zig(X - lx); cy[i] = zig(Y - ly); cz[i] = zig(Z - lz); lx = X; ly = Y; lz = Z
    const R = Math.round(c.rot * 1e5); cr[i] = zig(R - lr); lr = R
    ch[0][i] = Math.round(c.hx * 1000); ch[1][i] = Math.round(c.hy * 1000); ch[2][i] = Math.round(c.hz * 1000)
    cf[i] = (c.ground ? 1 : 0) | (c.off ? 2 : 0) | (c.q ? 4 : 0)
    if (c.q) { for (let k = 0; k < 4; k++) cq[k][qi] = zig(Math.round(c.q[k] * 32767)) & 0xffff; qi++ }
  })
  I32.push(px, py, pz, pr, cx, cy, cz, cr)
  // (version 2: each one's height over the ground it was planned on)
  if (G) I32.push(Int32Array.from(pieces, (p) => zig(mm(p.y) - mm(p.g!))), Int32Array.from(cols, (c) => zig(mm(c.y) - mm(c.g!))))
  U16.push(...ps, ...pt, ...ch, ...cq)
  U8.push(pk, pf, pfar, cf)
  const head = new TextEncoder().encode(header.replace('"pSite":[],"pFar":[]', `"pSite":${JSON.stringify(pSite)},"pFar":${JSON.stringify(pFar)}`))
  const body = I32.reduce((n, a) => n + a.length * 4, 0) + U16.reduce((n, a) => n + a.length * 2, 0) + U8.reduce((n, a) => n + a.length, 0)
  const out = new Uint8Array(12 + head.length + body), dv = new DataView(out.buffer)
  dv.setUint32(0, MAGIC, true); dv.setUint32(4, G ? 2 : 1, true); dv.setUint32(8, head.length, true)
  out.set(head, 12)
  let o = 12 + head.length
  for (const a of I32) for (let b = 3; b >= 0; b--) { for (let i = 0; i < a.length; i++) out[o + i] = (a[i] >>> (b * 8)) & 255; o += a.length }
  for (const a of U16) for (let b = 1; b >= 0; b--) { for (let i = 0; i < a.length; i++) out[o + i] = (a[i] >>> (b * 8)) & 255; o += a.length }
  for (const a of U8) { out.set(a, o); o += a.length }
  return out
}

/** The file's bytes (gunzipped) → the plan. */
export function decodeWardens(buf: Uint8Array): WardenRec {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  const ver = dv.getUint32(4, true)
  if (dv.getUint32(0, true) !== MAGIC || (ver !== 1 && ver !== 2)) throw new Error('not a recorded Wardens plan')
  const hl = dv.getUint32(8, true)
  const H = JSON.parse(new TextDecoder().decode(buf.subarray(12, 12 + hl)))
  const np: number = H.np, nc: number = H.nc
  let o = 12 + hl
  const i32 = (n: number) => { const a = new Int32Array(n); for (let b = 3; b >= 0; b--) { for (let i = 0; i < n; i++) a[i] |= buf[o + i] << (b * 8); o += n } return a }
  const u16 = (n: number) => { const a = new Uint16Array(n); for (let b = 1; b >= 0; b--) { for (let i = 0; i < n; i++) a[i] |= buf[o + i] << (b * 8); o += n } return a }
  const u8 = (n: number) => { const a = buf.subarray(o, o + n); o += n; return a }
  const px = i32(np), py = i32(np), pz = i32(np), pr = i32(np), cx = i32(nc), cy = i32(nc), cz = i32(nc), cr = i32(nc)
  const pg = ver >= 2 ? i32(np) : null, cg = ver >= 2 ? i32(nc) : null
  const ps = [u16(np), u16(np), u16(np)], pt = [u16(np), u16(np)], ch = [u16(nc), u16(nc), u16(nc)]
  const nq: number = H.nq, cq = [u16(nq), u16(nq), u16(nq), u16(nq)]
  const pk = u8(np), pf = u8(np), pfar = u8(np), cf = u8(nc)
  const farX = new Map<number, number>(H.pFar), siteX = new Map<number, number>(H.pSite)
  const pieces: RecPiece[] = new Array(np)
  let lx = 0, ly = 0, lz = 0, lr = 0
  for (let i = 0; i < np; i++) {
    lx += unzig(px[i]); ly += unzig(py[i]); lz += unzig(pz[i]); lr += unzig(pr[i])
    const p: RecPiece = { k: H.kinds[pk[i]], x: lx / 1000, y: ly / 1000, z: lz / 1000, rot: lr / 1e5, sx: ps[0][i] / 1000, sy: ps[1][i] / 1000, sz: ps[2][i] / 1000 }
    if (pf[i] & 1) p.tx = unzig(pt[0][i]) / 1e4
    if (pf[i] & 2) p.tz = unzig(pt[1][i]) / 1e4
    const s = siteX.get(i)
    if (s !== undefined) p.site = s
    p.far = pfar[i] === 3 ? farX.get(i) : [undefined, 2, 9][pfar[i]]
    if (p.far === undefined) delete p.far
    if (pf[i] & 4) p.always = true
    if (pg) p.g = (ly - unzig(pg[i])) / 1000
    pieces[i] = p
  }
  const cols: RecCol[] = new Array(nc)
  lx = ly = lz = lr = 0
  let qi = 0
  for (let i = 0; i < nc; i++) {
    lx += unzig(cx[i]); ly += unzig(cy[i]); lz += unzig(cz[i]); lr += unzig(cr[i])
    const c: RecCol = { x: lx / 1000, y: ly / 1000, z: lz / 1000, rot: lr / 1e5, hx: ch[0][i] / 1000, hy: ch[1][i] / 1000, hz: ch[2][i] / 1000 }
    if (cf[i] & 1) c.ground = true
    if (cf[i] & 2) c.off = true
    if (cf[i] & 4) { c.q = [0, 1, 2, 3].map((k) => unzig(cq[k][qi]) / 32767) as [number, number, number, number]; qi++ }
    if (cg) c.g = (ly - unzig(cg[i])) / 1000
    cols[i] = c
  }
  const { kinds: _k, np: _n, nc: _c, nq: _q, pSite: _s, pFar: _f, flat, alleys, vaults, ground, ...rest } = H
  const m = (a: number[]) => a.map((v) => v / 1000)
  return {
    ground: ground ? { sites: m(ground.sites), fires: m(ground.fires), vaults: m(ground.vaults) } : undefined,
    plan: { ...rest, pieces, cols, vaults: vaults.map((v: { standing: number; fallen: number }) => ({ ...v, standing: cols[v.standing], fallen: cols[v.fallen] })) },
    flat, alleys,
  }
}

/** The world's recorded plan (`dir`: its folder — World.ts), or null where there's none or it can't be read: the plan
 *  is then made live. Fetched beside the map's grids. */
export async function loadWardens(dir: string): Promise<WardenRec | null> {
  try {
    const r = await fetch(`${dir}/wardens.pk`)
    if (!r.ok) return null
    const raw = await new Response(new Blob([await r.arrayBuffer()]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    return decodeWardens(new Uint8Array(raw))
  } catch (e) {
    console.warn('[wardens] the recorded plan not read — planned live', e)
    return null
  }
}
