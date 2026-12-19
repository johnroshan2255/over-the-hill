# THE GREY BANK'S BOULDERS (2026-12-19 — the user, after the faceted blocks: "too sharp … not boxy … don't make all
# rounded, just its edges rounded"; then, with a picture: "all same shape … refer that"; then: "don't make it too much
# low poly, also make it different shape"). The review's thirteen boulders — long and low, tall columns, chunks,
# wedges rising to one end, thin slabs leaning back, squarer blocks with chipped corners — each the hull of 110–160
# points on a rounded box, bent its own way (taper, lean, twist), 2–4 flat broken faces cut across it, its edges
# rounded by a narrow bevel, its facets kept flat (hardened normals). Fitted to the unit box: an instance's scale is its
# length, height and depth (Rocks.ts bluff()).
#
#   blender -b --factory-startup --python scripts/oth/greybank.py -- [PREVIEW=<dir>]
#
# Writes src/oth/greyBankShapes.ts (the meshes: positions, normals, indices — quantised, base64) and
# src/oth/greyBankFt.ts (each shape's TOP FRONT EDGE: how far back its top begins, a share of its depth — the map's
# worker lays the turf over the top behind it: mapPrep.bluffGround).
import bpy, bmesh, math, random, sys, os, base64, struct
from mathutils import Vector

ARGS = dict(a.split('=', 1) for a in sys.argv[sys.argv.index('--') + 1:] if '=' in a) if '--' in sys.argv else {}
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# THE WALL (bluff.ts WALL, the same order — 2026-12-19, the user, after the review laid out in the game: "instead of
# using too many rocks use wider rocks, wider and different shaped"): fourteen, each its own seed
KINDS = ['long', 'chunk', 'wedge', 'block', 'long', 'chunk', 'wedge', 'block', 'chunk', 'long', 'chunk', 'block', 'wedge', 'long']


