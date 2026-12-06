# THE KESTREL — the four-seat bush plane (docs/PLANE.md: its numbers, its parts, what moves and what breaks), made here in
# Blender as the cars' kit makes the cars: every part a mesh of its own, flat-shaded panels, coloured by vertex.
#
#   blender -b --factory-startup --python scripts/oth/plane.py -- [OUT=src/assets/models/vehicles] [PREVIEW=<dir>]
#     → kestrel.glb (PC)  kestrel.m.glb (phones, LOW / MEDIUM: fewer segments)
#
# SPACE (the cars' — carkit.py): Blender x right, +y FORWARD (the nose), z up; glTF y up, −z forward (export_yup).
# The parts are built in the LEVEL frame (the fuselage's datum line level — the aero frame the flight model flies) and
# hang under an `airframe` node turned nose-up by `rest_pitch` about the main axle, so that the plane stands on its three
# wheels; the root `kestrel` is on the ground at the wheelbase's middle (the cars' origin).
#
# EVERY PART THAT MOVES has its origin at its hinge, its local axes the level frame's; extras (glTF `extras`) say how:
#   kind 'hinge' axis (glTF space) + limits (deg) · 'slide' axis + limits (m) · 'spin' axis · 'variant' (a damage piece,
#   drawn instead of `of` when broken — hidden at rest) · 'collider' (a convex hull, never drawn) · 'seat' / 'eye' /
#   'door_in' (empties: an occupant's hips, first-person eye, where they stand to get in) · 'lamp' (a lens: what's lit).
import bpy, bmesh, sys, os, math
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
kw = dict(a.split('=', 1) for a in argv if '=' in a)
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = kw.get('OUT', os.path.join(ROOT, 'src', 'assets', 'models', 'vehicles'))
PREVIEW = kw.get('PREVIEW')
os.makedirs(OUT, exist_ok=True)

# ------------------------------------------------------------------------------------------------------ the numbers
# (docs/PLANE.md §1 — the Cessna 180/185 class: span 10.92 m, area 16.2 m², length 7.85 m, 82 in prop, 29 in tyres)
SPAN = 10.92
CHORD = 1.50                    # constant chord (10.92 × 1.5 = 16.4 m² with the fuselage's share)
LE = 2.05                       # the wing's leading edge: station (m aft of the spinner's tip)
WING_Z = 2.22                   # its underside at the root (on the cabin roof — 2026-12-06: 2.12 → 2.22, the cabin 10 cm taller)
DIHEDRAL = math.radians(1.7)
STRUT_X = 2.75                  # where the struts meet the wing (the inner / outer panels' joint)
FLAP = (0.60, 2.68)             # the flaps' span (x)
AILERON = (2.85, 5.15)          # the ailerons'
CS = 0.745                      # control surfaces from 74.5 % of the chord
PROP_R = 1.04                   # 82 in / 2
TYRE_R, TYRE_W = 0.37, 0.28     # 29 × 11-10 tundra
TAIL_R = 0.125                  # 10 in tailwheel
MAIN_S, MAIN_X, MAIN_Z = 2.00, 1.15, TYRE_R      # the main axle: station, half track (2.3 m), height (level frame)
TAIL_S, TAIL_Z = 7.24, 1.00     # the tailwheel's axle (level frame)
NOSE_Z = 1.37                   # the thrust line
CG = (0.0, 2.43, 1.35)          # 25 % of the chord, the cabin's middle height

def lin(r, g, b): return tuple((c / 255) ** 2.2 for c in (r, g, b))
WHITE = lin(234, 231, 222); STRIPE = lin(176, 46, 32); STRIPE2 = lin(36, 52, 74)
GREY = lin(150, 153, 156); DARK = lin(46, 48, 52); BLACK = lin(22, 22, 24); RUBBER = lin(26, 26, 27)
STEEL = lin(120, 124, 128); ALU = lin(186, 189, 192); CARPET = lin(58, 56, 54); SEATC = lin(92, 72, 52)
PANEL = lin(104, 108, 112); TRIM = lin(122, 118, 110); DIAL = lin(16, 16, 17); BEZEL = lin(110, 112, 116); NEEDLE = lin(236, 236, 228)
LINER = lin(170, 164, 152); SIDE = lin(68, 64, 60); FLOOR = lin(44, 42, 40); INSERT = lin(70, 56, 42); RED = lin(200, 30, 24); GREEN = lin(30, 180, 70); CLEAR = lin(236, 238, 240)
PROPC = lin(34, 34, 36); TIP = lin(230, 220, 70)

LOW = False      # (the phone file: fewer segments)
def seg(pc, phone): return phone if LOW else pc

# --------------------------------------------------------------------------------------------------------- helpers
def P(x, s, z):
    """A point in the LEVEL frame from a station s (m aft of the spinner's tip): Blender y = −s (+y forward)."""
    return Vector((x, -s, z))

def new_bm():
    bm = bmesh.new(); bm.loops.layers.color.new('Col'); bm.faces.layers.int.new('shell'); return bm

# THE CABIN'S SHELL FACES (2026-12-06 — the user: "plane in fpp needs an inside body like other vehicles have"): the
# liner, the door cards, the bulkhead are OPEN shells, and obj()'s recalc_face_normals turned every one of their faces
# OUTWARD — the game draws one side: from the pilot's seat the whole lining was culled (156 of 156 faces facing away),
# the grass seen through the walls and the tail through the back. Marked here (1: face the cabin's long axis, 2: face
# the cabin's middle — the bulkhead) and turned after the recalc.
def shell(bm, faces, kind=1):
    lay = bm.faces.layers.int['shell']
    for f in faces: f[lay] = kind
CABIN_MID = (0.0, 2.6, 1.5)

def paint(bm, faces, col):
    # (a bmesh colour layer is a BYTE colour: it stores sRGB as it's given — the colours here are linear (lin()), so they
    #  go in sRGB-encoded; 2026-12-02: written raw they were made linear TWICE on the way out — every colour darker than
    #  meant, the cabin near black)
    layer = bm.loops.layers.color['Col']
    enc = tuple(max(0.0, c) ** (1 / 2.2) for c in col)
    for f in faces:
        for l in f.loops: l[layer] = (*enc, 1.0)

def quad(bm, a, b, c, d, col):
    f = bm.faces.new([bm.verts.new(v) for v in (a, b, c, d)]); paint(bm, [f], col); return f

def poly(bm, pts, col):
    f = bm.faces.new([bm.verts.new(v) for v in pts]); paint(bm, [f], col); return f

def box(bm, c, half, col, rot=None):
    before = set(bm.faces)
    r = bmesh.ops.create_cube(bm, size=1.0)
    m = Matrix.Diagonal((half[0] * 2, half[1] * 2, half[2] * 2, 1.0))
    if rot is not None: m = rot.to_4x4() @ m
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(c)) @ m, verts=r['verts'])
    paint(bm, [f for f in bm.faces if f not in before], col)

def tube(bm, p0, p1, r0, col, sides=8, r1=None, caps=True, flat=1.0):
    """A tube p0 → p1, radius r0 → r1; `flat` < 1 squashes it (an aerofoil strut)."""
    p0, p1 = Vector(p0), Vector(p1)
    d = (p1 - p0); d.normalize()
    u = d.cross(Vector((0, 0, 1)))
    if u.length < 1e-4: u = d.cross(Vector((1, 0, 0)))
    u.normalize(); v = d.cross(u)
    r1 = r0 if r1 is None else r1
    ring = lambda c, r: [bm.verts.new(c + (u * math.cos(a) * flat + v * math.sin(a)) * r) for a in (2 * math.pi * i / sides for i in range(sides))]
    a, b = ring(p0, r0), ring(p1, r1)
    fs = [bm.faces.new((a[i], a[(i + 1) % sides], b[(i + 1) % sides], b[i])) for i in range(sides)]
    if caps: fs += [bm.faces.new(list(reversed(a))), bm.faces.new(b)]
    paint(bm, fs, col)

def disc(bm, c, n, r, col, sides=16):
    """A flat disc at c facing n (a dial's face, a lens)."""
    c, n = Vector(c), Vector(n).normalized()
    u = n.cross(Vector((0, 0, 1)))
    if u.length < 1e-4: u = n.cross(Vector((1, 0, 0)))
    u.normalize(); v = n.cross(u)
    vs = [bm.verts.new(c + (u * math.cos(a) + v * math.sin(a)) * r) for a in (2 * math.pi * i / sides for i in range(sides))]
    f = bm.faces.new(vs)
    if f.normal.dot(n) < 0: f.normal_flip()
    paint(bm, [f], col); return f

def revolve(bm, centre, axis, profile, col, sides=20):
    """A solid of revolution: profile = [(radius, along-axis)], closed round — a tyre, a spinner."""
    centre, axis = Vector(centre), Vector(axis).normalized()
    u = axis.cross(Vector((0, 0, 1)))
    if u.length < 1e-4: u = axis.cross(Vector((0, 1, 0)))
    u.normalize(); v = axis.cross(u)
    rings = []
    for (r, a) in profile:
        rings.append([bm.verts.new(centre + axis * a + (u * math.cos(t) + v * math.sin(t)) * r) for t in (2 * math.pi * i / sides for i in range(sides))])
    fs = []
    for k in range(len(rings) - 1):
        A, B = rings[k], rings[k + 1]
        for i in range(sides):
            j = (i + 1) % sides
            verts = [A[i], A[j], B[j], B[i]]
            if r_is_zero(profile[k]) or r_is_zero(profile[k + 1]):
                verts = [x for x in verts]
            fs.append(bm.faces.new(verts))
    paint(bm, fs, col)
    return rings

def r_is_zero(p): return p[0] < 1e-6

PARTS = []      # (object, extras)
ROOTOBJ = {}

def obj(name, bm, origin=(0, 0, 0), extras=None, mat='kestrel'):
    """The mesh as an object of its own, its origin at `origin` (level frame), under the airframe."""
    origin = Vector(origin)
    bmesh.ops.translate(bm, vec=-origin, verts=bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0004)
    if (extras or {}).get('kind') not in ('hinge',) or not name.startswith('door'):
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    lay = bm.faces.layers.int.get('shell')
    if lay is not None:
        mid = P(*CABIN_MID)
        for f in bm.faces:
            if not f[lay]: continue
            c = f.calc_center_median() + origin
            to = Vector((0.0, c.y, mid.z)) - c if f[lay] == 1 else mid - c
            if f.normal.dot(to) < 0: f.normal_flip()
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.color_attributes.active_color = me.color_attributes['Col']; me.color_attributes.render_color_index = 0
    for p in me.polygons: p.use_smooth = False
    me.materials.append(MATS[mat])
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.parent = ROOTOBJ['airframe']; ob.location = origin
    for k, v in (extras or {}).items(): ob[k] = v
    PARTS.append(ob)
    return ob

def empty(name, at, extras=None):
    ob = bpy.data.objects.new(name, None); ob.empty_display_size = 0.08
    bpy.context.scene.collection.objects.link(ob)
    ob.parent = ROOTOBJ['airframe']; ob.location = Vector(at)
    for k, v in (extras or {}).items(): ob[k] = v
    PARTS.append(ob)
    return ob

def gl(v): return [round(v[0], 5), round(v[2], 5), round(-v[1], 5)]   # a direction in glTF space

def materials():
    global MATS
    MATS = {}
    def mk(name, alpha=1.0, rough=0.55, metal=0.0, base=None):
        m = bpy.data.materials.new(name); m.use_nodes = True
        nt = m.node_tree; b = nt.nodes['Principled BSDF']
        if base is None:
            a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'
            nt.links.new(a.outputs['Color'], b.inputs['Base Color'])
        else: b.inputs['Base Color'].default_value = (*base, 1.0)
        b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
        if alpha < 1.0:
            b.inputs['Alpha'].default_value = alpha
            try: m.surface_render_method = 'BLENDED'
            except Exception: pass
            try: m.blend_method = 'BLEND'
            except Exception: pass
        m.use_backface_culling = False
        MATS[name] = m
    mk('kestrel')                                           # the paint, the metal, the cabin — by vertex
    mk('glass', alpha=0.32, rough=0.05, base=lin(60, 74, 86))
    mk('glass_cracked', alpha=0.55, rough=0.4, base=lin(150, 160, 168))
    mk('lens', rough=0.1)                                   # lit by the game (Lamps.ts' way)
    mk('propdisc', alpha=0.22, rough=0.6, base=lin(40, 40, 42))

