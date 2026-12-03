# THE EVENTS' GEAR (2026-12-01 — docs/events/REWARDS.md `gear`): a ROOF RACK and a LIGHT BAR, made here in Blender as the
# cars' own parts are, and fitted to each car's roof by the game (src/oth/Gear.ts — the roof measured off the car's own
# body: its top, its footprint). So that one set of parts fits 21 roofs, the rack is made of PIECES each a metre long in
# one direction only — the game stretches a piece along that one axis (a rail to the roof's length, a cross bar to its
# width), never across it: a tube stays a tube.
#
#   gear.glb   every piece its own mesh, coloured by vertex (no textures):
#     rail      a round tube, 32 mm, 1 m along +z (the car's length — glTF), its middle at the origin
#     cross     a load bar: 45 × 22 mm, 1 m along x, its middle at the origin
#     post      an upright, 28 mm, 1 m up (+y) from the origin
#     foot      a roof clamp: a rubber pad and its tower, 9 cm up, the origin at the pad's underside
#     shovel    a long shovel to lie in the rack: ash handle, D-grip, steel blade; 1.0 m, its middle at the origin
#     jack      a high-lift jack: the red I-bar, the climbing block and its handle; 1.0 m, its middle at the origin
#     bar       the LIGHT BAR's housing: 1.0 m across x, finned black alloy, its brackets — the origin at the brackets'
#               feet (the bar stands 7 cm over them)
#     lens      its eight lenses: their own faces, 3 mm proud of the housing's front (−z): the game lights THESE, as a
#               car's lamps are lit on their lenses (Lamps.ts)
#
#   blender -b --factory-startup --python scripts/oth/gear.py -- [OUT=src/assets/models/gear] [PREVIEW=<dir>]
import bpy, bmesh, sys, os, math
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
kw = dict(a.split('=', 1) for a in argv if '=' in a)
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = kw.get('OUT', os.path.join(ROOT, 'src', 'assets', 'models', 'gear'))
PREVIEW = kw.get('PREVIEW')
os.makedirs(OUT, exist_ok=True)

def lin(r, g, b): return tuple((c / 255) ** 2.2 for c in (r, g, b))
BLACK = lin(30, 31, 33)        # powder-coated steel
RUBBER = lin(18, 18, 19)
ALLOY = lin(150, 152, 156)     # bare alloy: the clamps' bolts, the bar's ends
ASH = lin(170, 132, 88)        # a shovel's handle, oiled
STEEL = lin(92, 96, 100)
RED = lin(168, 34, 28)         # a high-lift jack's red
LENS = lin(225, 232, 238)      # clear polycarbonate over a silver reflector
REFL = lin(176, 182, 190)


def new_bm():
    bm = bmesh.new()
    bm.loops.layers.color.new('Col')
    return bm

def paint(bm, faces, col):
    layer = bm.loops.layers.color['Col']
    for f in faces:
        for l in f.loops: l[layer] = (*col, 1.0)

def box(bm, c, half, col, rot=None):
    """A box about c (Blender space: x right, y forward, z up), half-sizes `half`."""
    before = set(bm.faces)
    r = bmesh.ops.create_cube(bm, size=1.0)
    m = Matrix.Diagonal((half[0] * 2, half[1] * 2, half[2] * 2, 1.0))
    if rot is not None: m = rot.to_4x4() @ m
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector(c)) @ m, verts=r['verts'])
    paint(bm, [f for f in bm.faces if f not in before], col)

def cyl(bm, p0, p1, r, col, sides=10, caps=True):
    """A round tube from p0 to p1."""
    p0, p1 = Vector(p0), Vector(p1)
    d = (p1 - p0); L = d.length; d.normalize()
    u = d.orthogonal().normalized(); v = d.cross(u)
    ring = lambda c: [bm.verts.new(c + (u * math.cos(a) + v * math.sin(a)) * r) for a in (2 * math.pi * i / sides for i in range(sides))]
    a, b = ring(p0), ring(p1)
    fs = [bm.faces.new((a[i], a[(i + 1) % sides], b[(i + 1) % sides], b[i])) for i in range(sides)]
    if caps: fs += [bm.faces.new(list(reversed(a))), bm.faces.new(b)]
    paint(bm, fs, col)

