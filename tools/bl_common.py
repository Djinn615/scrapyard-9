# Shared Blender 4.0 helpers for SCRAPYARD 9 custom hero vehicles & drivers.
# Convention (Blender coords -> glTF export_yup=True):
#   -Y = front (+Z in glTF), +Y = rear (-Z in glTF), +X = left, +Z = up (+Y in glTF).
import bpy, bmesh, math, os, struct, zlib
from mathutils import Vector, Matrix, Euler
import numpy as np

DONOR_GLB = '/home/antigravity/car-combat/assets/models/widow-v2.glb'

def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def _write_png_rgba(path, arr_u8):
    """Write HxWx4 uint8 numpy array to PNG with zero external deps (pure zlib)."""
    h, w, _ = arr_u8.shape
    raw = b''.join(b'\x00' + arr_u8[y].tobytes() for y in range(h))
    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    ihdr = struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', zlib.compress(raw, 6)) + chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(png)

def gen_weathered_textures(prefix, base_rgb, rust_rgb=(96, 46, 26), grime=0.35, scratches=0.35, seed=1, size=512):
    """Generate procedural weathered automotive diffuse + roughness PNGs (embedded in GLB)."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    # Multi-frequency smooth value noise
    def fbm(octaves=4):
        acc = np.zeros((size, size), dtype=np.float32)
        amp = 0.5
        for o in range(octaves):
            g = 4 * (2 ** o)
            grid = rng.random((g, g), dtype=np.float32)
            # bilinear tileable upsample
            fx = (xx * g) % g
            fy = (yy * g) % g
            x0 = np.floor(fx).astype(np.int32) % g
            y0 = np.floor(fy).astype(np.int32) % g
            x1 = (x0 + 1) % g
            y1 = (y0 + 1) % g
            tx = fx - np.floor(fx)
            ty = fy - np.floor(fy)
            tx = tx * tx * (3 - 2 * tx)
            ty = ty * ty * (3 - 2 * ty)
            v = (grid[y0, x0] * (1 - tx) * (1 - ty) +
                 grid[y0, x1] * tx * (1 - ty) +
                 grid[y1, x0] * (1 - tx) * ty +
                 grid[y1, x1] * tx * ty)
            acc += v * amp
            amp *= 0.5
        return (acc - acc.min()) / (acc.max() - acc.min() + 1e-6)

    n1 = fbm(4)
    n2 = fbm(5)
    # Subtle horizontal wind-grime streaks
    streaks = np.sin(yy * 48 + n1 * 5.0) * 0.5 + 0.5
    rust_mask = np.clip((n1 * 0.7 + n2 * 0.3 - (0.68 - grime * 0.25)) * 3.8, 0.0, 1.0)
    soot_mask = np.clip((n2 - 0.55) * 2.2 * grime, 0.0, 0.75)

    # Scratches (thin bright metallic lines)
    scr = np.zeros((size, size), dtype=np.float32)
    n_scr = int(90 * scratches)
    for _ in range(n_scr):
        sx = int(rng.integers(0, size))
        sy = int(rng.integers(0, size))
        ln = int(rng.integers(14, 70))
        ang = rng.uniform(-0.35, 0.35)
        for k in range(ln):
            px = int((sx + k * math.cos(ang)) % size)
            py = int((sy + k * math.sin(ang)) % size)
            scr[py, px] = max(scr[py, px], 0.75)

    base = np.array(base_rgb, dtype=np.float32)[None, None, :]
    rust = np.array(rust_rgb, dtype=np.float32)[None, None, :]
    soot = np.array([18.0, 17.0, 20.0], dtype=np.float32)[None, None, :]
    metal = np.array([195.0, 198.0, 205.0], dtype=np.float32)[None, None, :]

    col = base * (0.86 + 0.24 * n2[:, :, None]) * (0.94 + 0.08 * streaks[:, :, None])
    col = col * (1 - rust_mask[:, :, None]) + rust * rust_mask[:, :, None]
    col = col * (1 - soot_mask[:, :, None]) + soot * soot_mask[:, :, None]
    col = col * (1 - scr[:, :, None] * 0.65) + metal * (scr[:, :, None] * 0.65)
    diff_u8 = np.zeros((size, size, 4), dtype=np.uint8)
    diff_u8[:, :, :3] = np.clip(col, 0, 255).astype(np.uint8)
    diff_u8[:, :, 3] = 255

    # Roughness: base smooth-ish paint (~0.34), rust/soot rough (~0.88), scratches metallic (~0.22)
    r_val = 0.34 + 0.14 * n2 + rust_mask * 0.52 + soot_mask * 0.42 - scr * 0.18
    r_u8 = np.zeros((size, size, 4), dtype=np.uint8)
    rv = np.clip(r_val * 255.0, 35, 245).astype(np.uint8)
    r_u8[:, :, 0] = rv
    r_u8[:, :, 1] = rv
    r_u8[:, :, 2] = rv
    r_u8[:, :, 3] = 255

    dp = f'/tmp/{prefix}_diff.png'
    rp = f'/tmp/{prefix}_rough.png'
    _write_png_rgba(dp, diff_u8)
    _write_png_rgba(rp, r_u8)
    return dp, rp

def make_mat(name, color=(0.5, 0.5, 0.5, 1.0), metallic=0.25, roughness=0.45, clearcoat=0.0,
             emission=None, emission_strength=0.0, diff_path=None, rough_path=None):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = color if len(color) == 4 else (*color, 1.0)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    if 'Coat Weight' in bsdf.inputs:
        bsdf.inputs['Coat Weight'].default_value = clearcoat
    if emission is not None:
        bsdf.inputs['Emission Color'].default_value = emission if len(emission) == 4 else (*emission, 1.0)
        bsdf.inputs['Emission Strength'].default_value = emission_strength
    if diff_path and os.path.exists(diff_path):
        img = bpy.data.images.load(diff_path, check_existing=True)
        img.pack()
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = img
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    if rough_path and os.path.exists(rough_path):
        img = bpy.data.images.load(rough_path, check_existing=True)
        img.colorspace_settings.name = 'Non-Color'
        img.pack()
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = img
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Roughness'])
    return mat

def import_wheels(wheel_positions, scale_x=1.0, scale_r=1.0, donor=DONOR_GLB):
    """Import the 4 CarConcept wheels from donor GLB, center & scale them cleanly.
    wheel_positions: dict of {'wheel-front-left': (x, y, z_center), ...}
    """
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=donor)
    added = [o for o in bpy.data.objects if o not in before]
    wheels = {}
    for o in added:
        if o.type == 'MESH' and o.name in wheel_positions:
            wheels[o.name] = o
    # Remove everything else imported from donor
    for o in added:
        if o not in wheels.values():
            bpy.data.objects.remove(o, do_unlink=True)
    # Unparent, bake transform, recenter each wheel to its exact bounding-box center, scale & place
    for name, o in wheels.items():
        o.parent = None
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        pts = [Vector(c) for c in o.bound_box]
        cx = (min(p.x for p in pts) + max(p.x for p in pts)) * 0.5
        cy = (min(p.y for p in pts) + max(p.y for p in pts)) * 0.5
        cz = (min(p.z for p in pts) + max(p.z for p in pts)) * 0.5
        cur_r = (max(p.z for p in pts) - min(p.z for p in pts)) * 0.5
        for v in o.data.vertices:
            v.co.x = (v.co.x - cx) * scale_x
            v.co.y = (v.co.y - cy) * scale_r
            v.co.z = (v.co.z - cz) * scale_r
        o.data.update()
        tx, ty, tz = wheel_positions[name]
        # Default tz = cur_r * scale_r so wheel sits exactly on z = 0
        o.location = (tx, ty, tz if tz is not None else cur_r * scale_r)
    return wheels

def add_loft(name, sections, mat, cap_ends=True, smooth_angle=38):
    """Build a sculpted closed hull mesh by lofting ordered cross-section loops.
    sections: list of [(x, y, z), ...] with identical vertex count per loop.
    """
    bm = bmesh.new()
    rings = []
    for sec in sections:
        rings.append([bm.verts.new(p) for p in sec])
    bm.verts.ensure_lookup_table()
    n = len(rings[0])
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(n):
            jn = (j + 1) % n
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
    if cap_ends:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    box_uv(obj)
    shade_smooth(obj, smooth_angle)
    return obj

def add_box(name, loc, size, mat, rot=(0, 0, 0), bevel=0.0, segs=2, smooth_angle=35):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        bv = o.modifiers.new('bevel', 'BEVEL')
        bv.width = bevel
        bv.segments = segs
        bv.limit_method = 'ANGLE'
        bv.angle_limit = math.radians(30)
        bpy.ops.object.modifier_apply(modifier='bevel')
    o.data.materials.append(mat)
    box_uv(o)
    shade_smooth(o, smooth_angle)
    return o

def add_cyl(name, loc, r1, r2, depth, mat, verts=16, rot=(0, 0, 0), smooth_angle=45):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(mat)
    box_uv(o)
    shade_smooth(o, smooth_angle)
    return o

def add_sphere(name, loc, radius, mat, scale=(1, 1, 1), segs=16, rings=10):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(mat)
    box_uv(o)
    shade_smooth(o, 60)
    return o

def add_tube(name, points, radius, mat, segs=10, bevel_res=2, cap=True):
    """Create a smooth 3D tubular curve mesh through points (for ribs, roll bars, pipes, scythes)."""
    curve = bpy.data.curves.new(name + '_c', type='CURVE')
    curve.dimensions = '3D'
    curve.bevel_depth = radius
    curve.bevel_resolution = bevel_res
    curve.use_fill_caps = cap
    sp = curve.splines.new('POLY')
    sp.points.add(len(points) - 1)
    for i, p in enumerate(points):
        sp.points[i].co = (p[0], p[1], p[2], 1.0)
    o = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(o)
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target='MESH')
    o = bpy.context.active_object
    o.data.materials.append(mat)
    box_uv(o)
    shade_smooth(o, 50)
    return o

def box_uv(obj, scale=0.45):
    """Fast deterministic tri-planar box UV projection (zero stretching on arbitrary geometry)."""
    me = obj.data
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    uv_layer = me.uv_layers.active.data
    verts = me.vertices
    for poly in me.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            v = verts[me.loops[li].vertex_index].co
            if az >= ax and az >= ay:
                uv_layer[li].uv = (v.x * scale, v.y * scale)
            elif ax >= ay:
                uv_layer[li].uv = (v.y * scale, v.z * scale)
            else:
                uv_layer[li].uv = (v.x * scale, v.z * scale)

def shade_smooth(obj, angle_deg=38):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    try:
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle_deg), keep_sharp_edges=True)
    except Exception:
        bpy.ops.object.shade_smooth()

def join_parts(parts, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    out = bpy.context.active_object
    out.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return out

def export_glb(path):
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        export_yup=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
    )
    print('EXPORTED:', path, f'{os.path.getsize(path) // 1024} KB')
