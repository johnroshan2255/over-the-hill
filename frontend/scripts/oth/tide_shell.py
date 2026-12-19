"""THE TIDE'S ROUNDED SHELL (2026-12-19 — the user: "make the body round … the side and boxy parts soft, like a border
radius in HTML"; the example: their dune-38.glb — a domed roof, rounded shoulders and back, every big edge a curve).

The Tide's file builds its skin from thin slabs butted at the corners (no corner to round: a bevel could round only a
slab's 2–3 cm edge; a voxel remesh lost the thin panels). So its OUTER SKIN is replaced: solid blocks drawn to its own
measures (the lower body, the nose and wings, the cabin with its leaning windscreen, the white roof cap), each rounded
with a real radius, joined, made hollow (a wall 2.5 cm thick), the windows cut through it (their rims black, as its
rubber), the doors cut out of it along the seams tide.py uses. Everything else of the file is kept: the bonnet, the
grille and lamps, the bumpers, arches, handles, mirrors, wipers, the cabin inside, the glass.

Coordinates: tide.py's, after its scale — Blender's, x right, +y forward, z up, metres. Colours: each face's UVs all
on one texel of the car's own texture (its green, its roof's white, its frames' black) — flat paint, nothing stretched.
"""
import bpy, bmesh, math, os
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree


def _islands(bm):
    seen, out = set(), []
    for f in bm.faces:
        if f.index in seen: continue
        st, fs = [f], []
        seen.add(f.index)
        while st:
            g = st.pop(); fs.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen: seen.add(h.index); st.append(h)
        out.append(fs)
    return out


def _texel(img_px, W, H, uv):
    x = int((uv[0] % 1.0) * (W - 1)); y = int((uv[1] % 1.0) * (H - 1))
    i = (y * W + x) * 4
    return img_px[i], img_px[i + 1], img_px[i + 2]


def _solid(name, prof, x0, x1, r, seg=6, r_ends=None):
    """A prism: the (y, z) polygon `prof` swept from x0 to x1, its edges rounded r (its x-facing outline r_ends)."""
    bm = bmesh.new()
    a = [bm.verts.new((x0, y, z)) for y, z in prof]
    b = [bm.verts.new((x1, y, z)) for y, z in prof]
    bm.faces.new(list(reversed(a))); bm.faces.new(b)
    n = len(prof)
    for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    m = o.modifiers.new('r', 'BEVEL'); m.width = r; m.segments = seg; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(20)
    m.use_clamp_overlap = True; m.miter_outer = 'MITER_ARC'
    _apply(o, 'r')
    return o


def _box(name, lo, hi, r, seg=6):
    return _solid(name, [(lo[1], lo[2]), (hi[1], lo[2]), (hi[1], hi[2]), (lo[1], hi[2])], lo[0], hi[0], r, seg)


def _cyl(name, y, z, rad, x0, x1, n=48):
    prof = [(y + rad * math.cos(2 * math.pi * k / n), z + rad * math.sin(2 * math.pi * k / n)) for k in range(n)]
    bm = bmesh.new()
    a = [bm.verts.new((x0, p[0], p[1])) for p in prof]; b = [bm.verts.new((x1, p[0], p[1])) for p in prof]
    bm.faces.new(list(reversed(a))); bm.faces.new(b)
    for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    return o


def _hull(pts):
    """the convex hull of 2D points, counter-clockwise"""
    P = sorted(set((round(a, 5), round(b, 5)) for a, b in pts))
    if len(P) < 3: return P
    cr = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in P:
        while len(lo) >= 2 and cr(lo[-2], lo[-1], p) <= 0: lo.pop()
        lo.append(p)
    for p in reversed(P):
        while len(up) >= 2 and cr(up[-2], up[-1], p) <= 0: up.pop()
        up.append(p)
    return lo[:-1] + up[:-1]


