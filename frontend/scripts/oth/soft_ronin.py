# THE SOFT CAR — a trial of a softer, hand-made look for the cars (2026-12-18 — the user: "our car models are bad
# looking … soft / hand sculpted like … make one, a car that we don't have, don't refer any of ours").
# The RONIN (a working name): a small 1980s Japanese 4x4 of the Suzuki SJ / Maruti Gypsy class, our own model.
# Nothing of carkit.py is used: every panel is a solid with rounded corners, the body has compound curves (a crowned
# roof and bonnet, barrelled flanks, a tapered nose, tumblehome), and its paint is BAKED (shade in the creases, light
# on the edges, dust low down, a brush's mottle) into one texture.
#   blender -b -P scripts/oth/soft_ronin.py            → frontend/softcars/ronin.glb
import bpy, bmesh, math, os, sys
from math import pi, sin, cos, tan, atan2, acos, radians
from mathutils import Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', '..', 'softcars'))
os.makedirs(OUT, exist_ok=True)
TEX = int(os.environ.get('TEX', 2048))

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
VL = bpy.context.view_layer


# ---------------------------------------------------------------------------------------------- the car's own axes
# (u forward, v left, w up — metres; Blender: the front toward −Y, so glTF's front is +Z)
def P(u, v, w): return Vector((v, -u, w))


def lin(c): return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
def hexlin(h): return tuple(lin(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5)) + (1.0,)


def rpoly(pts, r, n=3):
    """a polygon with its corners rounded: r one radius or one a corner (0: kept)"""
    out, N = [], len(pts)
    for i in range(N):
        rr = r[i] if isinstance(r, (list, tuple)) else r
        p0, p1, p2 = Vector(pts[i - 1]), Vector(pts[i]), Vector(pts[(i + 1) % N])
        d0, d1 = p0 - p1, p2 - p1
        l0, l1 = d0.length, d1.length
        d0 /= l0; d1 /= l1
        ang = acos(max(-1, min(1, d0.dot(d1))))
        if rr <= 0 or ang > pi - 0.05:
            out.append((p1.x, p1.y)); continue
        t = min(rr / tan(ang / 2), l0 * 0.45, l1 * 0.45)
        rr = t * tan(ang / 2)
        c = p1 + (d0 + d1).normalized() * (rr / sin(ang / 2))
        a, b = p1 + d0 * t - c, p1 + d1 * t - c
        a0, a1 = atan2(a.y, a.x), atan2(b.y, b.x)
        da = (a1 - a0 + pi) % (2 * pi) - pi
        for k in range(n + 1):
            g = a0 + da * k / n
            out.append((c.x + rr * cos(g), c.y + rr * sin(g)))
    return out


def rect(a0, a1, b0, b1): return [(a0, b0), (a1, b0), (a1, b1), (a0, b1)]
def circle(ca, cb, r, n=20): return [(ca + r * cos(2 * pi * k / n), cb + r * sin(2 * pi * k / n)) for k in range(n)]


def apply_mods(ob):
    dg = bpy.context.evaluated_depsgraph_get(); dg.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    old = ob.data; ob.modifiers.clear(); ob.data = me; bpy.data.meshes.remove(old)
    # (a clamped bevel leaves points on top of each other: an n-gon with them triangulates across its own hollow)
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0006)
    bm.to_mesh(me); bm.free()


