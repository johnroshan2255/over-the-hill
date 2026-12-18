# OVERHILL — THE TIDE 4×4 (2026-12-18 — the user: "use this as the initial car, a new style … using Blender make sure
# its interior works and the doors open and all the parts work like our original model, even the wiper"): a bought-in
# model (scripts/oth/tide/tide-4x4.glb — the PC's — and tide-4x4.m.glb — the phones') rigged as the game's cars are
# (carkit.py's parts, read by assets/loadModels.ts):
#   - turned to face +y (the file faces −y) and MIRRORED to a left-hand drive (it is a right-hand drive; the game seats
#     its driver on the left — the faces turned back after the mirror: nothing inside out);
#   - the two DOORS cut out of the side along their seams (`door_FL` / `door_FR`, a `hinge` extra; their panes with
#     them), the opening behind them onto the cabin it already has;
#   - its own cabin (seats, dash, column, gaiters, bench) as `cab_interior` — drawn, not in the collider;
#   - its own steering wheel (`steering_wheel`), pedals (`pedal_clutch|brake|gas`), gear lever and transfer lever
#     (`gear_lever`, `lever_transfer`) and wipers (`wiper_L|R`) on their pivots (`pivot` / `axis`);
#   - its three dial faces made the game's (`dial_k`: UVs on the instrument canvas, Cockpit.ts) with NEEDLES;
#   - the wheels at their hubs (`wheel_FL` …, `rim`).
#   blender -b --factory-startup --python scripts/oth/tide.py -- [IN=scripts/oth/tide/tide-4x4.glb] [OUT=src/assets/models/vehicles/tide.glb] [PREVIEW=<dir>]
# Blender space as carkit's: x right, +y FORWARD, z up; the ground at z 0. Metres.
import os, sys, math
import bpy, bmesh
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
FRONTEND = os.path.abspath(os.path.join(HERE, '..', '..'))
kw = dict(a.split('=', 1) for a in (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []) if '=' in a)
IN = os.path.abspath(kw.get('IN', os.path.join(HERE, 'tide', 'tide-4x4.glb')))
OUT = os.path.abspath(kw.get('OUT', os.path.join(FRONTEND, 'src', 'assets', 'models', 'vehicles', 'tide.glb')))
PREVIEW = kw.get('PREVIEW')
V = lambda *a: Vector(a)
gl = lambda v: [round(v[0], 5), round(v[2], 5), round(-v[1], 5)]          # a point in the file's space (glTF: y up, −z forward)
gld = lambda v: [round(v[0], 5), round(v[2], 5), round(-v[1], 5)]

# ------------------------------------------------------------------------------------------------ the model, turned
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=IN)
T = Matrix.Scale(-1, 4, (1, 0, 0)) @ Matrix.Rotation(math.pi, 4, 'Z')    # front to +y, then left ↔ right
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
for o in meshes:
    if o.data.users > 1: o.data = o.data.copy()                          # (the four wheels share one mesh in the file)
    mw = o.matrix_world.copy()
    o.parent = None; o.matrix_world = Matrix.Identity(4)
    o.data.transform(T @ mw)
    o.data.flip_normals()                                                 # (a mirror turns every face inside out)
for o in [o for o in bpy.data.objects if o.type != 'MESH']: bpy.data.objects.remove(o)
body = bpy.data.objects['body']; glass = bpy.data.objects['glass']
MAT_PAINT, MAT_GLASS = body.data.materials[0], glass.data.materials[0]

# ------------------------------------------------------------------------------------------------ the body's pieces
bm = bmesh.new(); bm.from_mesh(body.data); bm.faces.ensure_lookup_table()

def islands(bm):
    seen, out = set(), []
    for f in bm.faces:
        if f.index in seen: continue
        st, isl = [f], []; seen.add(f.index)
        while st:
            g = st.pop(); isl.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen: seen.add(h.index); st.append(h)
        out.append(isl)
    return out

def box(fs):
    vs = {v for f in fs for v in f.verts}
    lo = V(min(v.co.x for v in vs), min(v.co.y for v in vs), min(v.co.z for v in vs)); hi = V(max(v.co.x for v in vs), max(v.co.y for v in vs), max(v.co.z for v in vs))
    return lo, hi, vs

