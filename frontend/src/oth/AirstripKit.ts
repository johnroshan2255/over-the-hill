import * as GFX from './gfx'
import { SURF } from './Bridges'
import { barrel, beam, boardWalls, box, C, campTable, foundation, gableRoof, type Ground, leanRoof, panel, pickup, post, radioMast, rock, type RGB, shade, V, Y, Z } from './Kit'
import type { Ctx } from './Locations'
import { PAINTS } from './Locations'
import type { Landmark, MapData } from './MapData'
import { endClear, STRIP_HW, STRIPS, stripYard } from './Airstrips'

/**
 * WHAT STANDS AT AN AIRSTRIP (docs/AIRSTRIPS.md — Airstrips.ts; the user: "at least 4 places like this, but all need
 * to be different looking"): in the landmark's frame (+z along the strip, x across it, the ground near 0 at its middle).
 * Every strip: a WINDSOCK at its yard and its edges marked; the yard on the flatter side, by the end it's flown into
 * (a one-way strip's blocked end: you land toward it and park there), never on the strip.
 *   meadow — Shallows Field: a timber hangar with its doors open, fuel drums on a pallet, a picnic table; white tyres
 *            half sunk along its edges
 *   gravel — Ptarmigan Strip: a corrugated tin shed, a fuel tank on its stand, a board with the way to land; orange
 *            painted rocks for its edges
 *   earth  — Cutbank Strip: a big old timber barn for a hangar, hay bales, an old pickup; stakes with orange flags
 *   rim    — Skyfall Rim: a stone hut with a tin roof, a radio mast, cairns at its ends; whitewashed stones in rows
 */