def hull_rock(seed, kind):
    r = random.Random(seed)
    pts = []
    if kind == 'column':
        # (rings up the stone at the same angles: its sides in long vertical facets)
        angs = sorted(r.uniform(0, 2 * math.pi) for _ in range(16))
        for zf in (-0.5, -0.3, -0.1, 0.1, 0.3, 0.45, 0.5):
            for a in angs:
                a2 = a + r.uniform(-0.04, 0.04)
                c, s_ = math.cos(a2), math.sin(a2)
                k = 1 / max(abs(c) ** 3.5 + abs(s_) ** 3.5, 1e-6) ** (1 / 3.5)
                rad = 0.5 * k * r.uniform(0.9, 1.0) * (0.85 if zf == 0.5 else 0.95 if zf == 0.45 else 1)
                pts.append(Vector((rad * c, rad * s_ * 0.75, zf - (r.uniform(0, 0.07) if zf >= 0.45 else 0))))
    else:
        n = {'long': 160, 'chunk': 120, 'wedge': 120, 'slab': 110, 'block': 130}[kind]
        e = {'long': 3.4, 'chunk': 2.8, 'wedge': 3.2, 'slab': 3.6, 'block': 5.5}[kind] + r.uniform(-0.3, 0.3)
        for _ in range(n):
            v = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0, 1))).normalized()
            # (its lower half squarer — full to its corners where it meets its neighbours and the ground: no V between)
            eb = e + (6.0 - e) * min(1.0, max(0.0, -v.z * 2.5))
            k = 1 / (abs(v.x) ** eb + abs(v.y) ** eb + abs(v.z) ** eb) ** (1 / eb)
            p = v * k * 0.5 * r.uniform(0.92, 1.0)
            if p.z > 0.2:
                p.z = 0.2 + (p.z - 0.2) * r.uniform(0.5, 0.7)      # (a broad top, gently domed)
            pts.append(p)
        if kind == 'block':   # (corners chipped off flat)
            for _ in range(5):
                cx, cy = r.choice((-1, 1)), r.choice((-1, 1))
                pts = [p for p in pts if not (p.x * cx > 0.3 and p.y * cy > 0.2 and p.z > 0.15)]
    # ITS OWN BEND
    # (2026-12-19, "all connected, no gap": hardly narrower at the top — side by side, their tops meet too)
    taper, lean, twist = r.uniform(0.0, 0.06), r.uniform(-0.12, 0.12), r.uniform(-0.25, 0.25)
    rise = r.uniform(0.12, 0.22) if kind == 'wedge' else 0.0
    out = []
    for p in pts:
        x, y, z = p
        t = z + 0.5
        x *= 1 - taper * t; y *= 1 - taper * t
        a = twist * t
        x, y = x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a)
        y += lean * t + (0.18 * t if kind == 'slab' else 0)          # (a slab leans back, +y: into the bank)
        z *= 1 + rise * (x + 0.5) - rise * 0.5                        # (a wedge: one end higher)
        if kind == 'slab':
            y *= 0.55
        out.append((x, y, z))
    bm = bmesh.new()
    for p in out:
        bm.verts.new(p)
    bmesh.ops.convex_hull(bm, input=bm.verts)
    # BROKEN FACES: 2–4 flat cuts across it, each its own way — none across its foot
    for _ in range(r.randint(1, 3)):
        # (each cut on its upper part only — a broken top edge, never a lower corner taken off: no gap at its foot)
        nrm = Vector((r.uniform(-1, 1), r.uniform(-1, 1), r.uniform(0.45, 1.0))).normalized()
        d = r.uniform(0.3, 0.42)
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=nrm * d, plane_no=nrm, clear_outer=True)
        keep = [v.co.copy() for v in bm.verts]
        bm.clear()
        for co in keep:
            bm.verts.new(co)
        bmesh.ops.convex_hull(bm, input=bm.verts)
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(1.5), verts=bm.verts, edges=bm.edges)
    lo = Vector([min(v.co[i] for v in bm.verts) for i in range(3)])
    hi = Vector([max(v.co[i] for v in bm.verts) for i in range(3)])
    for v in bm.verts:
        v.co = Vector([(v.co[i] - (lo[i] + hi[i]) / 2) / (hi[i] - lo[i]) for i in range(3)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('rock')
    bm.to_mesh(me)
    bm.free()
    return me


def bevelled(me, name):
    """the shape SOFTENED (2026-12-19, the user: "some edges are too sharp, like we cut it with a knife, make those soft
    looking … make it smooth"): remeshed into a fine solid, every edge eased round by smoothing (its broad faces stay
    near flat), fitted back to the unit box, thinned to ~1 700 triangles, shaded smooth but where two faces meet over
    40°. (A bevel did next to nothing: the hull's many short edges clamp it to millimetres.)"""
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    rm = ob.modifiers.new('remesh', 'REMESH')
    rm.mode = 'VOXEL'
    rm.voxel_size = 0.018
    sm = ob.modifiers.new('soften', 'SMOOTH')
    sm.factor = 0.75
    sm.iterations = 14
    dg = bpy.context.evaluated_depsgraph_get()
    m = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    # (back to the unit box: the smoothing drew it in a little)
    lo = [min(v.co[i] for v in m.vertices) for i in range(3)]
    hi = [max(v.co[i] for v in m.vertices) for i in range(3)]
    for v in m.vertices:
        v.co = Vector([(v.co[i] - (lo[i] + hi[i]) / 2) / (hi[i] - lo[i]) for i in range(3)])
    ob2 = bpy.data.objects.new(name + '_s', m)
    bpy.context.scene.collection.objects.link(ob2)
    dc = ob2.modifiers.new('thin', 'DECIMATE')
    dc.ratio = min(1.0, 850 / max(1, len(m.polygons)))
    ob2.modifiers.new('tri', 'TRIANGULATE')
    for p in m.polygons:
        p.use_smooth = True
    dg = bpy.context.evaluated_depsgraph_get()
    m2 = bpy.data.meshes.new_from_object(ob2.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    # (the thinning moves its extremes a hair: fitted again, exactly)
    lo = [min(v.co[i] for v in m2.vertices) for i in range(3)]
    hi = [max(v.co[i] for v in m2.vertices) for i in range(3)]
    for v in m2.vertices:
        v.co = Vector([(v.co[i] - (lo[i] + hi[i]) / 2) / (hi[i] - lo[i]) for i in range(3)])
    m2.set_sharp_from_angle(angle=math.radians(40))
    bpy.data.objects.remove(ob)
    return ob2, m2


bpy.ops.wm.read_factory_settings(use_empty=True)
shapes, fts = [], []
for i, kind in enumerate(KINDS):
    me = hull_rock(0x5eed + i * 7919, kind)
    # (its TOP FRONT EDGE — the front is −y here, +z in the game: how far back its top begins, a share of its depth)
    zt = max(v.co.z for v in me.vertices)
    fts.append(min(v.co.y for v in me.vertices if v.co.z > zt - 0.12) + 0.5)
    ob, m = bevelled(me, f'{kind}{i}')
    # (split by normal: each corner its own — Blender z-up → the game's y-up: (x, y, z) → (x, z, −y))
    cn = m.corner_normals
    verts, idx, key = [], [], {}
    for tri in m.polygons:
        for li in tri.loop_indices:
            co = m.vertices[m.loops[li].vertex_index].co
            n = cn[li].vector
            q = (round(co.x * 65534), round(co.z * 65534), round(-co.y * 65534), round(n.x * 127), round(n.z * 127), round(-n.y * 127))
            if q not in key:
                key[q] = len(verts)
                verts.append(q)
            idx.append(key[q])
    shapes.append((kind, verts, idx))
    print(kind, i, 'verts', len(verts), 'tris', len(idx) // 3)


def b64(fmt, vals):
    return base64.b64encode(struct.pack('<%d%s' % (len(vals), fmt), *vals)).decode()


lines = [
    '// GENERATED by scripts/oth/greybank.py (Blender) — do not edit. THE GREY BANK\'S BOULDERS: the review\'s thirteen',
    '// (bluff.ts WALL), fitted to the unit box (±0.5), the game\'s axes (y up, +z toward the',
    '// track), their edges bevelled and their facets flat. Positions Int16 (× 1 / 65534), normals Int8 (× 1 / 127),',
    '// indices Uint16 — base64.',
    'export const GREY_BANK_SHAPES: { kind: string; pos: string; nrm: string; idx: string }[] = [',
]
for kind, verts, idx in shapes:
    pos = [c for v in verts for c in v[:3]]
    nrm = [c for v in verts for c in v[3:]]
    lines.append(f"  {{ kind: '{kind}', pos: '{b64('h', pos)}', nrm: '{b64('b', nrm)}', idx: '{b64('H', idx)}' }},")
lines.append(']')
open(os.path.join(ROOT, 'src/oth/greyBankShapes.ts'), 'w').write('\n'.join(lines) + '\n')
open(os.path.join(ROOT, 'src/oth/greyBankFt.ts'), 'w').write(
    '// GENERATED by scripts/oth/greybank.py — do not edit. Each grey-bank boulder\'s TOP FRONT EDGE: how far back from its\n'
    '// front its top begins, a share of its depth (the map\'s worker lays the turf over the top behind it).\n'
    'export const GREY_BANK_FT = [' + ', '.join(f'{f:.3f}' for f in fts) + ']\n'
    'export const GREY_BANK_KINDS = [' + ', '.join(f"'{k}'" for k in KINDS) + ']\n')
print('WROTE', len(shapes), 'shapes; ft', [round(f, 2) for f in fts])

if 'PREVIEW' in ARGS:
    out = ARGS['PREVIEW']
    os.makedirs(out, exist_ok=True)
    sc = bpy.context.scene
    x = 0.0
    for ob in [o for o in sc.objects]:
        ob.location = (x, 0, 0); ob.scale = (3, 3, 3); x += 4
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3
    sun.rotation_euler = (math.radians(50), 0, math.radians(-30)); sc.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.location = (x / 2 - 2, -28, 8)
    cam.rotation_euler = (Vector((x / 2 - 2, 0, 0)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.resolution_x, sc.render.resolution_y = 1600, 500
    sc.render.filepath = os.path.join(out, 'greybank.png')
    bpy.ops.render.render(write_still=True)