# ------------------------------------------------------------------------------------------------------ the fuselage
# STATIONS: (s, half width, belly z, top z) — the cowling, the cabin (its windows' band 1.48 … 2.00), the tail cone
# (2026-12-06 — the user: "plane in fpp needs an inside body like other vehicles have": the cabin was 1.10 m floor to
#  roof, the pilot's eye level with the side windows' TOP — every look to the side was down through the glass at the
#  grass, the door card out of view below. The Cessna 180's cabin is 1.22 m: the roof and the wing on it 10 cm higher,
#  the windows' top with it — the eye two thirds of the way up the side window, as in the real one; the tail as it was)
STATIONS = [
    (0.30, 0.36, 1.08, 1.66), (0.45, 0.46, 1.00, 1.75), (0.80, 0.50, 0.97, 1.79), (1.20, 0.52, 0.96, 1.80),
    (1.45, 0.53, 0.95, 1.81), (1.55, 0.54, 0.93, 1.83), (1.82, 0.55, 0.91, 2.04), (2.05, 0.55, 0.90, 2.22),
    (2.40, 0.55, 0.90, 2.22), (2.74, 0.55, 0.91, 2.22), (2.95, 0.55, 0.92, 2.22), (3.25, 0.54, 0.94, 2.21),
    (3.52, 0.52, 0.97, 2.19), (3.78, 0.49, 1.01, 2.14), (4.40, 0.38, 1.10, 1.99), (5.20, 0.28, 1.19, 1.84),
    (6.00, 0.20, 1.26, 1.71), (6.70, 0.14, 1.32, 1.64), (7.30, 0.085, 1.38, 1.58), (7.60, 0.05, 1.42, 1.55),
]
CABIN = (1.55, 3.78)
LINER_END = 4.40         # (the baggage bulkhead — the liner runs to it)
WIN0, WIN1 = 1.64, 2.10   # (the sill: 2026-12-02 raised from 1.48 — from the seat the grass showed beside the panel; the top 2.00 → 2.10 with the roof, 2026-12-06)

def section(s, hw, zb, zt):
    """The right half of a cross-section, belly middle → top middle: 8 points (x, z)."""
    h = zt - zb
    # (the cabin's window line level all along it — 2026-12-02: where the roof is lower, at the doors' front, it fell to
    #  1.39 m and the window sloped down there: from the seat the grass showed beside the panel)
    if CABIN[0] <= s <= CABIN[1]: w0, w1 = min(WIN0, zt - 0.25), min(WIN1, zt - 0.05)
    else: w0, w1 = zb + 0.45 * h, zb + 0.78 * h
    return [(0.0, zb), (hw * 0.74, zb), (hw, zb + min(0.18, 0.25 * h)), (hw, w0), (hw, w1), (hw * 0.93, zt - min(0.07, 0.12 * h)), (hw * 0.6, zt), (0.0, zt)]

def ring_pts(st):
    s, hw, zb, zt = st
    r = section(s, hw, zb, zt)
    return [P(x, s, z) for (x, z) in r] + [P(-x, s, z) for (x, z) in reversed(r[1:-1])]   # 8 right + 6 left = 14

# the faces of the ring band k (k: 0 … 13, between ring point k and k+1, round) between stations i and i+1 — what is
# taken out of the skin for a window or a door (side: +1 right / −1 left; bands on the right are 2, 3, 4; left 11, 10, 9 —
# their mirrors: the right's points 0–7 bottom to top, the left's 8–13 top to bottom; 2026-12-02: the left was one band
# high, its stripe up at the window and its doors over the wrong faces)
def band(side, which):            # which: 'low' (2–3), 'win' (3–4), 'high' (4–5), and the roof's 5–6, 6–7
    right = {'low': 2, 'win': 3, 'high': 4, 'top1': 5, 'top2': 6}
    left = {'low': 11, 'win': 10, 'high': 9, 'top1': 8, 'top2': 7}
    return right[which] if side > 0 else left[which]

def fuselage(skip, liner=False):
    """The skin: the stations' rings joined, the faces in `skip` ({(i, k)}) left out (windows, doors); `liner`: the cabin's
    inner lining (the cabin's stations only, 3 cm in, facing in)."""
    bm = new_bm()
    rings = []
    # (the liner: the cabin and the baggage space behind the back seat, to its bulkhead — 2026-12-06: it stopped at the
    #  cabin's end and from the seat, looking back, the tail showed through the skin)
    sts = [st for st in STATIONS if (not liner or CABIN[0] - 0.01 <= st[0] <= LINER_END + 0.01)]
    for st in sts:
        pts = ring_pts(st)
        if liner:
            c = Vector((0, pts[0].y, (st[2] + st[3]) / 2))
            pts = [c + (p - c) * Vector((0.94, 1, 0.95)) for p in pts]
        rings.append([bm.verts.new(p) for p in pts])
    n = len(rings[0])
    idx = [STATIONS.index(st) for st in sts]
    for a in range(len(rings) - 1):
        for k in range(n):
            if (idx[a], k) in skip: continue
            vs = (rings[a][k], rings[a][(k + 1) % n], rings[a + 1][(k + 1) % n], rings[a + 1][k])
            f = bm.faces.new(vs)
            # (the paint: white; a STRIPE down the side, the belly a shade grey; the liner the cabin's)
            if liner:
                # (as a car's: the floor carpeted, the walls a dark trim to the window line, the headliner light)
                col = FLOOR if k in (0, 13) else SIDE if k in (1, 2, 3, 12, 11, 10) else LINER
                shell(bm, [f])
            else:
                zc = sum(v.co.z for v in vs) / 4
                st = STATIONS[idx[a]]
                h = st[3] - st[2]
                rel = (zc - st[2]) / max(h, 1e-3)
                col = STRIPE if (k in (2, 11) and 0.12 < rel < 0.62) else (GREY if k in (0, 13) else WHITE)
            paint(bm, [f], col)
    if not liner:
        # the cowling's front (round the spinner: the two air inlets) and the tail's end, closed
        f = bm.faces.new(list(reversed(rings[0]))); paint(bm, [f], WHITE)
        f = bm.faces.new(rings[-1]); paint(bm, [f], WHITE)
        for sx in (-1, 1): box(bm, P(sx * 0.24, 0.29, 1.25), (0.11, 0.012, 0.07), BLACK)
    else:
        # THE BAGGAGE BULKHEAD: the last ring closed — the cabin's back wall (a hat shelf's edge across it)
        f = bm.faces.new(rings[-1]); paint(bm, [f], SIDE); shell(bm, [f], 2)
        st = sts[-1]
        zs = st[2] + 0.62 * (st[3] - st[2])
        box(bm, P(0, st[0] - 0.12, zs), (st[1] * 0.80, 0.11, 0.012), SIDE)
    return bm

def st_index(s): return min(range(len(STATIONS)), key=lambda i: abs(STATIONS[i][0] - s))

def skin_cuts():
    """Which faces the skin leaves out: the windscreen, the doors, the rear windows (each side)."""
    cut = {}
    i_ws0, i_ws1 = st_index(1.55), st_index(2.05)
    i_d0, i_d1 = st_index(1.82), st_index(2.74)
    i_r0, i_r1 = st_index(2.95), st_index(3.52)
    # (the windscreen: the top bands 5–8, both sides alike — 2026-12-02: it had the right's side band 4 and not its
    #  mirror 9, a quarter-window one side only; neither now: below the A-pillars the side is solid, the glare-shield
    #  meets a wall)
    cut['windscreen'] = {(i, k) for i in range(i_ws0, i_ws1) for k in (5, 6, 7, 8)}
    for side, nm in ((1, 'R'), (-1, 'L')):
        cut[f'door_{nm}'] = {(i, band(side, b)) for i in range(i_d0, i_d1) for b in ('low', 'win', 'high')}
        cut[f'rear_{nm}'] = {(i, band(side, b)) for i in range(i_r0, i_r1) for b in (('low', 'win', 'high') if nm == 'L' else ('win',))}
    return cut

def ring_point(s_idx, k):
    return ring_pts(STATIONS[s_idx])[k % 14]

def panel_from(faces_spec, col_by_band, glass_band=None, extra_inset=0.0, liner=False, trim=None):
    """A door / window panel: the skin's faces (i, k) as their own mesh; `glass_band` (k) goes to a glass mesh; its inner
    lining (liner) into `trim` when given (a cabin part of its own — lit as the inside is), else into the panel."""
    bm, gm = new_bm(), new_bm()
    for (i, k) in sorted(faces_spec):
        a, b = ring_point(i, k), ring_point(i, k + 1)
        c, d = ring_point(i + 1, k + 1), ring_point(i + 1, k)
        target = gm if (glass_band is not None and k == glass_band) else bm
        f = target.faces.new([target.verts.new(v) for v in (a, b, c, d)])
        paint(target, [f], col_by_band(k))
        if target is bm and liner:
            # (its inner trim, 3 cm in, facing the cabin: from inside a door is the cabin's lining, not its outside paint)
            inn = [Vector((v.x - math.copysign(0.03, v.x), v.y, v.z)) for v in (a, b, c, d)]
            tb = trim if trim is not None else bm
            f2 = tb.faces.new([tb.verts.new(v) for v in reversed(inn)]); paint(tb, [f2], SIDE if k in (2, 11, 3, 10) else LINER); shell(tb, [f2])
    return bm, gm

# ----------------------------------------------------------------------------------------------------------- wings
# NACA 2412-like: (x/c, z/c) upper LE → TE, lower TE → LE
AF_UP = [(0, 0), (0.0125, 0.0215), (0.05, 0.045), (0.1, 0.062), (0.2, 0.078), (0.3, 0.082), (0.5, 0.074), (0.745, 0.046), (0.9, 0.024), (1.0, 0.002)]
AF_LO = [(1.0, -0.002), (0.9, -0.006), (0.745, -0.012), (0.5, -0.02), (0.3, -0.027), (0.2, -0.028), (0.1, -0.026), (0.05, -0.021), (0.0125, -0.012)]
def interp(pts, x):
    for (a, za), (b, zb) in zip(pts, pts[1:]):
        if (a - x) * (b - x) <= 0 and a != b: return za + (zb - za) * (x - a) / (b - a)
    return pts[-1][1]
def airfoil(x0, x1, n=None):
    """The section from x0 to x1 (fractions of the chord): a closed loop (x/c, z/c)."""
    up = [p for p in AF_UP if x0 < p[0] < x1]
    lo = [p for p in AF_LO if x0 < p[0] < x1]
    loop = [(x0, interp(AF_UP, x0))] + up + [(x1, interp(AF_UP, x1)), (x1, interp(sorted(AF_LO), x1))] + lo + [(x0, interp(sorted(AF_LO), x0))]
    if x0 == 0: loop = loop[1:]     # (the leading edge a point)
    return loop

def wing_z(x): return WING_Z + 0.028 * CHORD + abs(x) * math.tan(DIHEDRAL)     # the chord line's height at span x

def wing_piece(bm, xa, xb, c0, c1, col, cap_a=False, cap_b=False, tipround=False):
    """A wing's piece from span xa to xb (x signed), the chord from c0 to c1 (fractions)."""
    loop = airfoil(c0, c1)
    def ring(x):
        z0 = wing_z(x)
        return [bm.verts.new(P(x, LE + cx * CHORD, z0 + cz * CHORD)) for (cx, cz) in loop]
    A, B = ring(xa), ring(xb)
    n = len(loop); fs = []
    for i in range(n):
        j = (i + 1) % n
        fs.append(bm.faces.new((A[i], A[j], B[j], B[i])))
    if cap_a: fs.append(bm.faces.new(list(reversed(A))))
    if cap_b: fs.append(bm.faces.new(B))
    paint(bm, fs, col)