export function airstripKit(c: Ctx, l: Landmark, map: MapData): void {
  const s = STRIPS.find((q) => q.id === l.id)
  if (!s) return
  const { b, g } = c, L = s.length, hw = STRIP_HW
  // the yard (Airstrips.stripYard — its ground is kept clear there too): its middle ~16 m off the strip's edge
  const cm = endClear(map, s, -1), cp = endClear(map, s, 1)
  const { z: zy, side, x: xy } = stripYard(map, s)
  const yardFace = side > 0 ? -Math.PI / 2 : Math.PI / 2 // (a building's +z — its doors — toward the strip)

  // a part built at the origin (its own +z its front, its ground y 0) then set at (ox, oz) turned rot, on the ground
  // there: `gl` is the ground under it in ITS frame — foundations and posts reach the real ground
  const at = (ox: number, oz: number, rot: number, build: (gl: Ground) => void) => {
    const base = g(ox, oz), cr = Math.cos(rot), sr = Math.sin(rot)
    const gl: Ground = (x, z) => g(ox + x * cr + z * sr, oz - x * sr + z * cr) - base
    const from = b.count
    build(gl)
    b.transform(from, new GFX.Matrix4().makeTranslation(ox, base, oz).multiply(new GFX.Matrix4().makeRotationY(rot)))
  }
  // a collider round a part (its half sizes as seen in the place's frame: turned a quarter, x and z swap)
  const colAt = (ox: number, oz: number, rot: number, hx: number, hy: number, hz: number) => {
    const q = Math.abs(Math.sin(rot)) > 0.7
    c.col(ox, g(ox, oz) + hy, oz, q ? hz : hx, hy, q ? hx : hz)
  }

  windsock(b, xy - side * 7, zy + 22, g, s.look === 'gravel' ? [0.55, 0.06, 0.04] : C.canvasOrange)

  if (s.look === 'meadow') {
    // WHITE TYRES half sunk along both edges, every 40 m; a pair across each end
    for (let z = -L / 2 + 10; z <= L / 2 - 10; z += 40) for (const sx of [-1, 1]) tyre(b, sx * (hw + 0.8), z, g)
    for (const sz of [-1, 1]) for (let x = -hw + 2; x <= hw - 2; x += 4) tyre(b, x, sz * (L / 2 + 1), g)
    // THE HANGAR: timber walls painted sage, a tin roof, its doors slid open on the strip's side
    at(xy + side * 2, zy, yardFace, (gl) => hangar(b, gl, 14, 12, 4.6, PAINTS.sage, C.tinGrey))
    colAt(xy + side * 2, zy, yardFace, 7, 2.6, 6)
    // fuel drums on a pallet, a picnic table toward the open meadow
    at(xy - side * 3, zy - 13, 0, (gl) => {
      box(b, 0, gl(0, 0) + 0.07, 0, 1.2, 0.07, 1.0, b.wood(0.8))
      for (const [x, z, k] of [[-0.6, -0.45, 0], [0.6, -0.45, 1], [-0.6, 0.45, 2], [0.6, 0.45, 0]] as const) barrel(b, x, gl(0, 0) + 0.14, z, ([[0.42, 0.08, 0.05], [0.12, 0.22, 0.32], [0.45, 0.36, 0.08]] as RGB[])[k], false, 0, true)
    })
    colAt(xy - side * 3, zy - 13, 0, 1.3, 0.6, 1.1)
    campTable(b, xy + side * 4, g(xy + side * 4, zy + 16), zy + 16, 0.3)
  } else if (s.look === 'gravel') {
    // ORANGE ROCKS along the edges, every 40 m; a row across each end
    let k = 0
    for (let z = -L / 2 + 10; z <= L / 2 - 10; z += 40) for (const sx of [-1, 1]) markRock(b, sx * (hw + 1.4), z, g, [0.55, 0.2, 0.04], ++k, 0.7)
    for (const sz of [-1, 1]) for (let x = -hw + 3; x <= hw - 3; x += 6) markRock(b, x, sz * (L / 2 + 1.5), g, [0.55, 0.2, 0.04], ++k, 0.6)
    // THE TIN SHED: corrugated grey walls, a lean-to tin roof, its door toward the strip
    at(xy + side * 2, zy, yardFace, (gl) => {
      foundation(b, 9, 7, 0.2, gl, C.stoneDark)
      b.setSurf(SURF.metal); boardWalls(b, 9, 7, 0.2, 3.4, C.tinGrey, true, shade(C.tinGrey, 0.75)); b.setSurf(SURF.wood)
      leanRoof(b, 9.6, -3.9, 4.2, 3.9, 3.5, C.rust, true)
      b.setSurf(SURF.plain); box(b, 0, 1.55, 3.53, 1.6, 1.35, 0.01, C.dark); b.setSurf(SURF.wood)
    })
    colAt(xy + side * 2, zy, yardFace, 4.5, 1.9, 3.5)
    // THE FUEL TANK on its stand: a white cylinder on four legs, a hose
    at(xy - side * 1, zy - 12, 0, (gl) => {
      for (const [px, pz] of [[-1.2, -0.6], [1.2, -0.6], [-1.2, 0.6], [1.2, 0.6]]) post(b, px, pz, 1.4, gl, 0.08)
      b.setSurf(SURF.metal); b.log(V(-1.8, 2.15, 0), V(1.8, 2.15, 0), 0.8, [0.58, 0.57, 0.53]); b.setSurf(SURF.wood)
      beam(b, V(1.8, 1.9, 0.3), V(2.2, 0.3, 0.9), 0.05, 0.05, C.rubber)
    })
    colAt(xy - side * 1, zy - 12, 0, 1.9, 1.1, 0.9)
    // THE BOARD: red, the way to land in white (an arrow toward the blocked end)
    const dir = cm && !cp ? 1 : -1
    at(side * (hw + 6), zy - dir * 40, side > 0 ? -Math.PI / 2 : Math.PI / 2, (gl) => {
      for (const sx of [-1.1, 1.1]) b.log(V(sx, gl(sx, 0) - 0.3, 0), V(sx, 2.4, 0), 0.06, b.wood(0.75))
      b.setSurf(SURF.plain); box(b, 0, 1.75, 0.07, 1.3, 0.6, 0.04, [0.42, 0.06, 0.04])
      // (the arrow, white, on both faces: its shaft and head along the board — the strip's way, seen from the strip)
      const a = side * dir
      for (const f of [1, -1]) {
        const zf = 0.07 + f * 0.045
        box(b, -a * 0.2, 1.75, zf, 0.6, 0.08, 0.004, [0.62, 0.6, 0.55])
        for (const t of [-1, 1]) b.box(V(a * 0.55, 1.75 + t * 0.13, zf), V(Math.cos(t * a * 0.8), Math.sin(t * a * 0.8), 0), Y.clone().applyAxisAngle(Z, t * a * 0.8), Z, 0.26, 0.06, 0.004, [0.62, 0.6, 0.55])
      }
      b.setSurf(SURF.wood)
    })
  } else if (s.look === 'earth') {
    // STAKES WITH ORANGE FLAGS along the edges, every 40 m
    for (let z = -L / 2 + 10; z <= L / 2 - 10; z += 40) for (const sx of [-1, 1]) flagStake(b, sx * (hw + 1), z, g)
    // THE BARN: big, old red boards, a rusting tin roof, its whole front open
    at(xy + side * 5, zy, yardFace, (gl) => hangar(b, gl, 18, 14, 6, PAINTS.red, C.rust))
    colAt(xy + side * 5, zy, yardFace, 9, 3.4, 7)
    // HAY BALES in a stack, two loose; THE OLD PICKUP
    at(xy - side * 4, zy - 16, 0.4, (gl) => {
      const straw: RGB = [0.5, 0.38, 0.14]
      for (const [x, y, z] of [[0, 0.7, 0], [1.5, 0.7, 0], [0.75, 2.0, 0], [-2.6, 0.7, 1.8]]) b.log(V(x, gl(x, z) + y, z - 0.7), V(x, gl(x, z) + y, z + 0.7), 0.7, shade(straw, 0.85 + 0.25 * b.rnd()))
    })
    colAt(xy - side * 4, zy - 16, 0, 2, 1.4, 1.2)
    pickup(b, xy - side * 2, zy + 18, side > 0 ? 2.6 : -0.5, g, [0.16, 0.24, 0.32], { rust: 0.45 })
    c.col(xy - side * 2, g(xy - side * 2, zy + 18) + 0.9, zy + 18, 2.6, 0.9, 2.6)
  } else {
    // WHITEWASHED STONES in rows down both edges, every 8 m; CAIRNS at the four corners
    let k = 0
    for (let z = -L / 2 + 3; z <= L / 2 - 3; z += 6) for (const sx of [-1, 1]) markRock(b, sx * (hw + 0.7), z, g, [0.6, 0.59, 0.55], ++k, 0.5)
    for (const sz of [-1, 1]) for (let x = -hw + 1.5; x <= hw - 1.5; x += 1.5) markRock(b, x, sz * (L / 2 - 1), g, [0.6, 0.59, 0.55], ++k, 0.42)
    for (const sz of [-1, 1]) for (const sx of [-1, 1]) cairn(b, sx * (hw + 2.5), sz * (L / 2 + 2), g, ++k)
    // THE STONE HUT: dry stone walls, a tin lean-to roof, a door and a small window; the radio mast beside it
    at(xy + side * 2, zy, yardFace, (gl) => {
      foundation(b, 8, 6, 0.15, gl, C.stone)
      stoneWalls(b, 8, 6, 0.15, 2.9)
      leanRoof(b, 8.8, -3.5, 3.7, 3.5, 3.1, C.tinGrey, true)
      b.setSurf(SURF.plain); box(b, -1.8, 1.2, 3.06, 0.55, 1.05, 0.01, C.dark); box(b, 1.6, 1.8, 3.06, 0.55, 0.4, 0.01, C.glass); b.setSurf(SURF.wood)
      box(b, -1.8, 2.3, 3.1, 0.67, 0.06, 0.06, b.wood(0.7))
    })
    colAt(xy + side * 2, zy, yardFace, 4, 1.6, 3)
    radioMast(b, xy + side * 7, zy - 8, g, 12)
  }
}