# THE DOORS' SEAMS (the texture's own lines, measured on the side): from y 0.484 (behind the hinges) back to −0.566
# (behind the handle), from 0.689 up to the roof's edge 1.965; above the belt (1.32) its front follows the A-pillar back
# to 0.36 at the top
DY0, DY1, DZ0, DZ1, BELT, DYT = -0.566, 0.484, 0.689, 1.965, 1.32, 0.36
front = lambda z: DY1 if z < BELT else DY1 - (z - BELT) * (DY1 - DYT) / (DZ1 - BELT)
def in_door(c): return abs(c.x) > 0.68 and DZ0 < c.z < DZ1 and DY0 < c.y < front(c.z)
# the side's long skins cross the seams: cut along them first
skin = [f for isl in islands(bm) for f in isl if (lambda b: b[1].x - b[0].x < 0.1 and abs(b[0].x + b[1].x) / 2 > 0.68 and b[0].y < DY1 and b[1].y > DY0)(box(isl))]
sk = set(skin)
for co, no in (((0, DY0, 0), (0, 1, 0)), ((0, DY1, 0), (0, 1, 0)), ((0, 0, DZ0), (0, 0, 1)), ((0, 0, DZ1), (0, 0, 1)),
               ((0, DY1, BELT), (0, DZ1 - BELT, DY1 - DYT))):
    geom = list({e for f in sk for e in f.edges}) + list({v for f in sk for v in f.verts}) + list(sk)
    r = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=Vector(no).normalized())
    sk = {f for f in bm.faces if f.is_valid and (f in sk or f in set(x for x in r['geom'] if isinstance(x, bmesh.types.BMFace)))}
    sk |= {f for e in r['geom_cut'] if isinstance(e, bmesh.types.BMEdge) for f in e.link_faces}
bm.faces.index_update(); bm.verts.index_update(); bm.faces.ensure_lookup_table(); bm.verts.ensure_lookup_table()

label = {}                                                                  # face index → its part
def put(fs, name):
    for f in fs: label[f.index] = name
ISL = islands(bm)
info = []
for isl in ISL:
    lo, hi, vs = box(isl); c = (lo + hi) / 2
    info.append((isl, lo, hi, c, vs))

def near(c, at, half): return all(abs(c[i] - at[i]) <= half[i] for i in range(3))
def inside(lo, hi, a, b): return all(a[i] <= lo[i] and hi[i] <= b[i] for i in range(3))

HUB = V(-0.39, 0.09, 1.22)                                                  # the steering wheel's middle (measured)
for isl, lo, hi, c, vs in info:
    if inside(lo, hi, HUB - V(0.21, 0.11, 0.2), HUB + V(0.21, 0.11, 0.2)): put(isl, 'steering_wheel')
    elif near(c, (-0.055, 0.015, 1.095), (0.03, 0.075, 0.125)): put(isl, 'gear_lever')
    elif near(c, (0.06, -0.075, 1.06), (0.03, 0.075, 0.1)): put(isl, 'lever_transfer')
    elif -0.55 < c.x < -0.22 and 0.25 < c.y < 0.5 and 0.75 < c.z < 1.15 and hi.x - lo.x < 0.08:
        put(isl, {0: 'pedal_clutch', 1: 'pedal_brake', 2: 'pedal_gas'}[min(range(3), key=lambda k: abs(c.x - (-0.48, -0.39, -0.29)[k]))])
    elif 0.45 < c.y < 0.7 and 1.38 < c.z < 1.62 and abs(c.x) < 0.65 and hi.x - lo.x < 0.6 and hi.z - lo.z < 0.3:
        put(isl, 'wiper_L' if c.x < -0.09 else 'wiper_R')
    elif min(abs(lo.x), abs(hi.x)) > 0.66 and lo.x * hi.x > 0 and DY0 - 0.01 < lo.y and hi.y < 0.47 and DZ0 - 0.02 < lo.z and hi.z < DZ1 + 0.02:
        put(isl, 'door_FL' if c.x < 0 else 'door_FR')
    elif isl[0] in skin or any(f in sk for f in isl):
        for f in isl:
            fc = f.calc_center_median()
            label[f.index] = ('door_FL' if fc.x < 0 else 'door_FR') if in_door(fc) else 'body'
    elif inside(lo, hi, V(-0.745, -1.93, 0.66), V(0.745, 0.62, 2.08)): put(isl, 'cab_interior')

