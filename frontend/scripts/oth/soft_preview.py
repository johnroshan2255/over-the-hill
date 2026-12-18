# The soft car's pictures: the exported .glb read back in (what the game would load) and rendered from four sides.
#   blender -b -P scripts/oth/soft_preview.py -- softcars/ronin.glb
import bpy, os, sys, math
import numpy as np
from mathutils import Vector

glb = os.path.abspath(sys.argv[sys.argv.index('--') + 1])
out = os.path.splitext(glb)[0]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = int(os.environ.get('SPP', 40)); sc.cycles.use_denoising = True
sc.render.resolution_x, sc.render.resolution_y = 1280, 800
sc.view_settings.view_transform = 'Standard'
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.62, 0.74, 0.95, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.9
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sc.collection.objects.link(sun)
sun.data.energy = 3.4; sun.data.angle = math.radians(6); sun.data.color = (1, 0.93, 0.82)
sun.rotation_euler = (math.radians(52), 0, math.radians(-38))
bpy.ops.mesh.primitive_plane_add(size=80)
g = bpy.context.active_object
gm = bpy.data.materials.new('ground'); gm.use_nodes = True
gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.45, 0.33, 0.21, 1)
gm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 1
g.data.materials.append(gm)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.lens = 58
ALLV = None
VIEWS = {'front': (3.5, -5.0, 1.75), 'rear': (-3.9, 4.7, 1.9), 'side': (6.6, -0.3, 1.15), 'high': (-2.6, -5.2, 3.6), 'under': (2.6, 3.4, 0.12), 'low': (-3.2, -3.6, 0.5)}
# (a game car: its paint pale in the file — PAINT=r,g,b its colour; the kit's cars look along +Y: FWD=y; K: the camera's distance)
if os.environ.get('PAINT'):
    rgb = [((int(c) / 255) ** 2.2) for c in os.environ['PAINT'].split(',')]
    for m in bpy.data.materials:
        if m.name.startswith('CarPaint') and m.use_nodes:
            nt = m.node_tree; bs = nt.nodes.get('Principled BSDF'); lk = bs.inputs['Base Color'].links
            if lk:
                mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1
                nt.links.new(lk[0].from_socket, mx.inputs[6]); mx.inputs[7].default_value = (*rgb, 1); nt.links.new(mx.outputs[2], bs.inputs['Base Color'])
            else: bs.inputs['Base Color'].default_value = (*rgb, 1)
for m in bpy.data.materials:
    if m.name.startswith('glass') and m.use_nodes:
        for l in list(m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].links): m.node_tree.links.remove(l)      # (the game's windows: dark — its vertex colours off)
    if m.name.startswith('glass') and m.use_nodes: m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.03, 0.04, 0.06, 1); m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.15
F = -1 if os.environ.get('FWD') == 'y' else 1
K = float(os.environ.get('K', 1))
VIEWS = {k: (F * x * K, F * y * K, z if z < 0.6 else z * K) for k, (x, y, z) in VIEWS.items()}
VIEWS = {k: VIEWS[k] for k in os.environ.get('VIEWS', 'front,rear,side,high').split(',')}
files = []
for name, pos in VIEWS.items():
    cam.location = pos
    d = Vector((0, 0, 0.78)) - Vector(pos)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = f'{out}_{name}.png'
    bpy.ops.render.render(write_still=True)
    files.append(sc.render.filepath)
if len(files) == 4:
    ims = []
    for f in files:
        im = bpy.data.images.load(f)
        a = np.empty(im.size[0] * im.size[1] * 4, dtype=np.float32); im.pixels.foreach_get(a)
        ims.append(a.reshape(im.size[1], im.size[0], 4))
    sheet = np.vstack([np.hstack(ims[2:]), np.hstack(ims[:2])])      # (rows bottom-up)
    o = bpy.data.images.new('sheet', sheet.shape[1], sheet.shape[0]); o.pixels.foreach_set(sheet.ravel())
    o.filepath_raw = out + '_sheet.png'; o.file_format = 'PNG'; o.save()
    print('SHEET', out + '_sheet.png')
