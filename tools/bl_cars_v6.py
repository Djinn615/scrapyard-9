# SCRAPYARD 9 v6: soften the Kenney car bodies (bevel + smooth-by-angle normals), lower the roofline a touch.
import bpy, sys, math
src, dst = '/srv/games/blender-work/kit-cars-opt.glb', '/srv/games/blender-work/kit-cars-v6.glb'
LOW = {'race-future': 0.92, 'sedan-sports': 0.9, 'suv': 0.9, 'truck': 0.92, 'police': 0.9, 'van': 0.92, 'taxi': 0.9, 'delivery': 0.95,
       'hatchback-sports': 0.9, 'garbage-truck': 0.95, 'sedan': 0.9, 'suv-luxury': 0.9, 'firetruck': 0.95, 'ambulance': 0.94, 'tractor-shovel': 0.96}
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
for r in [o for o in bpy.context.scene.objects if o.parent is None]:
    name = r.name.replace('car__', '')
    if name not in LOW: continue
    meshes = [o for o in r.children_recursive if o.type == 'MESH']
    wheels = [o for o in meshes if o.name.startswith('wheel-')]
    for o in meshes:
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        if o not in wheels:
            dims = o.dimensions; w = min(dims.x, dims.y, dims.z)
            # lower the roof: squash height about the ground plane (local up is Y in glTF import → object Z after conversion)
            me = o.data; k = LOW[name]
            zs = [v.co.z for v in me.vertices]; z0 = min(zs)
            for v in me.vertices: v.co.z = z0 + (v.co.z - z0) * k
            bv = o.modifiers.new('bevel', 'BEVEL'); bv.width = w * 0.035; bv.segments = 2; bv.limit_method = 'ANGLE'; bv.angle_limit = math.radians(35); bv.harden_normals = True
            bpy.ops.object.modifier_apply(modifier='bevel')
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40), keep_sharp_edges=True)
    print('CAR', name, 'tris', sum(len(o.data.polygons) for o in meshes))
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_yup=True, export_normals=True)
print('EXPORTED', dst)