def wings():
    for side, nm in ((-1, 'L'), (1, 'R')):
        sx = lambda x: side * x
        # INNER PANEL: the root's full chord, the main box over the flap, full chord again to the strut
        bm = new_bm()
        wing_piece(bm, sx(0.0), sx(FLAP[0]), 0, 1, WHITE)       # (from the middle: the two roots meet over the cabin roof)
        wing_piece(bm, sx(FLAP[0]), sx(FLAP[1]), 0, CS, WHITE)
        wing_piece(bm, sx(FLAP[1]), sx(STRUT_X), 0, 1, WHITE)
        for f in bm.faces: pass
        # (the fuel cap on top near the root)
        tube(bm, P(sx(0.9), LE + 0.45, wing_z(0.9) + 0.083 * CHORD), P(sx(0.9), LE + 0.45, wing_z(0.9) + 0.083 * CHORD + 0.02), 0.04, ALU, 8)
        obj(f'wing_{nm}_in', bm, P(sx(STRUT_X), LE + 0.4 * CHORD, wing_z(STRUT_X)), {'kind': 'wing', 'panel': 'inner'})
        # OUTER PANEL: the main box over the aileron, its rounded TIP (its nav lamp's lens on its end)
        bm = new_bm()
        wing_piece(bm, sx(STRUT_X), sx(AILERON[0]), 0, 1, WHITE)
        wing_piece(bm, sx(AILERON[0]), sx(AILERON[1]), 0, CS, WHITE)
        wing_piece(bm, sx(AILERON[1]), sx(SPAN / 2 - 0.12), 0, 1, WHITE)
        # the tip: the section shrunk toward its middle over 12 cm (a rounded end), coloured with the stripe
        loop = airfoil(0, 1); ra = []; rb = []
        x1, x2 = SPAN / 2 - 0.12, SPAN / 2
        for (cx, cz) in loop:
            ra.append(bm.verts.new(P(sx(x1), LE + cx * CHORD, wing_z(x1) + cz * CHORD)))
            rb.append(bm.verts.new(P(sx(x2), LE + (0.08 + cx * 0.84) * CHORD, wing_z(x2) + cz * CHORD * 0.6)))
        n = len(loop); fs = [bm.faces.new((ra[i], ra[(i + 1) % n], rb[(i + 1) % n], rb[i])) for i in range(n)]
        fs.append(bm.faces.new(rb)); paint(bm, fs, STRIPE)
        # the landing lamp's well in the left wing's leading edge (its lens: lamp_landing)
        obj(f'wing_{nm}_out', bm, P(sx(STRUT_X), LE + 0.4 * CHORD, wing_z(STRUT_X)), {'kind': 'wing', 'panel': 'outer'})
        # THE OUTER PANEL TORN (a damage piece): 60 cm of it left past the strut, its end ragged
        bm = new_bm()
        wing_piece(bm, sx(STRUT_X), sx(STRUT_X + 0.25), 0, 1, WHITE)
        loop = airfoil(0, 1); ra = [];
        for i, (cx, cz) in enumerate(loop):
            jag = 0.25 + 0.35 * ((i * 37) % 11) / 10
            ra.append((cx, cz, jag))
        A = [bm.verts.new(P(sx(STRUT_X + 0.25), LE + cx * CHORD, wing_z(STRUT_X + 0.25) + cz * CHORD)) for (cx, cz, _) in ra]
        B = [bm.verts.new(P(sx(STRUT_X + 0.25 + j), LE + cx * CHORD, wing_z(STRUT_X + 0.25 + j) + cz * CHORD)) for (cx, cz, j) in ra]
        n = len(ra); fs = [bm.faces.new((A[i], A[(i + 1) % n], B[(i + 1) % n], B[i])) for i in range(n)]
        fs.append(bm.faces.new(B)); paint(bm, fs[:-1], WHITE); paint(bm, [fs[-1]], DARK)
        obj(f'wing_{nm}_out_torn', bm, P(sx(STRUT_X), LE + 0.4 * CHORD, wing_z(STRUT_X)), {'kind': 'variant', 'of': f'wing_{nm}_out'})
        # FLAP and AILERON: about their hinges (the main box's back edge, at its thickness's middle), along the span
        for part, (a, b), lim in (('flap', FLAP, [0, 40]), ('aileron', AILERON, [-20, 15])):
            bm = new_bm()
            wing_piece(bm, sx(a + 0.01), sx(b - 0.01), CS + 0.005, 1, WHITE if part == 'flap' else WHITE, cap_a=True, cap_b=True)
            xm = (a + b) / 2
            hz = wing_z(xm) + (interp(AF_UP, CS) + interp(sorted(AF_LO), CS)) / 2 * CHORD
            # (the hinge along the span — its axis the line from root to tip, dihedral and all; + = trailing edge DOWN)
            hinge = (P(sx(b), 0, wing_z(b)) - P(sx(a), 0, wing_z(a))).normalized() * side
            obj(f'{part}_{nm}', bm, P(sx(xm), LE + CS * CHORD, hz), {'kind': 'hinge', 'axis': gl(hinge), 'limits': lim, 'note': 'deg; + = trailing edge down' + (' (ailerons: L and R opposite)' if part == 'aileron' else '')})
        # THE STRUT: from the fuselage's lower side to the wing's underside at STRUT_X — streamlined
        bm = new_bm()
        tube(bm, P(sx(0.50), 2.55, 1.06), P(sx(STRUT_X), 2.55, wing_z(STRUT_X) - 0.03 * CHORD), 0.045, ALU, 8, flat=0.4)
        obj(f'strut_{nm}', bm, P(sx(0.5), 2.55, 1.06), {'kind': 'strut'})

# ------------------------------------------------------------------------------------------------------------ tail
def tail():
    # THE STABILISER (trimmable: it turns about its front spar) and the ELEVATORS
    zt = 1.50
    def slab(bm, xa, xb, s0, s1, t, col, caps=(False, False)):
        th = t / 2
        loop = [(0, 0), (0.15, th * 0.9), (0.5, th), (1.0, 0.0006), (0.5, -th), (0.15, -th * 0.9)]
        A = [bm.verts.new(P(xa, s0 + cx * (s1 - s0), zt + cz)) for (cx, cz) in loop]
        B = [bm.verts.new(P(xb, s0 + cx * (s1 - s0), zt + cz)) for (cx, cz) in loop]
        n = len(loop); fs = [bm.faces.new((A[i], A[(i + 1) % n], B[(i + 1) % n], B[i])) for i in range(n)]
        if caps[0]: fs.append(bm.faces.new(list(reversed(A))))
        if caps[1]: fs.append(bm.faces.new(B))
        paint(bm, fs, col)
    bm = new_bm()
    for side in (-1, 1):
        slab(bm, side * 0.05, side * 1.60, 6.55, 7.22, 0.07, WHITE, caps=(False, False))
        slab(bm, side * 1.60, side * 1.72, 6.62, 7.18, 0.06, STRIPE, caps=(False, True))
    obj('stab', bm, P(0, 6.62, zt), {'kind': 'hinge', 'axis': gl(Vector((-1, 0, 0))), 'limits': [-3, 3], 'note': 'deg; the TRIM: + = leading edge down (nose up)'})
    for side, nm in ((-1, 'L'), (1, 'R')):
        bm = new_bm()
        slab(bm, side * 0.10, side * 1.58, 7.22, 7.62, 0.045, WHITE, caps=(True, True))
        obj(f'elevator_{nm}', bm, P(side * 0.84, 7.22, zt), {'kind': 'hinge', 'axis': gl(Vector((-1, 0, 0))), 'limits': [-20, 25], 'note': 'deg; + = trailing edge UP (nose up)'})
    # THE FIN (swept, its beacon on top) and the RUDDER
    bm = new_bm()
    th = 0.035
    def finq(s0, z0, s1, z1, s2, z2, s3, z3, col):
        for side in (-1, 1):
            quad(bm, P(side * th, s0, z0), P(side * th, s1, z1), P(side * th, s2, z2), P(side * th, s3, z3), col)
    # (its outline: the root along the cone's top, a swept leading edge, the hinge line straight up)
    fin = [(6.05, 1.62), (7.24, 1.56), (7.24, 2.72), (6.95, 2.74)]
    vs = []
    for side in (-1, 1):
        vs.append([bm.verts.new(P(side * th * (0.3 if i in (1, 2) else 1.0), s, z)) for i, (s, z) in enumerate(fin)])
    for i in range(4):
        j = (i + 1) % 4
        f = bm.faces.new((vs[0][i], vs[0][j], vs[1][j], vs[1][i])); paint(bm, [f], WHITE)
    for side in range(2):
        f = bm.faces.new(vs[side] if side else list(reversed(vs[side]))); paint(bm, [f], WHITE)
    # (the stripe across the fin)
    for side in (-1, 1):
        quad(bm, P(side * (th + 0.002), 6.55, 2.05), P(side * (th + 0.002), 7.23, 2.05), P(side * (th + 0.002), 7.23, 2.2), P(side * (th + 0.002), 6.70, 2.2), STRIPE)
    obj('fin', bm, P(0, 7.0, 2.0), {'kind': 'fin'})
    bm = new_bm()
    rud = [(7.25, 1.34), (7.78, 1.40), (7.82, 2.30), (7.62, 2.80), (7.25, 2.78)]
    vs = [[bm.verts.new(P(side * th * 0.8 * (0.25 if s > 7.6 else 1.0), s, z)) for (s, z) in rud] for side in (-1, 1)]
    for i in range(5):
        j = (i + 1) % 5
        f = bm.faces.new((vs[0][i], vs[0][j], vs[1][j], vs[1][i])); paint(bm, [f], WHITE)
    f = bm.faces.new(list(reversed(vs[0]))); paint(bm, [f], WHITE)
    f = bm.faces.new(vs[1]); paint(bm, [f], WHITE)
    for side in (-1, 1): quad(bm, P(side * 0.03, 7.26, 2.05), P(side * 0.03, 7.81, 2.05), P(side * 0.03, 7.81, 2.2), P(side * 0.03, 7.26, 2.2), STRIPE)
    obj('rudder', bm, P(0, 7.25, 2.0), {'kind': 'hinge', 'axis': gl(Vector((0, 0, -1))), 'limits': [-24, 24], 'note': 'deg; + = trailing edge to the LEFT (nose left)'})