/** A WINDSOCK on a mast at (x, z): a steel pole, a ring and a cone of five bands (its colour and white), filled by the
 *  breeze — standing out along +z, drooping a little. */
function windsock(b: Parameters<typeof box>[0], x: number, z: number, g: Ground, col: RGB): void {
  const y0 = g(x, z), H = 6.5, top = y0 + H
  b.setSurf(SURF.metal)
  b.log(V(x, y0 - 0.3, z), V(x, top + 0.3, z), 0.06, [0.6, 0.6, 0.6])
  b.log(V(x, top, z), V(x, top, z + 0.45), 0.025, [0.5, 0.5, 0.5])
  b.setSurf(SURF.fabric)
  const N = 8, len = 3.2, bands = 5
  for (let k = 0; k < bands; k++) {
    const t0 = k / bands, t1 = (k + 1) / bands
    const r0 = 0.42 * (1 - 0.55 * t0), r1 = 0.42 * (1 - 0.55 * t1)
    const z0 = z + 0.45 + len * t0, z1 = z + 0.45 + len * t1, d0 = -0.35 * t0 * t0, d1 = -0.35 * t1 * t1
    const cc = k % 2 ? ([0.62, 0.6, 0.56] as RGB) : col
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2
      const p = (r: number, a: number, zz: number, d: number) => V(x + Math.cos(a) * r, top + d + Math.sin(a) * r, zz)
      panel(b, p(r0, a0, z0, d0), p(r0, a1, z0, d0), p(r1, a1, z1, d1), p(r1, a0, z1, d1), cc, shade(cc, 0.6))
    }
  }
  b.setSurf(SURF.wood)
}

/** A WHITE TYRE lying half sunk at (x, z). */
function tyre(b: Parameters<typeof box>[0], x: number, z: number, g: Ground): void {
  const y = g(x, z)
  b.setSurf(SURF.plain)
  b.log(V(x, y - 0.1, z), V(x, y + 0.3, z), 0.55, [0.62, 0.6, 0.56])
  b.log(V(x, y + 0.29, z), V(x, y + 0.31, z), 0.3, [0.05, 0.05, 0.05])
  b.setSurf(SURF.wood)
}