# THE DIALS: the three faces in the cluster (flat, facing the driver at y 0.20) — the filled disc of each
DIALS = [('speed', V(-0.39, 0.20, 1.34), 0.07), ('rpm', V(-0.52, 0.20, 1.34), 0.04), ('fuel', V(-0.26, 0.20, 1.34), 0.04)]
dial_faces = []
for kind, at, r in DIALS:
    best, ba = None, 0
    for isl, lo, hi, c, vs in info:
        if hi.y - lo.y > 0.004 or abs(c.y - at.y) > 0.012 or abs(c.x - at.x) > 0.01 or abs(c.z - at.z) > 0.01: continue
        a = sum(f.calc_area() for f in isl) / (math.pi * r * r)
        if a > ba: best, ba = isl, a
    assert best and ba > 0.7, f'dial {kind}: no face ({ba:.2f})'
    dial_faces.append(best); put(best, f'dial_{len(dial_faces) - 1}')
    face_y = sum(v.co.y for f in best for v in f.verts) / sum(len(f.verts) for f in best)
    at.y = face_y

# ------------------------------------------------------------------------------------------------ the parts as objects
def part(name, faces_of):
    me = body.data.copy(); me.name = name; o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    b2 = bmesh.new(); b2.from_mesh(me); b2.faces.ensure_lookup_table()
    bmesh.ops.delete(b2, geom=[f for f in b2.faces if not faces_of(f.index)], context='FACES')
    b2.to_mesh(me); b2.free()
    return o
bm.to_mesh(body.data); bm.free()
names = sorted(set(label.values()) - {'body'})
parts = {n: part(n, lambda i, n=n: label.get(i) == n) for n in names}
b2 = bmesh.new(); b2.from_mesh(body.data); b2.faces.ensure_lookup_table()
bmesh.ops.delete(b2, geom=[f for f in b2.faces if label.get(f.index, 'body') != 'body'], context='FACES'); b2.to_mesh(body.data); b2.free()
for n, o in parts.items(): print(f'TIDE part {n}: {len(o.data.polygons)} faces')

def verts_of(o): return [v.co.copy() for v in o.data.vertices]
def end(o, axis, low=True, tol=0.015):
    vs = verts_of(o); k = min if low else max; e = k(v[axis] for v in vs)
    sel = [v for v in vs if abs(v[axis] - e) < tol]
    return sum(sel, Vector()) / len(sel)
def turned(v, axis, ang): return Matrix.Rotation(ang, 3, Vector(axis)) @ Vector((v[0], v[2], -v[1]))

movers = []
# PEDALS: each on the top of its arm, about x
for n in ('pedal_clutch', 'pedal_brake', 'pedal_gas'):
    o = parts[n]; piv = end(o, 2, low=False); pad = end(o, 2, low=True)
    o['pivot'] = gl(piv); o['axis'] = [1.0, 0.0, 0.0]
    assert turned(pad - piv, o['axis'], 0.3).z < -(pad - piv).y - 0.005, n
    movers.append(o)
# THE GEAR LEVER (its foot in the gaiter; an automatic's floor selector, as the off-roader's) and the TRANSFER lever
for n in ('gear_lever', 'lever_transfer'):
    o = parts[n]; foot = end(o, 2, low=True); knob = end(o, 2, low=False, tol=0.03)
    o['pivot'] = gl(foot); o['axis'] = [1.0, 0.0, 0.0]
    if n == 'gear_lever': o['knob'] = gl(knob); o['shift'] = 'autofloor'
    movers.append(o)