# ----------------------------------------------------------------------------------------------- engine, propeller
def engine_and_prop():
    # THE SPINNER (white with a red nose) and THE PROPELLER (two blades, twisted, yellow tips)
    bm = new_bm()
    prof = [(0.0, 0.0), (0.07, -0.05), (0.13, -0.12), (0.17, -0.22), (0.185, -0.30), (0.185, -0.33)]
    rings = revolve(bm, P(0, 0.0, NOSE_Z), Vector((0, -1, 0)), [(r, -a) for (r, a) in prof], STRIPE, seg(16, 10))
    obj('spinner', bm, P(0, 0.25, NOSE_Z), {'kind': 'spin', 'axis': gl(Vector((0, 1, 0)))})
    def blades(bm, bend=0.0):
        n = seg(7, 4)
        for side in (-1, 1):
            prev = None
            for i in range(n + 1):
                t = i / n
                r = 0.16 + t * (PROP_R - 0.16)
                chord = 0.17 - 0.07 * t; th = 0.03 - 0.016 * t
                tw = math.radians(34 - 22 * t)
                back = bend * max(0.0, t - 0.35) ** 1.4      # (bent: the blade's outer half swept back)
                c = Vector((0, 0.0, 0))
                ax = Vector((side * r, 0, 0))
                # the blade's section: chord in the y–z plane, twisted
                ch = Vector((0, math.cos(tw), math.sin(tw)))
                thv = Vector((0, -math.sin(tw), math.cos(tw)))
                base = P(0, 0.25 + back, NOSE_Z) + Vector((side * r * math.cos(bend * 0.3 * t), 0, 0))
                base.z += 0
                pts = [base + ch * (chord / 2) * k1 + thv * (th / 2) * k2 for (k1, k2) in ((1, 0), (0, 1), (-1, 0), (0, -1))]
                vs = [bm.verts.new(p) for p in pts]
                if prev:
                    fs = [bm.faces.new((prev[j], prev[(j + 1) % 4], vs[(j + 1) % 4], vs[j])) for j in range(4)]
                    paint(bm, fs, TIP if t > 0.88 else PROPC)
                prev = vs
            f = bm.faces.new(prev); paint(bm, [f], TIP)
    bm = new_bm(); blades(bm)
    obj('prop', bm, P(0, 0.25, NOSE_Z), {'kind': 'spin', 'axis': gl(Vector((0, 1, 0))), 'note': 'spins with the engine (clockwise seen from the cabin)'})
    bm = new_bm(); blades(bm, bend=0.35)
    obj('prop_bent', bm, P(0, 0.25, NOSE_Z), {'kind': 'variant', 'of': 'prop'})
    bm = new_bm(); disc(bm, P(0, 0.23, NOSE_Z), Vector((0, 1, 0)), PROP_R, PROPC, seg(32, 20))
    obj('prop_disc', bm, P(0, 0.23, NOSE_Z), {'kind': 'variant', 'of': 'prop', 'note': 'the blur: drawn instead of the blades past ~600 rpm'}, mat='propdisc')
    # the EXHAUST stack (bottom right), the COWL FLAPS, the oil cooler's inlet
    bm = new_bm()
    tube(bm, P(0.26, 1.25, 1.00), P(0.30, 1.42, 0.86), 0.035, STEEL, 8)
    for sx in (-1, 1): quad(bm, P(sx * 0.42, 1.38, 0.955), P(sx * 0.10, 1.38, 0.955), P(sx * 0.10, 1.50, 0.92), P(sx * 0.42, 1.50, 0.92), WHITE)
    obj('exhaust', bm, P(0.28, 1.3, 0.95), {'kind': 'detail'})

# ----------------------------------------------------------------------------------------------------- landing gear
def gear():
    for side, nm in ((-1, 'L'), (1, 'R')):
        for bent in (False, True):
            bm = new_bm()
            top = P(side * 0.30, MAIN_S, 0.95)
            axle = P(side * (MAIN_X - 0.10), MAIN_S, MAIN_Z + 0.02)
            if bent: axle = P(side * (MAIN_X + 0.10), MAIN_S + 0.12, MAIN_Z + 0.22)
            mid = top.lerp(axle, 0.5) + (Vector((side * 0.05, 0.08, -0.05)) if bent else Vector())
            for a, b in ((top, mid), (mid, axle)): tube(bm, a, b, 0.05, GREY, 6, flat=0.35)
            box(bm, top.lerp(axle, 0.55) + Vector((side * 0.06, 0, 0.02)), (0.07, 0.10, 0.008), DARK)        # the STEP
            tube(bm, axle, axle + Vector((side * 0.10, 0, 0)), 0.03, STEEL, 8)                                 # the axle stub
            box(bm, axle + Vector((side * 0.06, 0.12, 0.0)), (0.02, 0.05, 0.06), STEEL)                        # the brake
            obj(f'gear_{nm}' + ('_bent' if bent else ''), bm, P(side * 0.30, MAIN_S, 0.95), {'kind': 'variant', 'of': f'gear_{nm}'} if bent else {'kind': 'gear', 'note': 'the spring-steel leg: flexes'})
        # THE WHEEL: a 29 in tundra tyre (a fat round section), its hub; spins about the axle
        bm = new_bm()
        c = P(side * MAIN_X, MAIN_S, MAIN_Z)
        prof = []
        n = seg(10, 7)
        for i in range(n + 1):
            a = math.pi * i / n
            prof.append((0.245 + 0.125 * math.sin(a), -TYRE_W / 2 * math.cos(a)))
        revolve(bm, c, Vector((1, 0, 0)), prof, RUBBER, seg(24, 14))
        tube(bm, c - Vector((0.10, 0, 0)), c + Vector((0.10, 0, 0)), 0.125, ALU, seg(14, 8))
        obj(f'wheel_{nm}', bm, c, {'kind': 'spin', 'axis': gl(Vector((1, 0, 0))), 'radius': TYRE_R})
    # THE TAILWHEEL: its leaf spring, the fork (steers with the rudder ±30°, castors past), the wheel
    bm = new_bm()
    tube(bm, P(0, 6.92, 1.34), P(0, 7.20, 1.14), 0.035, GREY, 6, flat=0.4)
    obj('tailspring', bm, P(0, 6.92, 1.34), {'kind': 'gear', 'note': 'the tailwheel\'s leaf spring'})
    bm = new_bm()
    tube(bm, P(0, 7.20, 1.16), P(0, 7.22, 1.04), 0.02, STEEL, 6)
    for sx in (-1, 1): box(bm, P(sx * 0.05, 7.23, 1.04), (0.008, 0.03, 0.05), STEEL)
    obj('tailfork', bm, P(0, 7.20, 1.16), {'kind': 'hinge', 'axis': gl(Vector((0, 0, 1))), 'limits': [-30, 30], 'note': 'deg; + = the wheel turned LEFT — with the rudder; castors free past'})
    bm = new_bm()
    c = P(0, TAIL_S, TAIL_Z)
    prof = [(0.06 + 0.065 * math.sin(math.pi * i / 6), -0.04 * math.cos(math.pi * i / 6)) for i in range(7)]
    revolve(bm, c, Vector((1, 0, 0)), prof, RUBBER, seg(16, 10))
    obj('tailwheel', bm, c, {'kind': 'spin', 'axis': gl(Vector((1, 0, 0))), 'radius': TAIL_R})

# THE WINDOW'S FRAME round its glass, inside (2026-12-06 — scripts/harness/cabinholes.mjs: the door card stands 3 cm in
# from the skin, and over the sill, looking down, the eye saw into that slot and out through the skin's back — the frame
# was a 1.8 cm tube 3.5 cm in: now 2.2 cm, from the skin to past the card's edge, round every side window)
def window_frame(bm, side, i0, i1, r=0.022):
    win = band(side, 'win')
    lo_k, hi_k = (win, win + 1) if side > 0 else (win + 1, win)
    ins = lambda p, d=0.024: Vector((p.x - math.copysign(d, p.x), p.y, p.z))
    for k in (lo_k, hi_k):
        for i in range(i0, i1): tube(bm, ins(ring_point(i, k)), ins(ring_point(i + 1, k)), r, TRIM, 6)
    for i in (i0, i1): tube(bm, ins(ring_point(i, lo_k)), ins(ring_point(i, hi_k)), r, TRIM, 6)

# ------------------------------------------------------------------------------------------------------ the doors
def doors_and_glass(cut):
    i_ws0, i_ws1 = st_index(1.55), st_index(2.05)
    # THE WINDSCREEN (and its cracked twin): the skin's faces it replaced
    for nm, mat in (('glass_windscreen', 'glass'), ('glass_windscreen_cracked', 'glass_cracked')):
        bm, _ = panel_from(cut['windscreen'], lambda k: WHITE)
        obj(nm, bm, P(0, 1.8, 1.95), {'kind': 'glass'} if mat == 'glass' else {'kind': 'variant', 'of': 'glass_windscreen'}, mat=mat)
    # THE DOORS: the front two (hinged at their front edges), the cargo door behind the pilot's; each its window
    for side, nm in ((-1, 'L'), (1, 'R')):
        win = band(side, 'win')
        tm = new_bm()
        bm, gm = panel_from(cut[f'door_{nm}'], lambda k: STRIPE if k in (2, 11) else WHITE, glass_band=win, liner=True, trim=tm)
        # (the handle, the inner trim's colour: a liner panel 3 cm in)
        hinge_at = ring_point(st_index(1.82), band(side, 'win'))
        box(bm, P(side * 0.565, 2.55, 1.42), (0.012, 0.06, 0.015), STEEL)
        # INSIDE (2026-12-02): the window's frame round its glass, an armrest and the inner handle — what the pilot sees
        # at his elbow, as a car's door
        i_d0, i_d1 = st_index(1.82), st_index(2.74)
        window_frame(tm, side, i_d0, i_d1)
        box(tm, P(side * 0.47, 2.36, 1.56), (0.035, 0.22, 0.03), SEATC)            # the armrest
        box(tm, P(side * 0.49, 2.30, 1.25), (0.018, 0.20, 0.07), FLOOR)           # the map pocket
        box(tm, P(side * 0.476, 2.30, 1.33), (0.006, 0.20, 0.008), TRIM)          # (its lip)
        box(tm, P(side * 0.505, 2.12, 1.62), (0.012, 0.05, 0.012), STEEL)          # the inner handle
        # the glass inside the same door: joined as a second material
        ob = obj(f'door_{nm}', bm, Vector((hinge_at.x, hinge_at.y, 1.45)), {'kind': 'hinge', 'axis': gl(Vector((0, 0, side))), 'limits': [0, 85], 'note': 'deg; + = opens outward (hinged at its front edge)'})
        gob = obj(f'glass_door_{nm}', gm, Vector((hinge_at.x, hinge_at.y, 1.45)), {'kind': 'glass', 'follows': f'door_{nm}'}, mat='glass')
        gob.parent = ob; gob.location = (0, 0, 0)
        tob = obj(f'trim_door_{nm}', tm, Vector((hinge_at.x, hinge_at.y, 1.45)), {'kind': 'cabin', 'follows': f'door_{nm}'})
        tob.parent = ob; tob.location = (0, 0, 0)
        # REAR: left — the cargo door (its window in it); right — a fixed window
        if nm == 'L':
            tm2 = new_bm()
            bm, gm = panel_from(cut['rear_L'], lambda k: STRIPE if k == 11 else WHITE, glass_band=win, liner=True, trim=tm2)
            window_frame(tm2, side, st_index(2.95), st_index(3.52))
            h2 = ring_point(st_index(2.95), win)
            ob = obj('door_cargo', bm, Vector((h2.x, h2.y, 1.45)), {'kind': 'hinge', 'axis': gl(Vector((0, 0, -1))), 'limits': [0, 95], 'note': 'deg; + = opens outward (front hinge) — the way to the back left seat'})
            gob = obj('glass_cargo', gm, Vector((h2.x, h2.y, 1.45)), {'kind': 'glass', 'follows': 'door_cargo'}, mat='glass'); gob.parent = ob; gob.location = (0, 0, 0)
            tob = obj('trim_door_cargo', tm2, Vector((h2.x, h2.y, 1.45)), {'kind': 'cabin', 'follows': 'door_cargo'}); tob.parent = ob; tob.location = (0, 0, 0)
        else:
            _, gm = panel_from(cut['rear_R'], lambda k: WHITE, glass_band=win)
            obj('glass_rear_R', gm, P(0.55, 3.2, 1.75), {'kind': 'glass'}, mat='glass')
            fm = new_bm(); window_frame(fm, side, st_index(2.95), st_index(3.52))
            obj('trim_rear_R', fm, P(0.53, 3.2, 1.85), {'kind': 'cabin'})