def solid(name, pts, e0, e1, xf, mat, holes=(), cap=0.0, side=0.0, seg=3, capw=None):
    """a flat outline (with holes) pushed out from e0 to e1, set in the world by xf(p, q, e); its cap edges rounded
    by `cap` (capw(p, q, e): another width there), the edges along the push by `side`"""
    bm = bmesh.new()
    def ring(pp):
        vs = [bm.verts.new((p[0], p[1], e0)) for p in pp]
        return [bm.edges.new((vs[i], vs[(i + 1) % len(vs)])) for i in range(len(vs))]
    es = ring(pts)
    for h in holes: es += ring(h)
    r = bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=es, normal=(0, 0, 1))
    faces = [g for g in r['geom'] if isinstance(g, bmesh.types.BMFace)]
    assert faces, name
    ex = bmesh.ops.extrude_face_region(bm, geom=faces)
    bmesh.ops.translate(bm, vec=(0, 0, e1 - e0), verts=[g for g in ex['geom'] if isinstance(g, bmesh.types.BMVert)])
    bmesh.ops.dissolve_limit(bm, angle_limit=radians(0.5), verts=bm.verts[:], edges=bm.edges[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    widths = {}
    lay = bm.edges.layers.float.new('bevel_weight_edge')
    for e in bm.edges:
        if len(e.link_faces) != 2: continue
        ang = e.calc_face_angle(0)
        a, b = e.verts[0].co, e.verts[1].co
        if abs(a.z - b.z) < 1e-6:
            if ang > radians(25) and cap > 0:
                m = (a + b) / 2
                widths[e] = (capw(m.x, m.y, m.z) if capw else None) or cap
        elif ang > radians(40) and side > 0:
            widths[e] = side
    W = max(widths.values()) if widths else 0
    for e, w in widths.items(): e[lay] = w / W
    for v in bm.verts: v.co = xf(v.co.x, v.co.y, v.co.z)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if bm.calc_volume(signed=True) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob)
    if mat: me.materials.append(mat)
    if W > 0:
        m = ob.modifiers.new('bev', 'BEVEL'); m.width = W; m.segments = seg; m.limit_method = 'WEIGHT'
        apply_mods(ob)
    return ob


AX = {'v': lambda p, q, e: P(p, e, q), 'w': lambda p, q, e: P(p, q, e), 'u': lambda p, q, e: P(e, p, q)}
BODY, GLASS = [], []


def prism(name, pts, a0, a1, axis, mat, r=None, rn=3, keep=True, **kw):
    """axis 'v': the outline in (u, w), pushed across; 'w': in (u, v), pushed up; 'u': in (v, w), pushed along"""
    if r is not None: pts = rpoly(pts, r, rn)
    ob = solid(name, pts, a0, a1, AX[axis], mat, **kw)
    if keep: (GLASS if mat is M.get('glass') else BODY).append(ob)
    return ob


def box(name, u0, u1, v0, v1, w0, w1, mat, bev=0.01, seg=2, **kw):
    return prism(name, rect(u0, u1, v0, v1), w0, w1, 'w', mat, cap=bev, side=bev, seg=seg, **kw)


def mirror(ob):
    me = ob.data.copy()
    bm = bmesh.new(); bm.from_mesh(me)
    for v in bm.verts: v.co.x = -v.co.x
    bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(ob.name + '_r', me); scene.collection.objects.link(o)
    (GLASS if ob in GLASS else BODY).append(o)
    return o


def cut(ob, cutter):
    m = ob.modifiers.new('cut', 'BOOLEAN'); m.operation = 'DIFFERENCE'; m.object = cutter; m.solver = 'EXACT'
    apply_mods(ob)
    me = cutter.data; bpy.data.objects.remove(cutter); bpy.data.meshes.remove(me)
    for i in reversed(range(len(ob.data.materials))):       # (the cutter's empty slot)
        if ob.data.materials[i] is None: ob.data.materials.pop(index=i)
    for p in ob.data.polygons: p.material_index = 0


def soften(ob, width=0.006, seg=2, angle=60):
    m = ob.modifiers.new('soft', 'BEVEL'); m.width = width; m.segments = seg; m.limit_method = 'ANGLE'
    m.angle_limit = radians(angle)
    apply_mods(ob)


def paint_faces(ob, mat, pred):
    me = ob.data
    if mat.name not in me.materials: me.materials.append(mat)
    i = list(me.materials).index(mat)
    for p in me.polygons:
        c, n = p.center, p.normal
        if pred(-c.y, c.x, c.z, -n.y, n.x, n.z): p.material_index = i


def gridcut(ob, step=0.17):
    """vertices for the curves to bend: cut by planes every `step` (the axes it's long in)"""
    bm = bmesh.new(); bm.from_mesh(ob.data)
    for ax in range(3):
        lo, hi = min(v.co[ax] for v in bm.verts), max(v.co[ax] for v in bm.verts)
        k = math.ceil(lo / step)
        while k * step + 0.0137 < hi:
            c = k * step + 0.0137
            if c - lo > 0.04 and hi - c > 0.04:
                co, no = Vector((0, 0, 0)), Vector((0, 0, 0)); co[ax] = c; no[ax] = 1
                bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5, plane_co=co, plane_no=no)
            k += 1
    bm.to_mesh(ob.data); bm.free()


def sstep(a, b, x):
    t = max(0, min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t)


def G(u, v, w):
    """THE SOFTNESS: the whole body bent by one smooth field — the nose and tail narrower in plan, the cabin leaning
    in, the flanks barrelled, the roof and the bonnet crowned, a hand's small unevenness"""
    s = 1.0
    if u > 0.5: s *= 1 - 0.04 * ((u - 0.5) / 1.1) ** 2
    if u < -0.9: s *= 1 - 0.025 * ((-u - 0.9) / 0.85) ** 2
    if w > 1.0: s *= 1 - 0.075 * min(1.0, (w - 1.0) / 0.66)
    sg = 1 if v >= 0 else -1
    b = 0.011 * sin(pi * (w - 0.45) / 0.55) if 0.45 < w < 1.0 else 0.0
    v2 = v * s + sg * b * sstep(0.55, 0.70, abs(v))
    vn = min(1.0, abs(v) / 0.72)
    w2 = w + 0.024 * (1 - vn * vn) * sstep(1.50, 1.61, w) * (0.55 + 0.45 * (1 - min(1.0, abs(u + 0.7) / 1.1) ** 2))
    w2 -= 0.022 * vn * vn * sstep(0.86, 0.96, w) * sstep(0.42, 0.58, u) * (1 - sstep(1.0, 1.06, w))
    n = noise.noise_vector(Vector((u, v, w)) * 1.9) * 0.0028
    return u + n.x, v2 + n.y, w2 + n.z