# THE WIPERS: about the windscreen's normal at the arm's foot; + lifts the blade up the glass
gb = bmesh.new(); gb.from_mesh(glass.data)
ws = [f for f in gb.faces if abs(f.calc_center_median().x) < 0.4 and f.calc_center_median().y > 0.3 and f.calc_center_median().z > 1.5]
wno = sum((f.normal for f in ws), Vector()).normalized(); gb.free()
if wno.y < 0: wno = -wno
for n in ('wiper_L', 'wiper_R'):
    o = parts[n]; vs = verts_of(o); piv = end(o, 2, low=True, tol=0.012)
    tip = max(vs, key=lambda v: (v - piv).length)
    ax = Vector((wno.x, wno.z, -wno.y))
    if turned(tip - piv, ax, 0.7).y < (tip - piv).z: ax = -ax
    assert turned(tip - piv, ax, 0.7).y > (tip - piv).z + 0.05, n
    o['pivot'] = gl(piv); o['axis'] = [round(c, 5) for c in ax]; movers.append(o)
# THE DIALS' FACES on the instrument canvas (cell k: 4 across, 2 down — Cockpit.ts) and their NEEDLES
gauges = []
for k, (kind, at, r) in enumerate(DIALS):
    o = parts[f'dial_{k}']; me = o.data
    uv = me.uv_layers[0]
    for lp in me.loops:
        p = me.vertices[lp.vertex_index].co; lx, lz = (p.x - at.x) / r, (p.z - at.z) / r
        uv.data[lp.index].uv = ((k % 4 + 0.5 + 0.5 * lx) / 4, 1 - (k // 4 + 0.5 - 0.5 * lz) / 2)
    a0, sw = (math.radians(225), math.radians(-270)) if kind != 'fuel' else (math.radians(150), math.radians(-120))
    mx = {'speed': 160, 'rpm': 6000, 'fuel': 1}[kind]
    gauges.append(dict(k=k, kind=kind, r=r, max=mx, unit='kmh' if kind == 'speed' else '', a0=round(a0, 4), sweep=round(sw, 4), face='black', red=5000 if kind == 'rpm' else 0))
    # the needle: a tapered pointer at rest on its zero, a hair in front of the face; its boss
    d_ = V(math.cos(a0), 0, math.sin(a0)); t_ = V(0, 1, 0).cross(d_).normalized(); cn = at + V(0, -0.007, 0)
    nb = bmesh.new()
    q = [cn - d_ * 0.22 * r - t_ * 0.07 * r, cn - d_ * 0.22 * r + t_ * 0.07 * r, cn + d_ * 0.86 * r + t_ * 0.02 * r, cn + d_ * 0.86 * r - t_ * 0.02 * r]
    vv = [nb.verts.new(p) for p in q] + [nb.verts.new(p - V(0, 0.002, 0)) for p in q]
    for f in ((0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)): nb.faces.new([vv[i] for i in f])
    bmesh.ops.recalc_face_normals(nb, faces=nb.faces[:])
    nme = bpy.data.meshes.new(f'needle_{kind}'); nb.to_mesh(nme); nb.free()
    nme.uv_layers.new(name='UVMap')                                       # (the loader wants a UV and a colour on every part)
    ca = nme.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER')
    for d in ca.data: d.color = (1, 1, 1, 1)
    nme.materials.append(bpy.data.materials.get('tide-needle') or (lambda m: (setattr(m, 'diffuse_color', (0.9, 0.25, 0.05, 1)), m)[1])(bpy.data.materials.new('tide-needle')))
    no = bpy.data.objects.new(f'needle_{kind}', nme); bpy.context.scene.collection.objects.link(no)
    no['pivot'] = gl(at); no['axis'] = [0.0, 0.0, 1.0]; no['sweep'] = round(sw, 4); no['max'] = mx; no['unit'] = gauges[-1]['unit']
    movers.append(no)
# THE DOORS: the panes in their windows go with them; the hinge on the front edge, half way up
gb = bmesh.new(); gb.from_mesh(glass.data); gb.faces.ensure_lookup_table(); panes = set()
for n, sx in (('door_FL', -1), ('door_FR', 1)):
    gi = [f.index for f in gb.faces if (lambda c: c.x * sx > 0.6 and DY0 < c.y < DY1 and c.z > 1.3)(f.calc_center_median())]
    pane = glass.data.copy(); po = bpy.data.objects.new(n + '_pane', pane); bpy.context.scene.collection.objects.link(po)
    p2 = bmesh.new(); p2.from_mesh(pane); p2.faces.ensure_lookup_table()
    bmesh.ops.delete(p2, geom=[f for f in p2.faces if f.index not in set(gi)], context='FACES'); p2.to_mesh(pane); p2.free()
    panes |= set(gi)
    d = parts[n]
    bpy.ops.object.select_all(action='DESELECT'); po.select_set(True); d.select_set(True); bpy.context.view_layer.objects.active = d
    bpy.ops.object.join(); d.name = n; d.data.name = n
    xo = max(abs(v.co.x) for v in d.data.vertices)
    d['hinge'] = gl(V(sx * xo, DY1, (DZ0 + BELT) / 2))
gone = [f for f in gb.faces if f.index in panes]
bmesh.ops.delete(gb, geom=gone, context='FACES'); gb.to_mesh(glass.data); gb.free()

# ------------------------------------------------------------------------------------------------ the wheels
wheels = []
for o in [o for o in bpy.data.objects if o.name.startswith(('wheel-', 'front-', 'back-'))]:
    pass
groups = {}
for o in [o for o in bpy.data.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0].name == 'tide-4x4-wheels']:
    c = sum((v.co for v in o.data.vertices), Vector()) / len(o.data.vertices)
    key = ('F' if c.y > 0 else 'R') + ('L' if c.x < 0 else 'R')
    groups.setdefault(key, []).append(o)
for key, objs in sorted(groups.items()):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    w = objs[0]; w.name = w.data.name = f'wheel_{key}'
    vs = [v.co for v in w.data.vertices]
    hub = V((min(v.x for v in vs) + max(v.x for v in vs)) / 2, (min(v.y for v in vs) + max(v.y for v in vs)) / 2, (min(v.z for v in vs) + max(v.z for v in vs)) / 2)
    w.data.transform(Matrix.Translation(-hub)); w.location = hub
    w['rim'] = 0.55; wheels.append(w)
TYRE_R = max(v.co.z for v in wheels[0].data.vertices)

# ------------------------------------------------------------------------------------------------ THE SCALE
# (2026-12-18 — the user: "the car is small for the human … he sits behind the seat, his leg showing outside; make the
#  car's size suitable for a human — don't make the human small"): × SCALE, the size its own file says it was made for
#  (the scene's `sizeMul`, 1.096): a body 1.81 m wide, a Defender 90's. Every part, every pivot, hinge and knob with it.
S = float(kw.get('SCALE', 1.096))
# THE DRIVER'S SEAT, measured (before the scale; scaled below): the cushion's top under the hips, the back's front face
cabo = bpy.data.objects['cab_interior']
cush = [v.co for v in cabo.data.vertices if -0.56 < v.co.x < -0.28 and -0.2 < v.co.y < 0.15 and 0.8 < v.co.z < 0.97]
back = [v.co for v in cabo.data.vertices if -0.56 < v.co.x < -0.28 and -0.4 < v.co.y < -0.15 and 1.0 < v.co.z < 1.35]
SEAT_TOP, BACK_Y = max(v.z for v in cush), max(v.y for v in back)
HIP_Y0, HIP_Z0 = SEAT_TOP + 0.06, BACK_Y + 0.14                          # (the hip joint over the cushion, ahead of the back)
SW = bpy.data.objects['steering_wheel']; swv = [v.co for v in SW.data.vertices]
HUB_Y0 = (min(v.y for v in swv) + max(v.y for v in swv)) / 2
for o in [o for o in bpy.data.objects if o.type == 'MESH']:
    o.data.transform(Matrix.Scale(S, 4)); o.location = o.location * S
    for k in ('hinge', 'pivot', 'knob'):
        if k in o: o[k] = [round(c * S, 5) for c in o[k]]
for g_ in gauges: g_['r'] = round(g_['r'] * S, 4)
TYRE_R *= S

# ------------------------------------------------------------------------------------------------ THE ROUNDED SHELL
# (2026-12-19 — the user: "the side and boxy parts soft, like border-radius"; their example dune-38.glb): the file's
# outer skin of butted slabs replaced by rounded solid blocks drawn to its measures — scripts/oth/tide_shell.py. SHELL=0:
# the file's own skin.
if kw.get('SHELL', '0') == '1':                            # (off: the user dropped the rounded shell, 2026-12-19)
    sys.path.insert(0, HERE)
    import tide_shell
    tide_shell.build(S, DY0 * S, DY1 * S, DZ0 * S, DZ1 * S, BELT * S, DYT * S, log=lambda *a: print('TIDE', *a))

# ------------------------------------------------------------------------------------------------ ROUNDED
# (2026-12-19 — the user: "make this car a bit rounded, now all sides are boxy"): the shell's hard edges — the body's
# and the doors' (never the cabin, the wheels, the glass) — bevelled ROUND=<m> (8 cm; 0 none) in 3 steps — the long edges where two
# faces meet at more than 40° —, clamped where pieces are small; smooth on the rounding only, the panels flat.
RND = float(kw.get('ROUND', 0))       # (OFF — 2026-12-19, the user: "what do you mean by roundness … all same, lots of
#  unfinished parts … check the softness it has, I need that": its softness is its NORMALS, below; the bevel left a slit)
if RND > 0:
    for o in [body, bpy.data.objects['door_FL'], bpy.data.objects['door_FR']]:
        # (welded first: the file's corners are split — each face its own vertices at a hard edge, which a bevel
        #  sees as open borders and leaves square; the UVs stay the loops')
        bw = bmesh.new(); bw.from_mesh(o.data); bmesh.ops.remove_doubles(bw, verts=bw.verts, dist=0.0006)
        # (only the bodywork's LONG edges — the panels' corners, the roof's, the bonnet's, the wings': ≥ 12 cm, the faces
        #  meeting at > 40°; the trim, grille, lamps and handles as they were — what kept it from doubling in size)
        bwt = bw.edges.layers.float.get('bevel_weight_edge') or bw.edges.layers.float.new('bevel_weight_edge')
        k = 0
        for e in bw.edges:
            if len(e.link_faces) == 2 and e.calc_length() >= 0.12 and e.calc_face_angle(0) > math.radians(40): e[bwt] = 1.0; k += 1
            elif len(e.link_faces) != 2 or e.calc_face_angle(0) > math.radians(30): e.smooth = False   # (the rest's hard edges kept hard)
        bw.to_mesh(o.data); bw.free()
        m = o.modifiers.new('round', 'BEVEL')
        m.width = RND; m.segments = 3; m.limit_method = 'WEIGHT'
        m.use_clamp_overlap = True; m.miter_outer = 'MITER_ARC'; m.profile = 0.5
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier='round')
        # (the bevel's new faces turned as their neighbours: a weld where the file's skins met left some wound inward —
        #  drawn one-sided, a hole in the side)
        bw = bmesh.new(); bw.from_mesh(o.data); bmesh.ops.recalc_face_normals(bw, faces=bw.faces); bw.to_mesh(o.data); bw.free()
        # (shaded smooth only on the ROUNDING — the bevel's thin strips, ~RND/3 across; every panel flat as it was, or its
        #  light smeared across it in streaks)
        for p in o.data.polygons:
            vs = [o.data.vertices[i].co for i in p.vertices]
            longest = max((vs[i] - vs[i - 1]).length for i in range(len(vs)))
            p.use_smooth = longest > 0 and p.area / longest < RND * 0.45
        print('TIDE rounded', o.name, k, 'edges,', len(o.data.polygons), 'faces')

