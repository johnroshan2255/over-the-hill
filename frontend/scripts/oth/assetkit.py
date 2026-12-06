# OVERHILL — THE MODELLED ASSETS' KIT (2026-11-09): what every Blender script of the game's modelled things shares —
# scanned materials (ambientCG, CC0), primitive builders with UVs (boxes, tubes, rings), and THE BAKE: every part's
# materials baked into ONE atlas (colour + tangent normals, 1–2 K) on a packed second UV map, exported as Draco GLB
# (one node per part, at its own origin) + <name>.webp + <name>_n.webp. The game draws such a set with one material
# (the character's: the map, its normal map, the world's light — Gather.ts, Trailer.ts, the building kit).
#
#   import sys, os; sys.path.insert(0, os.path.dirname(__file__)); from assetkit import *
import os, math
import numpy as np
import bpy, bmesh
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
FRONTEND = os.path.normpath(os.path.join(HERE, '..', '..'))
ACG = os.path.join(HERE, '.cache', 'ambientcg')


def reset():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    for m in list(bpy.data.materials): bpy.data.materials.remove(m)


def pbr(name, asset, scale=1.0, tint=(1, 1, 1), rough=0.8, metal=0.0):
    """A material from an ambientCG set (its colour × tint, its GL normal map), sampled on the 'UVMap' layer × scale."""
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree
    b = t.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    uv = t.nodes.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'
    mp = t.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (scale, scale, scale); t.links.new(uv.outputs['UV'], mp.inputs['Vector'])
    c = t.nodes.new('ShaderNodeTexImage'); c.image = bpy.data.images.load(os.path.join(ACG, asset, f'{asset}_1K-JPG_Color.jpg')); t.links.new(mp.outputs['Vector'], c.inputs['Vector'])
    mx = t.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1
    t.links.new(c.outputs['Color'], mx.inputs['A']); mx.inputs['B'].default_value = (*tint, 1); t.links.new(mx.outputs['Result'], b.inputs['Base Color'])
    n = t.nodes.new('ShaderNodeTexImage'); n.image = bpy.data.images.load(os.path.join(ACG, asset, f'{asset}_1K-JPG_NormalGL.jpg')); n.image.colorspace_settings.name = 'Non-Color'
    t.links.new(mp.outputs['Vector'], n.inputs['Vector'])
    nm = t.nodes.new('ShaderNodeNormalMap'); nm.uv_map = 'UVMap'; t.links.new(n.outputs['Color'], nm.inputs['Color']); t.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    return m


def flat(name, rgb, rough=0.6, metal=0.0):
    """A plain material (a lens, a reflector, glass): its colour only."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    return m


def ensure_tex(asset):
    """The set downloaded (1K-JPG) if it isn't here yet."""
    d = os.path.join(ACG, asset)
    if os.path.isdir(d): return
    import urllib.request, zipfile, io, ssl
    ctx = ssl._create_unverified_context()
    # (a plain browser's User-Agent: the site answers Python's own with 403 — 2026-12-03)
    req = urllib.request.Request(f'https://ambientcg.com/get?file={asset}_1K-JPG.zip', headers={'User-Agent': 'Mozilla/5.0'})
    data = urllib.request.urlopen(req, context=ctx).read()
    os.makedirs(d, exist_ok=True); zipfile.ZipFile(io.BytesIO(data)).extractall(d)


def obj(name, bm, mats, smooth=True):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(m)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    for p in me.polygons: p.use_smooth = smooth
    return o


def new_bm():
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new('UVMap'); return bm, uvl