def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    VL.objects.active = objs[0]
    bpy.ops.object.join()
    o = VL.objects.active; o.name = name; o.data.name = name
    return o


def finish(ob, sharp=50):
    me = ob.data
    me.shade_smooth()
    me.set_sharp_from_angle(angle=radians(sharp))
    m = ob.modifiers.new('wn', 'WEIGHTED_NORMAL'); m.keep_sharp = True; m.weight = 60
    apply_mods(ob)


# ---------------------------------------------------------------------------------------------- the baked paint
IMG = {k: bpy.data.images.new(k, s, s, alpha=False) for k, s in (('ronin_body', TEX), ('ronin_wheel', TEX // 2))}
M = {}


def bake_mat(name, hexc, img, wear=0.5, dirt=0.3, mottle=1.0, dust=0.0, shade=0.85):
    base = hexlin(hexc)
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    N, L = nt.nodes.new, nt.links.new
    def put(sock, val):
        if isinstance(val, bpy.types.NodeSocket): L(val, sock)
        else: sock.default_value = val
    def math_(op, a, b=None, clamp=False):
        n = N('ShaderNodeMath'); n.operation = op; n.use_clamp = clamp; put(n.inputs[0], a)
        if b is not None: put(n.inputs[1], b)
        return n.outputs[0]
    def rng(x, a, b, c, d):
        n = N('ShaderNodeMapRange'); n.clamp = True
        for i, val in enumerate((x, a, b, c, d)): put(n.inputs[i], val)
        return n.outputs[0]
    def mix(f, a, b):
        n = N('ShaderNodeMix'); n.data_type = 'RGBA'; put(n.inputs[0], f); put(n.inputs[6], a); put(n.inputs[7], b)
        return n.outputs[2]
    def k(c, f, add=0.0, tint=(1, 1, 1)): return tuple(min(1.0, c[i] * f * tint[i] + add) for i in range(3)) + (1.0,)
    tc, geo = N('ShaderNodeTexCoord'), N('ShaderNodeNewGeometry')
    def noise_(scale, detail):
        n = N('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail
        L(tc.outputs['Object'], n.inputs['Vector']); return rng(n.outputs[0], 0.32, 0.68, 0.0, 1.0)
    n1, n2 = noise_(4.0, 3.0), noise_(48.0, 2.0)
    ao = N('ShaderNodeAmbientOcclusion'); ao.samples = 16; ao.inputs['Distance'].default_value = 0.55
    aoi = N('ShaderNodeAmbientOcclusion'); aoi.samples = 16; aoi.inside = True; aoi.inputs['Distance'].default_value = 0.03
    dark = math_('SUBTRACT', 1.0, math_('POWER', ao.outputs['AO'], 1.6), clamp=True)
    edge = rng(aoi.outputs['AO'], 0.80, 0.30, 0.0, 1.0)
    z = N('ShaderNodeSeparateXYZ'); L(geo.outputs['Position'], z.inputs[0])
    low = rng(z.outputs[2], 0.36, 0.86, 1.0, 0.0)
    col = mix(n1, k(base, 1 - 0.10 * mottle, tint=(0.97, 0.99, 1.03)), k(base, 1 + 0.07 * mottle, 0.01 * mottle))
    col = mix(math_('MULTIPLY', dark, shade), col, k(base, 0.42, tint=(0.92, 0.90, 1.12)))
    col = mix(math_('MULTIPLY', edge, math_('MULTIPLY', rng(n2, 0, 1, 0.45, 1.0), wear)), col, k(base, 1.22, 0.07))
    dustc = (0.44, 0.36, 0.26, 1.0)
    if dirt > 0:
        col = mix(math_('MULTIPLY', math_('MULTIPLY', low, rng(n1, 0, 1, 0.35, 1.0)), dirt, clamp=True), col, dustc)
    if dust > 0: col = mix(math_('MULTIPLY', rng(n1, 0, 1, 0.5, 1.0), dust), col, dustc)
    em, out = N('ShaderNodeEmission'), N('ShaderNodeOutputMaterial')
    L(col, em.inputs[0]); L(em.outputs[0], out.inputs[0])
    t = N('ShaderNodeTexImage'); t.image = IMG[img]; nt.nodes.active = t; t.select = True
    M[name] = m
    return m


B = 'ronin_body'
bake_mat('paint', '#4a97a5', B, wear=0.55, dirt=0.42)
bake_mat('top', '#efe9dc', B, wear=0.25, dirt=0.22, mottle=0.6)
bake_mat('black', '#2b2c30', B, wear=0.7, dirt=0.35, mottle=0.5)
bake_mat('dark', '#141518', B, wear=0.2, dirt=0.15, mottle=0.3)
bake_mat('metal', '#8d9396', B, wear=0.6, dirt=0.3)
bake_mat('lens', '#e6eeee', B, wear=0.0, dirt=0.0, mottle=0.3, shade=0.6)
bake_mat('amber', '#ee962c', B, wear=0.0, dirt=0.0, mottle=0.3, shade=0.6)
bake_mat('red', '#c93a2c', B, wear=0.0, dirt=0.0, mottle=0.3, shade=0.6)
bake_mat('plate', '#ebe8de', B, wear=0.2, dirt=0.3, mottle=0.5)
bake_mat('flap', '#232326', B, wear=0.5, dirt=0.8, mottle=0.5)
bake_mat('under', '#3a3632', B, wear=0.3, dirt=0.9, mottle=0.8, shade=0.6)
W_ = 'ronin_wheel'
bake_mat('w_rubber', '#2d2d30', W_, wear=0.75, dirt=0.0, mottle=0.5, dust=0.28)
bake_mat('w_steel', '#ece5d3', W_, wear=0.3, dirt=0.0, mottle=0.6, dust=0.16)
bake_mat('w_dark', '#15161a', W_, wear=0.0, dirt=0.0, mottle=0.2)
bake_mat('w_metal', '#8d9396', W_, wear=0.5, dirt=0.0, dust=0.15)
gm = bpy.data.materials.new('soft_glass'); gm.use_nodes = True
bs = gm.node_tree.nodes['Principled BSDF']
bs.inputs['Base Color'].default_value = hexlin('#1c2230'); bs.inputs['Roughness'].default_value = 0.12
M['glass'] = gm

# ---------------------------------------------------------------------------------------------- the body
WB, TR, R = 1.015, 0.655, 0.345      # half the wheelbase, half the track, the tyre's radius
HB, HT, ATOP, SILL = 0.43, 0.285, 0.79, 0.455
BELT = 1.00


def arch(cu, hb, ht, top, base): return [(cu + hb, base), (cu + ht, top), (cu - ht, top), (cu - hb, base)]


# the tub: one side view, pushed across — the arches in its outline
pts = [(-1.70, 0.50), (-1.74, 0.58), (-1.74, BELT), (0.50, BELT), (1.49, 0.957), (1.53, 0.925), (1.53, 0.56), (1.50, 0.50)]
pts += arch(WB, HB, HT, ATOP, SILL) + arch(-WB, HB, HT, ATOP, SILL)
rr = [0.03, 0.03, 0.04, 0, 0.04, 0.03, 0.03, 0.02, 0.02, 0.075, 0.075, 0.02, 0.02, 0.075, 0.075, 0.02]
tub = prism('tub', pts, -0.73, 0.73, 'v', M['paint'], r=rr, rn=4, cap=0.03, seg=4,
            capw=lambda p, q, e: 0.08 if p > 1.40 else (0.065 if p < -1.66 else None))
# the grille's recess, the doors' lines, the rear door's
cut(tub, prism('c', rect(-0.575, 0.575, 0.665, 0.875), 1.495, 1.62, 'u', None, r=0.03, keep=False))
soften(tub, 0.007)
DF, DR = 0.485, -0.455        # the door's front and rear lines
g = 0.0035
band = [(DF + g, 1.05), (DF + g, 0.50 - g), (DR - g, 0.50 - g), (DR - g, 1.05), (DR + g, 1.05), (DR + g, 0.50 + g), (DF - g, 0.50 + g), (DF - g, 1.05)]
cut(tub, prism('c', band, 0.722, 0.80, 'v', None, keep=False))
cut(tub, prism('c', band, -0.80, -0.722, 'v', None, keep=False))
ring = dict(holes=[rect(-0.52 + 2 * g, 0.52 - 2 * g, 0.56 + 2 * g, 1.2)])
cut(tub, prism('c', rect(-0.52, 0.52, 0.56, 1.3), -1.80, -1.733, 'u', None, keep=False, **ring))
paint_faces(tub, M['dark'], lambda u, v, w, nu, nv, nw: 1.49 < u < 1.50 and nu > 0.9 and abs(v) < 0.58)
gridcut(tub)

box('under', -1.64, 1.44, -0.50, 0.50, 0.40, 0.82, M['under'], bev=0.03)
for cu, off in ((WB, 0.18), (-WB, 0.0)):
    prism('axle', circle(cu, R, 0.042, 14), -0.60, 0.60, 'v', M['under'])
    prism('diff', circle(cu, R, 0.115, 16), off - 0.08, off + 0.08, 'v', M['under'], cap=0.05, seg=3)

# the bonnet, proud of the tub, and its two pressed ribs
bon = prism('bonnet', [(0.46, 0.965), (0.46, 1.04), (1.455, 0.995), (1.505, 0.965), (1.505, 0.925)], -0.52, 0.52, 'v',
            M['paint'], r=[0, 0.02, 0.035, 0.02, 0], cap=0.032, seg=4)
gridcut(bon)
for c in (0.235, -0.235):
    gridcut(prism('bonrib', [(0.62, 1.02), (0.62, 1.046), (1.33, 1.014), (1.33, 0.99)], c - 0.04, c + 0.04, 'v', M['paint'],
                  r=[0, 0.012, 0.012, 0], cap=0.012, seg=2))

# the nose: bars, lamps in their bezels, the indicators
for c in (0.70, 0.745, 0.79, 0.835):
    box('bar', 1.497, 1.522, -0.345, 0.345, c - 0.011, c + 0.011, M['paint'], bev=0.005)
for s in (1, -1):
    prism('bezel', rect(s * 0.36, s * 0.55, 0.675, 0.865), 1.492, 1.512, 'u', M['black'], r=0.022, cap=0.006, seg=2)
    prism('rim', circle(s * 0.455, 0.77, 0.09, 24), 1.50, 1.523, 'u', M['metal'], cap=0.007, seg=2)
    prism('lens', circle(s * 0.455, 0.77, 0.077, 24), 1.51, 1.540, 'u', M['lens'], cap=0.02, seg=3)
    prism('ind', rect(s * 0.60, s * 0.67, 0.715, 0.825), 1.50, 1.543, 'u', M['amber'], r=0.016, cap=0.008, seg=2)

# the bumpers (a C in plan), the plates
bp = [(1.45, -0.765), (1.635, -0.765), (1.635, 0.765), (1.45, 0.765), (1.45, 0.71), (1.58, 0.71), (1.58, -0.71), (1.45, -0.71)]
gridcut(prism('bumper_f', bp, 0.50, 0.60, 'w', M['black'], r=[0.01, 0.06, 0.06, 0.01, 0.01, 0.02, 0.02, 0.01], cap=0.016, side=0.01, seg=3))
bp = [(-1.62, -0.755), (-1.815, -0.755), (-1.815, 0.755), (-1.62, 0.755), (-1.62, 0.705), (-1.765, 0.705), (-1.765, -0.705), (-1.62, -0.705)]
gridcut(prism('bumper_r', bp, 0.47, 0.555, 'w', M['black'], r=[0.01, 0.05, 0.05, 0.01, 0.01, 0.02, 0.02, 0.01], cap=0.014, side=0.01, seg=3))
for s in (1, -1): box('brk', -1.775, -1.73, s * 0.33 - 0.03, s * 0.33 + 0.03, 0.485, 0.54, M['black'], bev=0.004)
box('plate_f', 1.63, 1.645, -0.17, 0.17, 0.508, 0.592, M['plate'], bev=0.004)
box('plate_r', -1.752, -1.737, 0.22, 0.48, 0.60, 0.70, M['plate'], bev=0.004)

# the arches' flares, the flanks' pressed lines, the handles and hinges, the flaps
for cu in (WB, -WB):
    o = arch(cu, HB + 0.075, HT + 0.045, ATOP + 0.065, 0.44)
    i = arch(cu, HB - 0.012, HT - 0.008, ATOP - 0.01, 0.44)[::-1]
    f = prism('flare', o + i, 0.70, 0.775, 'v', M['black'], r=[0.01, 0.10, 0.10, 0.01, 0.01, 0.07, 0.07, 0.01], rn=4, cap=0.016, seg=3)
    mirror(f)
for a, b in ((DF + 0.02, 1.40), (DR + 0.02, DF - 0.02), (-1.69, DR - 0.02)):
    gridcut(prism('swage', rect(a, b, 0.898, 0.926), 0.712, 0.743, 'v', M['paint'], r=0.012, cap=0.009, seg=2))
    mirror(BODY[-1])
for w0 in (0.545, 0.60):
    gridcut(prism('rocker', rect(-0.36, 0.39, w0, w0 + 0.027), 0.712, 0.742, 'v', M['paint'], r=0.012, cap=0.009, seg=2))
    mirror(BODY[-1])
mirror(box('handle', -0.41, -0.30, 0.722, 0.752, 0.842, 0.868, M['black'], bev=0.007))
for w0 in (0.56, 0.80):
    mirror(prism('hinge', circle(DF + 0.012, 0.738, 0.016, 12), w0, w0 + 0.07, 'w', M['paint'], cap=0.004, seg=1))
mirror(box('flap_r', -1.475, -1.458, 0.57, 0.755, 0.27, 0.49, M['flap'], bev=0.005))
mirror(box('flap_f', 0.553, 0.57, 0.57, 0.755, 0.30, 0.47, M['flap'], bev=0.005))
prism('filler', circle(-1.57, 0.79, 0.046, 18), -0.748, -0.715, 'v', M['black'], cap=0.008, seg=2)
prism('exhaust', circle(-0.40, 0.43, 0.024, 12), -1.80, -1.60, 'u', M['metal'], cap=0.004, seg=1)

# the windscreen: a frame leaning back, the glass in it, the wipers on it
Bu, Bw, du, dw = 0.50, 1.005, -0.377, 0.926
SCR = lambda p, q, e: P(Bu + du * q + dw * e, p, Bw + dw * q - du * e)
solidk = lambda name, pts, e0, e1, mat, **kw: (GLASS if mat is M['glass'] else BODY).append(solid(name, pts, e0, e1, SCR, mat, **kw)) or (GLASS if mat is M['glass'] else BODY)[-1]
solidk('screen', rpoly(rect(-0.69, 0.69, -0.02, 0.615), [0, 0, 0.05, 0.05]), -0.03, 0.02, M['paint'],
       holes=[rpoly(rect(-0.62, 0.62, 0.07, 0.55), 0.05)], cap=0.012, seg=3)
solidk('screen_glass', rect(-0.635, 0.635, 0.055, 0.565), -0.022, 0.004, M['glass'])
for p0 in (0.32, -0.12):
    a = radians(168)
    d, n = Vector((cos(a), sin(a))), Vector((-sin(a), cos(a)))
    piv = Vector((p0, 0.035)); tip = piv + d * 0.30
    q4 = lambda c, L, wd: [tuple(c + d * sx * L / 2 + n * sy * wd / 2) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    solidk('wiper_arm', q4(piv + d * 0.15, 0.30, 0.012), 0.024, 0.032, M['black'], cap=0.003, seg=1)
    solidk('wiper_blade', q4(tip + n * -0.002 + Vector((0, 0.045)), 0.36, 0.018), 0.008, 0.03, M['black'], cap=0.004, seg=1)
    solidk('wiper_piv', circle(piv.x, piv.y, 0.016, 12), 0.015, 0.036, M['black'], cap=0.004, seg=1)

# the doors' window frames (the screen's lean at their front), their glass, the quarter-light's bar; the mirrors
fr = lambda w, base: base - 0.407 * (w - 0.985)
dout = [(fr(0.985, 0.488), 0.985), (fr(1.553, 0.488), 1.553), (DR, 1.553), (DR, 0.985)]
dhole = [(fr(1.045, 0.433), 1.045), (fr(1.503, 0.433), 1.503), (DR + 0.05, 1.503), (DR + 0.05, 1.045)]
mirror(prism('doorframe', rpoly(dout, [0, 0.05, 0.04, 0]), 0.668, 0.712, 'v', M['paint'], holes=[rpoly(dhole, 0.04)], cap=0.012, seg=3))
mirror(prism('door_glass', [(fr(1.03, 0.45), 1.03), (fr(1.515, 0.45), 1.515), (DR + 0.035, 1.515), (DR + 0.035, 1.03)], 0.678, 0.70, 'v', M['glass']))
mirror(box('vent', 0.085, 0.11, 0.671, 0.709, 1.04, 1.51, M['paint'], bev=0.004))
mirror(box('mirror_arm', 0.40, 0.42, 0.70, 0.80, 1.09, 1.108, M['black'], bev=0.005))
mirror(prism('mirror', rect(0.78, 0.90, 1.03, 1.20), 0.397, 0.43, 'u', M['black'], r=0.025, cap=0.01, seg=2))
mirror(prism('mirror_face', rect(0.792, 0.888, 1.042, 1.188), 0.389, 0.40, 'u', M['lens'], r=0.018, cap=0.003, seg=1))

# the hardtop: one white shell over the back and the roof, its windows sunk in
hp = [(-1.725, 0.985), (-0.44, 0.985), (-0.44, 1.548), (0.315, 1.548), (0.335, 1.60), (0.25, 1.642), (-1.55, 1.662), (-1.66, 1.64), (-1.725, 1.56)]
top = prism('hardtop', hp, -0.705, 0.705, 'v', M['top'], r=[0, 0, 0, 0.01, 0.025, 0.035, 0.06, 0.05, 0.05], rn=4, cap=0.04, seg=4)
SW = rect(-1.58, -0.60, 1.075, 1.47)
cut(top, prism('c', SW, 0.69, 0.80, 'v', None, r=0.055, keep=False))
cut(top, prism('c', SW, -0.80, -0.69, 'v', None, r=0.055, keep=False))
cut(top, prism('c', rect(-0.42, 0.42, 1.10, 1.47), -1.80, -1.712, 'u', None, r=0.055, keep=False))
soften(top, 0.007)
cut(top, prism('c', rect(-0.52, 0.52, 0.93, 1.515), -1.80, -1.7185, 'u', None, keep=False, holes=[rect(-0.52 + 2 * g, 0.52 - 2 * g, 0.80, 1.515 - 2 * g)]))
gridcut(top)
mirror(prism('side_glass', rect(-1.60, -0.58, 1.055, 1.49), 0.676, 0.697, 'v', M['glass']))
mirror(box('side_bar', -1.10, -1.078, 0.692, 0.7035, 1.078, 1.467, M['top'], bev=0.003, seg=1))
prism('rear_glass', rect(-0.44, 0.44, 1.08, 1.49), -1.719, -1.70, 'u', M['glass'])
gridcut(box('drip', -1.66, 0.27, 0.70, 0.726, 1.553, 1.573, M['top'], bev=0.007)); mirror(BODY[-1])
for c in (-0.32, 0.0, 0.32):
    gridcut(prism('roofrib', [(0.05, 1.63), (0.05, 1.658), (-1.40, 1.674), (-1.40, 1.645)], c - 0.05, c + 0.05, 'v', M['top'],
                  r=[0, 0.012, 0.012, 0], cap=0.012, seg=2))

# the back: the lamps, the door's handle and hinges, the spare's bracket
for s in (1, -1):
    box('lamp', -1.772, -1.73, s * 0.615 - 0.05, s * 0.615 + 0.05, 0.62, 0.88, M['black'], bev=0.012)
    for w0, w1, c in ((0.80, 0.865, 'amber'), (0.715, 0.79, 'red'), (0.635, 0.705, 'lens')):
        box('lamp_' + c, -1.785, -1.76, s * 0.615 - 0.036, s * 0.615 + 0.036, w0, w1, M[c], bev=0.007)
box('rear_handle', -1.762, -1.735, 0.40, 0.48, 0.868, 0.895, M['black'], bev=0.006)
for w0 in (0.62, 0.86): box('rear_hinge', -1.762, -1.735, -0.55, -0.49, w0, w0 + 0.07, M['black'], bev=0.006)
SPV, SPW = -0.12, 0.80
box('spare_brk', -1.80, -1.735, SPV - 0.10, SPV + 0.10, SPW - 0.09, SPW + 0.09, M['black'], bev=0.012)

# ---------------------------------------------------------------------------------------------- bent, joined
for ob in GLASS: gridcut(ob)
for ob in BODY + GLASS:
    for v in ob.data.vertices:
        c = v.co
        u, vv, w = G(-c.y, c.x, c.z)
        v.co = P(u, vv, w)
body = join(BODY, 'body'); finish(body)
glass = join(GLASS, 'glass'); finish(glass)

# ---------------------------------------------------------------------------------------------- the wheel
# (its own axes: x out of the car, turning about x)
def lathe(name, prof, n, mat):
    bm = bmesh.new(); rings = []
    for x, r in prof:
        rings.append([bm.verts.new((x, 0, 0))] if r < 1e-6 else [bm.verts.new((x, r * cos(2 * pi * k / n), r * sin(2 * pi * k / n))) for k in range(n)])
    m = len(prof)
    for i in range(m):
        A, Bq = rings[i], rings[(i + 1) % m]
        if len(A) == 1 and len(Bq) == 1: continue
        for k in range(n):
            k2 = (k + 1) % n
            if len(A) == 1: bm.faces.new((A[0], Bq[k], Bq[k2]))
            elif len(Bq) == 1: bm.faces.new((A[k], A[k2], Bq[0]))
            else: bm.faces.new((A[k], A[k2], Bq[k2], Bq[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if bm.calc_volume(signed=True) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(mat)
    ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob)
    return ob


TW = 0.1075
half = [(0.085, 0.200), (0.100, 0.212), (TW, 0.245), (TW + 0.002, 0.275), (TW, 0.300), (0.099, 0.322), (0.082, 0.337), (0.045, 0.343)]
tyre = lathe('tyre', [(-x, r) for x, r in half] + [(0, 0.344)] + half[::-1], 32, M['w_rubber'])
WP = []
NB = 15
for i in range(NB):
    for sx, ph in ((1, 0.0), (-1, 0.5)):
        a = 2 * pi * (i + ph) / NB
        xf = lambda p, q, e, a=a: Vector((p, q * cos(a) - e * sin(a), q * sin(a) + e * cos(a)))
        lug = [(sx * 0.036, 0.325), (sx * 0.036, 0.358), (sx * 0.094, 0.358), (sx * 0.114, 0.338), (sx * 0.114, 0.292), (sx * 0.098, 0.292)]
        WP.append(solid('lug', lug, -0.034, 0.034, xf, M['w_rubber'], cap=0.007, side=0.007, seg=1))
        a2 = a + 2 * pi * 0.25 / NB
        xf2 = lambda p, q, e, a=a2: Vector((p, q * cos(a) - e * sin(a), q * sin(a) + e * cos(a)))
        WP.append(solid('mid', rect(sx * 0.004 - 0.026, sx * 0.004 + 0.026, 0.33, 0.357), -0.027, 0.027, xf2, M['w_rubber'], cap=0.006, side=0.006, seg=1))
rimp = [(0.058, 0.0), (0.058, 0.03), (0.054, 0.04), (0.046, 0.048), (0.044, 0.085), (0.036, 0.105), (0.018, 0.148), (0.016, 0.160),
        (0.02, 0.172), (0.05, 0.186), (0.088, 0.190), (0.095, 0.196), (0.097, 0.203), (0.093, 0.209), (0.086, 0.212),
        (-0.088, 0.212), (-0.096, 0.205), (-0.092, 0.19), (-0.06, 0.17), (-0.06, 0.0)]
rim = lathe('rim', rimp, 32, M['w_steel'])
XA = lambda p, q, e: Vector((e, p, q))
for k in range(6):
    a = 2 * pi * (k + 0.5) / 6
    c = solid('c', circle(0.128 * cos(a), 0.128 * sin(a), 0.021, 14), -0.02, 0.09, XA, None)
    cut(rim, c)
rim.data.materials.append(M['w_dark'])
for p in rim.data.polygons:
    c = p.center
    for k in range(6):
        a = 2 * pi * (k + 0.5) / 6
        if math.hypot(c.y - 0.128 * cos(a), c.z - 0.128 * sin(a)) < 0.0215 and c.x < 0.04: p.material_index = list(rim.data.materials).index(M['w_dark'])
for k in range(5):
    a = 2 * pi * k / 5
    WP.append(solid('nut', circle(0.066 * cos(a), 0.066 * sin(a), 0.011, 8), 0.04, 0.062, XA, M['w_metal'], cap=0.003, seg=1))
WP.append(solid('cap', circle(0, 0, 0.026, 16), 0.05, 0.068, XA, M['w_metal'], cap=0.008, seg=2))
wheel = join([tyre, rim] + WP, 'wheel'); finish(wheel)

SPOTS = {'wheel_fl': (WB, TR, 0), 'wheel_fr': (WB, -TR, pi), 'wheel_rl': (-WB, TR, 0), 'wheel_rr': (-WB, -TR, pi)}
wheels = []
for name, (u, v, rz) in SPOTS.items():
    o = bpy.data.objects.new(name, wheel.data); scene.collection.objects.link(o)
    o.location = P(u, v, R); o.rotation_euler = (0, 0, rz); wheels.append(o)
sp = bpy.data.objects.new('spare', wheel.data); scene.collection.objects.link(sp)
sp.location = P(-1.80 - TW - 0.004, SPV, SPW); sp.rotation_euler = (0.5, 0, pi / 2); wheels.append(sp)
wheel.location = (0, 40, 5)      # (the one that's baked: alone, nothing near it)

# ---------------------------------------------------------------------------------------------- unwrapped, baked
def unwrap(ob):
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); VL.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=radians(66), island_margin=0.003)
    bpy.ops.object.mode_set(mode='OBJECT')


scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'; scene.cycles.samples = int(os.environ.get('SPP', 24))
scene.render.bake.margin = 8


def bake(ob, img, final, rough):
    unwrap(ob)
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); VL.objects.active = ob
    bpy.ops.object.bake(type='EMIT')
    im = IMG[img]; im.filepath_raw = os.path.join(OUT, img + '.png'); im.file_format = 'PNG'; im.save()
    m = bpy.data.materials.new(final); m.use_nodes = True
    nt = m.node_tree; bs = nt.nodes['Principled BSDF']
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = im
    nt.links.new(t.outputs['Color'], bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = rough
    ob.data.materials.clear(); ob.data.materials.append(m)
    for p in ob.data.polygons: p.material_index = 0


bake(body, 'ronin_body', 'soft_body', 0.72)
bake(wheel, 'ronin_wheel', 'soft_wheel', 0.82)
bpy.data.objects.remove(wheel)

tris = lambda me: sum(len(p.vertices) - 2 for p in me.polygons)
print('TRIS body', tris(body.data), 'glass', tris(glass.data), 'wheel', tris(wheels[0].data), 'all', tris(body.data) + tris(glass.data) + 5 * tris(wheels[0].data))
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'ronin.blend'))
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'ronin.glb'), export_format='GLB', export_apply=True, export_image_format='WEBP',
                          export_image_quality=88, export_tangents=False)
print('WROTE', os.path.join(OUT, 'ronin.glb'), os.path.getsize(os.path.join(OUT, 'ronin.glb')))
