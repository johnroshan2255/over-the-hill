# OVERHILL — THE DUNE (2026-12-19 — the user: "add one new car model in the game (dune-38.glb, dune-38.m.glb), for the
# phone and every device; its lights matching, and everything the other cars have: wiper, silencer position and all;
# the car's size in ratio with the human"): a bought-in model (scripts/oth/dune/dune-38.glb — the PC's — and
# dune-38.m.glb — the phones') rigged as the game's cars are (carkit.py's parts, read by assets/loadModels.ts), as the
# Tide is (tide.py):
#   - turned to face +y (the file faces −y); a LEFT-HAND drive already — no mirror;
#   - its FOUR DOORS cut out of the side along their seams (`door_FL|FR|RL|RR`, a `hinge` extra on the front edge of
#     each; their panes with them; the rear ones round the wheel arch), the openings onto the cabin it already has;
#   - its own cabin (benches, dash, column, floor) as `cab_interior` — drawn, not in the collider; the FRONT BENCH 20 cm
#     back (`BENCH`): in the file its backrest is 21 cm behind the wheel's hub — no room for a man between them;
#   - its own steering wheel, pedals (`pedal_clutch|brake|gas`), gear lever (a manual's floor shift) and the two
#     wipers hung from the windscreen's top (`wiper_L|R`) on their pivots (`pivot` / `axis`);
#   - its three dial faces made the game's (`dial_k`: UVs on the instrument canvas, Cockpit.ts) with NEEDLES;
#   - its lamps' own lenses by name (`head_lamp_L|R` — the white glass in its bezel; `brake_light_L|R` — the red top
#     half of the round back lamp, the amber half below it the indicator);
#   - the wheels at their hubs (`wheel_FL` …, `rim`); × SCALE, the size its own file was made for (`sizeMul`).
#   blender -b --factory-startup --python scripts/oth/dune.py -- [IN=scripts/oth/dune/dune-38.glb] [OUT=src/assets/models/vehicles/dune.glb] [PREVIEW=<dir>]
# Blender space as carkit's: x right, +y FORWARD, z up; the ground at z 0. Metres.
import os, sys, math
import bpy, bmesh
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
FRONTEND = os.path.abspath(os.path.join(HERE, '..', '..'))
kw = dict(a.split('=', 1) for a in (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []) if '=' in a)
IN = os.path.abspath(kw.get('IN', os.path.join(HERE, 'dune', 'dune-38.glb')))
OUT = os.path.abspath(kw.get('OUT', os.path.join(FRONTEND, 'src', 'assets', 'models', 'vehicles', 'dune.glb')))
PREVIEW = kw.get('PREVIEW')
V = lambda *a: Vector(a)
gl = lambda v: [round(v[0], 5), round(v[2], 5), round(-v[1], 5)]          # a point in the file's space (glTF: y up, −z forward)
log = lambda *a: print('DUNE', *a)

# ------------------------------------------------------------------------------------------------ the model, turned
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=IN)
SIZE_MUL = bpy.context.scene.get('sizeMul', 1.0)
T = Matrix.Rotation(math.pi, 4, 'Z')                                      # front to +y (a left-hand drive as it is)
for o in [o for o in bpy.data.objects if o.type == 'MESH']:
    if o.data.users > 1: o.data = o.data.copy()
    mw = o.matrix_world.copy()
    o.parent = None; o.matrix_world = Matrix.Identity(4)
    o.data.transform(T @ mw)
for o in [o for o in bpy.data.objects if o.type != 'MESH']: bpy.data.objects.remove(o)
body = bpy.data.objects['body']; glass = bpy.data.objects['glass']