def box(bm, uvl, c, half, mat=0, k=1.0, u=Vector((1, 0, 0)), v=Vector((0, 1, 0)), w=Vector((0, 0, 1))):
    """A box at c, half extents `half` along the axes u, v, w; box-mapped UVs (k: texture repeats a metre)."""
    hx, hy, hz = half
    P = lambda sx, sy, sz: c + u * (sx * hx) + v * (sy * hy) + w * (sz * hz)
    vs = {(sx, sy, sz): bm.verts.new(P(sx, sy, sz)) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)}
    faces = [((-1, -1, -1), (-1, 1, -1), (-1, 1, 1), (-1, -1, 1), 'yz', -1), ((1, -1, -1), (1, -1, 1), (1, 1, 1), (1, 1, -1), 'yz', 1),
             ((-1, -1, -1), (-1, -1, 1), (1, -1, 1), (1, -1, -1), 'xz', -1), ((-1, 1, -1), (1, 1, -1), (1, 1, 1), (-1, 1, 1), 'xz', 1),
             ((-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1), 'xy', -1), ((-1, -1, 1), (-1, 1, 1), (1, 1, 1), (1, -1, 1), 'xy', 1)]
    for a, b, cc, d, pl, _ in faces:
        f = bm.faces.new((vs[a], vs[b], vs[cc], vs[d])); f.material_index = mat
        for lp, key in zip(f.loops, (a, b, cc, d)):
            x, y, z = key[0] * hx, key[1] * hy, key[2] * hz
            uu, vv = {'yz': (y, z), 'xz': (x, z), 'xy': (x, y)}[pl]
            lp[uvl].uv = (uu * k + c.x * 0.37, vv * k + c.z * 0.29)
    # RIGHT WAY OUT (2026-12-06 — the user: "it's actually a paper showing nothing inside"): the faces above wind outward
    # for a LEFT-handed basis only (u × v = −w); for any other — the default x, y, z — every face pointed in, and the
    # game (one side drawn) showed a box's far inner faces from outside: an open box of paper. ~7 700 of the places'
    # boxes, 1 300 of the kit's, the trailer's. Turned here, whatever the basis.
    if Vector(u).cross(Vector(v)).dot(Vector(w)) > 0:
        bmesh.ops.reverse_faces(bm, faces=list({f for vv_ in vs.values() for f in vv_.link_faces}))
    return vs


def tube(bm, uvl, path, radii, mat=0, sides=10, caps=True, k=1.0):
    """A tube along `path` (points), its cross-section an ellipse (radii[i] = (a, b)), UVs along it (the grain along)."""
    rings = []
    for i, p in enumerate(path):
        d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        ref = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
        side = d.cross(ref).normalized(); up = side.cross(d).normalized()
        a, b = radii[i]
        rings.append([bm.verts.new(p + side * math.cos(s / sides * 2 * math.pi) * a + up * math.sin(s / sides * 2 * math.pi) * b) for s in range(sides)])
    acc = [0.0]
    for i in range(len(path) - 1): acc.append(acc[-1] + (path[i + 1] - path[i]).length)
    circ = 2 * math.pi * max(radii[0])
    for i in range(len(path) - 1):
        for s in range(sides):
            f = bm.faces.new((rings[i][s], rings[i][(s + 1) % sides], rings[i + 1][(s + 1) % sides], rings[i + 1][s])); f.material_index = mat
            for lp, (uu, vv) in zip(f.loops, ((s, acc[i]), (s + 1, acc[i]), (s + 1, acc[i + 1]), (s, acc[i + 1]))):
                lp[uvl].uv = (vv * k, uu / sides * circ * k)
    if caps:
        f = bm.faces.new(list(reversed(rings[0]))); f.material_index = mat
        f = bm.faces.new(rings[-1]); f.material_index = mat
    # (RIGHT WAY OUT, 2026-12-06: each ring runs clockwise about the tube's direction — side × up = −d — so the sides
    #  and both caps all faced in: wheels, barrels, lamps, pipes. Turned whole.)
    bmesh.ops.reverse_faces(bm, faces=list({f for r in rings for v in r for f in v.link_faces}))
    return rings


def bevel(o, width=0.004, segments=2, angle=40):
    m = o.modifiers.new('bev', 'BEVEL'); m.width = width; m.segments = segments; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(angle)
    apply_mods(o)


def apply_mods(o):
    bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = o; o.select_set(True)
    for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
    o.select_set(False)