def finish(bm, name):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    if 'Col' in me.color_attributes:
        me.color_attributes.active_color = me.color_attributes['Col']
        me.color_attributes.render_color_index = 0
    for p in me.polygons: p.use_smooth = False
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def pieces():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    obs = []
    # RAIL: along Blender y (the car's length; glTF z), 1 m, its middle at the origin
    bm = new_bm(); cyl(bm, (0, -0.5, 0), (0, 0.5, 0), 0.016, BLACK, 10); obs.append(finish(bm, 'rail'))
    # CROSS: a load bar along x, aero section (a flat oval: two boxes), 1 m
    bm = new_bm(); box(bm, (0, 0, 0), (0.5, 0.0225, 0.011), BLACK); box(bm, (0, 0, -0.012), (0.497, 0.012, 0.004), BLACK); obs.append(finish(bm, "cross"))   # (its ends in from the top box's: in one plane)
    # POST: up z, 1 m from the origin
    bm = new_bm(); cyl(bm, (0, 0, 0), (0, 0, 1.0), 0.014, BLACK, 8); obs.append(finish(bm, 'post'))
    # FOOT: the rubber pad on the roof, the tower up to the load bar, its bolt heads
    bm = new_bm()
    box(bm, (0, 0, 0.0075), (0.028, 0.048, 0.0075), RUBBER)
    box(bm, (0, 0, 0.05), (0.02, 0.032, 0.036), BLACK)
    for sy in (-1, 1): cyl(bm, (0.021, sy * 0.016, 0.06), (0.028, sy * 0.016, 0.06), 0.007, ALLOY, 6)
    obs.append(finish(bm, 'foot'))
    # SHOVEL: an ash handle with a D-grip, a steel blade — lying flat (the blade's face up), 1.0 m along y
    bm = new_bm()
    cyl(bm, (0, -0.5, 0.0), (0, 0.2, 0.0), 0.017, ASH, 8)
    cyl(bm, (0, 0.2, 0.0), (0, 0.27, 0.0), 0.021, STEEL, 8)                 # the socket
    box(bm, (0, 0.38, -0.004), (0.115, 0.115, 0.004), STEEL)                 # the blade
    box(bm, (0, 0.49, -0.004), (0.095, 0.012, 0.0035), STEEL)                # its rounded tip (in from the blade's faces: they lay in one)
    for sx in (-1, 1): cyl(bm, (sx * 0.055, -0.5, 0), (sx * 0.055, -0.6, 0), 0.008, ASH, 6)
    box(bm, (0, -0.6, 0), (0.06, 0.009, 0.009), ASH)                         # the D-grip
    obs.append(finish(bm, 'shovel'))
    # JACK: the red I-bar with its holes' row painted dark, the climbing block, the handle folded along it
    bm = new_bm()
    # (the web's and the flanges' ends 3 and 1.5 mm in from the bar's: they lay in one plane with each other and with
    #  the foot's underside — 2026-12-03, zfight.mjs)
    box(bm, (0, 0, 0.0), (0.03, 0.497, 0.009), RED)                          # the bar's web, flat
    for sx in (-1, 1): box(bm, (sx * 0.028, 0, 0.0), (0.006, 0.4985, 0.016), RED)   # its flanges
    box(bm, (0, -0.47, 0.0), (0.06, 0.03, 0.02), STEEL)                      # the foot
    box(bm, (0, 0.08, 0.02), (0.045, 0.09, 0.03), STEEL)                     # the climbing block
    cyl(bm, (0.04, 0.12, 0.035), (0.04, 0.48, 0.035), 0.011, STEEL, 8)        # the handle, folded down along the bar
    box(bm, (0, 0.495, 0.0), (0.035, 0.012, 0.018), RED)                     # the top clamp
    obs.append(finish(bm, 'jack'))
    # THE LIGHT BAR: a finned housing 1.0 m across, its face forward (Blender +y; glTF −z), on two brackets
    bm = new_bm()
    H0, H1, D = 0.07, 0.155, 0.075                                           # its underside, top; depth
    box(bm, (0, 0, (H0 + H1) / 2), (0.5, D / 2, (H1 - H0) / 2), BLACK)
    for i in range(24):                                                       # the cooling fins on its back
        x = -0.46 + 0.92 * i / 23
        box(bm, (x, -D / 2 - 0.009, (H0 + H1) / 2), (0.003, 0.009, (H1 - H0) / 2 - 0.006), BLACK)
    for sx in (-1, 1):                                                        # the end caps, the brackets
        box(bm, (sx * 0.502, 0, (H0 + H1) / 2), (0.006, D / 2 + 0.004, (H1 - H0) / 2 + 0.004), ALLOY)
        box(bm, (sx * 0.44, 0, (H0 + 0.006) / 2), (0.012, 0.03, (H0 - 0.006) / 2), BLACK)   # (from inside its pad: their undersides lay in one)
        box(bm, (sx * 0.44, 0, 0.004), (0.03, 0.04, 0.004), RUBBER)
    # the reflector wells behind each lens: a silver face 1.5 mm proud of the housing's front (2026-12-03: it lay IN it —
    # silver and black fought there, flickering; the lens 3 mm out, before it)
    N, W, Hh = 8, 0.1, 0.064
    for i in range(N):
        x = -0.5 + (i + 0.5) / N
        box(bm, (x, D / 2 - 0.0025, (H0 + H1) / 2), (W / 2, 0.004, Hh / 2), REFL)
    obs.append(finish(bm, 'bar'))
    # ITS LENSES: each its own flat face, 3 mm proud of the housing's front — what is lit
    bm = new_bm()
    layer = bm.loops.layers.color['Col']
    for i in range(N):
        x = -0.5 + (i + 0.5) / N
        y = D / 2 + 0.003; z0, z1 = (H0 + H1) / 2 - Hh / 2, (H0 + H1) / 2 + Hh / 2
        # (a rounded rectangle: its corners cut, as the lamps' own lenses are)
        c = 0.012
        pts = [(x - W / 2 + c, z0), (x + W / 2 - c, z0), (x + W / 2, z0 + c), (x + W / 2, z1 - c), (x + W / 2 - c, z1), (x - W / 2 + c, z1), (x - W / 2, z1 - c), (x - W / 2, z0 + c)]
        vs = [bm.verts.new((px, y, pz)) for px, pz in pts]
        f = bm.faces.new(vs)
        for l in f.loops: l[layer] = (*LENS, 1.0)
    for f in bm.faces: f.normal_update()
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new('lens'); bm.to_mesh(me); bm.free()
    me.color_attributes.active_color = me.color_attributes['Col']; me.color_attributes.render_color_index = 0
    ob = bpy.data.objects.new('lens', me); bpy.context.scene.collection.objects.link(ob); obs.append(ob)
    # (the lenses face forward: their normals +y — made so, whatever the winding)
    for p in me.polygons:
        if p.normal.y < 0: p.flip()
    me.update()

    for o in bpy.data.objects: o.select_set(o in obs)
    bpy.context.view_layer.objects.active = obs[0]
    path = os.path.join(OUT, 'gear.glb')
    args = dict(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=True, export_materials='NONE', export_normals=True, export_texcoords=False, export_animations=False)
    try: bpy.ops.export_scene.gltf(**args, export_vertex_color='ACTIVE', export_all_vertex_colors=False)
    except TypeError: bpy.ops.export_scene.gltf(**args, export_colors=True)
    print(f'  gear.glb  {", ".join(f"{o.name} {len(o.data.polygons)}" for o in obs)} faces  {os.path.getsize(path) / 1024:.1f} kB')
    if PREVIEW: preview(obs)


def preview(obs):
    """A picture of each piece laid out in a row (Eevee, a sun and a grey floor)."""
    os.makedirs(PREVIEW, exist_ok=True)
    sc = bpy.context.scene
    x = 0.0
    for o in obs:
        o.location = (x, 0, 0.3); x += 1.25
        m = bpy.data.materials.new(o.name); m.use_nodes = True
        nt = m.node_tree; b = nt.nodes['Principled BSDF']; a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'
        nt.links.new(a.outputs['Color'], b.inputs['Base Color'])
        o.data.materials.append(m)
    bpy.ops.mesh.primitive_plane_add(size=40, location=(x / 2, 0, 0))
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3; sun.rotation_euler = (0.7, 0.2, 0.6); sc.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.location = (x / 2 - 0.6, -4.2, 2.6); cam.rotation_euler = (math.radians(58), 0, 0)
    sc.render.resolution_x, sc.render.resolution_y = 1600, 700
    sc.render.filepath = os.path.join(PREVIEW, 'gear.png')
    bpy.ops.render.render(write_still=True)


pieces()