# ------------------------------------------------------------------------------------------------ the body's pieces
# (the file's corners are split — each face its own vertices at a hard edge: its pieces found on a WELDED copy, each
#  face carrying its piece's number through the cuts below; the mesh itself never welded — its normals kept)
bm = bmesh.new(); bm.from_mesh(body.data); bm.faces.ensure_lookup_table()
ISL_L = bm.faces.layers.int.new('isl')
bw = bm.copy(); oid = bw.faces.layers.int.new('oid')
for f in bw.faces: f[oid] = f.index
bmesh.ops.remove_doubles(bw, verts=bw.verts, dist=0.0006)
seen, n_isl = set(), 0
for f in bw.faces:
    if f.index in seen: continue
    st = [f]; seen.add(f.index)
    while st:
        g = st.pop(); bm.faces[g[oid]][ISL_L] = n_isl
        for e in g.edges:
            for h in e.link_faces:
                if h.index not in seen: seen.add(h.index); st.append(h)
    n_isl += 1
bw.free()

def islands():
    d = {}
    for f in bm.faces: d.setdefault(f[ISL_L], []).append(f)
    return list(d.values())
def box(fs):
    vs = {v for f in fs for v in f.verts}
    lo = V(min(v.co.x for v in vs), min(v.co.y for v in vs), min(v.co.z for v in vs)); hi = V(max(v.co.x for v in vs), max(v.co.y for v in vs), max(v.co.z for v in vs))
    return lo, hi, vs

# THE DOORS' SEAMS (the texture's own lines, measured on the side — an orthographic shot on a 10 cm grid): the front door
# from y 0.597 (its hinges' line) back to −0.25 (the B-pillar, the rear door's hinges), from the sill 0.585 up to the
# roof's drip 1.665; over the belt (1.30) its front follows the windscreen's pillar back to 0.36 at the top. The rear
# door from −0.25 back to −0.975 (between its window and the quarter light) — below 0.965 round the wheel arch's lip
# (where the side's skin meets the fender, ray-measured every 2.5 cm).
DY1, DYM, DYR, DZ0, DZ1, BELT, DYT = 0.597, -0.25, -0.975, 0.585, 1.665, 1.30, 0.36
ARCH = [(0.585, -0.69), (0.68, -0.69), (0.70, -0.715), (0.75, -0.72), (0.80, -0.75), (0.85, -0.78), (0.88, -0.81), (0.90, -0.84), (0.93, -0.90), (0.95, -0.93), (0.965, -0.975)]
def front_y(z): return DY1 if z < BELT else DY1 - (z - BELT) * (DY1 - DYT) / (DZ1 - BELT)
def rear_y(z):
    if z >= ARCH[-1][0]: return DYR
    for (z0, y0), (z1, y1) in zip(ARCH, ARCH[1:]):
        if z <= z1: return y0 + (y1 - y0) * max(0.0, (z - z0) / (z1 - z0))
    return DYR
def which_door(p, tol=0.0):
    """'F' / 'R' — the front or rear door's shape (y, z) that p is in; '' none."""
    if not (DZ0 - tol <= p.z <= DZ1 + tol): return ''
    if DYM - tol <= p.y <= front_y(p.z) + tol: return 'F'
    if rear_y(p.z) - tol <= p.y <= DYM + tol: return 'R'
    return ''
def door_name(p, k): return f'door_{k}{"L" if p.x < 0 else "R"}'

# the side's skins cross the seams: cut along them first (each face keeps its piece's number)
skin_ids = set()
for isl in islands():
    lo, hi, _ = box(isl); c = (lo + hi) / 2
    if hi.x - lo.x < 0.1 and abs(c.x) > 0.54 and lo.y < DY1 and hi.y > DYR and hi.z > DZ0 and lo.z < DZ1: skin_ids.add(isl[0][ISL_L])
for co, no in (((0, DY1, 0), (0, 1, 0)), ((0, DYM, 0), (0, 1, 0)), ((0, DYR, 0), (0, 1, 0)), ((0, 0, DZ0), (0, 0, 1)), ((0, 0, DZ1), (0, 0, 1)),
               ((0, 0, BELT), (0, 0, 1)), ((0, DY1, BELT), (0, DZ1 - BELT, DY1 - DYT))):
    sk = [f for f in bm.faces if f[ISL_L] in skin_ids]
    geom = list({e for f in sk for e in f.edges}) + list({v for f in sk for v in f.verts}) + sk
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=Vector(no).normalized())
bm.faces.index_update(); bm.verts.index_update(); bm.faces.ensure_lookup_table(); bm.verts.ensure_lookup_table()