# ------------------------------------------------------------------------------------------------------ the cabin
def cabin():
    # THE FLOOR, THE PANEL (its six-pack on the pilot's side, the engine gauges right), the glare-shield and compass
    bm = new_bm()
    quad(bm, P(-0.5, 1.62, 1.02), P(0.5, 1.62, 1.02), P(0.5, 3.75, 1.06), P(-0.5, 3.75, 1.06), CARPET)
    box(bm, P(0, 1.66, 1.62), (0.52, 0.05, 0.19), PANEL)                     # the panel's face (aft face at s 1.71)
    box(bm, P(0, 1.63, 1.83), (0.53, 0.09, 0.025), BLACK)                    # the glare-shield
    box(bm, P(0, 1.62, 1.88), (0.05, 0.04, 0.035), DARK)                     # the compass's case
    box(bm, P(0, 1.70, 1.36), (0.12, 0.06, 0.12), DARK)                      # the radio stack / the knobs' plate
    # (under it, the KICK PANELS to the floor — the legs' well closed off: no engine bay, no daylight under the panel)
    quad(bm, P(-0.52, 1.66, 1.02), P(0.52, 1.66, 1.02), P(0.52, 1.66, 1.44), P(-0.52, 1.66, 1.44), TRIM)
    quad(bm, P(-0.52, 1.66, 1.44), P(0.52, 1.66, 1.44), P(0.52, 1.66, 1.02), P(-0.52, 1.66, 1.02), TRIM)
    obj('panel', bm, P(0, 1.66, 1.62), {'kind': 'cabin'})
    # THE FRAME SEEN FROM THE SEAT (2026-12-02, the user: "inside must be like the cars' — we are inside the plane"): the
    # windscreen's centre post, its two A-pillars up to the roof, the header bar over it — each along the skin's own
    # edges (the ring points), 2–3 cm in from it
    bm = new_bm()
    i0, i18, i1 = st_index(1.55), st_index(1.82), st_index(2.05)
    def inward(p, d=0.025):
        return Vector((p.x - math.copysign(d, p.x) if abs(p.x) > 0.02 else p.x, p.y, p.z - d * 0.6))
    def bar(pts, r=0.016, d=0.025):
        for a, b in zip(pts, pts[1:]): tube(bm, inward(a, d), inward(b, d), r, TRIM, 6)
    bar([ring_point(i, 7) for i in range(i0, i1 + 1)], 0.014, 0.04)                               # the centre post (clear of the glass: it flickered in it)
    for k5 in (5, 9):                                                                             # the A-pillars
        bar([ring_point(i, k5) for i in range(i0, i1 + 1)], 0.02)
    bar([ring_point(i1, k) for k in (5, 6, 7, 8, 9)], 0.022, 0.04)                                # the header (2026-12-06: clear of the liner, now drawn)
    obj('frame', bm, P(0, 1.8, 1.95), {'kind': 'cabin'})
    # THE DIALS (faces + bezels) and THEIR NEEDLES (each about its own centre — the panel's normal)
    face = 1.711
    dials = {
        'asi': (-0.38, 1.72), 'att': (-0.27, 1.72), 'alt': (-0.16, 1.72),
        'tc': (-0.38, 1.60), 'hdg': (-0.27, 1.60), 'vsi': (-0.16, 1.60),
        'rpm': (0.08, 1.70), 'map': (0.18, 1.70), 'fuelL': (0.08, 1.60), 'fuelR': (0.18, 1.60), 'oil': (0.28, 1.65),
    }
    bm = new_bm()
    for nm, (x, z) in dials.items():
        r = 0.048 if nm in ('asi', 'att', 'alt', 'tc', 'hdg', 'vsi') else 0.036
        disc(bm, P(x, face + 0.006, z), Vector((0, -1, 0)), r, DIAL, seg(16, 10))
        tube(bm, P(x, face - 0.004, z), P(x, face + 0.010, z), r + 0.008, BEZEL, seg(16, 10), r1=r + 0.006, caps=False)
        # (its scale: white ticks round the rim — every one a long one on the phone's file — read from the seat)
        n = seg(12, 6)
        for t in range(n):
            a = 2 * math.pi * t / n
            L = 0.0065 if t % 3 == 0 or LOW else 0.004
            box(bm, P(x + math.cos(a) * (r - L - 0.002), face + 0.0095, z + math.sin(a) * (r - L - 0.002)), (L, 0.0008, 0.0014), NEEDLE, rot=Matrix.Rotation(-a, 3, 'Y'))
    obj('dials', bm, P(0, face, 1.65), {'kind': 'cabin'})
    for nm, (x, z) in dials.items():
        bm = new_bm()
        L = 0.04 if nm in ('asi', 'alt', 'vsi', 'rpm', 'map') else 0.03
        if nm == 'att':
            # (the attitude's sky/ground ball: a half-blue half-brown disc that turns and tilts)
            # (two HALVES — sky over ground — side by side in one plane, not two whole discs one on the other)
            for t0, col in ((0.0, lin(60, 110, 170)), (math.pi, lin(120, 80, 40))):
                f = poly(bm, [P(x + 0.036 * math.cos(t0 + math.pi * i / 6), face + 0.010, z + 0.036 * math.sin(t0 + math.pi * i / 6)) for i in range(7)], col)
                if f.normal.y > 0: f.normal_flip()
        else:
            box(bm, P(x + L / 2 - 0.006, face + 0.0145, z), (L / 2, 0.0015, 0.0025), NEEDLE)
        obj(f'needle_{nm}', bm, P(x, face + 0.0145, z), {'kind': 'hinge', 'axis': gl(Vector((0, -1, 0))), 'limits': [-360, 360], 'note': 'deg about the dial\'s axis (toward the pilot): + = ANTI-clockwise as the pilot sees it — the gauges read clockwise: set −angle'})
    bm = new_bm(); box(bm, P(0.0, 1.62, 1.88), (0.02, 0.025, 0.02), lin(220, 220, 200))
    obj('card_compass', bm, P(0, 1.62, 1.88), {'kind': 'hinge', 'axis': gl(Vector((0, 0, 1))), 'limits': [-360, 360]})
    # THE YOKES ×2: a shaft out of the panel, a ram's-horn wheel — push-pull along y, turn about y
    for side, nm in ((-1, 'L'), (1, 'R')):
        bm = new_bm()
        x = side * 0.27
        # (the wheel at chest height — 2026-12-02: it sat by the knees, out of the pilot's view)
        tube(bm, P(x, 1.71, 1.68), P(x, 1.96, 1.68), 0.018, STEEL, 8)
        # (2026-12-02 — PLANE.md §8, "the yoke's horns are plain boxes": a RAM'S HORN now) the hub: a flat drum on the
        # shaft's end, its face toward the pilot, the maker's badge on it
        tube(bm, P(x, 1.955, 1.68), P(x, 1.99, 1.68), 0.034, BLACK, 14)
        disc(bm, P(x, 1.9905, 1.68), Vector((0, 1, 0)), 0.02, lin(150, 130, 60), 12)
        # each HORN out of the hub's side: a quarter-arc out and up, raked back toward the pilot 2 cm, a moulded
        # spoke (thin) then the rubber GRIP (thick, from half way to its rounded end — the hands' place: Plane.hands)
        for sx in (-1, 1):
            N = seg(9, 5)
            pts = []
            for i in range(N + 1):
                t = i / N; a = t * math.pi / 2
                pts.append(P(x + sx * (0.028 + 0.10 * math.sin(a)), 1.975 + 0.02 * t, 1.66 + 0.13 * (1 - math.cos(a))))
            for i in range(N):
                t = (i + 0.5) / N
                grip = t > 0.42
                r = 0.017 if grip else 0.012
                tube(bm, pts[i], pts[i + 1], r, DARK if grip else BLACK, seg(10, 6), caps=(i == N - 1))
            # (a ridge where the grip starts — the thumb's stop) and the rounded end
            k = int(0.42 * N)
            tube(bm, pts[k] - (pts[k + 1] - pts[k]) * 0.15, pts[k] + (pts[k + 1] - pts[k]) * 0.15, 0.021, BLACK, 10)
            tube(bm, pts[N], pts[N] + (pts[N] - pts[N - 1]).normalized() * 0.012, 0.016, DARK, 10, r1=0.008)
        obj(f'yoke_{nm}', bm, P(x, 1.71, 1.68), {'kind': 'yoke', 'axis_push': gl(Vector((0, 1, 0))), 'push_limits': [-0.08, 0.06], 'axis_turn': gl(Vector((0, 1, 0))), 'turn_limits': [-70, 70], 'note': 'push (m, + = forward: nose down) and turn (deg, + = right roll)'})
        # its RUDDER PEDALS (each foot's — slide fore / aft with the rudder; the toes tip for the brakes)
        for foot, fx in (('l', -0.09), ('r', 0.09)):
            bm = new_bm()
            box(bm, P(x + fx, 1.78, 1.14), (0.045, 0.012, 0.07), DARK, rot=Matrix.Rotation(math.radians(-25), 3, 'X'))
            tube(bm, P(x + fx, 1.76, 1.04), P(x + fx, 1.78, 1.10), 0.01, STEEL, 6)
            obj(f'pedal_{nm}{foot}', bm, P(x + fx, 1.76, 1.04), {'kind': 'slide', 'axis': gl(Vector((0, 1, 0))), 'limits': [-0.07, 0.07], 'note': 'm; left pedal forward = rudder left'})
    # THE KNOBS: throttle (black), prop (blue), mixture (red), carb heat — push-pull out of the panel
    for nm, x, col in (('throttle', -0.02, BLACK), ('prop', 0.04, lin(40, 70, 150)), ('mix', 0.10, RED), ('carb', -0.09, DARK)):
        bm = new_bm()
        tube(bm, P(x, 1.71, 1.48), P(x, 1.76, 1.48), 0.006, STEEL, 6)
        tube(bm, P(x, 1.76, 1.48), P(x, 1.79, 1.48), 0.016, col, 8)
        obj(f'knob_{nm}', bm, P(x, 1.71, 1.48), {'kind': 'slide', 'axis': gl(Vector((0, -1, 0))), 'limits': [0, 0.09], 'note': 'm; + = pulled out (throttle: idle; mixture: lean / cut-off; carb heat: on)'})
    # THE FLAP BAR (the long "Johnson bar" between the front seats — up through 5 notches) and THE TRIM WHEEL
    bm = new_bm()
    tube(bm, P(0, 2.05, 1.05), P(0, 2.65, 1.10), 0.014, STEEL, 8)
    tube(bm, P(0, 2.62, 1.10), P(0, 2.72, 1.11), 0.022, BLACK, 8)
    box(bm, P(0.025, 2.1, 1.06), (0.004, 0.04, 0.004), lin(200, 30, 30))  # (the release button)
    obj('flapbar', bm, P(0, 2.05, 1.05), {'kind': 'hinge', 'axis': gl(Vector((-1, 0, 0))), 'limits': [0, 40], 'note': 'deg — with the flaps (0 / 10 / 20 / 30 / 40); + = handle up'})
    bm = new_bm()
    tube(bm, P(-0.015, 1.95, 1.10), P(0.015, 1.95, 1.10), 0.07, DARK, seg(16, 10))
    for i in range(8):
        a = 2 * math.pi * i / 8
        box(bm, P(0, 1.95 + math.cos(a) * 0.072, 1.10 + math.sin(a) * 0.072), (0.016, 0.006, 0.006), BLACK)
    obj('trimwheel', bm, P(0, 1.95, 1.10), {'kind': 'hinge', 'axis': gl(Vector((1, 0, 0))), 'limits': [-720, 720], 'note': 'deg — turns with the stabiliser trim'})
    bm = new_bm(); tube(bm, P(0, 1.80, 1.03), P(0, 1.80, 1.06), 0.03, RED, 8); box(bm, P(0, 1.80, 1.065), (0.035, 0.008, 0.006), RED)
    obj('fuelsel', bm, P(0, 1.80, 1.05), {'kind': 'hinge', 'axis': gl(Vector((0, 0, 1))), 'limits': [-90, 90], 'note': 'deg: −90 LEFT, 0 BOTH, 90 RIGHT'})
    # THE SEATS: two front (the pilot's left), a split rear bench — (2026-12-06, "an inside like the other vehicles have")
    # upholstered as the cars' are: a cushion with a rolled front and side bolsters, a back with its bolsters and a
    # stitched insert, a HEADREST on two posts, the seat's rails on the floor; the bench the same, two places
    bm = new_bm()
    def seat(x, s0, w, back_tilt, back_h, head):
        # (the cushion: s0 its middle; its top at z 1.23 — 2026-12-02: 10 cm lower, the eyes 13 cm under the headliner)
        box(bm, P(x, s0, 1.18), (w, 0.23, 0.05), SEATC)
        tube(bm, P(x - w + 0.025, s0 - 0.22, 1.21), P(x + w - 0.025, s0 - 0.22, 1.21), 0.035, SEATC, seg(10, 6))      # the rolled front (its ends in from the sides)
        for sx in (-1, 1):
            box(bm, P(x + sx * (w - 0.052), s0 + 0.01, 1.245), (0.035, 0.21, 0.03), SEATC)               # the side bolsters
        box(bm, P(x, s0 + 0.02, 1.236), (w - 0.075, 0.17, 0.004), INSERT)                          # (the insert)
        R = Matrix.Rotation(math.radians(back_tilt), 3, 'X')
        sb = s0 + 0.26
        # (the back about its foot: its middle back_h up the tilt)
        foot = P(x, sb, 1.23)
        box(bm, foot + R @ Vector((0, 0, back_h)), (w - 0.01, 0.05, back_h), SEATC, rot=R)   # (a cm in from the cushion's sides: not in their plane)
        for sx in (-1, 1):
            box(bm, foot + R @ Vector((sx * (w - 0.055), 0.045, back_h)), (0.024, 0.03, back_h * 0.92), SEATC, rot=R)
        o = R @ Vector((0, 0.056, 0))      # (Blender +y: forward — its face toward the occupant)
        box(bm, foot + R @ Vector((0, 0, back_h)) + o, (w - 0.07, 0.004, back_h * 0.8), INSERT, rot=R)
        if head:
            # (the headrest over the back's top, its posts into it; tilted with the back)
            top = foot + R @ Vector((0, 0, 2 * back_h))
            for sx in (-0.07, 0.07): tube(bm, top + Vector((sx, 0, -0.02)), top + Vector((sx, 0, 0.07)), 0.006, STEEL, 6)
            box(bm, top + R @ Vector((0, 0, 0.13)), (0.12, 0.045, 0.07), SEATC, rot=R)
    for x in (-0.27, 0.27):
        seat(x, 2.40, 0.21, 12, 0.30, True)
        for fx in (-0.18, 0.18): tube(bm, P(x + fx, 2.32, 0.95), P(x + fx, 2.32, 1.13), 0.012, STEEL, 6)
        for fx in (-0.15, 0.15): box(bm, P(x + fx, 2.40, 1.07), (0.012, 0.30, 0.008), STEEL)       # the seat's rails
    for x in (-0.24, 0.24): seat(x, 3.25, 0.22, 14, 0.28, True)
    obj('seats', bm, P(0, 2.8, 1.25), {'kind': 'cabin'})
    # OVERHEAD (2026-12-06): the SUN VISORS at the windscreen's header (folded up to the roof), the roof's CONSOLE down
    # its middle with the dome light, the cabin's AIR VENTS at the wing roots
    bm = new_bm()
    for x in (-0.27, 0.27):
        box(bm, P(x, 2.12, 2.135), (0.16, 0.085, 0.008), INSERT, rot=Matrix.Rotation(math.radians(6), 3, 'X'))
        tube(bm, P(x - 0.17, 2.05, 2.145), P(x - 0.17, 2.05, 2.17), 0.006, STEEL, 6)
    box(bm, P(0, 2.55, 2.168), (0.075, 0.40, 0.014), TRIM)
    disc(bm, P(0, 2.75, 2.148), Vector((0, 0, -1)), 0.035, CLEAR, seg(12, 8))
    for x in (-0.32, 0.32):
        tube(bm, P(x, 2.30, 2.21), P(x, 2.30, 2.15), 0.028, DARK, seg(10, 6))                       # the air vents (up into the roof)
        tube(bm, P(x, 2.30, 2.15), P(x, 2.30, 2.145), 0.02, BLACK, seg(10, 6))
    obj('trim_overhead', bm, P(0, 2.5, 2.15), {'kind': 'cabin'})
    # THE PANEL'S SWITCHES (under the six-pack): the master, the beacon, the nav lights, the landing light, the pitot heat
    # — toggles on a strip — and the MAGNETO KEY at its left
    bm = new_bm()
    box(bm, P(-0.28, 1.718, 1.50), (0.17, 0.003, 0.025), BLACK)
    for i in range(5):
        x = -0.40 + i * 0.055
        tube(bm, P(x, 1.719, 1.50), P(x, 1.745, 1.505), 0.004, STEEL, 6)
    disc(bm, P(-0.49, 1.716, 1.50), Vector((0, -1, 0)), 0.02, BEZEL, seg(12, 8))
    box(bm, P(-0.49, 1.73, 1.50), (0.004, 0.012, 0.011), DARK)
    obj('trim_switches', bm, P(-0.3, 1.72, 1.5), {'kind': 'cabin'})
    # THE OCCUPANTS: hips, eyes, where each gets in (docs/PLANE.md §9: 0 pilot, 1 co-pilot, 2 back left, 3 back right)
    for i, (x, s, zh, door, ins) in enumerate(((-0.27, 2.42, 1.28, 'door_L', (-1.25, 2.3)), (0.27, 2.42, 1.28, 'door_R', (1.25, 2.3)),
                                               (-0.25, 3.27, 1.28, 'door_cargo', (-1.25, 3.2)), (0.25, 3.27, 1.28, 'door_R', (1.25, 2.4)))):
        empty(f'seat_{i}', P(x, s, zh), {'kind': 'seat', 'seat': i, 'door': door})
        empty(f'eye_{i}', P(x, s - 0.10, zh + 0.70), {'kind': 'eye', 'seat': i})
        empty(f'door_in_{i}', P(ins[0], ins[1], 0.0), {'kind': 'door_in', 'seat': i, 'note': 'on the ground (the level frame\'s z 0: lift to the ground there)'})