def unwrap_own(o, angle=66):
    """Its own 'UVMap' by smart projection (a part made without UVs)."""
    if 'UVMap' not in o.data.uv_layers: o.data.uv_layers.new(name='UVMap')
    bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=0.02)
    bpy.ops.object.mode_set(mode='OBJECT'); o.select_set(False)


def bake(parts, out_glb, tex=1024, weight=None, log=print, quality=(90, 92)):
    """THE BAKE: an 'atlas' UV map packed over every part (texel density × weight[name]), each material baked into it —
    colour, then tangent normals — saved as WebP beside the GLB; the GLB exported with the atlas as its only UV map."""
    sc = bpy.context.scene
    weight = weight or {}
    for o in parts:
        o.data.uv_layers.new(name='atlas'); o.data.uv_layers['atlas'].active = True
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True); s = weight.get(o.name, 1.0); o.scale = (s, s, s)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.01, scale_to_bounds=False, correct_aspect=True)
    bpy.ops.uv.pack_islands(margin=0.005)
    bpy.ops.object.mode_set(mode='OBJECT')
    for o in parts: o.scale = (1, 1, 1)
    img_c = bpy.data.images.new(os.path.basename(out_glb)[:-4] + '_c', tex, tex, alpha=False)
    img_n = bpy.data.images.new(os.path.basename(out_glb)[:-4] + '_n', tex, tex, alpha=False); img_n.colorspace_settings.name = 'Non-Color'
    def target(img):
        for m in bpy.data.materials:
            if not m.use_nodes: continue
            t = m.node_tree
            n = t.nodes.get('BAKE') or t.nodes.new('ShaderNodeTexImage'); n.name = 'BAKE'; n.image = img
            t.nodes.active = n
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 4
    sc.render.bake.margin = 6; sc.render.bake.use_clear = True
    target(img_c); bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, margin=6)
    target(img_n); bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT', margin=6)
    os.makedirs(os.path.dirname(out_glb), exist_ok=True)
    sc.view_settings.view_transform = 'Standard'
    def save(img, path, q):
        sc.render.image_settings.file_format = 'WEBP'; sc.render.image_settings.color_mode = 'RGB'; sc.render.image_settings.quality = q
        img.save_render(path, scene=sc)
    out_c, out_n = out_glb[:-4] + '.webp', out_glb[:-4] + '_n.webp'
    save(img_c, out_c, quality[0]); save(img_n, out_n, quality[1])
    log(f'baked {tex}²: {out_c} ({os.path.getsize(out_c) / 1e3:.0f} kB), {out_n} ({os.path.getsize(out_n) / 1e3:.0f} kB)')
    for o in parts:
        me = o.data
        if 'UVMap' in me.uv_layers: me.uv_layers.remove(me.uv_layers['UVMap'])
        me.uv_layers['atlas'].name = 'UVMap'
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=out_glb, export_format='GLB', use_selection=True, export_yup=True, export_normals=True, export_texcoords=True,
                              export_materials='NONE', export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
                              export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=12)
    n_tris = 0
    for o in parts: o.data.calc_loop_triangles(); n_tris += len(o.data.loop_triangles)
    log(f'wrote {out_glb}: {os.path.getsize(out_glb) / 1e3:.1f} kB, {len(parts)} parts, {n_tris} triangles')
    return img_c, img_n