label = {}                                                                  # face index → its part
def put(fs, name):
    for f in fs: label[f.index] = name
def near(c, at, half): return all(abs(c[i] - at[i]) <= half[i] for i in range(3))
def inside(lo, hi, a, b): return all(a[i] <= lo[i] and hi[i] <= b[i] for i in range(3))

HUB = V(-0.279, 0.183, 1.066)                                               # the steering wheel's middle (measured)
BENCH = float(kw.get('BENCH', 0.2))                                         # the front bench moved back (m)
bench = []
for isl in islands():
    lo, hi, vs = box(isl); c = (lo + hi) / 2
    if inside(lo, hi, HUB - V(0.2, 0.1, 0.19), HUB + V(0.2, 0.1, 0.19)): put(isl, 'steering_wheel')
    elif near(c, (0, 0.266, 0.854), (0.02, 0.08, 0.125)) or near(c, (0, 0.195, 0.962), (0.035, 0.035, 0.035)): put(isl, 'gear_lever')
    elif -0.45 < c.x < -0.14 and 0.40 < c.y < 0.60 and 0.65 < c.z < 0.95 and hi.x - lo.x < 0.08:
        put(isl, {0: 'pedal_clutch', 1: 'pedal_brake', 2: 'pedal_gas'}[min(range(3), key=lambda k: abs(c.x - (-0.391, -0.285, -0.185)[k]))])
    elif 0.08 < abs(c.x) < 0.48 and 0.42 < c.y < 0.58 and 1.54 < c.z < 1.73 and hi.x - lo.x < 0.36 and hi.z - lo.z < 0.13:
        put(isl, 'wiper_L' if c.x < 0 else 'wiper_R')                      # (its boss, its arm, its blade)
    elif isl[0][ISL_L] in skin_ids:
        for f in isl:
            fc = f.calc_center_median(); k = which_door(fc)
            label[f.index] = door_name(fc, k) if k and 0.53 < abs(fc.x) < 0.72 else 'body'
    elif all(0.45 < abs(v.co.x) < 0.72 for v in vs) and lo.x * hi.x > 0 and len({which_door(v.co, 0.01) for v in vs}) == 1 and which_door(vs.__iter__().__next__().co, 0.01):
        put(isl, door_name(c, which_door(next(iter(vs)).co, 0.01)))        # (a door's card, armrest, handles, crank)
    elif inside(lo, hi, V(-0.53, -0.16, 0.60), V(0.53, 0.29, 1.26)) and lo.y < 0.12:   # THE FRONT BENCH: back BENCH m (not the column's stalks)
        put(isl, 'cab_interior'); bench.append(isl)
    elif inside(lo, hi, V(-0.62, -1.46, 0.50), V(0.62, 0.62, 1.78)): put(isl, 'cab_interior')    # (under the roof: its hatch on top the body's)
# the bench's backrest's front and cushion's top, measured before it moves
cush = [v.co.z for isl in bench for f in isl for v in f.verts if v.co.y > 0.0 and v.co.z < 0.95]
back = [v.co.y for isl in bench for f in isl for v in f.verts if v.co.z > 0.95 and v.co.y < 0.0]
SEAT_TOP, BACK_Y = max(cush), max(back) - BENCH
for v in {v for isl in bench for f in isl for v in f.verts}: v.co.y -= BENCH
log('bench: cushion top', round(SEAT_TOP, 3), 'backrest front', round(BACK_Y, 3), len(bench), 'pieces moved back', BENCH)

# THE DIALS: the three faces in the cluster (facing the driver at y 0.381) — the filled disc of each
DIALS = [('speed', V(-0.255, 0.381, 1.146), 0.071), ('rpm', V(-0.385, 0.381, 1.146), 0.044), ('fuel', V(-0.126, 0.381, 1.146), 0.044)]
dial_faces = []
for kind, at, r in DIALS:
    best, ba = None, 0
    for isl in islands():
        lo, hi, vs = box(isl); c = (lo + hi) / 2
        if hi.y - lo.y > 0.02 or abs(c.y - at.y) > 0.012 or abs(c.x - at.x) > 0.01 or abs(c.z - at.z) > 0.01: continue
        a = sum(f.calc_area() for f in isl) / (math.pi * r * r)
        if a > ba: best, ba = isl, a
    assert best and ba > 0.7, f'dial {kind}: no face ({ba:.2f})'
    dial_faces.append(best); put(best, f'dial_{len(dial_faces) - 1}')
    at.y = min(v.co.y for f in best for v in f.verts)                       # (its front: the needle a hair before it)