# --------------------------------------------------------------------------------------------------- lamps, details
def lamps_and_details():
    tip = SPAN / 2
    for nm, x, col in (('lamp_nav_L', -tip - 0.005, RED), ('lamp_nav_R', tip + 0.005, GREEN)):
        bm = new_bm(); disc(bm, P(x, LE + 0.35, wing_z(tip) + 0.01), Vector((math.copysign(1, x), 0, 0)), 0.035, col, 10)
        obj(nm, bm, P(x, LE + 0.35, wing_z(tip)), {'kind': 'lamp', 'colour': 'red' if x < 0 else 'green'}, mat='lens')
    bm = new_bm(); disc(bm, P(0, 7.80, 1.45), Vector((0, -1, 0)), 0.025, CLEAR, 8)
    obj('lamp_tail', bm, P(0, 7.80, 1.45), {'kind': 'lamp', 'colour': 'white'}, mat='lens')
    bm = new_bm(); tube(bm, P(0, 6.98, 2.745), P(0, 6.98, 2.83), 0.035, RED, 10)
    obj('lamp_beacon', bm, P(0, 6.98, 2.78), {'kind': 'lamp', 'colour': 'red', 'flash': 'rotating'}, mat='lens')
    bm = new_bm(); disc(bm, P(-1.9, LE - 0.003, wing_z(1.9) + 0.02), Vector((0, 1, 0)), 0.07, CLEAR, 12)
    obj('lamp_landing', bm, P(-1.9, LE, wing_z(1.9)), {'kind': 'lamp', 'colour': 'white', 'beam': True}, mat='lens')
    bm = new_bm()
    tube(bm, P(-3.6, LE + 0.30, wing_z(3.6) - 0.06), P(-3.6, LE - 0.20, wing_z(3.6) - 0.06), 0.008, ALU, 6)      # PITOT
    box(bm, P(-2.2, LE - 0.005, wing_z(2.2) + 0.0), (0.02, 0.01, 0.003), ALU)                                     # the STALL VANE
    tube(bm, P(0, 3.70, 2.14), P(0, 3.85, 2.66), 0.006, DARK, 6)                                                 # the WHIP antenna
    box(bm, P(0, 4.6, 1.09), (0.006, 0.12, 0.10), DARK)                                                          # the belly BLADE
    obj('details', bm, P(0, 3.0, 1.5), {'kind': 'detail'})

def colliders():
    """Convex hulls (never drawn): the body, each wing panel, the tail — Rapier's shapes."""
    def hull(name, pts):
        bm = new_bm()
        vs = [bm.verts.new(p) for p in pts]
        bmesh.ops.convex_hull(bm, input=vs)
        for v in [v for v in bm.verts if not v.link_faces]: bm.verts.remove(v)
        paint(bm, bm.faces, GREY)
        c = sum((Vector(p) for p in pts), Vector()) / len(pts)
        obj(name, bm, c, {'kind': 'collider'})
    body = []
    for st in STATIONS: body += ring_pts(st)
    hull('col_body', body)
    for side, nm in ((-1, 'L'), (1, 'R')):
        for part, (a, b) in (('in', (0.0, STRUT_X)), ('out', (STRUT_X, SPAN / 2))):
            pts = []
            for x in (a, b):
                for (cx, cz) in ((0, 0), (1, 0), (0.3, 0.085), (0.3, -0.03)):
                    pts.append(P(side * x, LE + cx * CHORD, wing_z(x) + cz * CHORD))
            hull(f'col_wing_{nm}_{part}', pts)
    pts = [P(sx * 1.72, s, 1.50 + dz) for sx in (-1, 1) for s in (6.55, 7.62) for dz in (-0.04, 0.04)] + [P(0, 6.05, 1.62), P(0, 7.8, 1.4), P(0, 7.6, 2.8), P(0, 6.95, 2.75)]
    hull('col_tail', pts)

# -------------------------------------------------------------------------------------------------------- weathering
# WORN, AS THE CARS ARE (2026-12-02, the user: "make it realistic like our cars — some wear-off, rusts and all"): the cars'
# two passes (carkit.weather / paint_texture), an old bush plane's own marks:
#   AMBIENT OCCLUSION baked into the vertex colours (Cycles, every part in place): the wing's root, under the wing by the
#     struts, the gear's legs, the cabin's corners and footwells — the big skin panels cut on a grid first
#   a PAINT IMAGE baked over the outside (one atlas, 2048² PC / 1024² phones): the paint a little uneven and FADED on top
#     by the sun; CHIPS along every edge to bare aluminium or the green primer; the LEADING EDGES (the wings', the
#     struts', the tail's, the cowl's front) worn by rain and grit; a dulling film and fine scratches; white CORROSION
#     pits and RUST stains weeping from the steel fasteners low down; EXHAUST SOOT streaking back from the stack along the
#     right side and the belly; OIL seeping from the cowl's lower seams; MUD thrown back by the tundra tyres over the belly,
#     the lower sides, the flaps' undersides and the tail; the STEEL parts (the gear's legs, the exhaust, the tail spring and
#     fork) rusted; the tyres dusty; the prop's black worn at its leading edges.
STEEL_PARTS = {'gear_L', 'gear_R', 'gear_L_bent', 'gear_R_bent', 'exhaust', 'tailspring', 'tailfork'}
RUBBER_PARTS = {'wheel_L', 'wheel_R', 'tailwheel'}
PROP_PARTS = {'prop', 'prop_bent'}
CABIN_NAMES = ('needle_', 'card_', 'dials', 'yoke_', 'pedal_', 'knob_', 'flapbar', 'trimwheel', 'fuelsel', 'seats', 'panel', 'cabin_liner', 'frame', 'trim_')

def exterior(o):
    return o.type == 'MESH' and o.get('kind') not in ('collider', 'glass', 'lamp', 'cabin') and not o.name.startswith(CABIN_NAMES) and o.name != 'prop_disc' \
        and not (o.get('kind') == 'variant' and o.name.startswith('glass'))