/** A MARKER STONE at (x, z): a rounded rock painted (orange, whitewash), sitting a little in the ground. */
function markRock(b: Parameters<typeof box>[0], x: number, z: number, g: Ground, col: RGB, seed: number, s = 0.45): void {
  b.setSurf(SURF.stone)
  rock(b, V(x, g(x, z) + s * 0.25, z), V(s * (1 + 0.3 * ((seed * 7) % 3) / 3), s * 0.7, s), seed * 1.7, col, seed, 0, true)
  b.setSurf(SURF.wood)
}

/** A CAIRN at (x, z): three stones stacked, whitewashed. */
function cairn(b: Parameters<typeof box>[0], x: number, z: number, g: Ground, seed: number): void {
  const y = g(x, z)
  b.setSurf(SURF.stone)
  for (const [dy, s] of [[0.25, 0.6], [0.72, 0.42], [1.05, 0.28]] as const) rock(b, V(x, y + dy, z), V(s, s * 0.7, s * 0.9), seed + dy * 3, [0.6, 0.59, 0.55], seed * 3 + Math.round(dy * 10), 0, true)
  b.setSurf(SURF.wood)
}

/** A STAKE with an orange flag at (x, z). */
function flagStake(b: Parameters<typeof box>[0], x: number, z: number, g: Ground): void {
  const y = g(x, z)
  b.log(V(x, y - 0.3, z), V(x, y + 1.3, z), 0.035, b.wood(0.85))
  b.setSurf(SURF.fabric)
  panel(b, V(x, y + 1.28, z), V(x, y + 1.28, z + 0.42), V(x, y + 1.02, z + 0.4), V(x, y + 1.0, z), C.canvasOrange, shade(C.canvasOrange, 0.7))
  b.setSurf(SURF.wood)
}

/** A HANGAR (its own frame: +z its front, open): walls w × d up h, a gable roof (ridge along z), the front open — dark
 *  inside, two big doors slid aside along it. */
function hangar(b: Parameters<typeof box>[0], gl: Ground, w: number, d: number, h: number, wall: RGB, roof: RGB): void {
  foundation(b, w, d, 0.2, gl, C.stoneDark)
  boardWalls(b, w, d, 0.2, h, wall, true, shade(wall, 0.7))
  gableRoof(b, w + 0.3, d + 0.3, 0.2 + h, w * 0.22, 0.5, { col: roof, gable: wall, tin: true })
  // the opening: 70 % of its front, the floor to a little under the eaves — dark inside
  const ow = w * 0.35, oh = h - 0.7
  // (5 cm clear of the battens — 2 cm flickered in the user's video, 2026-12-05)
  b.setSurf(SURF.plain); box(b, 0, 0.2 + oh / 2, d / 2 + 0.1, ow, oh / 2, 0.01, C.dark); b.setSurf(SURF.wood)
  // the doors slid aside, outside the opening (each half the opening, along the front)
  for (const sx of [-1, 1]) box(b, sx * (ow + ow / 2 - 0.2), 0.2 + oh / 2, d / 2 + 0.18, ow / 2, oh / 2, 0.06, shade(wall, 0.9))
  beam(b, V(-w / 2, 0.2 + oh + 0.15, d / 2 + 0.22), V(w / 2, 0.2 + oh + 0.15, d / 2 + 0.22), 0.08, 0.1, C.steel, Y)
}

/** DRY STONE walls round w × d up h (a hut's): courses of stones, each its own tone. */
function stoneWalls(b: Parameters<typeof box>[0], w: number, d: number, y0: number, h: number): void {
  b.setSurf(SURF.stone)
  box(b, 0, y0 + h / 2, 0, w / 2 - 0.05, h / 2, d / 2 - 0.05, shade(C.stone, 0.8))
  const course = 0.32
  for (let y = y0 + course / 2; y < y0 + h; y += course) {
    for (const [x0, z0, x1, z1] of [[-w / 2, d / 2, w / 2, d / 2], [w / 2, -d / 2, -w / 2, -d / 2], [-w / 2, -d / 2, -w / 2, d / 2], [w / 2, d / 2, w / 2, -d / 2]]) {
      const Ln = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / Ln, uz = (z1 - z0) / Ln, nx = -uz, nz = ux
      for (let t = 0; t < Ln; ) {
        const sl = 0.45 + 0.5 * b.rnd(), e = Math.min(Ln, t + sl), m = (t + e) / 2
        b.box(V(x0 + ux * m + nx * 0.04, y, z0 + uz * m + nz * 0.04), V(ux, 0, uz), Y, V(nx, 0, nz), (e - t) / 2 - 0.02, course / 2 - 0.02, 0.06, shade(C.stone, 0.75 + 0.4 * b.rnd()))
        t = e
      }
    }
  }
  b.setSurf(SURF.wood)
}