# ------------------------------------------------------------------------------------------------ ITS OWN SOFTNESS
# (2026-12-19 — the user, with a picture of it in its maker's viewer: "check the softness it has, I need that"): the
# file's NORMALS are smoothed right round its edges (56° off flat on average) — what makes its boxes read soft and
# rounded; the cutting here (the mirror, the seams, the parts) left them flat (9°). Copied back from the file itself,
# turned and scaled as the parts were: each corner of each part takes the normal of the file's face it came from.
# (OFF: tried 2026-12-19 and wrong — the file's own normals are as crisp as ours (its picture's softness is its viewer's
#  light); copied over the cut parts they garbled the shading. SOFT=1 copies them.)
if kw.get('SOFT') == '1':
    src_before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=IN)
    srcs = [o for o in set(bpy.data.objects) - src_before if o.type == 'MESH']
    for o in srcs:
        if o.data.users > 1: o.data = o.data.copy()
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = Matrix.Identity(4)
        o.data.transform(Matrix.Scale(S, 4) @ T @ mw)       # (the mirror's determinant turns its normals with it)
    for o in [o for o in set(bpy.data.objects) - src_before if o.type != 'MESH']: bpy.data.objects.remove(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in srcs: o.select_set(True)
    bpy.context.view_layer.objects.active = srcs[0]
    bpy.ops.object.join()
    SRC = bpy.context.view_layer.objects.active; SRC.name = 'tide_source'
    soft = [o for o in bpy.data.objects if o.type == 'MESH' and o is not SRC and not o.name.startswith(('dial_', 'needle_'))]
    for o in soft:
        m = o.modifiers.new('soft', 'DATA_TRANSFER')
        m.object = SRC; m.use_loop_data = True; m.data_types_loops = {'CUSTOM_NORMAL'}; m.loop_mapping = 'POLYINTERP_NEAREST'
        m.use_max_distance = True; m.max_distance = 0.01
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier='soft')
    bpy.data.objects.remove(SRC)
    print('TIDE soft normals on', len(soft), 'parts')