def weather(low):
    sc = bpy.context.scene
    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    ext = [o for o in meshes if exterior(o)]
    # 1. the big panels cut on a grid (local space), so the shading has corners to live on
    grid = 0.5 if low else 0.32
    for o in ext:
        if o.name in STEEL_PARTS | RUBBER_PARTS | PROP_PARTS or o.name in ('spinner', 'details', 'exhaust'): continue
        bm = bmesh.new(); bm.from_mesh(o.data)
        lo = Vector((min(v.co[i] for v in bm.verts) for i in range(3))); hi = Vector((max(v.co[i] for v in bm.verts) for i in range(3)))
        for ax in range(3):
            n = Vector((0, 0, 0)); n[ax] = 1; k = math.floor(lo[ax] / grid) + 1
            while k * grid < hi[ax]:
                c = Vector((0, 0, 0)); c[ax] = k * grid + 0.011
                big = [f for f in bm.faces if f.calc_area() > grid * grid * 0.6]
                geom = list({e for f in big for e in f.edges}) + list({v for f in big for v in f.verts}) + big
                if geom: bmesh.ops.bisect_plane(bm, geom=geom, plane_co=c, plane_no=n)
                k += 1
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bm.to_mesh(o.data); bm.free()
    # 2. the wear kind a vertex (an attribute the paint's bake reads): 1 painted skin, 2 steel, 3 rubber, 4 the prop
    for o in ext:
        k = 2.0 if o.name in STEEL_PARTS else 3.0 if o.name in RUBBER_PARTS else 4.0 if o.name in PROP_PARTS else 1.0
        a = o.data.attributes.get('wear') or o.data.attributes.new('wear', 'FLOAT', 'POINT')
        for d in a.data: d.value = k
    # 3. AMBIENT OCCLUSION into an 'AO' colour (the variants, the colliders, the glass and the blur disc out of the way)
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 24 if low else 40
    if sc.world is None: sc.world = bpy.data.worlds.new('ao')
    sc.world.light_settings.distance = 0.6
    sc.render.bake.target = 'VERTEX_COLORS'
    aside = [o for o in meshes if o.get('kind') in ('collider', 'variant', 'glass') or o.name == 'prop_disc' or o.name.startswith('glass')]
    for o in aside: o.hide_render = True
    for o in meshes:
        if o.get('kind') == 'collider': continue
        ao = o.data.color_attributes.get('AO') or o.data.color_attributes.new('AO', 'FLOAT_COLOR', 'CORNER')
    def bake_ao(o):
        o.data.color_attributes.active_color = o.data.color_attributes['AO']
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.bake(type='AO')
    for o in meshes:
        if o.get('kind') in ('collider',) or o in aside: continue
        bake_ao(o)
    # (each damage piece in its original's place)
    for o in [q for q in meshes if q.get('kind') == 'variant' and not q.name.startswith('glass') and q.name != 'prop_disc']:
        orig = bpy.data.objects.get(o['of']); o.hide_render = False
        if orig: orig.hide_render = True
        bake_ao(o)
        o.hide_render = True
        if orig: orig.hide_render = False
    for o in aside: o.hide_render = False
    # 4. THE PAINT IMAGE over the outside, from its own colours (the 'Col' they were built with) and the rules below
    size = 1024 if low else 2048
    img = bpy.data.images.new('kestrel_paint', size, size, alpha=False)
    img.generated_color = (*lin(225, 222, 214), 1)
    bpy.ops.object.select_all(action='DESELECT')
    for o in ext:
        if 'UVMap' not in o.data.uv_layers: o.data.uv_layers.new(name='UVMap')
        o.data.uv_layers['UVMap'].active = True; o.data.uv_layers['UVMap'].active_render = True
        o.select_set(True)
    bpy.context.view_layer.objects.active = ext[0]
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(58), island_margin=0.003, scale_to_bounds=False, correct_aspect=True)
    bpy.ops.uv.pack_islands(margin=0.003)
    bpy.ops.object.mode_set(mode='OBJECT')
    pm = paint_material(img)
    for o in ext:
        for i in range(len(o.data.materials)):
            if o.data.materials[i] == MATS['kestrel']: o.data.materials[i] = pm
        o.data.color_attributes.active_color = o.data.color_attributes['Col']
    sc.render.bake.target = 'IMAGE_TEXTURES'; sc.cycles.samples = 6
    bpy.ops.object.select_all(action='DESELECT')
    for o in ext: o.select_set(True)
    bpy.context.view_layer.objects.active = ext[0]
    bpy.ops.object.bake(type='EMIT', margin=6, use_clear=False)
    path = os.path.join(kw.get('TEX', os.path.join(ROOT, 'scripts', 'oth', '.cache', 'plane')), f'kestrel_paint{"_m" if low else ""}.png')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.filepath_raw = path; img.file_format = 'PNG'; img.save()
    # as the game takes it: the image the paint's base colour; the vertex colour its shade (the AO — the game multiplies)
    t = pm.node_tree; N = t.nodes; L = t.links
    out = next(n for n in N if n.type == 'OUTPUT_MATERIAL'); bsdf = N['Principled BSDF']
    tex = N['BAKE']; uvn = N.new('ShaderNodeUVMap'); uvn.uv_map = 'UVMap'; L.new(uvn.outputs[0], tex.inputs['Vector'])
    L.new(tex.outputs['Color'], bsdf.inputs['Base Color']); L.new(bsdf.outputs[0], out.inputs['Surface'])
    # 5. the vertex colours: the outside's = its AO (the image holds its colour); the rest's = its colour × its AO
    for o in meshes:
        if o.get('kind') == 'collider': continue
        me = o.data; ao = me.color_attributes['AO'].data; col = me.color_attributes['Col'].data
        textured = o in ext
        for li in range(len(me.loops)):
            a = ao[li].color[0]
            # (the cabin's own parts: a softer shade — closed in, the AO bake made the panel and the liner near black)
            a = (0.72 + 0.28 * min(1.0, a * 1.4)) if o.get('kind') == 'cabin' else 0.45 + 0.55 * min(1.0, a * 1.12) ** 1.25
            c = col[li].color
            col[li].color = (a, a, a, 1.0) if textured else (c[0] * a, c[1] * a, c[2] * a, 1.0)
        me.color_attributes.remove(me.color_attributes['AO'])
        me.color_attributes.active_color = me.color_attributes['Col']
        if 'wear' in me.attributes: me.attributes.remove(me.attributes['wear'])
    bpy.context.scene['vertex_ao'] = 1
    print(f'  weathered: AO in the vertex colours, the paint {size}² over {len(ext)} parts → {path}')