def _offset(poly, d):
    """a convex counter-clockwise polygon moved in by d (out, for d < 0): each edge's line shifted, neighbours met"""
    n = len(poly); L = []
    for i in range(n):
        p, q = Vector(poly[i]), Vector(poly[(i + 1) % n]); t = (q - p).normalized(); nn = Vector((-t.y, t.x))
        L.append((p + nn * d, t))
    out = []
    for i in range(n):
        (p1, t1), (p2, t2) = L[i - 1], L[i]
        den = t1.x * t2.y - t1.y * t2.x
        if abs(den) < 1e-9: out.append(tuple(p2)); continue
        s_ = ((p2.x - p1.x) * t2.y - (p2.y - p1.y) * t2.x) / den
        out.append(tuple(p1 + t1 * s_))
    return out


def _round2d(poly, r, seg=6):
    """a 2D polygon's corners rounded (r one radius or one a corner); every corner seg + 1 points (rings stay matched)"""
    n = len(poly); out = []
    for i in range(n):
        P = Vector(poly[i]); A = Vector(poly[i - 1]); Bv = Vector(poly[(i + 1) % n])
        ri = r[i] if isinstance(r, (list, tuple)) else r
        u = (A - P); w = (Bv - P); la, lb = u.length, w.length; u.normalize(); w.normalize()
        th = u.angle(w) / 2
        if th < 1e-4 or th > math.pi / 2 - 1e-4:            # (no corner: a straight run)
            out += [tuple(P)] * (seg + 1); continue
        t = ri / math.tan(th); t = min(t, 0.45 * la, 0.45 * lb); ri = t * math.tan(th)
        C = P + (u + w).normalized() * (ri / math.sin(th))
        T1, T2 = P + u * t, P + w * t
        a1 = math.atan2(T1.y - C.y, T1.x - C.x); a2 = math.atan2(T2.y - C.y, T2.x - C.x)
        da = (a2 - a1 + math.pi) % (2 * math.pi) - math.pi
        for k in range(seg + 1):
            a = a1 + da * k / seg; out.append((C.x + ri * math.cos(a), C.y + ri * math.sin(a)))
    return out