# ------------------------------------------------------------------------------------------------ THE LAMPS' LENSES
# (2026-12-19 — the user: "fix the headlight and brake: exactly at its position and exactly its shape, the light as
# the original"): the game draws a car's light ON ITS OWN LENS FACES, found by name (loadModels `lensKind`) — the file
# names none, so it had no lamps (its beams from the nose's corners, no glow). Its lenses, measured off its faces: the
# HEAD LAMPS the round cream glass (r ≈ 0.092, in a chrome bezel) at x ±0.626, 1.077 up, on the grille's face; the BRAKE LIGHTS the round
# red lenses (r ≈ 0.055) at x ±0.81, 1.262 up, on the back (the lower red and pale squares are the tail and reversing
# lamps). Those faces — by place, facing out, the lens's own colour — split off as `head_lamp_L|R`, `brake_light_L|R`.
img_ = next(n.image for n in body.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE'); IW, IH = img_.size; IPX = img_.pixels[:]
def texel_(uv):
    x = int((uv[0] % 1.0) * (IW - 1)); y = int((uv[1] % 1.0) * (IH - 1)); i = (y * IW + x) * 4
    return Vector((IPX[i], IPX[i + 1], IPX[i + 2]))
# (the head lamp's glass the domed cream disc and its rounded rim — r < 0.095; the duller ring round it is its chrome bezel)
LENS = [('head_lamp', 1, 1.077, 0.626, 0.095, Vector((1.0, 0.96, 0.84)), 0.6), ('brake_light', -1, 1.262, 0.81, 0.065, Vector((0.72, 0.18, 0.23)), 0.7)]
lb = bmesh.new(); lb.from_mesh(body.data); lb.faces.ensure_lookup_table(); uvl_ = lb.loops.layers.uv.active
taken = {}
for name, fwd, zc, xc, rad, ref, ny in LENS:
    for sx, side in ((-1, 'L'), (1, 'R')):
        sel = []
        for f in lb.faces:
            c = f.calc_center_median()
            if f.normal.y * fwd < ny or c.y * fwd < 1.9: continue
            if math.hypot(c.x - sx * xc, c.z - zc) > rad: continue
            col = sum((texel_(l[uvl_].uv) for l in f.loops), Vector()) / len(f.loops)
            if (col - ref).length < 0.18: sel.append(f.index)
        assert len(sel) >= 6, (name, side, len(sel))
        taken[f'{name}_{side}'] = sel
lb.free()
for nm, sel in taken.items():
    me = body.data.copy(); o = bpy.data.objects.new(nm, me); bpy.context.scene.collection.objects.link(o); o.matrix_world = body.matrix_world
    b2 = bmesh.new(); b2.from_mesh(me); b2.faces.ensure_lookup_table(); keep = set(sel)
    bmesh.ops.delete(b2, geom=[f for f in b2.faces if f.index not in keep], context='FACES'); b2.to_mesh(me); b2.free()
    vs = [v.co for v in me.vertices]
    print('TIDE lens', nm, len(me.polygons), 'faces', [round(min(v[i] for v in vs), 3) for i in range(3)], [round(max(v[i] for v in vs), 3) for i in range(3)])
b3 = bmesh.new(); b3.from_mesh(body.data); b3.faces.ensure_lookup_table(); gone_ = {i for s in taken.values() for i in s}
bmesh.ops.delete(b3, geom=[f for f in b3.faces if f.index in gone_], context='FACES'); b3.to_mesh(body.data); b3.free()

# ------------------------------------------------------------------------------------------------ the numbers, the files
allp = [body, glass] + [parts[n] for n in names if n in bpy.data.objects] + movers + wheels
allp = [o for o in bpy.data.objects if o.type == 'MESH' and not o.name.endswith('_pane')]
bpy.context.view_layer.update()
lo, hi = V(1e9, 1e9, 1e9), V(-1e9, -1e9, -1e9)
for o in [body, bpy.data.objects['door_FL'], bpy.data.objects['door_FR']] + wheels:
    for v in o.data.vertices:
        w_ = o.matrix_world @ v.co; lo = Vector(map(min, lo, w_)); hi = Vector(map(max, hi, w_))
hip = HIP_Y0 * S
nums = dict(length=round(hi.y - lo.y, 4), hip=round(hip, 3), seatHip=round(HIP_Y0 * S, 3), seatBehind=round((HUB_Y0 - HIP_Z0) * S, 3), roofInner=round(hi.z - 0.08, 3), tyre=round(TYRE_R, 3),
            wheelPos=[gl(w.location) for w in wheels], gauges=gauges, hinges={n: list(bpy.data.objects[n]['hinge']) for n in ('door_FL', 'door_FR')}, pivots={o.name: list(o['pivot']) for o in movers})
print('TIDE', nums)
if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(PREVIEW, 'tide.blend'))
# BAKED AMBIENT OCCLUSION (2026-12-18 — the user: "use baked ambient occlusion"): Cycles' AO per corner into the vertex
# colours, every part in place (the doors shut: their gaps dark), kept soft (the game's light does the rest) — the loader
# multiplies them into each part's colour (the scene's `vertex_ao` extra). Nothing else: no dust, no grime, no mud.
# (OFF since the same evening — the user: "I want it to be like this, don't add anything else; the ambient occlusion,
#  remove it": its own texture alone. AO=1 bakes it again.)
if kw.get('AO') == '1':
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = int(kw.get('AOS', 32))
    if sc.world is None: sc.world = bpy.data.worlds.new('ao')
    sc.world.light_settings.distance = 0.5
    sc.render.bake.target = 'VERTEX_COLORS'
    aod = [o for o in allp if o.type == 'MESH' and o.name != 'glass' and not o.name.startswith(('dial_', 'needle_'))]
    for o in aod:
        if 'Col' not in o.data.color_attributes: o.data.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        o.data.color_attributes.active_color = o.data.color_attributes['Col']; o.data.color_attributes.render_color_index = o.data.color_attributes.find('Col')
    for o in aod:
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.bake(type='AO')
    for o in aod:
        col = o.data.color_attributes['Col'].data
        for c in col:
            a = 0.5 + 0.5 * min(1.0, c.color[0] * 1.15) ** 1.3
            c.color = (a, a, a, 1.0)
    for o in allp:                                                            # (the rest — glass, dials, needles — white)
        if o in aod or o.type != 'MESH': continue
        ca = o.data.color_attributes.get('Col') or o.data.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        for c in ca.data: c.color = (1, 1, 1, 1)
        o.data.color_attributes.active_color = ca
    sc['vertex_ao'] = 1
    print('TIDE baked AO on', len(aod), 'parts')
sys.path.insert(0, HERE)
from assetkit import patch_gltf_vertex_colors
patch_gltf_vertex_colors()
bpy.ops.object.select_all(action='DESELECT')
for o in allp: o.select_set(True)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True, export_normals=True, export_texcoords=True,
                          export_materials='EXPORT', export_apply=True, export_extras=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                          export_active_vertex_color_when_no_material=True)
print('TIDE wrote', OUT, os.path.getsize(OUT))