def paint_material(img):
    """The paint's bake: its base colour (the 'Col' it was built with) worn by the rules (above) — an emission the bake
    writes into `img`. World space: the plane at rest (the ground z 0, its nose +y)."""
    m = bpy.data.materials.new('kestrel_paint'); m.use_nodes = True; m.use_backface_culling = False
    t = m.node_tree; N = t.nodes; L = t.links
    out = next(n for n in N if n.type == 'OUTPUT_MATERIAL'); bsdf = N['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = 0.5
    geo = N.new('ShaderNodeNewGeometry'); xyz = N.new('ShaderNodeSeparateXYZ'); L.new(geo.outputs['Position'], xyz.inputs[0])
    nrm = N.new('ShaderNodeSeparateXYZ'); L.new(geo.outputs['Normal'], nrm.inputs[0])
    X, Y, Z = xyz.outputs['X'], xyz.outputs['Y'], xyz.outputs['Z']
    NY, NZ = nrm.outputs['Y'], nrm.outputs['Z']
    base = N.new('ShaderNodeVertexColor'); base.layer_name = 'Col'
    wear = N.new('ShaderNodeAttribute'); wear.attribute_name = 'wear'
    def num(v):
        return v
    def op(kind, a, b=None, clamp=False):
        n = N.new('ShaderNodeMath'); n.operation = kind; n.use_clamp = clamp
        for k, v in enumerate((a, b) if b is not None else (a,)):
            if isinstance(v, (int, float)): n.inputs[k].default_value = v
            else: L.new(v, n.inputs[k])
        return n.outputs[0]
    def noise(scale, detail=3.0, stretch=None, offset=0.0):
        n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail
        mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch or (1, 1, 1); mp.inputs['Location'].default_value = (offset, offset * 0.7, offset * 0.3)
        L.new(geo.outputs['Position'], mp.inputs['Vector']); L.new(mp.outputs[0], n.inputs['Vector'])
        return n.outputs[0]
    def ramp(src, a, b):
        r = N.new('ShaderNodeMapRange'); r.clamp = True; r.inputs['From Min'].default_value = a; r.inputs['From Max'].default_value = b
        if isinstance(src, (int, float)): r.inputs['Value'].default_value = src
        else: L.new(src, r.inputs['Value'])
        return r.outputs[0]
    def mix(fac, a, b, blend='MIX'):
        n = N.new('ShaderNodeMix'); n.data_type = 'RGBA'; n.clamp_factor = True; n.blend_type = blend
        if isinstance(fac, (int, float)): n.inputs['Factor'].default_value = fac
        else: L.new(fac, n.inputs['Factor'])
        for key, v in (('A', a), ('B', b)):
            if isinstance(v, tuple): n.inputs[key].default_value = (*v, 1)
            else: L.new(v, n.inputs[key])
        return n.outputs['Result']
    def is_kind(k): return op('SUBTRACT', 1.0, op('MULTIPLY', op('ABSOLUTE', op('SUBTRACT', wear.outputs['Fac'], float(k))), 2.0), clamp=True)
    skin, steel, rubber, prop = is_kind(1), is_kind(2), is_kind(3), is_kind(4)
    # where things are on the plane at rest (world): the exhaust's stack, the main wheels, the cowl's back edge
    ex = bpy.data.objects['exhaust'].matrix_world @ Vector((0.0, -0.12, -0.08))
    wm = bpy.data.objects['wheel_L'].matrix_world.translation
    cowl = bpy.data.objects['airframe'].matrix_world @ P(0, 1.45, 0.95)
    col = base.outputs['Color']
    # ---- the painted skin
    sk = mix(ramp(noise(1.3, 2.0), 0.3, 0.7), col, mix(0.08, col, (0.0, 0.0, 0.0)))                              # a panel a shade darker, one lighter
    top = ramp(NZ, 0.45, 0.95)
    sk = mix(op('MULTIPLY', top, 0.32), sk, (0.80, 0.80, 0.76))                                                   # sun-faded, chalky on top
    sk = mix(op('MULTIPLY', ramp(noise(8.0, 4.0, (4.0, 0.3, 4.0)), 0.64, 0.7), 0.45), sk, lin(176, 174, 170))     # a dulling film, fine scratches
    bw = N.new('ShaderNodeRGBToBW'); L.new(col, bw.inputs[0])
    painted = ramp(bw.outputs[0], 0.02, 0.1)                                                                      # (the black intakes, the seals: not paint — not chipped)
    edge = op('MULTIPLY', ramp(geo.outputs['Pointiness'], 0.53, 0.6), painted)
    chip = op('MULTIPLY', edge, ramp(noise(24.0, 3.0), 0.46, 0.56), clamp=True)
    bare = mix(ramp(noise(5.0, 2.0, offset=3.1), 0.45, 0.55), lin(120, 128, 82), lin(172, 176, 180))             # zinc-chromate primer / bare aluminium
    sk = mix(chip, sk, bare)
    lead = op('MULTIPLY', op('MULTIPLY', op('MULTIPLY', ramp(NY, 0.55, 0.9), painted), op('MAXIMUM', edge, ramp(Z, 1.9, 2.1))), ramp(noise(34.0, 4.0, offset=7.7), 0.5, 0.64), clamp=True)  # the leading edges (the wing's, the cowl's rim): rain and grit
    sk = mix(op('MULTIPLY', lead, 0.8), sk, lin(170, 174, 178))
    pits = op('MULTIPLY', ramp(noise(60.0, 2.0, offset=1.9), 0.73, 0.75), op('MULTIPLY', ramp(Z, 1.6, 0.4), 0.4), clamp=True)                       # white corrosion pits
    sk = mix(pits, sk, lin(212, 210, 200))
    low = ramp(Z, 1.15, 0.6)
    weep = op('MULTIPLY', ramp(noise(26.0, 3.0, (26.0, 26.0, 2.5), offset=5.3), 0.66, 0.74), op('ADD', op('MULTIPLY', low, 0.8), op('MULTIPLY', chip, 1.5)), clamp=True)
    sk = mix(op('MULTIPLY', weep, 0.8), sk, lin(132, 70, 36))
    grime = op('MULTIPLY', ramp(noise(2.6, 3.0, offset=9.4), 0.5, 0.75), op('ADD', 0.07, op('MULTIPLY', low, 0.18)))   # a weathered film, patchy
    sk = mix(grime, sk, lin(150, 140, 120))                                                    # rust weeping from the fasteners
    # EXHAUST SOOT: back from the stack, along the right side's bottom and the belly, fading over ~3.5 m, in streaks
    behind = ramp(op('SUBTRACT', ex.y, Y), 0.0, 0.3)                                                              # (behind the stack)
    far = ramp(op('SUBTRACT', ex.y, Y), 3.8, 0.4)
    side = op('MULTIPLY', ramp(X, -0.25, 0.05), ramp(X, 0.95, 0.55), clamp=True)
    lowsoot = ramp(op('SUBTRACT', Z, op('ADD', ex.z, op('MULTIPLY', op('SUBTRACT', ex.y, Y), 0.06))), 0.28, 0.0)
    streak = ramp(noise(14.0, 3.0, (14.0, 0.5, 14.0), offset=2.2), 0.45, 0.62)
    soot = op('MULTIPLY', op('MULTIPLY', op('MULTIPLY', behind, far, clamp=True), op('MULTIPLY', side, lowsoot, clamp=True), clamp=True), op('ADD', 0.15, op('MULTIPLY', streak, 0.85)), clamp=True)
    sk = mix(op('MULTIPLY', soot, 0.9), sk, lin(38, 32, 26))
    # OIL from the cowl's lower seams: brown streaks back along the belly, ~1.5 m
    oilb = op('MULTIPLY', op('MULTIPLY', ramp(op('SUBTRACT', cowl.y, Y), -0.05, 0.1), ramp(op('SUBTRACT', cowl.y, Y), 1.6, 0.2), clamp=True), ramp(NZ, -0.2, -0.75), clamp=True)
    oil = op('MULTIPLY', oilb, ramp(noise(12.0, 3.0, (12.0, 0.7, 12.0), offset=4.4), 0.45, 0.62), clamp=True)
    sk = mix(op('MULTIPLY', oil, 0.8), sk, lin(70, 50, 28))
    # MUD thrown back by the wheels: the belly and the lower sides behind them, the flaps' and the tail's undersides — thick
    # low, speckled higher
    aft = ramp(op('SUBTRACT', wm.y + 0.6, Y), 0.0, 0.5)
    near = ramp(op('SUBTRACT', wm.y, Y), 6.0, 0.8)                                                                # (the spray thins aft)
    flank = op('MULTIPLY', op('MULTIPLY', ramp(Z, 0.95, 0.55), near, clamp=True), ramp(NZ, 0.5, 0.15), clamp=True)  # the low sides, never a top
    belly = op('MULTIPLY', op('MULTIPLY', ramp(NZ, -0.25, -0.8), op('ADD', 0.35, op('MULTIPLY', near, 0.5)), clamp=True), ramp(Z, 1.5, 1.1), clamp=True)  # the undersides (not the wing's: high above the spray)
    under = op('MAXIMUM', flank, belly)
    speck = op('ADD', op('MULTIPLY', op('SUBTRACT', noise(22.0, 8.0, offset=8.8), 0.5), 2.2), op('MULTIPLY', under, 0.9))
    mud = op('MULTIPLY', aft, ramp(speck, 0.6, 0.86), clamp=True)
    mudc = mix(noise(40.0, 2.0), lin(104, 84, 56), lin(132, 110, 78))
    sk = mix(op('MULTIPLY', mud, 0.9), sk, mudc)
    # ---- steel: rusted
    st = mix(ramp(noise(9.0, 5.0, offset=6.6), 0.35, 0.6), col, lin(124, 64, 30))
    st = mix(op('MULTIPLY', ramp(noise(30.0, 3.0, offset=3.3), 0.55, 0.7), 0.8), st, lin(64, 38, 22))
    # ---- rubber: dusty, more low
    rb = mix(op('MULTIPLY', ramp(noise(30.0, 4.0), 0.45, 0.75), op('ADD', 0.08, op('MULTIPLY', ramp(Z, 0.4, 0.0), 0.4))), col, lin(96, 86, 70))
    # ---- the prop: its black worn to metal at the leading edges and the tips' paint chipped
    pr = mix(op('MULTIPLY', edge, ramp(noise(30.0, 3.0), 0.4, 0.6), clamp=True), col, lin(160, 162, 164))
    c = mix(skin, col, sk); c = mix(steel, c, st); c = mix(rubber, c, rb); c = mix(prop, c, pr)
    em = N.new('ShaderNodeEmission'); L.new(c, em.inputs['Color']); L.new(em.outputs[0], out.inputs['Surface'])
    tex = N.new('ShaderNodeTexImage'); tex.name = 'BAKE'; tex.image = img; N.active = tex
    return m

# ----------------------------------------------------------------------------------------------------------- build
def build(low):
    global LOW, PARTS
    LOW = low; PARTS = []
    bpy.ops.wm.read_factory_settings(use_empty=True)
    materials()
    # the root on the ground at the wheelbase's middle; the airframe turned nose-up about the main axle (§ top)
    A = P(0, MAIN_S, MAIN_Z)
    T = P(0, TAIL_S, TAIL_Z)
    dy, dz = T.y - A.y, T.z - A.z
    # find the pitch θ (nose up = + about x) that sets the tailwheel's bottom on the ground: A.z + dy sinθ + dz cosθ = TAIL_R
    th = 0.0
    for _ in range(60):
        f = A.z + dy * math.sin(th) + dz * math.cos(th) - TAIL_R
        df = dy * math.cos(th) - dz * math.sin(th)
        th -= f / df
    R = Matrix.Rotation(th, 4, 'X')
    Trest = A + (R.to_3x3() @ (T - A))
    O = Vector((0, (A.y + Trest.y) / 2, 0))
    root = bpy.data.objects.new('kestrel', None); bpy.context.scene.collection.objects.link(root)
    root['kind'] = 'vehicle'; root['name'] = 'Kestrel'; root['rest_pitch_deg'] = round(math.degrees(th), 3)
    root['spec'] = 'docs/PLANE.md'; root['seats'] = 4
    af = bpy.data.objects.new('airframe', None); bpy.context.scene.collection.objects.link(af)
    af.parent = root
    af.matrix_world = Matrix.Translation(-O) @ Matrix.Translation(A) @ R @ Matrix.Translation(-A)
    af['kind'] = 'airframe'; af['note'] = 'the LEVEL frame (the fuselage datum level): the flight model\'s body frame; its children are in it'
    ROOTOBJ['airframe'] = af
    empty('cg', P(*((CG[0],) + CG[1:])) if False else P(CG[0], CG[1], CG[2]), {'kind': 'cg', 'mass_empty_kg': 750, 'mass_max_kg': 1270})
    cut = skin_cuts()
    skip = set().union(*cut.values())
    obj('body', fuselage(skip), P(0, 3.5, 1.5), {'kind': 'body'})
    obj('cabin_liner', fuselage(skip, liner=True), P(0, 2.6, 1.5), {'kind': 'cabin'})
    doors_and_glass(cut)
    wings(); tail(); engine_and_prop(); gear(); cabin(); lamps_and_details(); colliders()
    weather(low)
    # export
    name = 'kestrel.m.glb' if low else 'kestrel.glb'
    path = os.path.join(OUT, name)
    for o in bpy.data.objects: o.select_set(True)
    bpy.context.view_layer.objects.active = root
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_normals=True, export_texcoords=True,
                              export_image_format='JPEG', export_jpeg_quality=86,
                              export_materials='EXPORT', export_apply=True, export_extras=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                              export_active_vertex_color_when_no_material=True, export_animations=False)
    tris = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH' and o.get('kind') not in ('collider', 'variant'))
    print(f'  {name}: {len([o for o in bpy.data.objects if o.type == "MESH"])} meshes, {tris} triangles drawn at rest, rest pitch {math.degrees(th):.2f}°, {os.path.getsize(path) / 1024:.0f} kB')
    return th

def preview():
    """Pictures: three-quarter front and back, side, top, the cabin from the pilot's eye, the damage pieces."""
    os.makedirs(PREVIEW, exist_ok=True)
    sc = bpy.context.scene
    for eng in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE', 'BLENDER_WORKBENCH'):
        try: sc.render.engine = eng; break
        except Exception: pass
    sc.render.resolution_x, sc.render.resolution_y = 1400, 860
    # (the damage pieces and the colliders out of the pictures but the damage sheet)
    for o in bpy.data.objects:
        if o.get('kind') in ('collider', 'variant'): o.hide_render = True
    bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 0, 0))
    gnd = bpy.context.active_object; gm = bpy.data.materials.new('ground'); gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.32, 0.36, 0.22, 1); gnd.data.materials.append(gm)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.2; sun.rotation_euler = (0.75, 0.15, 0.7); sc.collection.objects.link(sun)
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.62, 0.7, 0.8, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.8
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    def shot(nm, loc, look, lens=35):
        cam.location = Vector(loc); cam.data.lens = lens
        d = (Vector(look) - cam.location); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(PREVIEW, f'{nm}.png'); bpy.ops.render.render(write_still=True)
    shot('front34', (7.5, 8.5, 3.2), (0, 0.5, 1.2))
    shot('rear34', (-7.0, -8.0, 3.6), (0, -0.5, 1.3))
    shot('side', (14.0, 0.2, 1.6), (0, 0.2, 1.3), lens=40)
    shot('top', (0.01, 0.0, 16.0), (0, 0, 0), lens=30)
    eye = bpy.data.objects['eye_0'].matrix_world.translation
    shot('cabin', eye, eye + Vector((0.08, 1.0, -0.22)), lens=22)
    # THE HINGES PROVEN: every part turned by the game's own rule (its exported glTF axis, back in Blender space) —
    # flaps 40 (down), ailerons L +15 (down) / R −20 (up), elevators +25 (up), rudder +24 (left), the doors open
    def turn(nm, deg):
        o = bpy.data.objects[nm]; g = o['axis']; ax = Vector((g[0], -g[2], g[1]))
        o.rotation_mode = 'AXIS_ANGLE'; o.rotation_axis_angle = (math.radians(deg), ax.x, ax.y, ax.z)
    for nm, d in (('flap_L', 40), ('flap_R', 40), ('aileron_L', 15), ('aileron_R', -20), ('elevator_L', 25), ('elevator_R', 25), ('rudder', 24), ('door_L', 80), ('door_R', 80), ('door_cargo', 90)):
        turn(nm, d)
    shot('controls', (-7.5, -6.5, 4.6), (0, 0.5, 1.6))
    shot('controls_top', (0.01, -1.0, 14.0), (0, -0.5, 0), lens=26)
    for nm in ('flap_L', 'flap_R', 'aileron_L', 'aileron_R', 'elevator_L', 'elevator_R', 'rudder', 'door_L', 'door_R', 'door_cargo'): turn(nm, 0)
    # the damage pieces: shown instead of their parts
    for o in bpy.data.objects:
        if o.get('kind') == 'variant' and 'disc' not in o.name: o.hide_render = False
        if o.name in ('wing_L_out', 'prop', 'gear_L', 'glass_windscreen'): o.hide_render = True
    shot('damage', (6.0, 7.5, 3.0), (-1, 0.5, 1.0))

th = build(low=True)
th = build(low=False)
if PREVIEW: preview()
