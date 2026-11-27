import bpy, sys
src, dst = '/srv/games/blender-work/kit-cars.glb', '/srv/games/blender-work/kit-cars-opt.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
roots = [o for o in bpy.context.scene.objects if o.parent is None]
tot_before = tot_after = 0
for r in roots:
    meshes = [o for o in r.children_recursive if o.type == 'MESH']
    wheels = [o for o in meshes if o.name.startswith('wheel-')]
    body = [o for o in meshes if o not in wheels]
    tot_before += len(meshes)
    if len(body) > 1:
        bpy.ops.object.select_all(action='DESELECT')
        for o in body: o.select_set(True)
        bpy.context.view_layer.objects.active = body[0]
        bpy.ops.object.join()
        body = [bpy.context.view_layer.objects.active]
    for o in body:
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.remove_doubles(threshold=0.0005); bpy.ops.object.mode_set(mode='OBJECT')
    tot_after += len(body) + len(wheels)
    print('CAR', r.name, 'meshes', len(meshes), '->', len(body) + len(wheels))
print('TOTAL', tot_before, '->', tot_after)
bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_apply=False, export_yup=True)