# ------------------------------------------------------------------------------------------------ the parts as objects
bm.faces.layers.int.remove(ISL_L)
bm.to_mesh(body.data); bm.free()
def part(name, faces_of):
    me = body.data.copy(); me.name = name; o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    b2 = bmesh.new(); b2.from_mesh(me); b2.faces.ensure_lookup_table()
    bmesh.ops.delete(b2, geom=[f for f in b2.faces if not faces_of(f.index)], context='FACES')
    b2.to_mesh(me); b2.free()
    return o
names = sorted(set(label.values()) - {'body'})
parts = {n: part(n, lambda i, n=n: label.get(i) == n) for n in names}
b2 = bmesh.new(); b2.from_mesh(body.data); b2.faces.ensure_lookup_table()
bmesh.ops.delete(b2, geom=[f for f in b2.faces if label.get(f.index, 'body') != 'body'], context='FACES'); b2.to_mesh(body.data); b2.free()
for n, o in parts.items(): log(f'part {n}: {len(o.data.polygons)} faces')
for n in ('steering_wheel', 'gear_lever', 'pedal_clutch', 'pedal_brake', 'pedal_gas', 'wiper_L', 'wiper_R', 'door_FL', 'door_FR', 'door_RL', 'door_RR', 'cab_interior'):
    assert n in parts, f'no {n}'

def verts_of(o): return [v.co.copy() for v in o.data.vertices]
def end(o, axis, low=True, tol=0.015):
    vs = verts_of(o); k = min if low else max; e = k(v[axis] for v in vs)
    sel = [v for v in vs if abs(v[axis] - e) < tol]
    return sum(sel, Vector()) / len(sel)
def turned(v, axis, ang): return Matrix.Rotation(ang, 3, Vector(axis)) @ Vector((v[0], v[2], -v[1]))

movers = []
# PEDALS: each hung from the top of its arm, about x; pressed, the pad goes forward
for n in ('pedal_clutch', 'pedal_brake', 'pedal_gas'):
    o = parts[n]; piv = end(o, 2, low=False); pad = end(o, 2, low=True)
    o['pivot'] = gl(piv); o['axis'] = [1.0, 0.0, 0.0]
    assert turned(pad - piv, o['axis'], 0.3).z < -(pad - piv).y - 0.005, n
    movers.append(o)
# THE GEAR LEVER: its foot in the boot on the floor, leaning back to the bench; a manual's floor shift
o = parts['gear_lever']; foot = end(o, 2, low=True); knob = end(o, 2, low=False, tol=0.03)
o['pivot'] = gl(foot); o['axis'] = [1.0, 0.0, 0.0]; o['knob'] = gl(knob); o['shift'] = 'floor'; movers.append(o)
# THE WIPERS: HUNG from the windscreen's top (their bosses at z 1.695), about the windscreen's normal; + sweeps the
# blade DOWN across the glass from where it rests along the top
gb = bmesh.new(); gb.from_mesh(glass.data)
ws = [f for f in gb.faces if abs(f.calc_center_median().x) < 0.4 and f.calc_center_median().y > 0.3 and f.calc_center_median().z > 1.4]
wno = sum((f.normal * f.calc_area() for f in ws), Vector()).normalized(); gb.free()
if wno.y < 0: wno = -wno
for n in ('wiper_L', 'wiper_R'):
    o = parts[n]; vs = verts_of(o); piv = end(o, 2, low=False, tol=0.02)
    tip = max(vs, key=lambda v: (v - piv).length)
    ax = Vector((wno.x, wno.z, -wno.y))
    if turned(tip - piv, ax, 0.7).y > (tip - piv).z: ax = -ax
    assert turned(tip - piv, ax, 0.7).y < (tip - piv).z - 0.05, n
    o['pivot'] = gl(piv); o['axis'] = [round(c, 5) for c in ax]; movers.append(o)
    log('wiper', n, 'pivot', gl(piv), 'reach', round((tip - piv).length, 3))
