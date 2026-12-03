/**
 * NOTHING IN ONE PLANE for what's built in code (src/oth/coplanar.ts — docs/ZFIGHT.md): boxes and quads laid in one
 * plane are held `gap` apart — a board on a deck, a plank on a wall, a quad on a box, a stack of three; a box grows on the
 * fighting side only (no crack: its side faces follow); a face already a little behind stays behind; a thin plank never
 * goes through itself; pieces that only touch at an edge, or face opposite ways, are left alone.
 */
import { separateCoplanar } from '../src/oth/coplanar'

let failures = 0
const check = (name: string, ok: boolean, detail = '') => { if (!ok || process.env.VERBOSE) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); if (!ok) failures++ }

/** a tiny builder: boxes (axis-aligned) and quads, each its own piece */
class B {
  pos: number[] = []; idx: number[] = []; piece: number[] = []; n = 0
  box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number) {
    const p = this.n++, h = [hx, hy, hz], c = [cx, cy, cz]
    for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3, base = this.pos.length / 3
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = [0, 0, 0]; q[ax] = c[ax] + s * h[ax]; q[u] = c[u] + a * h[u]; q[v] = c[v] + b * h[v]; this.pos.push(...q); this.piece.push(p) }
      if (s > 0) this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3); else this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2)
    }
    return p
  }
  /** a quad facing +y at height y */
  up(x0: number, z0: number, x1: number, z1: number, y: number) { const p = this.n++, base = this.pos.length / 3; this.pos.push(x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0); this.piece.push(p, p, p, p); this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3); return p }
  run(gap = 0.005) { const pos = new Float32Array(this.pos); const r = separateCoplanar(pos, this.idx, Int32Array.from(this.piece), gap); return { pos, r } }
  /** the top (max y) of piece p's vertices */
  top(pos: Float32Array, p: number) { let m = -Infinity; this.piece.forEach((q, i) => { if (q === p) m = Math.max(m, pos[i * 3 + 1]) }); return m }
  bottom(pos: Float32Array, p: number) { let m = Infinity; this.piece.forEach((q, i) => { if (q === p) m = Math.min(m, pos[i * 3 + 1]) }); return m }
}
const near = (a: number, b: number, e = 1e-4) => Math.abs(a - b) < e

{ // a board on a deck, its top in the deck's top
  const b = new B(), deck = b.box(0, 0, 0, 3, 0.1, 3), board = b.box(0.5, 0.06, 0.2, 1, 0.04, 0.12)
  const { pos, r } = b.run()
  check('a board on a deck: found', r.pairs > 0, `${r.pairs} pairs`)
  check('the deck untouched', near(b.top(pos, deck), 0.1) && near(b.bottom(pos, deck), -0.1))
  check('the board 5 mm proud, its bottom where it was', near(b.top(pos, board), 0.105) && near(b.bottom(pos, board), 0.02), `${b.top(pos, board)}`)
  // (no crack: every vertex of the board on top or at its bottom)
  let ok = true; b.piece.forEach((q, i) => { if (q === board) { const y = pos[i * 3 + 1]; if (!near(y, 0.105) && !near(y, 0.02)) ok = false } })
  check('the board grew: its sides followed (no crack)', ok)
}
{ // a deck laid on boards (the big one later): the big one moves — its side is the later piece
  const b = new B(), board = b.box(0.5, 0.06, 0.2, 1, 0.04, 0.12), deck = b.box(0, 0, 0, 3, 0.1, 3)
  const { pos } = b.run()
  check('the later piece takes the move', near(b.top(pos, board), 0.1) && Math.abs(b.top(pos, deck) - 0.1) >= 0.005 - 1e-5, `deck ${b.top(pos, deck)}`)
}
{ // three in one plane, all overlapping: 0 / +5 / +10 mm (or ±)
  const b = new B(), a = b.up(0, 0, 2, 2, 0), c = b.up(0.5, 0.5, 1.5, 1.5, 0), d = b.up(0.8, 0.2, 1.8, 1.2, 0)
  const { pos } = b.run()
  const ys = [a, c, d].map((p) => b.top(pos, p)).sort((x, y) => x - y)
  check('three quads in one plane: 5 mm apart', ys[1] - ys[0] >= 0.005 - 1e-5 && ys[2] - ys[1] >= 0.005 - 1e-5, ys.map((y) => (y * 1000).toFixed(1)).join(' / '))
}
{ // a face 2 mm behind another: stays behind (pushed back to 5)
  const b = new B(), a = b.up(0, 0, 2, 2, 0), q = b.up(0.5, 0.5, 1.5, 1.5, -0.002)
  const { pos } = b.run()
  check('a face a little behind stays behind', near(b.top(pos, a), 0) && near(b.top(pos, q), -0.005), `${b.top(pos, q)}`)
}
{ // a thin plank 4 mm thick a little behind a deck's top: it can't go back through itself — it comes out in front
  const b = new B(), deck = b.box(0, 0, 0, 3, 0.1, 3), plank = b.box(0.5, 0.097, 0.2, 1, 0.002, 0.12)
  const { pos } = b.run()
  check('a thin piece never goes through itself', b.bottom(pos, plank) < b.top(pos, plank) && b.top(pos, plank) >= b.top(pos, deck) + 0.005 - 1e-5, `${b.bottom(pos, plank)} … ${b.top(pos, plank)}`)
}
{ // touching at an edge only, and facing opposite ways: left alone
  const b = new B(); b.up(0, 0, 1, 1, 0); b.up(1, 0, 2, 1, 0)
  check('touching at an edge: no pairs', b.run().r.pairs === 0)
  const c = new B(); c.up(0, 0, 1, 1, 0); const p = c.n++, base = c.pos.length / 3; c.pos.push(0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1); c.piece.push(p, p, p, p); c.idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  check('facing opposite ways: no pairs', c.run().r.pairs === 0)
}
{ // far from the origin (a place 5 km out) and turned: still found and held apart
  const b = new B(), deck = b.box(5000, 300, -4000, 3, 0.1, 3), board = b.box(5000.5, 300.06, -4000.2, 1, 0.04, 0.12)
  const { pos } = b.run()
  check('5 km out: held apart', b.top(pos, board) - b.top(pos, deck) >= 0.0045, `${((b.top(pos, board) - b.top(pos, deck)) * 1000).toFixed(2)} mm`)
}
console.log(failures ? `coplanar: ${failures} FAILED` : 'coplanar: all passed')
process.exit(failures ? 1 : 0)