def _prism(name, pts, axis, a0, a1):
    """the 2D outline pts swept along axis from a0 to a1 (x: pts are (y, z); y: (x, z); z: (x, y)); no rounding"""
    put = {'x': lambda a, p: (a, p[0], p[1]), 'y': lambda a, p: (p[0], a, p[1]), 'z': lambda a, p: (p[0], p[1], a)}[axis]
    bm = bmesh.new(); A_ = [bm.verts.new(put(a0, p)) for p in pts]; B_ = [bm.verts.new(put(a1, p)) for p in pts]
    bmesh.ops.remove_doubles(bm, verts=A_ + B_, dist=1e-6)
    A_ = [v for v in A_ if v.is_valid]; B_ = [v for v in B_ if v.is_valid]
    bm.faces.new(list(reversed(A_))); bm.faces.new(B_)
    n = len(A_)
    for i in range(n): bm.faces.new((A_[i], A_[(i + 1) % n], B_[(i + 1) % n], B_[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    return o


def _shade(o):
    """smooth, its creases (over 32°) kept, its normals weighted by the faces' areas: a long flat panel shades flat, not
    in bands from the thin faces the cuts leave at its edges"""
    for p in o.data.polygons: p.use_smooth = True
    o.data.set_sharp_from_angle(angle=math.radians(32))
    m = o.modifiers.new('wn', 'WEIGHTED_NORMAL'); m.mode = 'FACE_AREA'; m.keep_sharp = True; m.weight = 100
    _apply(o, 'wn')


def _apply(o, mod):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier=mod)


def _bool(o, other, op):
    m = o.modifiers.new('b', 'BOOLEAN'); m.operation = op; m.object = other; m.solver = 'EXACT'
    _apply(o, 'b')


def _paint(o, mat, uv):
    """every corner of o on one texel: flat paint"""
    me = o.data
    if not me.uv_layers: me.uv_layers.new(name='UVMap')
    me.materials.clear(); me.materials.append(mat)
    for l in me.uv_layers.active.data: l.uv = uv
    for p in me.polygons: p.material_index = 0


def _round_rect_cutter(name, axis, lo, hi, depth_lo, depth_hi, r):
    """a prism through a wall: the rectangle lo..hi in the wall's plane (2 coords), its corners rounded r, from depth_lo
    to depth_hi along `axis` ('x' a side, 'y' the front / back)"""
    (u0, v0), (u1, v1) = lo, hi
    r = min(r, (u1 - u0) / 2 - 1e-3, (v1 - v0) / 2 - 1e-3)
    pts = []
    for cu, cv, a0 in ((u1 - r, v1 - r, 0), (u0 + r, v1 - r, 90), (u0 + r, v0 + r, 180), (u1 - r, v0 + r, 270)):
        for k in range(7):
            t = math.radians(a0 + 90 * k / 6); pts.append((cu + r * math.cos(t), cv + r * math.sin(t)))
    bm = bmesh.new()
    if axis == 'x':
        A = [bm.verts.new((depth_lo, u, v)) for u, v in pts]; B = [bm.verts.new((depth_hi, u, v)) for u, v in pts]
    else:
        A = [bm.verts.new((u, depth_lo, v)) for u, v in pts]; B = [bm.verts.new((u, depth_hi, v)) for u, v in pts]
    bm.faces.new(list(reversed(A))); bm.faces.new(B)
    n = len(pts)
    for i in range(n): bm.faces.new((A[i], A[(i + 1) % n], B[(i + 1) % n], B[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    return o


def build(S, DY0, DY1, DZ0, DZ1, BELT, DYT, log=print):
    STOP = os.environ.get('TIDE_STOP', '')                # (a harness: the shell as it stands after a stage)
    body = bpy.data.objects['body']; glass = bpy.data.objects['glass']
    doors = [bpy.data.objects['door_FL'], bpy.data.objects['door_FR']]
    mat = body.data.materials[0]
    img = next(n.image for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE')
    W, H = img.size; px = img.pixels[:]

    # --- the old skin: found (each object's biggest piece), its colours read, taken away
    bm = bmesh.new(); bm.from_mesh(body.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0006)
    bm.faces.ensure_lookup_table(); uvl = bm.loops.layers.uv.active
    skin = max(_islands(bm), key=lambda fs: sum(f.calc_area() for f in fs))
    def pick(test, score):
        best = None
        for f in skin:
            c = f.calc_center_median()
            if not test(c, f.normal): continue
            uv = f.loops[0][uvl].uv.copy(); col = _texel(px, W, H, uv); s = score(col)
            if best is None or s < best[0]: best = (s, uv)
        return best[1]
    lum = lambda c: 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]
    GREEN = pick(lambda c, n: abs(n.x) > 0.9 and -1.9 < c.y < -0.9 and 0.85 < c.z < 1.35, lambda col: abs(lum(col) - 0.22) - (col[1] - col[0]))
    WHITE = pick(lambda c, n: n.z > 0.9 and c.z > 2.25, lambda col: -lum(col))
    BLACK = pick(lambda c, n: c.z > 1.5 and abs(c.x) > 0.75, lambda col: lum(col))
    log('shell colours', [round(x, 2) for x in _texel(px, W, H, GREEN)], [round(x, 2) for x in _texel(px, W, H, WHITE)], [round(x, 2) for x in _texel(px, W, H, BLACK)])
    # (the old skin's colour shape kept, to lay on the new one: each face white (the roof's) or not, found by its nearest)
    sk_v = [v.co.copy() for v in bm.verts]; sk_f = [[v.index for v in f.verts] for f in skin]
    sk_w = []
    for f in skin:
        cs = [_texel(px, W, H, l[uvl].uv) for l in f.loops]
        sk_w.append(sum(lum(c) for c in cs) / len(cs) > 0.7)
    sk_tree = BVHTree.FromPolygons(sk_v, sk_f)
    sk = {f.index for f in skin}
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.index in sk], context='FACES')
    # (the roof's rails and frame, under the old roof — they'd stand through the new dome)
    for fs in _islands(bm):
        if min(v.co.z for f in fs for v in f.verts) > 2.08: bmesh.ops.delete(bm, geom=fs, context='FACES')
    bm.to_mesh(body.data); bm.free()
    for d in doors:
        b2 = bmesh.new(); b2.from_mesh(d.data); bmesh.ops.remove_doubles(b2, verts=b2.verts, dist=0.0006)
        pane = [f for f in b2.faces if f.material_index < len(d.data.materials) and d.data.materials[f.material_index] and 'glass' in d.data.materials[f.material_index].name]
        isl = [fs for fs in _islands(b2) if not any(f in pane for f in fs)]
        big = max(isl, key=lambda fs: sum(f.calc_area() for f in fs))
        bmesh.ops.delete(b2, geom=big, context='FACES'); b2.to_mesh(d.data); b2.free()
    # (the alpine lights in the old roof's shoulders: no place in a dome)
    gb = bmesh.new(); gb.from_mesh(glass.data)
    for fs in _islands(gb):
        if min(v.co.z for f in fs for v in f.verts) > 2.18: bmesh.ops.delete(gb, geom=fs, context='FACES')
    gb.to_mesh(glass.data)
    panes = []                                              # ('side', sx, outline (y, z)) / ('back', lo, hi) / ('wind', lo, hi)
    def add_panes(bm_, mw):
        for fs in _islands(bm_):
            vs = [mw @ v.co for f in fs for v in f.verts]
            lo = Vector([min(v[i] for v in vs) for i in range(3)]); hi = Vector([max(v[i] for v in vs) for i in range(3)])
            sz = hi - lo
            if sz.z < 0.15: continue                        # (a sliver of glass, no window)
            if sz.x < 0.06: panes.append(('side', 1 if lo.x > 0 else -1, _hull([(v.y, v.z) for v in vs])))
            elif sz.y < 0.06: panes.append(('back', lo, hi))
            elif sz.x > 0.5: panes.append(('wind', lo, hi))
    add_panes(gb, glass.matrix_world); gb.free()
    for d in doors:                                         # (the doors' own glass: their windows too)
        b3 = bmesh.new(); b3.from_mesh(d.data)
        gl = {i for i, m_ in enumerate(d.data.materials) if m_ and 'glass' in m_.name}
        bmesh.ops.delete(b3, geom=[f for f in b3.faces if f.material_index not in gl], context='FACES')
        add_panes(b3, d.matrix_world); b3.free()
    log('panes', [(p[0], [round(x, 2) for x in (p[1] if p[0] != 'side' else Vector((min(q[0] for q in p[2]), min(q[1] for q in p[2]), 0)))], [round(x, 2) for x in (p[2] if p[0] != 'side' else Vector((max(q[0] for q in p[2]), max(q[1] for q in p[2]), p[1])))]) for p in panes])

    # --- the new skin: ONE solid, drawn to the file's own measures (probed off its skin, 2026-12-19):
    #  its cross-section swept front to back — the sides 0.897 out from the sill to the belt (1.44), in to 0.855 by 1.56,
    #  leaning in to 0.826 at the roof (2.342), the roof's edges rounded 0.095 —, its two ends rounded as it goes (the back
    #  0.12, the nose 0.05); then cut by its side outline — the wings' tops 1.335 → 1.372, the scuttle, the windscreen
    #  leaning back (y = 0.656 − 0.47 (z − 1.53)), the roof's front edge rounded. One solid: no seam at the belt, none
    #  behind the wings.
    A = [(0.897, 0.73), (0.897, 1.44), (0.855, 1.56), (0.826, 2.342), (-0.826, 2.342), (-0.855, 1.56), (-0.897, 1.44), (-0.897, 0.73)]
    AR = [0.04, 0.04, 0.04, 0.095, 0.095, 0.04, 0.04, 0.04]
    Y0, Y1, RB, RF = -2.161, 2.065, 0.12, 0.05
    rings = []
    N = 6
    for k in range(N + 1):                                  # the back's round: from the end face in
        a = (N - k) / N * math.pi / 2
        rings.append((Y0 + RB - RB * math.sin(a), RB * (1 - math.cos(a))))
    for k in range(N + 1):                                  # the nose's round: out to the end face
        a = k / N * math.pi / 2
        rings.append((Y1 - RF + RF * math.sin(a), RF * (1 - math.cos(a))))
    bm = bmesh.new(); loops = []
    for y, d_ in rings:
        P = _round2d(_offset(A, d_), [max(r - d_, 0.003) for r in AR])
        loops.append([bm.verts.new((x, y, z)) for x, z in P])
    n = len(loops[0])
    for L0, L1 in zip(loops, loops[1:]):
        for i in range(n): bm.faces.new((L0[i], L0[(i + 1) % n], L1[(i + 1) % n], L1[i]))
    bm.faces.new(list(reversed(loops[0]))); bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('sh_body'); bm.to_mesh(me); bm.free()
    shell = bpy.data.objects.new('sh_body', me); bpy.context.collection.objects.link(shell)
    yw = lambda z: 0.656 - 0.47 * (z - 1.53)                # (the windscreen's face)
    B = [(-2.4, 0.6), (2.4, 0.6), (Y1 + 0.003, 0.6), (Y1 + 0.003, 1.335), (0.80, 1.372), (0.656, 1.53), (yw(2.345), 2.345), (-2.4, 2.345)]
    B = [B[0], B[2], B[3], B[4], B[5], B[6], B[7]]
    side = _prism('sh_side', _round2d(B, [0.003, 0.003, 0.06, 0.04, 0.03, 0.095, 0.003]), 'x', -1.2, 1.2)
    _paint(shell, mat, GREEN)
    _bool(shell, side, 'INTERSECT'); bpy.data.objects.remove(side)
    if STOP == 'union': return
    # the wheel arches: the file's own opening (flat-topped at 1.075, steep sides), cut in from each side to 0.60 — a
    # pocket, its faces black (the inner arch), as the original's
    ARCH = [(-0.56, 0.5), (0.56, 0.5), (0.53, 0.70), (0.47, 0.79), (0.40, 0.90), (0.35, 1.0), (0.30, 1.025), (0.15, 1.075),
            (-0.15, 1.075), (-0.30, 1.025), (-0.35, 1.0), (-0.40, 0.90), (-0.47, 0.79), (-0.53, 0.70)]
    for yc in (-1.407, 1.407):
        for sx in (1, -1):
            c = _prism('sh_arch', [(yc + u, v) for u, v in ARCH], 'x', *sorted((sx * 0.60, sx * 1.2)))
            _paint(c, mat, BLACK); _bool(shell, c, 'DIFFERENCE'); bpy.data.objects.remove(c)
    # the file's insides that the new skin no longer covers (it is rounder, and in places a little further in than the
    # old): the side and back linings at the rounded corners, the dashboard's lip at the windscreen — any piece mostly
    # inside the new skin has its points that reach it (or within 3 cm of it) brought back 3 cm behind its face, so
    # behind the wall. A piece mostly outside (a lamp, a flare, a handle, a mirror) stays as it is.
    tree = BVHTree.FromObject(shell, bpy.context.evaluated_depsgraph_get())
    tucked = 0
    for o in [body] + [x for x in (bpy.data.objects.get('cab_interior'),) if x]:
        mw = o.matrix_world; inv = mw.inverted()
        bt = bmesh.new(); bt.from_mesh(o.data)
        for fs in _islands(bt):
            vs = list({v for f in fs for v in f.verts})
            near = []
            for v in vs:
                p = mw @ v.co; loc, nn, _, _ = tree.find_nearest(p); near.append(((p - loc).dot(nn), loc, nn))
            inside = sum(1 for sd, _, _ in near if sd < 0.005) / len(vs)                # (on the face counts as in)
            ctr = sum((mw @ v.co for v in vs), Vector()) / len(vs); cl, cn, _, _ = tree.find_nearest(ctr)
            deep = (ctr - cl).dot(cn) < -0.015                # (a few-pointed slab whose ends poke out: its middle well in)
            if inside < 0.85 and not (deep and inside >= 0.4): continue
            for v, (sd, loc, nn) in zip(vs, near):
                if sd > -0.03: v.co = inv @ (loc - nn * 0.03); tucked += 1
        bt.to_mesh(o.data); bt.free()
    log('tucked', tucked, 'of', [o.name for o in [body] + [x for x in (bpy.data.objects.get('cab_interior'),) if x]], 'points of the insides behind the new skin')
    # hollow: a wall 2.5 cm thick, inward
    m = shell.modifiers.new('wall', 'SOLIDIFY'); m.thickness = 0.025; m.offset = -1; m.use_even_offset = True; m.use_rim = True
    _apply(shell, 'wall')
    # its colours as the original's: green, the roof white from 2.17 m (the windscreen's frame green to 2.22, just over its glass), the back's
    # white coming down over its corners and its green rising between them round the door to 2.27, that rise's corners
    # clipped. Cut along those lines first (a big face would take one colour).
    NW, NT, NC, WL, WF = 0.47, 2.27, 0.05, 2.17, 2.22
    bmb = bmesh.new(); bmb.from_mesh(shell.data)
    for co, no, only_back in (((0, 0, WL), (0, 0, 1), False), ((0, 0, WF), (0, 0, 1), False), ((0, 0, NT), (0, 0, 1), True),
                              ((NW, 0, 0), (1, 0, 0), True), ((-NW, 0, 0), (1, 0, 0), True),
                              ((NW - NC, 0, NT), (1, 0, 1), True), ((-(NW - NC), 0, NT), (-1, 0, 1), True)):
        fs_ = [f for f in bmb.faces if not only_back or f.calc_center_median().y < -1.9]
        geom = list({e for f in fs_ for e in f.edges}) + fs_ + list({v for f in fs_ for v in f.verts})
        bmesh.ops.bisect_plane(bmb, geom=geom, plane_co=Vector(co), plane_no=Vector(no).normalized(), dist=1e-5)
    bmb.to_mesh(shell.data); bmb.free(); uvd = shell.data.uv_layers.active.data
    for p in shell.data.polygons:
        u0 = uvd[p.loop_indices[0]].uv
        if (u0 - GREEN).length > 1e-6: continue             # (the arches' black kept)
        c = p.center; white = c.z > WL
        if white and p.normal.y > 0.3 and c.y > 0 and c.z < WF: white = False          # (the windscreen's frame)
        if white and p.normal.y < -0.35 and c.y < -1.9:                                # (the back's rise)
            ax = abs(c.x)
            if ax < NW and c.z < NT and (ax - (NW - NC)) < (NT - c.z): white = False
        if white:
            for li in p.loop_indices: uvd[li].uv = WHITE
    if STOP == 'wall': return
    # the windows: through the wall, a hand's width round each pane's own size, their corners rounded; the cut's faces
    # (the rim) black, as rubber
    for pane in panes:
        if pane[0] == 'side':                                # a side pane: its own outline, a hand's width round
            sx = pane[1]
            c = _prism('sh_win', _round2d(_offset(pane[2], -0.015), 0.04), 'x', *sorted((sx * 0.70, sx * 1.05)))
        elif pane[0] == 'back':                              # the back's
            lo, hi = pane[1], pane[2]
            c = _round_rect_cutter('sh_win', 'y', (lo.x - 0.015, lo.z - 0.015), (hi.x + 0.015, hi.z + 0.015), -2.35, -1.95, 0.06)
        else:                                                # the windscreen
            lo, hi = pane[1], pane[2]
            # (it leans back: its foot forward, its head aft — up its face (0, -a, b), square to it (0, b, a))
            a_, b_ = hi.y - lo.y, hi.z - lo.z
            ctr = (lo + hi) / 2; up = Vector((0, -a_, b_)).normalized(); n = Vector((0, b_, a_)).normalized()
            w = (hi.x - lo.x) / 2 + 0.015; h = Vector((0, a_, b_)).length / 2 + 0.015
            c = _round_rect_cutter('sh_win', 'y', (-w, -h), (w, h), -0.12, 0.12, 0.06)
            R = Matrix.Identity(3); R.col[0] = Vector((1, 0, 0)); R.col[1] = n; R.col[2] = up
            c.data.transform(Matrix.Translation(ctr) @ R.to_4x4())
        _paint(c, mat, BLACK)
        # (a cut that ate the shell — the solver's failure on a bad touch — undone and told, never kept)
        keep = shell.data.copy(); n0 = len(shell.data.polygons)
        _bool(shell, c, 'DIFFERENCE')
        if len(shell.data.polygons) < n0 * 0.8:                # (the exact solver failed: the fast one)
            old = shell.data; shell.data = keep.copy(); bpy.data.meshes.remove(old)
            m = shell.modifiers.new('b', 'BOOLEAN'); m.operation = 'DIFFERENCE'; m.object = c; m.solver = 'FLOAT' if 'FLOAT' in [i.identifier for i in m.bl_rna.properties['solver'].enum_items] else 'FAST'
            _apply(shell, 'b')
        bpy.data.objects.remove(c)
        if len(shell.data.polygons) < n0 * 0.8:
            log('window cut', pane[0], 'dropped', n0, '->', len(shell.data.polygons), 'faces: undone')
            old = shell.data; shell.data = keep; bpy.data.meshes.remove(old)
        else:
            bpy.data.meshes.remove(keep)
    if STOP == 'windows': return
    # the doors: cut out along tide.py's seams (the front edge leaning with the windscreen over the belt), a 4 mm gap
    for d in doors:
        sx = 1 if d.name.endswith('R') else -1
        # (its top front kept 3 cm behind the windscreen's face: the pillar the body's)
        prof = [(DY0, DZ0), (DY1, DZ0), (DY1, BELT), (min(DYT, yw(DZ1) - 0.03), DZ1), (DY0, DZ1)]
        cut = _solid('sh_door', prof, sx * 0.62, sx * 1.1, 0.0005, seg=1) if sx > 0 else _solid('sh_door', prof, -1.1, -0.62, 0.0005, seg=1)
        piece = shell.copy(); piece.data = shell.data.copy(); bpy.context.collection.objects.link(piece)
        _bool(piece, cut, 'INTERSECT'); _shade(piece)
        gap = cut.copy(); gap.data = cut.data.copy(); bpy.context.collection.objects.link(gap)
        for v in gap.data.vertices:                         # (the body's cut 2 mm wider all round: the door's gap)
            v.co.y += 0.002 if v.co.y > (DY0 + DY1) / 2 else -0.002
            v.co.z += 0.002 if v.co.z > (DZ0 + DZ1) / 2 else -0.002
        _paint(gap, mat, BLACK)
        _bool(shell, gap, 'DIFFERENCE')
        bpy.data.objects.remove(cut); bpy.data.objects.remove(gap)
        bpy.ops.object.select_all(action='DESELECT'); piece.select_set(True); d.select_set(True); bpy.context.view_layer.objects.active = d
        bpy.ops.object.join()
    _shade(shell)
    bpy.ops.object.select_all(action='DESELECT'); shell.select_set(True); body.select_set(True); bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    # (the file's material multiplies its texture by the corners' colour — the new shell's came out black (none given):
    #  white, as the file's own parts are, so it shows its green and its roof's white in any viewer)
    for o in [body] + doors:
        for ca in o.data.color_attributes:
            for d_ in ca.data:
                if d_.color[0] == 0 and d_.color[1] == 0 and d_.color[2] == 0: d_.color = (1.0, 1.0, 1.0, 1.0)
    log('shell built:', len(body.data.polygons), 'faces on the body,', [len(d.data.polygons) for d in doors], 'on the doors')