# THE DIALS' FACES on the instrument canvas (cell k: 4 across, 2 down — Cockpit.ts) and their NEEDLES
gauges = []
for k, (kind, at, r) in enumerate(DIALS):
    o = parts[f'dial_{k}']; me = o.data
    uv = me.uv_layers[0]
    for lp in me.loops:
        p = me.vertices[lp.vertex_index].co; lx, lz = (p.x - at.x) / r, (p.z - at.z) / r
        uv.data[lp.index].uv = ((k % 4 + 0.5 + 0.5 * lx) / 4, 1 - (k // 4 + 0.5 - 0.5 * lz) / 2)
    a0, sw = (math.radians(225), math.radians(-270)) if kind != 'fuel' else (math.radians(150), math.radians(-120))
    mx = {'speed': 140, 'rpm': 5000, 'fuel': 1}[kind]
    gauges.append(dict(k=k, kind=kind, r=r, max=mx, unit='kmh' if kind == 'speed' else '', a0=round(a0, 4), sweep=round(sw, 4), face='black', red=4000 if kind == 'rpm' else 0))
    d_ = V(math.cos(a0), 0, math.sin(a0)); t_ = V(0, 1, 0).cross(d_).normalized(); cn = at + V(0, -0.004, 0)
    nb = bmesh.new()
    q = [cn - d_ * 0.22 * r - t_ * 0.07 * r, cn - d_ * 0.22 * r + t_ * 0.07 * r, cn + d_ * 0.86 * r + t_ * 0.02 * r, cn + d_ * 0.86 * r - t_ * 0.02 * r]
    vv = [nb.verts.new(p) for p in q] + [nb.verts.new(p - V(0, 0.002, 0)) for p in q]
    for f in ((0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)): nb.faces.new([vv[i] for i in f])
    bmesh.ops.recalc_face_normals(nb, faces=nb.faces[:])
    nme = bpy.data.meshes.new(f'needle_{kind}'); nb.to_mesh(nme); nb.free()
    nme.uv_layers.new(name='UVMap')
    ca = nme.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER')
    for d in ca.data: d.color = (1, 1, 1, 1)
    nme.materials.append(bpy.data.materials.get('dune-needle') or (lambda m: (setattr(m, 'diffuse_color', (0.9, 0.25, 0.05, 1)), m)[1])(bpy.data.materials.new('dune-needle')))
    no = bpy.data.objects.new(f'needle_{kind}', nme); bpy.context.scene.collection.objects.link(no)
    no['pivot'] = gl(at); no['axis'] = [0.0, 0.0, 1.0]; no['sweep'] = round(sw, 4); no['max'] = mx; no['unit'] = gauges[-1]['unit']
    movers.append(no)
# THE DOORS: the panes in their windows go with them; the hinge on each one's front edge, half way up below the belt
gb = bmesh.new(); gb.from_mesh(glass.data); gb.faces.ensure_lookup_table(); panes = set()
for n in ('door_FL', 'door_FR', 'door_RL', 'door_RR'):
    sx, k = (-1 if n.endswith('L') else 1), n[5]
    gi = {f.index for f in gb.faces if (lambda c: c.x * sx > 0.55 and c.z > 1.3 and which_door(c) == k)(f.calc_center_median())}
    pane = glass.data.copy(); po = bpy.data.objects.new(n + '_pane', pane); bpy.context.scene.collection.objects.link(po)
    p2 = bmesh.new(); p2.from_mesh(pane); p2.faces.ensure_lookup_table()
    bmesh.ops.delete(p2, geom=[f for f in p2.faces if f.index not in gi], context='FACES'); p2.to_mesh(pane); p2.free()
    panes |= gi
    d = parts[n]
    bpy.ops.object.select_all(action='DESELECT'); po.select_set(True); d.select_set(True); bpy.context.view_layer.objects.active = d
    bpy.ops.object.join(); d.name = n; d.data.name = n
    xo = max(abs(v.co.x) for v in d.data.vertices if v.co.z < BELT)
    d['hinge'] = gl(V(sx * xo, DY1 if k == 'F' else DYM, (DZ0 + BELT) / 2))
    log('door', n, len(gi), 'pane faces', len(d.data.polygons), 'faces, hinge', d['hinge'])
bmesh.ops.delete(gb, geom=[f for f in gb.faces if f.index in panes], context='FACES'); gb.to_mesh(glass.data); gb.free()

# ------------------------------------------------------------------------------------------------ the wheels
groups = {}
for o in [o for o in bpy.data.objects if o.type == 'MESH' and o.data.materials and o.data.materials[0].name == 'dune-38-wheels']:
    c = sum((v.co for v in o.data.vertices), Vector()) / len(o.data.vertices)
    groups.setdefault(('F' if c.y > 0 else 'R') + ('L' if c.x < 0 else 'R'), []).append(o)
assert sorted(groups) == ['FL', 'FR', 'RL', 'RR'], sorted(groups)
wheels = []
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

# ------------------------------------------------------------------------------------------------ THE LAMPS' LENSES
# The HEAD LAMPS the round white glass (r ≈ 0.085 with its rounded rim) in a black ring and a grey bezel, at x ±0.496,
# 0.845 up on the wings' fronts (the amber discs outboard of them are the indicators); the BRAKE LIGHTS the red TOP
# half of the round back lamp (r ≈ 0.045, its red rim with it) at x ±0.726, 0.757 up on the back of the rear wings —
# the amber half under it the indicator. Those faces — by place, facing out, the lens's own colour — split off.
img_ = next(n.image for n in body.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE'); IW, IH = img_.size; IPX = img_.pixels[:]
def texel_(uv):
    x = int((uv[0] % 1.0) * (IW - 1)); y = int((uv[1] % 1.0) * (IH - 1)); i = (y * IW + x) * 4
    return Vector((IPX[i], IPX[i + 1], IPX[i + 2]))
white = lambda c: min(c) > 0.62 and max(c) - min(c) < 0.2
red = lambda c: c.x > 0.6 and c.y < 0.4 and c.z < 0.4
LENS = [('head_lamp', 1, 0.845, 0.496, 0.088, white, False), ('brake_light', -1, 0.757, 0.726, 0.058, red, True)]
lb = bmesh.new(); lb.from_mesh(body.data); lb.faces.ensure_lookup_table(); uvl_ = lb.loops.layers.uv.active
taken = {}
for name, fwd, zc, xc, rad, ok, top in LENS:
    for sx, side in ((-1, 'L'), (1, 'R')):
        sel = []
        for f in lb.faces:
            c = f.calc_center_median()
            if f.normal.y * fwd < 0.3 or c.y * fwd < 1.7: continue
            if math.hypot(c.x - sx * xc, c.z - zc) > rad or (top and c.z < zc - 0.004): continue
            col = sum((texel_(l[uvl_].uv) for l in f.loops), Vector()) / len(f.loops)
            if ok(col): sel.append(f.index)
        assert len(sel) >= 6, (name, side, len(sel))
        taken[f'{name}_{side}'] = sel
lb.free()
for nm, sel in taken.items():
    me = body.data.copy(); o = bpy.data.objects.new(nm, me); bpy.context.scene.collection.objects.link(o)
    b2 = bmesh.new(); b2.from_mesh(me); b2.faces.ensure_lookup_table(); keep = set(sel)
    bmesh.ops.delete(b2, geom=[f for f in b2.faces if f.index not in keep], context='FACES'); b2.to_mesh(me); b2.free()
    vs = [v.co for v in me.vertices]
    log('lens', nm, len(me.polygons), 'faces', [round(min(v[i] for v in vs), 3) for i in range(3)], [round(max(v[i] for v in vs), 3) for i in range(3)])
b3 = bmesh.new(); b3.from_mesh(body.data); b3.faces.ensure_lookup_table(); gone_ = {i for s in taken.values() for i in s}
bmesh.ops.delete(b3, geom=[f for f in b3.faces if f.index in gone_], context='FACES'); b3.to_mesh(body.data); b3.free()

# ------------------------------------------------------------------------------------------------ THE SCALE
# × SCALE 1.10 (its file's `sizeMul` 1.04 left the roof's inside 0.88 m over the driver's hips — the game seats a man in
# 0.92: his head through the roof; × 1.10 it is 0.93, the Tide's × 1.096 near it): a body 1.95 m wide. Every part,
# every pivot, hinge and knob with it. THE DRIVER'S SEAT measured (before the scale): the hips over the cushion, ahead
# of the (moved) backrest; the hub's line.
S = float(kw.get('SCALE', 1.10))
HIP_Y0, HIP_Z0 = SEAT_TOP + 0.06, BACK_Y + 0.14
swv = verts_of(parts['steering_wheel']); HUB_Y0 = (min(v.y for v in swv) + max(v.y for v in swv)) / 2
# the cabin's floor under the driver's feet (a ray down past the pedals)
dg = bpy.context.evaluated_depsgraph_get(); bpy.context.view_layer.update()
cab = parts['cab_interior']; okh, loc, *_ = cab.ray_cast(V(-0.338, 0.35, 0.9), V(0, 0, -1))      # (between the column and the clutch)
okr, rloc, *_ = body.ray_cast(V(HUB.x, BACK_Y + 0.14, SEAT_TOP + 0.2), V(0, 0, 1)); ROOF0 = rloc.z if okr else 1.80   # the roof's inside over the driver
FLOOR0 = loc.z if okh else 0.66
TAIL = V(-0.50, -1.967, 0.656)                                              # the tailpipe's tip (its grey ring, back left)
for o in [o for o in bpy.data.objects if o.type == 'MESH']:
    o.data.transform(Matrix.Scale(S, 4)); o.location = o.location * S
    for k in ('hinge', 'pivot', 'knob'):
        if k in o: o[k] = [round(c * S, 5) for c in o[k]]
for g_ in gauges: g_['r'] = round(g_['r'] * S, 4)
TYRE_R *= S

# ------------------------------------------------------------------------------------------------ the numbers, the files
allp = [o for o in bpy.data.objects if o.type == 'MESH' and not o.name.endswith('_pane')]
bpy.context.view_layer.update()
lo, hi = V(1e9, 1e9, 1e9), V(-1e9, -1e9, -1e9)
for o in [body] + [bpy.data.objects[n] for n in ('door_FL', 'door_FR', 'door_RL', 'door_RR')] + wheels:
    for v in o.data.vertices:
        w_ = o.matrix_world @ v.co; lo = Vector(map(min, lo, w_)); hi = Vector(map(max, hi, w_))
nums = dict(scale=round(S, 5), length=round(hi.y - lo.y, 4), width=round(hi.x - lo.x, 3), height=round(hi.z, 3), seatHip=round(HIP_Y0 * S, 3), seatBehind=round((HUB_Y0 - HIP_Z0) * S, 3),
            floor=round(FLOOR0 * S, 3), roofInner=round(ROOF0 * S, 3), tyre=round(TYRE_R, 3), exhaust=[round(c * S, 3) for c in gl(TAIL)],
            wheelPos=[gl(w.location) for w in wheels], gauges=gauges, hinges={n: list(bpy.data.objects[n]['hinge']) for n in ('door_FL', 'door_FR', 'door_RL', 'door_RR')},
            pivots={o.name: list(o['pivot']) for o in movers})
log(nums)
if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(PREVIEW, 'dune.blend'))
sys.path.insert(0, HERE)
from assetkit import patch_gltf_vertex_colors
patch_gltf_vertex_colors()
bpy.ops.object.select_all(action='DESELECT')
for o in allp: o.select_set(True)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True, export_normals=True, export_texcoords=True,
                          export_materials='EXPORT', export_apply=True, export_extras=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                          export_active_vertex_color_when_no_material=True)
log('wrote', OUT, os.path.getsize(OUT))