def preview(parts, img_c, img_n, path, shots, ground=(0.16, 0.2, 0.1), res=(1400, 800)):
    """The look: the parts with the baked atlas (Eevee), from each shot (name, camera location, target)."""
    sc = bpy.context.scene
    mat = bpy.data.materials.new('atlas_preview'); mat.use_nodes = True; t = mat.node_tree; b = t.nodes['Principled BSDF']
    ti = t.nodes.new('ShaderNodeTexImage'); ti.image = img_c; t.links.new(ti.outputs['Color'], b.inputs['Base Color'])
    tn = t.nodes.new('ShaderNodeTexImage'); tn.image = img_n
    nm = t.nodes.new('ShaderNodeNormalMap'); t.links.new(tn.outputs['Color'], nm.inputs['Color']); t.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    b.inputs['Roughness'].default_value = 0.7
    for o in parts: o.data.materials.clear(); o.data.materials.append(mat)
    bpy.ops.mesh.primitive_plane_add(size=30); pl = bpy.context.object
    pm = bpy.data.materials.new('ground'); pm.use_nodes = True; pm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*ground, 1); pl.data.materials.append(pm)
    sc.render.engine = next((e for e in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE') if e in [i.identifier for i in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]))
    vts = [v.identifier for v in bpy.types.ColorManagedViewSettings.bl_rna.properties['view_transform'].enum_items]
    sc.view_settings.view_transform = 'AgX' if 'AgX' in vts else 'Filmic'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.62, 0.72, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.7
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.5; sun.rotation_euler = (math.radians(50), 0, math.radians(35)); sc.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 40
    sc.render.resolution_x, sc.render.resolution_y = res
    os.makedirs(path, exist_ok=True)
    for name, loc, tgt in shots:
        cam.location = loc; cam.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(path, f'{name}.png'); bpy.ops.render.render(write_still=True)


FAR_SEP = float(os.environ.get('FAR_SEP', 0.02))

def far_lod(o, target, min_size=0.3, suffix='__far', log=None):
    """A FAR copy of object o (its AO / paint in the vertices kept): the small loose parts dropped (each connected
    piece whose box is under min_size m across — nails, trim, a hinge: nothing at 70 m), then decimated (collapse) to
    about `target` triangles. Named o.name + suffix; returns it."""
    me = o.data.copy(); lo = o.copy(); lo.data = me; lo.name = o.name + suffix
    bpy.context.scene.collection.objects.link(lo)
    bm = bmesh.new(); bm.from_mesh(me)
    seen = set(); drop = []
    for v in bm.verts:
        if v.index in seen: continue
        stack = [v]; isl = []
        seen.add(v.index)
        while stack:
            a = stack.pop(); isl.append(a)
            for e in a.link_edges:
                b = e.other_vert(a)
                if b.index not in seen: seen.add(b.index); stack.append(b)
        xs = [p.co.x for p in isl]; ys = [p.co.y for p in isl]; zs = [p.co.z for p in isl]
        if max(max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)) < min_size: drop.extend(isl)
    if drop: bmesh.ops.delete(bm, geom=drop, context='VERTS')
    # (its pieces held further apart than the near model's — it's seen from 70 m out to the tier's reach, where a step of
    #  the depth buffer is 1 mm … 16 cm — before the collapse: a box's face moved, still a box — separate_coplanar)
    separate_coplanar(bm, sep=FAR_SEP, tol=FAR_SEP * 0.75, min_area=4e-4, log=log, name=lo.name + ' (before the collapse)')
    bm.to_mesh(me); bm.free()
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    if n > target:
        m = lo.modifiers.new('dec', 'DECIMATE'); m.decimate_type = 'COLLAPSE'; m.ratio = max(0.02, target / n); m.use_collapse_triangulate = True
        bpy.ops.object.select_all(action='DESELECT'); lo.select_set(True); bpy.context.view_layer.objects.active = lo
        bpy.ops.object.modifier_apply(modifier='dec')
    # (… and what the collapse still laid together — a roof's sheets flattened onto its deck: a short pass after it)
    bm = bmesh.new(); bm.from_mesh(lo.data)
    drop_covered(bm, tol=FAR_SEP * 0.75, log=log, name=lo.name)
    separate_coplanar(bm, sep=FAR_SEP, tol=FAR_SEP * 0.75, min_area=4e-4, rounds=4, log=log, name=lo.name + ' (after the collapse)')
    bm.to_mesh(lo.data); bm.free()
    lo.data.calc_loop_triangles()
    return lo


def _clip_area(P, Q):
    """The area of convex polygon P ∩ convex polygon Q (2D lists, either winding) — Sutherland–Hodgman."""
    def area(R):
        return 0.5 * sum(R[i][0] * R[(i + 1) % len(R)][1] - R[(i + 1) % len(R)][0] * R[i][1] for i in range(len(R)))
    if area(Q) < 0: Q = Q[::-1]
    out = P if area(P) >= 0 else P[::-1]
    for i in range(len(Q)):
        a, b = Q[i], Q[(i + 1) % len(Q)]
        side = lambda p: (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
        inp = out; out = []
        if not inp: break
        for k in range(len(inp)):
            p, q = inp[k], inp[(k + 1) % len(inp)]
            sp, sq = side(p), side(q)
            if sp >= 0: out.append(p)
            if (sp >= 0) != (sq >= 0):
                t = sp / (sp - sq); out.append((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t))
    return abs(area(out)) if len(out) >= 3 else 0.0


def _coplanar_pairs(faces, fisl, K, near, min_area, areas=None):
    """Faces of different pieces (fisl) facing the same way (dot ≥ 0.995) with every corner of one within `near` of the
    other's plane, overlapping by at least min_area: {(i, j): (j's mean offset from i's plane along i's normal, the
    largest)}; with `areas` a dict, their overlap in it too."""
    CO = np.zeros((len(faces), K, 3))
    for i, f in enumerate(faces):
        cs = [v.co[:] for v in f.verts]; cs += [cs[0]] * (K - len(cs)); CO[i] = cs
    NR = np.array([f.normal[:] for f in faces]); NR /= np.maximum(1e-12, np.linalg.norm(NR, axis=1))[:, None]
    D = np.einsum('ic,ic->i', NR, CO[:, 0])
    lo = np.floor((CO.min(1) - near) / 0.5).astype(np.int64); hi = np.floor((CO.max(1) + near) / 0.5).astype(np.int64)
    grid = {}
    for i in range(len(faces)):
        for x in range(lo[i, 0], hi[i, 0] + 1):
            for y in range(lo[i, 1], hi[i, 1] + 1):
                for z in range(lo[i, 2], hi[i, 2] + 1): grid.setdefault((x, y, z), []).append(i)
    pairs = {}
    for F in grid.values():
        if len(F) < 2: continue
        F = np.array(F)
        dots = NR[F] @ NR[F].T
        dist = np.einsum('ic,jkc->ijk', NR[F], CO[F]) - D[F][:, None, None]
        gapmax = np.abs(dist).max(-1)
        m = (dots >= 0.995) & (gapmax < near) & (fisl[F][:, None] != fisl[F][None, :])
        for a, b in zip(*np.nonzero(np.triu(m, 1))):
            i, j = int(F[a]), int(F[b])
            if (i, j) in pairs: continue
            n = NR[i]; u = CO[i, 1] - CO[i, 0]; u /= max(1e-12, np.linalg.norm(u)); w = np.cross(n, u)
            P = [(float(np.dot(c, u)), float(np.dot(c, w))) for c in CO[i, :len(faces[i].verts)]]
            Q = [(float(np.dot(c, u)), float(np.dot(c, w))) for c in CO[j, :len(faces[j].verts)]]
            ar = _clip_area(P, Q)
            if ar >= min_area:
                pairs[(i, j)] = (float(dist[a, b].mean()), float(gapmax[a, b]))
                if areas is not None: areas[(i, j)] = ar
    return pairs


def drop_covered(bm, tol, min_area=4e-4, cover=0.8, log=None, name=''):
    """THE FAR COPY, AFTER ITS COLLAPSE: nothing in it is a box any more, so a face can't be moved out on its own and a
    piece moved whole lays its other faces on their neighbours. Here a face lying BEHIND a same-facing face of another
    piece (within `tol` of its plane) and covered by such faces over `cover` of its area is deleted — it can't be seen
    at all (a roof's deck under its sheets). First, a sheet the collapse flattened is two faces on the same corners facing
    apart, and the export keeps just one of them, either: here the one facing out from the building's middle is kept.
    Returns how many went."""
    bm.normal_update()
    mid = sum((v.co for v in bm.verts), Vector()) / max(1, len(bm.verts))
    twins = {}
    for f in bm.faces: twins.setdefault(frozenset(v.index for v in f.verts), []).append(f)
    inward = [f for fs_ in twins.values() if len(fs_) > 1 for f in sorted(fs_, key=lambda f: -f.normal.dot(f.calc_center_median() - mid))[1:]]
    if inward: bmesh.ops.delete(bm, geom=inward, context='FACES_ONLY')
    bm.verts.index_update(); bm.faces.index_update(); bm.normal_update()
    isl = np.full(len(bm.verts), -1, np.int64); n_isl = 0
    for v in bm.verts:
        if isl[v.index] >= 0: continue
        isl[v.index] = n_isl; stack = [v]
        while stack:
            a = stack.pop()
            for e in a.link_edges:
                b = e.other_vert(a)
                if isl[b.index] < 0: isl[b.index] = n_isl; stack.append(b)
        n_isl += 1
    faces = [f for f in bm.faces if f.calc_area() >= min_area]
    if not faces: return 0
    fisl = np.array([isl[f.verts[0].index] for f in faces], np.int64)
    K = max(len(f.verts) for f in faces)
    areas = {}
    pairs = _coplanar_pairs(faces, fisl, K, tol, min_area, areas)
    covered = np.zeros(len(faces))
    for (i, j), (g, gx) in pairs.items():
        # (g > 0: j stands in front of i; the two in one plane — the collapse's doing — the smaller one is the covered one)
        back = (i if faces[i].calc_area() <= faces[j].calc_area() else j) if abs(g) < 2e-4 else (i if g > 0 else j)
        covered[back] += areas[(i, j)]
    gone = [faces[k] for k in range(len(faces)) if covered[k] >= cover * faces[k].calc_area()]
    area = sum(f.calc_area() for f in gone)
    if gone: bmesh.ops.delete(bm, geom=gone, context='FACES_ONLY')
    if log: log(f'{name}: {len(inward)} flattened sheets made one-sided, {len(gone)} faces covered in front deleted ({area:.2f} m²)')
    return len(gone)


def separate_coplanar(bm, sep=0.004, tol=0.0035, min_area=1e-4, rounds=8, log=None, name=''):
    """NOTHING IN ONE PLANE (2026-12-03 — the user: "almost all houses' colour is vibrating"): two loose pieces of one
    mesh (a box each — sheets of tin lapped, shingles in courses, plinth blocks, boards) whose faces lie within `tol`
    of one plane, facing the same way and overlapping, z-fight: the depth buffer can't tell them apart and the nearer
    one changes from pixel to pixel and frame to frame. Each plane's fighting faces are LAYERED, in the order they were
    built: each takes the least move OUT along its normal that leaves it `sep` from every overlapping face already
    placed — lapped sheets 0 / +sep / 0 …, a sheet's corner under three others 0 … +3 sep. A box piece (8 corners, 6
    faces: nearly all of them) has only that face moved, so the box grows that much thicker there and nothing else of it
    moves; any other piece moves whole. 4 mm is 4 steps of the depth buffer at 70 m (the near LOD's reach) for the
    game's 0.3 m near plane. Returns the pairs left (0)."""
    bm.verts.index_update(); bm.faces.index_update(); bm.normal_update()
    nv = len(bm.verts); isl = np.full(nv, -1, np.int64); n_isl = 0
    for v in bm.verts:
        if isl[v.index] >= 0: continue
        isl[v.index] = n_isl; stack = [v]
        while stack:
            a = stack.pop()
            for e in a.link_edges:
                b = e.other_vert(a)
                if isl[b.index] < 0: isl[b.index] = n_isl; stack.append(b)
        n_isl += 1
    members = [[] for _ in range(n_isl)]
    for v in bm.verts: members[isl[v.index]].append(v)
    nfac = np.zeros(n_isl, np.int64)
    for f in bm.faces: nfac[isl[f.verts[0].index]] += 1
    boxy = np.array([len(members[k]) == 8 and nfac[k] == 6 for k in range(n_isl)])
    faces = [f for f in bm.faces if f.calc_area() >= min_area]
    fisl = np.array([isl[f.verts[0].index] for f in faces], np.int64)
    K = max(len(f.verts) for f in faces) if faces else 3
    left = 0; grown = []; whole = 0
    near = 3.5 * sep  # (faces this close are watched too: a move mustn't make them fight)
    for rnd in range(rounds):
        pairs = _coplanar_pairs(faces, fisl, K, near, min_area)
        NR = np.array([f.normal[:] for f in faces]); NR /= np.maximum(1e-12, np.linalg.norm(NR, axis=1))[:, None]
        fight = [(i, j) for (i, j), (g, gx) in pairs.items() if gx < tol]
        left = len(fight)
        if not fight: break
        # the faces to move: the later of each fighting pair; each held by its watched neighbours that stand still or
        # were placed before it (in build order) — their moves this round counted
        movers = set(max(i, j, key=lambda f: (fisl[f], f)) for i, j in fight)
        held = {}
        for (i, j), (g, gx) in pairs.items():
            # (g: j's offset from i's plane along i's normal)
            for me, other, off in ((j, i, g), (i, j, -g)):
                if me not in movers: continue
                if other in movers and (fisl[other], other) > (fisl[me], me): continue
                held.setdefault(me, []).append((other, off))
        moved = {}
        for f in sorted(movers, key=lambda f: (fisl[f], f)):
            cur = [off - moved.get(o, 0.0) * float(NR[o] @ NR[f]) for o, off in held.get(f, [])]
            for t in sorted({0.0} | {sep - c for c in cur if sep - c > 0} | {-sep - c for c in cur if -sep - c > 0}):
                if all(abs(c + t) >= sep - 1e-6 for c in cur): break
            if t <= 0: continue
            moved[f] = t; tv = Vector(NR[f] * t)
            if boxy[fisl[f]]:
                for v in faces[f].verts: v.co += tv
            else:
                for v in members[fisl[f]]: v.co += tv
                whole += 1
            grown.append(t)
        bm.normal_update()
    if log:
        g = np.array(grown) if grown else np.zeros(1)
        log(f'{name}: {len(grown)} faces moved out (by {np.median(g) * 1000:.1f} mm, at most {g.max() * 1000:.1f}; {whole} whole pieces) in {rnd + 1} rounds, {left} pairs left')
    return left


def patch_gltf_vertex_colors():
    """BLENDER 5.2's glTF EXPORTER, ITS VERTEX COLOURS (2026-12-03 — places.glb rebuilt on Windows came out with every
    building white): exporting the active colour (export_vertex_color='ACTIVE') of a mesh with several materials, the
    first material's primitive is filed under COLOR_0 but every later one under the colour's own name ('AOAO') — so the
    exporter takes them for primitives not using it and sets their colours to 1.0 (primitive_extract.py,
    manage_material_info: `material_idxs_using_vc[material_idx] = materials_use_vc`). Patched here, in this run only:
    each later material filed under the COLOR_n it shares. Returns True if the patch went in."""
    import inspect, textwrap
    from io_scene_gltf2.blender.exp import primitive_extract as pe
    C = pe.PrimitiveCreator
    src = textwrap.dedent(inspect.getsource(C.manage_material_info))
    bad = 'self.material_idxs_using_vc[material_idx] = materials_use_vc'
    if bad not in src: return False
    src = src.replace(bad, "self.material_idxs_using_vc[material_idx] = next((v['gltf_name'] for v in self.vc_infos if (v['color'] or '') + (v['alpha'] or '') == materials_use_vc), materials_use_vc)")
    # (its private names, as the class body would have mangled them)
    src = src.replace('self.__', 'self._PrimitiveCreator__')
    ns = {}
    exec(compile(src, pe.__file__, 'exec'), pe.__dict__, ns)
    C.manage_material_info = ns['manage_material_info']
    return True
