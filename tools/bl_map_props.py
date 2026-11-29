# SCRAPYARD 9 — High-Detail Industrial Map Props Kit (map-props.glb)
# Exports /tmp/map-props-raw.glb -> meshopt-compressed assets/models/map-props.glb
#
# Hierarchy follows Kit loading conventions in src/kit.js:
#   8 root Empty objects at scene root named `prop__<name>`, each containing 1 clean
#   joined mesh resting flat at Blender z = 0, centered at x = 0, y = 0.
#   Convention (Blender -> glTF export_yup=True): -Y = front (+Z glTF), +Z = up (+Y glTF).
#
# Props:
#   1. prop__arch_truss   (~14.0m X x 1.2m Y x 7.5m Z)  Riveted rusted gantry truss arch
#   2. prop__brazier      (~1.8m  X x 1.8m Y x 1.3m Z)  Spiked iron fire-brazier cauldron
#   3. prop__hydrant      (~0.45m X x 0.45m Y x 0.95m Z) Classic gritty cast-iron fire hydrant
#   4. prop__barricade    (~3.2m  X x 0.8m Y x 1.25m Z) Angled roadblock barricade w/ top spikes
#   5. prop__crane_cab    (~3.2m  X x 2.6m Y x 2.8m Z)  Corrugated industrial crane operator cab
#   6. prop__vent_fan     (~2.4m  X x 1.2m Y x 2.4m Z)  Heavy circular industrial exhaust fan duct
#   7. prop__wreck_hulk   (~2.0m  X x 4.2m Y x 1.25m Z) Twisted burnt-out skeletal car wreck
#   8. prop__searchlight  (~1.4m  X x 1.4m Y x 1.9m Z)  Stadium floodlight projector cannon (55 deg)

import sys, os, math
sys.path.insert(0, os.path.dirname(__file__))
import bpy, bmesh
from mathutils import Vector, Matrix, Euler
from bl_common import (
    clear_scene, gen_weathered_textures, make_mat,
    add_box, add_cyl, add_sphere, add_tube, add_loft,
    box_uv, shade_smooth, join_parts, export_glb,
)

clear_scene()

# ------------------------------------------------------------------------------
# Materials: 8 crisp PBR materials with compact procedural weathered diffuse PNGs
# (2x 256px hero metal/rust maps + compact 128px/64px accent/emissive maps so every
#  material has a valid m.map for Kit compatibility AND crisp PBR for GLTFLoader).
# ------------------------------------------------------------------------------
TEMP_PNGS = []
def _tex(prefix, base_rgb, rust_rgb, grime, scratches, seed, size):
    dp, rp = gen_weathered_textures(
        prefix, base_rgb=base_rgb, rust_rgb=rust_rgb,
        grime=grime, scratches=scratches, seed=seed, size=size,
    )
    TEMP_PNGS.extend([dp, rp])
    return dp

d_rust   = _tex('prop_rust',   (118,  64,  42), (144,  58,  26), 0.65, 0.45, 201, 256)
d_steel  = _tex('prop_steel',  ( 64,  68,  76), ( 84,  48,  32), 0.48, 0.55, 202, 256)
d_yellow = _tex('prop_yellow', (206, 152,  30), (110,  54,  24), 0.52, 0.50, 203, 128)
d_char   = _tex('prop_char',   ( 36,  34,  38), ( 68,  36,  22), 0.78, 0.38, 204, 128)
d_red    = _tex('prop_red',    (174,  36,  30), (102,  42,  24), 0.50, 0.55, 205, 128)
d_glass  = _tex('prop_glass',  ( 20,  32,  44), ( 14,  22,  30), 0.22, 0.18, 206,  64)
d_ember  = _tex('prop_ember',  (255,  96,  18), (156,  26,   8), 0.32, 0.00, 207,  64)
d_lens   = _tex('prop_lens',   (236, 246, 255), (196, 224, 252), 0.08, 0.00, 208,  64)

m_rust   = make_mat('RustIron',    (0.32, 0.14, 0.08, 1.0), metallic=0.64, roughness=0.72, diff_path=d_rust)
m_steel  = make_mat('DarkSteel',   (0.16, 0.17, 0.20, 1.0), metallic=0.84, roughness=0.42, diff_path=d_steel)
m_yellow = make_mat('YellowPaint', (0.72, 0.46, 0.06, 1.0), metallic=0.22, roughness=0.54, diff_path=d_yellow)
m_char   = make_mat('CharMetal',   (0.07, 0.065, 0.075, 1.0), metallic=0.70, roughness=0.68, diff_path=d_char)
m_red    = make_mat('HazardRed',   (0.56, 0.08, 0.06, 1.0), metallic=0.34, roughness=0.50, diff_path=d_red)
m_glass  = make_mat('GlassDark',   (0.03, 0.05, 0.08, 1.0), metallic=0.28, roughness=0.10, clearcoat=0.95, diff_path=d_glass)
m_ember  = make_mat('EmberBed',    (1.0,  0.28, 0.04, 1.0), metallic=0.05, roughness=0.85,
                    emission=(1.0, 0.30, 0.04, 1.0), emission_strength=3.6, diff_path=d_ember)
m_lens   = make_mat('LensGlow',    (0.90, 0.96, 1.0,  1.0), metallic=0.0,  roughness=0.08,
                    emission=(0.88, 0.95, 1.0,  1.0), emission_strength=4.2, diff_path=d_lens)

# ------------------------------------------------------------------------------
# Geometry helpers
# ------------------------------------------------------------------------------
def add_strut(name, p0, p1, w, h, mat, round_pipe=False, verts=8, bevel=0.0):
    """Create a beam or pipe connecting exact 3D endpoints p0 -> p1."""
    v0, v1 = Vector(p0), Vector(p1)
    dv = v1 - v0
    L = dv.length
    if L < 1e-5:
        return None
    mid = (v0 + v1) * 0.5
    q = Vector((0, 0, 1)).rotation_difference(dv.normalized())
    rot = q.to_euler('XYZ')
    if round_pipe:
        return add_cyl(name, mid, w * 0.5, h * 0.5, L, mat, verts=verts, rot=rot)
    return add_box(name, mid, (w, h, L), mat, rot=rot, bevel=bevel, segs=1)

def add_hollow_cyl(name, center, r_out, r_in, length, mat, segs=24, axis='Y'):
    """Watertight hollow cylindrical drum / collar centered at `center` along `axis`."""
    bm = bmesh.new()
    half = length * 0.5
    def pt(r, a, t):
        ca, sa = math.cos(a) * r, math.sin(a) * r
        if axis == 'Y':
            return (center[0] + ca, center[1] + t, center[2] + sa)
        elif axis == 'X':
            return (center[0] + t, center[1] + ca, center[2] + sa)
        else:
            return (center[0] + ca, center[1] + sa, center[2] + t)
    v_f_out, v_f_in, v_b_out, v_b_in = [], [], [], []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        v_f_out.append(bm.verts.new(pt(r_out, a, -half)))
        v_f_in.append(bm.verts.new(pt(r_in, a, -half)))
        v_b_out.append(bm.verts.new(pt(r_out, a,  half)))
        v_b_in.append(bm.verts.new(pt(r_in, a,  half)))
    for i in range(segs):
        j = (i + 1) % segs
        bm.faces.new((v_f_out[i], v_f_out[j], v_b_out[j], v_b_out[i]))  # outer wall
        bm.faces.new((v_b_in[i],  v_b_in[j],  v_f_in[j],  v_f_in[i]))   # inner wall
        bm.faces.new((v_f_in[i],  v_f_in[j],  v_f_out[j], v_f_out[i]))  # front cap
        bm.faces.new((v_b_out[i], v_b_out[j], v_b_in[j],  v_b_in[i]))   # back cap
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(mat)
    box_uv(o, 0.5)
    shade_smooth(o, 35)
    return o

def add_extruded_poly(name, pts_2d, t0, t1, mat, plane='YZ'):
    """Extrude a closed 2D polygon along the third axis from t0 to t1."""
    bm = bmesh.new()
    def to3(p, t):
        if plane == 'YZ':
            return (t, p[0], p[1])
        elif plane == 'XZ':
            return (p[0], t, p[1])
        else:
            return (p[0], p[1], t)
    r0 = [bm.verts.new(to3(p, t0)) for p in pts_2d]
    r1 = [bm.verts.new(to3(p, t1)) for p in pts_2d]
    n = len(pts_2d)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
    bm.faces.new(list(reversed(r0)))
    bm.faces.new(r1)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(mat)
    box_uv(o, 0.45)
    shade_smooth(o, 30)
    return o

def add_quad_slab(name, corners, normal_offset, mat):
    """Build a thick 3D plate from 4 ordered corners extruded along its normal."""
    v = [Vector(c) for c in corners]
    n = (v[1] - v[0]).cross(v[3] - v[0]).normalized() * (normal_offset * 0.5)
    bm = bmesh.new()
    f0 = [bm.verts.new(p - n) for p in v]
    f1 = [bm.verts.new(p + n) for p in v]
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((f0[i], f0[j], f1[j], f1[i]))
    bm.faces.new(list(reversed(f0)))
    bm.faces.new(f1)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(mat)
    box_uv(o, 0.5)
    shade_smooth(o, 30)
    return o

def apply_matrix_to_objs(objs, mat4):
    """Bake an arbitrary 4x4 transform into a list of mesh objects."""
    for o in objs:
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        o.data.transform(mat4)
        o.data.update()

def make_prop_root(short_name, parts):
    """Join parts into one mesh, ground bottom exactly at z=0, center x/y at 0, parent under prop__<short_name>."""
    parts = [p for p in parts if p is not None]
    mesh_obj = join_parts(parts, f'{short_name}_mesh')
    verts = mesh_obj.data.vertices
    xs = [v.co.x for v in verts]
    ys = [v.co.y for v in verts]
    zs = [v.co.z for v in verts]
    cx = (min(xs) + max(xs)) * 0.5
    cy = (min(ys) + max(ys)) * 0.5
    mz = min(zs)
    for v in verts:
        v.co.x -= cx
        v.co.y -= cy
        v.co.z -= mz
    mesh_obj.data.update()
    w = max(xs) - min(xs)
    d = max(ys) - min(ys)
    h = max(zs) - min(zs)
    tris = sum(len(p.vertices) - 2 for p in mesh_obj.data.polygons)
    root = bpy.data.objects.new(f'prop__{short_name}', None)
    bpy.context.collection.objects.link(root)
    mesh_obj.parent = root
    print(f'BUILT prop__{short_name:12s} | size(X,Y,Z)=({w:.2f}, {d:.2f}, {h:.2f})m | tris={tris}')
    return root

# ==============================================================================
# 1. prop__arch_truss (~14.0m X x 1.2m Y x 7.5m Z)
#    Heavy riveted rusted steel industrial gantry truss arch with twin lattice
#    columns, diagonal cross-braces, top truss beam, and corner gusset plates.
# ==============================================================================
def build_arch_truss():
    parts = []
    col_cx = 6.44
    cw = 0.46   # half column X width
    cy = 0.48   # half column Y depth
    z_base = 0.36
    z_bot = 5.96
    z_top = 7.42

    # Twin anchor plinth footings + bolted base collars
    for sx in (-1, 1):
        cx = sx * col_cx
        parts.append(add_box(f'at_foot1_{sx}', (cx, 0, 0.11), (1.30, 1.22, 0.22), m_steel, bevel=0.02, segs=1))
        parts.append(add_box(f'at_foot2_{sx}', (cx, 0, 0.29), (1.12, 1.08, 0.16), m_rust, bevel=0.015, segs=1))
        # Corner anchor bolts
        for bx in (-0.54, 0.54):
            for by in (-0.50, 0.50):
                parts.append(add_cyl(f'at_bolt_{sx}_{bx}_{by}', (cx + bx, by, 0.24), 0.045, 0.045, 0.06, m_char, verts=6))

        # 4 vertical corner chords per column (z_base -> z_top)
        for dx in (-cw, cw):
            for dy in (-cy, cy):
                parts.append(add_box(
                    f'at_col_{sx}_{dx}_{dy}',
                    (cx + dx, dy, (z_base + z_top) * 0.5),
                    (0.13, 0.13, z_top - z_base), m_rust,
                ))

        # Column horizontal tie-rings + Warren diagonal braces on all 4 faces
        tiers = 5
        dz = (z_bot - z_base) / tiers
        for t in range(tiers + 1):
            zt = z_base + t * dz
            for dy in (-cy, cy):
                parts.append(add_box(f'at_chx_{sx}_{t}_{dy}', (cx, dy, zt), (cw * 2.0, 0.09, 0.09), m_steel))
            for dx in (-cw, cw):
                parts.append(add_box(f'at_chy_{sx}_{t}_{dx}', (cx + dx, 0, zt), (0.09, cy * 2.0, 0.09), m_steel))
            if t < tiers:
                z0, z1 = zt, zt + dz
                flip = 1 if (t % 2 == 0) else -1
                # Front & back X-bracing
                for dy in (-cy, cy):
                    parts.append(add_strut(f'at_cd1_{sx}_{t}_{dy}', (cx - cw * flip, dy, z0), (cx + cw * flip, dy, z1), 0.07, 0.07, m_steel))
                    parts.append(add_strut(f'at_cd2_{sx}_{t}_{dy}', (cx + cw * flip, dy, z0), (cx - cw * flip, dy, z1), 0.07, 0.07, m_char))
                # Left & right side diagonals
                for dx in (-cw, cw):
                    parts.append(add_strut(f'at_cs_{sx}_{t}_{dx}', (cx + dx, -cy * flip, z0), (cx + dx, cy * flip, z1), 0.065, 0.065, m_steel))

        # Column top end-cap collar
        parts.append(add_box(f'at_cap_{sx}', (cx, 0, z_top + 0.04), (1.16, 1.14, 0.08), m_steel))

    # Top horizontal gantry truss beam (x = -6.96 to +6.96 -> ~13.96m total width)
    span_x = col_cx + cw + 0.06
    for dy in (-cy, cy):
        for zb in (z_bot, z_top):
            parts.append(add_box(f'at_chord_{dy}_{zb}', (0, dy, zb), (span_x * 2.0, 0.14, 0.14), m_rust))

    # Top truss bays across the clear span (-5.98 to +5.98)
    n_bays = 10
    x_start = -(col_cx - cw)
    x_end   =  (col_cx - cw)
    dx_bay  = (x_end - x_start) / n_bays
    for i in range(n_bays + 1):
        xi = x_start + i * dx_bay
        # Vertical posts front & back + transverse top/bottom ties
        for dy in (-cy, cy):
            parts.append(add_box(f'at_vp_{i}_{dy}', (xi, dy, (z_bot + z_top) * 0.5), (0.095, 0.095, z_top - z_bot), m_steel))
        for zb in (z_bot, z_top):
            parts.append(add_box(f'at_tt_{i}_{zb}', (xi, 0, zb), (0.09, cy * 2.0, 0.09), m_steel))
        if i < n_bays:
            x0, x1 = xi, xi + dx_bay
            up = (i % 2 == 0)
            for dy in (-cy, cy):
                p_a = (x0, dy, z_bot if up else z_top)
                p_b = (x1, dy, z_top if up else z_bot)
                parts.append(add_strut(f'at_td_{i}_{dy}', p_a, p_b, 0.08, 0.08, m_rust))
                # Secondary counter-diagonal for rich X-lattice
                p_c = (x0, dy, z_top if up else z_bot)
                p_d = (x1, dy, z_bot if up else z_top)
                parts.append(add_strut(f'at_td2_{i}_{dy}', p_c, p_d, 0.055, 0.055, m_char))
            # Top & bottom horizontal plan-bracing diagonals
            for zb in (z_bot, z_top):
                parts.append(add_strut(f'at_hd_{i}_{zb}', (x0, -cy if up else cy, zb), (x1, cy if up else -cy, zb), 0.06, 0.06, m_steel))

    # Heavy corner gusset plates + angled knee braces at upper corners
    for sx in (-1, 1):
        ix = sx * (col_cx - cw)
        kx = sx * (col_cx - cw - 1.28)
        kz = z_bot - 1.32
        for dy in (-cy, cy):
            # Heavy steel knee brace
            parts.append(add_strut(f'at_knee_{sx}_{dy}', (ix, dy, kz), (kx, dy, z_bot), 0.12, 0.11, m_steel))
            # Triangular/trapezoidal gusset plate riveted into corner
            g_pts = [
                (ix, z_bot + 0.04),
                (ix - sx * 1.12, z_bot + 0.04),
                (ix - sx * 0.42, z_bot - 0.56),
                (ix, z_bot - 1.15),
            ]
            parts.append(add_extruded_poly(f'at_gus_{sx}_{dy}', g_pts, dy - 0.035, dy + 0.035, m_rust, plane='XZ'))
            # Upper outer corner splice gusset
            u_pts = [
                (sx * (col_cx + cw + 0.02), z_top + 0.02),
                (sx * (col_cx - cw - 0.65), z_top + 0.02),
                (sx * (col_cx - cw - 0.15), z_bot - 0.02),
                (sx * (col_cx + cw + 0.02), z_bot - 0.02),
            ]
            parts.append(add_extruded_poly(f'at_ugus_{sx}_{dy}', u_pts, dy - 0.025, dy + 0.025, m_steel, plane='XZ'))
        # Knee-brace inner tie bar
        parts.append(add_box(f'at_ktie_{sx}', ((ix + kx) * 0.5, 0, (z_bot + kz) * 0.5), (0.09, cy * 2.0, 0.09), m_char))

    # Central riveted gantry signboard fascia backing plate + hazard end-stripes (front & back)
    for dy_s in (-1, 1):
        py = dy_s * (cy + 0.09)
        parts.append(add_box(f'at_sign_{dy_s}', (0, py, (z_bot + z_top) * 0.5), (4.60, 0.07, 1.06), m_steel))
        parts.append(add_box(f'at_sign_in_{dy_s}', (0, py + dy_s * 0.025, (z_bot + z_top) * 0.5), (4.30, 0.04, 0.84), m_char))
        for sx in (-1, 1):
            parts.append(add_box(f'at_sign_haz_{dy_s}_{sx}', (sx * 2.15, py + dy_s * 0.035, (z_bot + z_top) * 0.5), (0.24, 0.04, 0.96), m_yellow))
        # Rivet bosses along top/bottom rail
        for rx in (-1.8, -0.9, 0.0, 0.9, 1.8):
            for rz in (z_bot + 0.24, z_top - 0.24):
                parts.append(add_box(f'at_riv_{dy_s}_{rx}_{rz}', (rx, py + dy_s * 0.04, rz), (0.06, 0.03, 0.06), m_rust))

    return make_prop_root('arch_truss', parts)

# ==============================================================================
# 2. prop__brazier (~1.8m X x 1.8m Y x 1.3m Z)
#    Spiked iron fire-brazier cauldron on 4 splayed iron legs with ribbed dark
#    iron bowl, 8 jagged upward spikes around rim, and glowing ember coal bed.
# ==============================================================================
def build_brazier():
    parts = []
    # 4 splayed heavy forged-iron legs (at 45, 135, 225, 315 deg)
    for i in range(4):
        a = math.radians(45 + i * 90)
        ca, sa = math.cos(a), math.sin(a)
        # Heavy clawed floor pad at z=0
        parts.append(add_box(f'br_pad_{i}', (ca * 0.74, sa * 0.74, 0.035), (0.22, 0.22, 0.07), m_steel, rot=(0, 0, a), bevel=0.015, segs=1))
        # Lower splayed leg rising inward to cauldron belly
        parts.append(add_strut(f'br_leg1_{i}', (ca * 0.72, sa * 0.72, 0.05), (ca * 0.52, sa * 0.52, 0.62), 0.11, 0.11, m_steel))
        # Upper cradle arm gripping bowl rim
        parts.append(add_strut(f'br_leg2_{i}', (ca * 0.52, sa * 0.52, 0.60), (ca * 0.80, sa * 0.80, 1.00), 0.10, 0.09, m_rust))
        # Decorative iron knee bolt boss
        parts.append(add_box(f'br_knee_{i}', (ca * 0.55, sa * 0.55, 0.61), (0.14, 0.14, 0.14), m_char, rot=(0, 0, a)))

    # Lower cross-brace ring connecting all 4 legs + central ash pan
    for i in range(4):
        a0 = math.radians(45 + i * 90)
        a1 = math.radians(45 + ((i + 1) % 4) * 90)
        p0 = (math.cos(a0) * 0.63, math.sin(a0) * 0.63, 0.34)
        p1 = (math.cos(a1) * 0.63, math.sin(a1) * 0.63, 0.34)
        parts.append(add_strut(f'br_tie_{i}', p0, p1, 0.075, 0.075, m_rust))
        parts.append(add_strut(f'br_rad_{i}', p0, (0, 0, 0.36), 0.065, 0.065, m_steel))
    parts.append(add_cyl('br_ashpan', (0, 0, 0.37), 0.34, 0.38, 0.06, m_char, verts=12))

    # Sculpted ribbed dark iron cauldron bowl (hollow thick-walled loft, 16-gon)
    segs = 16
    bowl_profile = [
        # (radius, z) outer bottom -> outer rim -> inner rim -> inner basin floor
        (0.32, 0.50),
        (0.56, 0.58),
        (0.72, 0.74),
        (0.81, 0.94),
        (0.84, 1.02),
        (0.74, 1.02),
        (0.68, 0.90),
        (0.56, 0.74),
        (0.28, 0.68),
    ]
    sections = []
    for r, z in bowl_profile:
        sections.append([(math.cos(2 * math.pi * k / segs) * r, math.sin(2 * math.pi * k / segs) * r, z) for k in range(segs)])
    parts.append(add_loft('br_bowl', sections, m_char, cap_ends=True, smooth_angle=35))

    # 8 heavy forged vertical exterior iron ribs + 2 riveted iron cinch bands
    for i in range(8):
        a = 2.0 * math.pi * i / 8
        ca, sa = math.cos(a), math.sin(a)
        rib_pts = [
            (ca * 0.36, sa * 0.36, 0.50),
            (ca * 0.60, sa * 0.60, 0.59),
            (ca * 0.76, sa * 0.76, 0.75),
            (ca * 0.85, sa * 0.85, 0.95),
            (ca * 0.86, sa * 0.86, 1.03),
        ]
        parts.append(add_tube(f'br_rib_{i}', rib_pts, 0.036, m_rust, segs=6, bevel_res=1))
    # Two riveted cinch rings around cauldron exterior
    parts.append(add_hollow_cyl('br_band1', (0, 0, 0.74), 0.76, 0.70, 0.075, m_steel, segs=16, axis='Z'))
    parts.append(add_hollow_cyl('br_band2', (0, 0, 0.98), 0.86, 0.79, 0.085, m_rust,  segs=16, axis='Z'))

    # 8 jagged upward spikes around the cauldron rim (reaching ~1.30m tall, ~1.80m span)
    for i in range(8):
        a = 2.0 * math.pi * i / 8 + math.pi / 8
        ca, sa = math.cos(a), math.sin(a)
        base_p = (ca * 0.80, sa * 0.80, 1.00)
        tip_h  = 1.29 if (i % 2 == 0) else 1.22
        tip_r  = 0.90 if (i % 2 == 0) else 0.86
        tip_p  = (ca * tip_r, sa * tip_r, tip_h)
        # Pyramid/cone spike via strut
        v0, v1 = Vector(base_p), Vector(tip_p)
        dv = v1 - v0
        q = Vector((0, 0, 1)).rotation_difference(dv.normalized())
        parts.append(add_cyl(f'br_spike_{i}', (v0 + v1) * 0.5, 0.068, 0.008, dv.length, m_steel if i % 2 == 0 else m_rust, verts=5, rot=q.to_euler('XYZ')))
        # Bolted collar block at spike root
        parts.append(add_box(f'br_sbase_{i}', base_p, (0.11, 0.11, 0.08), m_char, rot=(0, 0, a)))

    # Glowing ember coal bed inside cauldron (mound + angular glowing coals + dark charred slag)
    parts.append(add_sphere('br_ember_core', (0, 0, 0.80), 0.64, m_ember, scale=(1.0, 1.0, 0.28), segs=14, rings=8))
    coal_specs = [
        ( 0.00,  0.00, 0.96, 0.24, 0.20, 0.14, 0.3, True),
        ( 0.26,  0.14, 0.93, 0.20, 0.16, 0.12, 1.1, True),
        (-0.28,  0.18, 0.92, 0.22, 0.15, 0.11, 2.2, True),
        ( 0.14, -0.30, 0.91, 0.21, 0.17, 0.11, 0.8, True),
        (-0.22, -0.24, 0.92, 0.19, 0.18, 0.12, 1.7, True),
        ( 0.44, -0.10, 0.88, 0.17, 0.15, 0.10, 0.5, True),
        (-0.44,  0.02, 0.88, 0.18, 0.14, 0.10, 2.6, True),
        ( 0.04,  0.42, 0.87, 0.19, 0.15, 0.09, 1.4, True),
        (-0.08, -0.44, 0.87, 0.18, 0.14, 0.09, 0.2, True),
        # Dark charred coal/iron chunks nestled into embers for high-contrast molten read
        ( 0.18,  0.04, 0.98, 0.15, 0.11, 0.09, 0.6, False),
        (-0.16, -0.08, 0.97, 0.14, 0.12, 0.08, 1.9, False),
        (-0.04,  0.24, 0.94, 0.16, 0.10, 0.08, 2.5, False),
        ( 0.32, -0.22, 0.91, 0.13, 0.11, 0.08, 1.1, False),
    ]
    for idx, (cx, cy, cz, sx, sy, sz, rz, glowing) in enumerate(coal_specs):
        parts.append(add_box(f'br_coal_{idx}', (cx, cy, cz), (sx, sy, sz), m_ember if glowing else m_char, rot=(0.25, -0.2, rz), bevel=0.025, segs=1))

    return make_prop_root('brazier', parts)

# ==============================================================================
# 3. prop__hydrant (~0.45m X x 0.45m Y x 0.95m Z)
#    Classic gritty cast-iron street fire hydrant with domed cap, side hose
#    nozzles, flanged base, and chipped red-rust iron material.
# ==============================================================================
def build_hydrant():
    parts = []
    # Flanged bolted base resting at z = 0
    parts.append(add_cyl('hy_base_flange', (0, 0, 0.032), 0.215, 0.205, 0.064, m_steel, verts=16))
    parts.append(add_cyl('hy_base_collar', (0, 0, 0.108), 0.175, 0.145, 0.092, m_rust,  verts=16))
    # 6 anchor bolts around base flange
    for i in range(6):
        a = 2.0 * math.pi * i / 6
        parts.append(add_cyl(f'hy_bbolt_{i}', (math.cos(a) * 0.182, math.sin(a) * 0.182, 0.072), 0.018, 0.018, 0.026, m_char, verts=6))

    # Main cast-iron barrel (z = 0.15 to 0.72) + waist ring + vertical cast ribs
    parts.append(add_cyl('hy_barrel', (0, 0, 0.435), 0.136, 0.128, 0.575, m_red, verts=16))
    parts.append(add_cyl('hy_waist',  (0, 0, 0.340), 0.150, 0.150, 0.044, m_rust, verts=16))
    for i in range(6):
        a = 2.0 * math.pi * i / 6 + math.pi / 6
        parts.append(add_box(f'hy_rib_{i}', (math.cos(a) * 0.132, math.sin(a) * 0.132, 0.43), (0.022, 0.026, 0.46), m_red, rot=(0, 0, a)))

    # Twin side 2.5" hose nozzles (+/- X at z = 0.56 -> total width ~0.45m!)
    for sx in (-1, 1):
        parts.append(add_cyl(f'hy_noz_{sx}',    (sx * 0.152, 0, 0.56), 0.056, 0.052, 0.10, m_red,   verts=12, rot=(0, math.pi * 0.5, 0)))
        parts.append(add_cyl(f'hy_nozcap_{sx}', (sx * 0.198, 0, 0.56), 0.062, 0.056, 0.036, m_steel, verts=10, rot=(0, math.pi * 0.5, 0)))
        parts.append(add_cyl(f'hy_noznut_{sx}', (sx * 0.218, 0, 0.56), 0.024, 0.022, 0.022, m_rust,  verts=5,  rot=(0, math.pi * 0.5, 0)))

    # Front large pumper/steamer nozzle facing -Y (z = 0.48)
    parts.append(add_cyl('hy_front_noz', (0, -0.148, 0.48), 0.074, 0.070, 0.10,  m_red,   verts=14, rot=(math.pi * 0.5, 0, 0)))
    parts.append(add_cyl('hy_front_cap', (0, -0.196, 0.48), 0.080, 0.072, 0.038, m_steel, verts=12, rot=(math.pi * 0.5, 0, 0)))
    parts.append(add_cyl('hy_front_nut', (0, -0.216, 0.48), 0.028, 0.026, 0.024, m_rust,  verts=5,  rot=(math.pi * 0.5, 0, 0)))
    # Hanging iron cap chain loop on front
    chain_pts = [
        (0.0, -0.145, 0.68),
        (0.065, -0.178, 0.59),
        (0.055, -0.202, 0.50),
        (0.0, -0.210, 0.48),
    ]
    parts.append(add_tube('hy_chain', chain_pts, 0.008, m_char, segs=5, bevel_res=1))

    # Rear cast-iron lug boss for balance
    parts.append(add_box('hy_rear_lug', (0, 0.135, 0.54), (0.08, 0.04, 0.12), m_rust))

    # Bonnet flange + 6 bolts + domed cap + top pentagon operating nut (to z = 0.95m)
    parts.append(add_cyl('hy_bonnet_flange', (0, 0, 0.728), 0.168, 0.164, 0.052, m_rust, verts=16))
    for i in range(6):
        a = 2.0 * math.pi * i / 6
        parts.append(add_cyl(f'hy_tbolt_{i}', (math.cos(a) * 0.148, math.sin(a) * 0.148, 0.758), 0.014, 0.014, 0.022, m_char, verts=6))
    # Sculpted domed cap via loft
    dome_segs = 14
    dome_prof = [(0.145, 0.754), (0.138, 0.805), (0.112, 0.852), (0.068, 0.884), (0.032, 0.896)]
    dome_secs = [[(math.cos(2 * math.pi * k / dome_segs) * r, math.sin(2 * math.pi * k / dome_segs) * r, z) for k in range(dome_segs)] for r, z in dome_prof]
    parts.append(add_loft('hy_dome', dome_secs, m_red, cap_ends=True, smooth_angle=45))
    # Top pentagonal operating nut
    parts.append(add_cyl('hy_opnut_collar', (0, 0, 0.905), 0.048, 0.044, 0.026, m_steel, verts=10))
    parts.append(add_cyl('hy_opnut',        (0, 0, 0.934), 0.034, 0.030, 0.042, m_steel, verts=5))

    return make_prop_root('hydrant', parts)

# ==============================================================================
# 4. prop__barricade (~3.2m X x 0.8m Y x 1.25m Z)
#    Angled Twisted Metal roadblock barricade with A-frame rusted steel legs,
#    dual horizontal hazard-striped steel planks, and bolted top spikes.
# ==============================================================================
def build_barricade():
    parts = []
    # Twin heavy A-frame rusted steel legs at x = ±1.18 + center rear kick-brace
    for sx in (-1, 1):
        lx = sx * 1.18
        # Welded steel foot skids resting on z = 0 (span y = -0.39 to +0.39 -> ~0.80m deep)
        parts.append(add_box(f'ba_skid_{sx}', (lx, 0.0, 0.028), (0.16, 0.78, 0.056), m_steel, bevel=0.01, segs=1))
        # Front & rear A-frame legs meeting at apex (y=0.02, z=1.06)
        parts.append(add_strut(f'ba_fleg_{sx}', (lx, -0.35, 0.05), (lx, 0.02, 1.06), 0.095, 0.095, m_rust))
        parts.append(add_strut(f'ba_rleg_{sx}', (lx,  0.35, 0.05), (lx, 0.02, 1.06), 0.095, 0.095, m_rust))
        # Horizontal mid-tie + top apex gusset bracket
        parts.append(add_box(f'ba_mtie_{sx}', (lx, 0.0, 0.42), (0.08, 0.48, 0.08), m_steel))
        parts.append(add_box(f'ba_apex_{sx}', (lx, 0.02, 1.01), (0.13, 0.16, 0.13), m_steel))

    # Central reinforcement kick-leg + lower steel spreader beam
    parts.append(add_box('ba_cskid', (0.0, 0.16, 0.028), (0.14, 0.42, 0.056), m_steel))
    parts.append(add_strut('ba_cleg', (0.0, 0.34, 0.05), (0.0, -0.02, 0.94), 0.085, 0.085, m_rust))
    parts.append(add_box('ba_spreader', (0.0, 0.24, 0.22), (2.40, 0.07, 0.07), m_char))

    # Dual angled horizontal hazard-striped steel planks (3.20m wide along X)
    tilt = -0.30  # leans back to match front A-frame slope
    plank_specs = [
        ('lo', -0.22, 0.45, 0.24),
        ('hi', -0.07, 0.87, 0.28),
    ]
    for tag, py, pz, ph in plank_specs:
        # Rugged rusted steel backing beam + top/bottom flange rails
        parts.append(add_box(f'ba_back_{tag}', (0.0, py + 0.02, pz), (3.16, 0.055, ph), m_rust, rot=(tilt, 0, 0)))
        for sz in (-1, 1):
            parts.append(add_box(
                f'ba_rail_{tag}_{sz}',
                (0.0, py - 0.015 - sz * math.sin(tilt) * (ph * 0.48), pz + sz * math.cos(tilt) * (ph * 0.48)),
                (3.20, 0.075, 0.036), m_steel, rot=(tilt, 0, 0),
            ))
        # Alternating crisp hazard stripe panels along the front face (YellowPaint & CharMetal)
        n_stripes = 12
        sw = 2.88 / n_stripes
        for i in range(n_stripes):
            x_c = -1.44 + (i + 0.5) * sw
            mat_s = m_yellow if (i % 2 == 0) else m_char
            parts.append(add_box(
                f'ba_str_{tag}_{i}',
                (x_c, py - 0.028, pz),
                (sw * 0.96, 0.026, ph - 0.055), mat_s, rot=(tilt, 0, 0),
            ))
        # Chipped HazardRed steel end bumper caps at x = ±1.52
        for sx in (-1, 1):
            parts.append(add_box(f'ba_end_{tag}_{sx}', (sx * 1.52, py - 0.018, pz), (0.16, 0.058, ph - 0.02), m_red, rot=(tilt, 0, 0)))

    # Diagonal welded scrap rebar cross-brace between upper & lower planks
    parts.append(add_strut('ba_x1', (-0.85, -0.20, 0.45), (-0.15, -0.06, 0.88), 0.045, 0.045, m_char, round_pipe=True, verts=6))
    parts.append(add_strut('ba_x2', ( 0.85, -0.20, 0.45), ( 0.15, -0.06, 0.88), 0.045, 0.045, m_char, round_pipe=True, verts=6))

    # Top bolted steel spike rail + 9 aggressive forward-canted iron spikes (reaching z ~ 1.25m)
    parts.append(add_box('ba_spikerail', (0.0, 0.00, 1.045), (3.16, 0.12, 0.065), m_steel))
    for i in range(9):
        sx = -1.40 + i * 0.35
        base_p = (sx, -0.01, 1.07)
        tip_p  = (sx, -0.10, 1.255 if (i % 2 == 0) else 1.215)
        v0, v1 = Vector(base_p), Vector(tip_p)
        dv = v1 - v0
        q = Vector((0, 0, 1)).rotation_difference(dv.normalized())
        parts.append(add_cyl(f'ba_spike_{i}', (v0 + v1) * 0.5, 0.046, 0.006, dv.length, m_steel if i % 2 == 0 else m_rust, verts=5, rot=q.to_euler('XYZ')))
        parts.append(add_box(f'ba_sbolt_{i}', (sx, 0.0, 1.07), (0.09, 0.10, 0.03), m_char))

    return make_prop_root('barricade', parts)

# ==============================================================================
# 5. prop__crane_cab (~3.2m X x 2.6m Y x 2.8m Z)
#    Corrugated industrial crane operator cabin with slanted front observation
#    window frame (GlassDark), rusty corrugated yellow/iron walls, side steel
#    ladder, and roof warning beacon housing.
# ==============================================================================
def build_crane_cab():
    parts = []
    # Heavy welded I-beam undercarriage sled (z = 0.0 to 0.24)
    for sx in (-1.22, 1.22):
        parts.append(add_box(f'cc_skid_b_{sx}', (sx, 0.04, 0.03), (0.28, 2.34, 0.06), m_steel))
        parts.append(add_box(f'cc_skid_w_{sx}', (sx, 0.04, 0.12), (0.10, 2.30, 0.14), m_rust))
        parts.append(add_box(f'cc_skid_t_{sx}', (sx, 0.04, 0.21), (0.28, 2.34, 0.06), m_steel))
    for cy in (-0.92, 0.04, 1.00):
        parts.append(add_box(f'cc_xbeam_{cy}', (0.0, cy, 0.14), (2.78, 0.16, 0.18), m_rust))

    # Main cabin shell built from unmistakable forward-overhanging crane-cab side profile
    # Profile (y, z): flat rear at y=+1.16, overhanging brow at y=-1.26, tucked lower chin at y=-1.00
    cab_w = 2.84
    hw = cab_w * 0.5
    profile_yz = [
        ( 1.16, 0.24),
        ( 1.16, 2.44),
        (-1.26, 2.44),
        (-1.26, 2.22),
        (-1.00, 0.96),
        (-1.14, 0.86),
        (-1.02, 0.24),
    ]
    parts.append(add_extruded_poly('cc_hull', profile_yz, -hw, hw, m_yellow, plane='YZ'))

    # Heavy rusty iron lower kick-skirt & corner bumper armor plates
    parts.append(add_box('cc_skirt_r', (0.0,  1.17, 0.54), (cab_w + 0.06, 0.07, 0.60), m_rust))
    parts.append(add_box('cc_skirt_f', (0.0, -1.07, 0.56), (cab_w + 0.04, 0.10, 0.62), m_rust, rot=(0.18, 0, 0)))
    for sx in (-1, 1):
        parts.append(add_box(f'cc_skirt_s_{sx}', (sx * (hw + 0.025), 0.08, 0.54), (0.06, 2.24, 0.60), m_rust))
        # Vertical corner bumper channels
        parts.append(add_box(f'cc_cbump_r_{sx}', (sx * (hw + 0.02),  1.16, 1.35), (0.12, 0.12, 2.22), m_steel))
        parts.append(add_box(f'cc_cbump_f_{sx}', (sx * (hw + 0.01), -1.14, 1.62), (0.11, 0.11, 1.48), m_steel, rot=(-0.20, 0, 0)))

    # Corrugated vertical steel ribs along left, right, and rear walls
    for ry in (-0.82, -0.58, -0.34, -0.10, 0.14, 0.38, 0.62, 0.86):
        # Right wall (-X) fully corrugated
        parts.append(add_box(f'cc_corR_{ry}', (-hw - 0.028, ry, 1.60), (0.045, 0.08, 1.56), m_yellow if int((ry + 1) * 5) % 2 == 0 else m_rust))
        # Left wall (+X) corrugated aft of the side door
        if ry > 0.05:
            parts.append(add_box(f'cc_corL_{ry}', (hw + 0.028, ry, 1.60), (0.045, 0.08, 1.56), m_yellow))
    for rx in (-1.12, -0.84, -0.56, -0.28, 0.0, 0.28, 0.56, 0.84, 1.12):
        parts.append(add_box(f'cc_corB_{rx}', (rx, 1.185, 1.60), (0.09, 0.05, 1.54), m_rust if abs(rx) > 0.7 else m_yellow))
    # Rear dark louvered vent panel + rear steel bumper bar (brings depth Y to ~2.6m)
    parts.append(add_box('cc_rvent_f', (0.0, 1.21, 1.72), (1.18, 0.06, 0.68), m_steel))
    for k in range(5):
        parts.append(add_box(f'cc_rlouv_{k}', (0.0, 1.24, 1.48 + k * 0.12), (1.06, 0.05, 0.045), m_char, rot=(0.45, 0, 0)))
    parts.append(add_box('cc_rbump', (0.0, 1.26, 0.34), (2.72, 0.14, 0.16), m_steel))

    # Slanted front panoramic observation window frame (GlassDark) + mullions + lower grille bars
    win_rot_x = math.atan2(1.26 - 1.00, 2.22 - 0.96)  # ~0.203 rad forward overhang
    win_cy = -1.14
    win_cz = 1.60
    # Outer heavy steel bezel frame + recessed dark smoked glass pane
    parts.append(add_box('cc_wframe_out', (0.0, win_cy - 0.02, win_cz), (2.60, 0.11, 1.20), m_steel, rot=(-win_rot_x, 0, 0)))
    parts.append(add_box('cc_wglass',     (0.0, win_cy - 0.045, win_cz), (2.42, 0.07, 1.04), m_glass, rot=(-win_rot_x, 0, 0)))
    # Vertical window mullions & horizontal protective steel bar
    for mx in (-0.82, 0.82):
        parts.append(add_box(f'cc_mull_{mx}', (mx, win_cy - 0.075, win_cz), (0.075, 0.07, 1.14), m_steel, rot=(-win_rot_x, 0, 0)))
    for gz in (-0.34, -0.18):
        parts.append(add_box(f'cc_wbar_{gz}', (0.0, win_cy - 0.095 + gz * math.sin(win_rot_x), win_cz + gz * math.cos(win_rot_x)), (2.50, 0.035, 0.035), m_char, rot=(-win_rot_x, 0, 0)))
    # Projecting rain visor brow above front window (reaches y = -1.34)
    parts.append(add_box('cc_brow', (0.0, -1.29, 2.34), (2.94, 0.24, 0.10), m_rust, rot=(0.24, 0, 0)))

    # Side forward observation windows (left & right front quarters)
    for sx in (-1, 1):
        parts.append(add_box(f'cc_swin_f_{sx}', (sx * (hw + 0.02), -0.62, 1.64), (0.07, 0.84, 0.94), m_steel))
        parts.append(add_box(f'cc_swin_g_{sx}', (sx * (hw + 0.04), -0.62, 1.64), (0.04, 0.72, 0.82), m_glass))

    # Left side (+X) access door frame + latch handle + small step bracket
    parts.append(add_box('cc_door_f', (hw + 0.03, -0.22, 1.32), (0.06, 0.86, 1.94), m_steel))
    parts.append(add_box('cc_door_p', (hw + 0.045, -0.22, 1.32), (0.04, 0.74, 1.82), m_yellow))
    parts.append(add_box('cc_door_w', (hw + 0.06, -0.22, 1.72), (0.03, 0.52, 0.58), m_glass))
    parts.append(add_box('cc_door_h', (hw + 0.09, -0.52, 1.18), (0.06, 0.05, 0.22), m_char))
    parts.append(add_box('cc_step',   (hw + 0.14, -0.22, 0.22), (0.24, 0.76, 0.05), m_steel))

    # Right side (-X) heavy exterior steel access ladder (brings total width X to ~3.20m)
    lx = -hw - 0.15
    for ly in (0.14, 0.62):
        # Vertical tubular side rails rising into roof grab loops (z = 0.08 to 2.68)
        parts.append(add_cyl(f'cc_lrail_{ly}', (lx, ly, 1.38), 0.026, 0.026, 2.60, m_steel, verts=8))
        # Stand-off mounting brackets into cabin wall
        for bz in (0.45, 1.35, 2.25):
            parts.append(add_box(f'cc_lbrk_{ly}_{bz}', (-hw - 0.075, ly, bz), (0.16, 0.05, 0.05), m_rust))
        # Top grab loop returning onto roof
        parts.append(add_strut(f'cc_lloop_{ly}', (lx, ly, 2.68), (-hw + 0.12, ly, 2.68), 0.045, 0.045, m_steel, round_pipe=True, verts=6))
        parts.append(add_strut(f'cc_lloopd_{ly}', (-hw + 0.12, ly, 2.68), (-hw + 0.12, ly, 2.44), 0.045, 0.045, m_steel, round_pipe=True, verts=6))
    # 8 horizontal ladder rungs
    for r in range(8):
        rz = 0.26 + r * 0.29
        parts.append(add_cyl(f'cc_lrung_{r}', (lx, 0.38, rz), 0.020, 0.020, 0.48, m_rust, verts=6, rot=(math.pi * 0.5, 0, 0)))

    # Roof deck, industrial AC/electrical unit, exhaust stack, and warning beacon housing (to z = 2.80m)
    parts.append(add_box('cc_roof', (0.0, -0.05, 2.48), (2.96, 2.48, 0.09), m_rust))
    # Rear AC / transformer housing
    parts.append(add_box('cc_ac', (0.52, 0.52, 2.64), (1.06, 0.86, 0.28), m_steel, bevel=0.02, segs=1))
    parts.append(add_box('cc_ac_gr', (0.52, 0.52, 2.785), (0.86, 0.66, 0.03), m_char))
    # Rear-left exhaust pipe
    parts.append(add_cyl('cc_exhaust', (-1.04, 0.96, 2.64), 0.065, 0.060, 0.34, m_char, verts=10))
    # Front roof warning beacon housing (caged pedestal + red beacon + glowing core)
    bx, by = -0.82, -0.78
    parts.append(add_cyl('cc_bbase', (bx, by, 2.57), 0.15, 0.13, 0.10, m_steel, verts=12))
    parts.append(add_cyl('cc_bdome', (bx, by, 2.69), 0.105, 0.082, 0.16, m_red,   verts=12))
    parts.append(add_cyl('cc_bglow', (bx, by, 2.77), 0.072, 0.055, 0.05, m_ember, verts=10))
    # Protective beacon cage bars
    for i in range(4):
        a = i * math.pi * 0.5 + math.pi * 0.25
        parts.append(add_box(f'cc_bcage_{i}', (bx + math.cos(a) * 0.125, by + math.sin(a) * 0.125, 2.69), (0.022, 0.022, 0.22), m_char))
    parts.append(add_cyl('cc_bcap', (bx, by, 2.80), 0.135, 0.135, 0.022, m_steel, verts=12))

    return make_prop_root('crane_cab', parts)

# ==============================================================================
# 6. prop__vent_fan (~2.4m X x 1.2m Y x 2.4m Z)
#    Heavy circular industrial exhaust fan duct with square flanged outer
#    housing, recessed circular shroud, 6 angled metal turbine blades, and
#    protective steel grille bars across the front.
# ==============================================================================
def build_vent_fan():
    parts = []
    cz = 1.20  # center of 2.4m tall housing (bottom sits at z=0)

    # Outer square steel casing walls (2.22m x 1.06m x 2.22m, hollow center)
    wall_t = 0.14
    parts.append(add_box('vf_bot',   ( 0.0,  0.0, 0.07), (2.22, 1.06, wall_t), m_rust))
    parts.append(add_box('vf_top',   ( 0.0,  0.0, 2.33), (2.22, 1.06, wall_t), m_rust))
    parts.append(add_box('vf_left',  ( 1.04, 0.0, cz),   (wall_t, 1.06, 2.22), m_rust))
    parts.append(add_box('vf_right', (-1.04, 0.0, cz),   (wall_t, 1.06, 2.22), m_rust))

    # Corner spandrel fill webs sealing the gap between square casing and circular shroud (r=0.96)
    for sx in (-1, 1):
        for sz in (-1, 1):
            sp_pts = [
                (sx * 1.04, cz + sz * 1.04),
                (sx * 0.36, cz + sz * 1.04),
                (sx * 0.68, cz + sz * 0.68),
                (sx * 1.04, cz + sz * 0.36),
            ]
            parts.append(add_extruded_poly(f'vf_sp_{sx}_{sz}', sp_pts, -0.50, 0.50, m_steel, plane='XZ'))

    # Heavy protruding bolted front (-Y) and rear (+Y) square mounting flanges (2.40m x 2.40m)
    fl_t = 0.09
    fl_w = 0.22
    for sy in (-1, 1):
        fy = sy * 0.555
        parts.append(add_box(f'vf_fl_b_{sy}', ( 0.0,  fy, 0.11), (2.40, fl_t, fl_w), m_steel))
        parts.append(add_box(f'vf_fl_t_{sy}', ( 0.0,  fy, 2.29), (2.40, fl_t, fl_w), m_steel))
        parts.append(add_box(f'vf_fl_l_{sy}', ( 1.09, fy, cz),   (fl_w, fl_t, 2.40), m_steel))
        parts.append(add_box(f'vf_fl_r_{sy}', (-1.09, fy, cz),   (fl_w, fl_t, 2.40), m_steel))
        # Perimeter flange bolt heads
        for k in range(-2, 3):
            pos = k * 0.52
            for s in (-1, 1):
                parts.append(add_cyl(f'vf_blth_{sy}_{k}_{s}', (pos, fy + sy * 0.05, cz + s * 1.11), 0.028, 0.028, 0.035, m_char, verts=6, rot=(math.pi * 0.5, 0, 0)))
                if abs(k) < 2:
                    parts.append(add_cyl(f'vf_bltv_{sy}_{k}_{s}', (s * 1.11, fy + sy * 0.05, cz + pos), 0.028, 0.028, 0.035, m_char, verts=6, rot=(math.pi * 0.5, 0, 0)))

    # Recessed circular shroud drum (deep dark turbine bore) + yellow caution inner lip
    parts.append(add_hollow_cyl('vf_shroud',     (0,  0.00, cz), 0.99, 0.88, 1.04, m_char,   segs=24, axis='Y'))
    parts.append(add_hollow_cyl('vf_shroud_lip', (0, -0.50, cz), 0.98, 0.87, 0.10, m_yellow, segs=24, axis='Y'))

    # Central rotor motor hub + rear stator struts
    parts.append(add_cyl('vf_hub',     (0,  0.08, cz), 0.25, 0.25, 0.68, m_steel, verts=16, rot=(math.pi * 0.5, 0, 0)))
    parts.append(add_cyl('vf_nosecap', (0, -0.31, cz), 0.24, 0.10, 0.14, m_rust,  verts=16, rot=(math.pi * 0.5, 0, 0)))
    for i in range(4):
        a = math.radians(45 + i * 90)
        p0 = (math.cos(a) * 0.20, 0.34, cz + math.sin(a) * 0.20)
        p1 = (math.cos(a) * 0.90, 0.42, cz + math.sin(a) * 0.90)
        parts.append(add_strut(f'vf_stator_{i}', p0, p1, 0.075, 0.09, m_steel))

    # 6 angled heavy metal turbine impeller blades
    for i in range(6):
        a = 2.0 * math.pi * i / 6
        # Build blade in local space along +X (radius 0.20 -> 0.84), pitch 34 deg around X, then rotate by `a` around Y
        b = add_box(f'vf_blade_{i}', (0.52, 0.0, 0.0), (0.64, 0.042, 0.34), m_rust if i % 2 == 0 else m_steel, rot=(math.radians(34), 0, 0), bevel=0.01, segs=1)
        m_rot = Matrix.Translation((0, -0.08, cz)) @ Matrix.Rotation(-a, 4, 'Y')
        apply_matrix_to_objs([b], m_rot)
        parts.append(b)
        # Blade root collar
        parts.append(add_cyl(f'vf_broot_{i}', (math.cos(a) * 0.25, -0.08, cz + math.sin(a) * 0.25), 0.055, 0.055, 0.10, m_char, verts=8, rot=(0, math.pi * 0.5 - a, 0)))

    # Protective steel grille across the front (-Y face at y = -0.56)
    gy = -0.56
    for gr in (0.34, 0.62, 0.89):
        parts.append(add_hollow_cyl(f'vf_gring_{gr}', (0, gy, cz), gr + 0.022, gr - 0.022, 0.048, m_steel, segs=20, axis='Y'))
    # Cross radial + horizontal protective bars
    for i in range(4):
        a = i * math.pi * 0.25
        parts.append(add_box(f'vf_grad_{i}', (0, gy - 0.01, cz), (1.92, 0.036, 0.038), m_char, rot=(0, a, 0)))
    for gz in (-0.64, -0.32, 0.32, 0.64):
        half_span = math.sqrt(max(0.05, 0.94 * 0.94 - gz * gz))
        parts.append(add_box(f'vf_ghbar_{gz}', (0, gy - 0.02, cz + gz), (half_span * 2.04, 0.028, 0.030), m_steel))

    # Side heavy lifting lugs / mounting feet reinforcement
    for sx in (-1, 1):
        parts.append(add_box(f'vf_lug_{sx}', (sx * 1.13, 0.0, 2.02), (0.12, 0.24, 0.22), m_char))

    return make_prop_root('vent_fan', parts)

# ==============================================================================
# 7. prop__wreck_hulk (~2.0m X x 4.2m Y x 1.25m Z)
#    Twisted, jagged burnt-out skeletal car frame / scrap-metal hulk with
#    crushed hood, buckled roof pillars, hollow wheel wells, charred rust-steel
#    chassis beams, and sticking-out bent axles.
# ==============================================================================
def build_wreck_hulk():
    parts = []
    # Main ladder chassis rails (warped slightly asymmetrically, y = -2.06 to +2.06 -> ~4.2m long)
    rail_L = [(-0.56, -2.02, 0.24), (-0.54, -1.10, 0.22), (-0.58, 0.05, 0.18), (-0.55, 1.15, 0.25), (-0.52, 2.02, 0.28)]
    rail_R = [( 0.56, -2.02, 0.16), ( 0.55, -1.10, 0.20), ( 0.58, 0.05, 0.21), ( 0.54, 1.15, 0.22), ( 0.54, 2.02, 0.20)]
    for tag, pts in [('L', rail_L), ('R', rail_R)]:
        for i in range(len(pts) - 1):
            parts.append(add_strut(f'wh_rail_{tag}_{i}', pts[i], pts[i + 1], 0.11, 0.13, m_char))

    # Crossmembers & twisted rusted floorpan strips
    for idx, (cy, cz_l, cz_r) in enumerate([(-1.95, 0.24, 0.16), (-1.28, 0.22, 0.20), (-0.55, 0.20, 0.20), (0.45, 0.19, 0.21), (1.32, 0.25, 0.22), (1.98, 0.28, 0.20)]):
        parts.append(add_strut(f'wh_xm_{idx}', (-0.58, cy, cz_l), (0.58, cy, cz_r), 0.09, 0.09, m_rust))
    # Torn sunken cabin floorpan plates (leaving ragged scrap gaps)
    parts.append(add_box('wh_floor1', ( 0.04, -0.08, 0.19), (1.28, 1.48, 0.05), m_char, rot=(0.03, -0.05, 0.02)))
    parts.append(add_box('wh_floor2', (-0.06,  1.25, 0.26), (1.16, 1.02, 0.05), m_rust, rot=(-0.06, 0.04, -0.03)))

    # Bent twisted front & rear bumpers
    parts.append(add_strut('wh_fbumper', (-0.88, -2.04, 0.28), ( 0.86, -2.08, 0.14), 0.12, 0.14, m_steel))
    parts.append(add_strut('wh_rbumper', (-0.84,  2.06, 0.30), ( 0.84,  2.00, 0.20), 0.11, 0.13, m_rust))

    # Sticking-out bent axles + differential + snapped bare hubs / one crumpled steel rim
    # Front axle (bent sharply down on right side, y ~ -1.32)
    parts.append(add_strut('wh_fax_L', (-0.98, -1.34, 0.24), ( 0.00, -1.30, 0.22), 0.075, 0.075, m_steel, round_pipe=True, verts=8))
    parts.append(add_strut('wh_fax_R', ( 0.00, -1.30, 0.22), ( 0.96, -1.24, 0.09), 0.075, 0.075, m_steel, round_pipe=True, verts=8))
    parts.append(add_cyl('wh_fhub_L', (-0.94, -1.34, 0.24), 0.20, 0.20, 0.14, m_char,  verts=12, rot=(0, math.pi * 0.5, 0.18)))
    parts.append(add_cyl('wh_fhub_R', ( 0.92, -1.24, 0.09), 0.11, 0.08, 0.12, m_rust,  verts=10, rot=(0, math.pi * 0.5, -0.25)))
    # Rear axle with differential pumpkin (y ~ +1.30, sticking out to ±0.98)
    parts.append(add_strut('wh_rax_L', (-0.97, 1.32, 0.12), ( 0.00, 1.28, 0.24), 0.08, 0.08, m_char, round_pipe=True, verts=8))
    parts.append(add_strut('wh_rax_R', ( 0.00, 1.28, 0.24), ( 0.98, 1.35, 0.26), 0.08, 0.08, m_char, round_pipe=True, verts=8))
    parts.append(add_sphere('wh_diff', ( 0.02, 1.28, 0.24), 0.16, m_char, segs=10, rings=6))
    parts.append(add_cyl('wh_rhub_R', ( 0.94, 1.35, 0.26), 0.22, 0.22, 0.16, m_steel, verts=12, rot=(0, math.pi * 0.5, -0.14)))
    parts.append(add_cyl('wh_rhub_L', (-0.93, 1.32, 0.12), 0.12, 0.10, 0.10, m_rust,  verts=10, rot=(0, math.pi * 0.5, 0.22)))

    # Gutted engine block, crooked radiator support, and twisted exhaust pipes in front bay
    parts.append(add_box('wh_engine', (0.04, -1.36, 0.44), (0.56, 0.64, 0.42), m_char, rot=(0.08, -0.14, 0.10)))
    parts.append(add_box('wh_rad',    (-0.04, -1.90, 0.44), (1.06, 0.10, 0.44), m_steel, rot=(0.18, -0.10, 0.08)))
    parts.append(add_tube('wh_pipe1', [(-0.26, -1.45, 0.58), (-0.42, -1.12, 0.72), (-0.28, -0.78, 0.42)], 0.042, m_rust, segs=6, bevel_res=1))
    parts.append(add_tube('wh_pipe2', [( 0.28, -1.42, 0.54), ( 0.48, -1.18, 0.62), ( 0.34, -0.82, 0.38)], 0.038, m_rust, segs=6, bevel_res=1))

    # Crushed, V-buckled hood slabs (left side popped up, right side smashed down)
    parts.append(add_quad_slab('wh_hood_L', [
        (-0.76, -1.88, 0.62),
        (-0.04, -1.86, 0.78),
        (-0.02, -0.78, 0.86),
        (-0.78, -0.76, 0.76),
    ], 0.045, m_rust))
    parts.append(add_quad_slab('wh_hood_R', [
        (-0.04, -1.86, 0.78),
        ( 0.74, -1.92, 0.44),
        ( 0.78, -0.76, 0.70),
        (-0.02, -0.78, 0.86),
    ], 0.045, m_rust))

    # Hollow wheel-well fenders & torn lower quarter-panel flanks (asymmetrical jagged scrap!)
    for sx in (-1, 1):
        # Front fender arch over hollow wheel well
        f_arch = [
            (sx * 0.84, -1.86, 0.54 if sx < 0 else 0.44),
            (sx * 0.88, -1.56, 0.74 if sx < 0 else 0.64),
            (sx * 0.88, -1.04, 0.76 if sx < 0 else 0.68),
            (sx * 0.84, -0.76, 0.58),
        ]
        parts.append(add_tube(f'wh_farch_{sx}', f_arch, 0.075, m_rust, segs=6, bevel_res=1))
        # Rear quarter fender arch over hollow wheel well
        r_arch = [
            (sx * 0.84, 0.82, 0.62),
            (sx * 0.88, 1.06, 0.78 if sx > 0 else 0.70),
            (sx * 0.88, 1.54, 0.74 if sx > 0 else 0.66),
            (sx * 0.82, 1.94, 0.56),
        ]
        parts.append(add_tube(f'wh_rarch_{sx}', r_arch, 0.08, m_rust, segs=6, bevel_res=1))
        # Lower sill rockers between wheel wells
        parts.append(add_box(f'wh_sill_{sx}', (sx * 0.82, 0.04, 0.28), (0.12, 1.62, 0.16), m_char, rot=(0, 0, sx * 0.03)))
        # Rear quarter body skin panels
        parts.append(add_box(f'wh_rskin_{sx}', (sx * 0.82, 1.44, 0.66), (0.07, 1.02, 0.36), m_rust if sx > 0 else m_char, rot=(0.05, sx * 0.08, 0)))

    # Sprung half-ajar left door (-X) & crushed right door frame (+X)
    parts.append(add_box('wh_door_L', (-0.96, -0.18, 0.54), (0.07, 0.96, 0.46), m_rust, rot=(0.04, -0.12, -0.26)))
    parts.append(add_box('wh_door_R', ( 0.80, -0.12, 0.52), (0.07, 0.98, 0.44), m_char, rot=(-0.03, 0.14, 0.04)))

    # Firewall, gutted steering shaft & bent seat skeleton inside hollow cabin
    parts.append(add_box('wh_firewall', (0.0, -0.74, 0.56), (1.56, 0.08, 0.58), m_char))
    parts.append(add_strut('wh_steer', (-0.34, -0.74, 0.60), (-0.32, -0.28, 0.76), 0.04, 0.04, m_steel, round_pipe=True, verts=6))
    parts.append(add_box('wh_seat', (0.34, 0.20, 0.52), (0.44, 0.08, 0.52), m_rust, rot=(-0.38, 0.12, -0.14)))

    # Buckled roof pillars (A, B, C) + caved-in asymmetrical twisted roof frame (completely hollow greenhouse!)
    # Driver side (-X) crushed lower (~1.06m), passenger side (+X) peaks at ~1.25m
    rf_FL = (-0.62, -0.34, 1.06)
    rf_FR = ( 0.60, -0.32, 1.24)
    rf_ML = (-0.64,  0.22, 1.08)
    rf_MR = ( 0.62,  0.24, 1.23)
    rf_RL = (-0.60,  0.86, 1.14)
    rf_RR = ( 0.58,  0.84, 1.18)

    # A-pillars (bent inward)
    parts.append(add_strut('wh_Ap_L', (-0.78, -0.74, 0.76), rf_FL, 0.075, 0.075, m_char))
    parts.append(add_strut('wh_Ap_R', ( 0.78, -0.74, 0.70), rf_FR, 0.075, 0.075, m_char))
    # B-pillars (buckled mid-way)
    parts.append(add_strut('wh_Bp_L1', (-0.82, 0.22, 0.34), (-0.74, 0.22, 0.74), 0.075, 0.075, m_rust))
    parts.append(add_strut('wh_Bp_L2', (-0.74, 0.22, 0.74), rf_ML,               0.075, 0.075, m_rust))
    parts.append(add_strut('wh_Bp_R',  ( 0.80, 0.24, 0.36), rf_MR,               0.075, 0.075, m_rust))
    # C-pillars
    parts.append(add_strut('wh_Cp_L', (-0.78, 1.18, 0.74), rf_RL, 0.09, 0.08, m_rust))
    parts.append(add_strut('wh_Cp_R', ( 0.78, 1.16, 0.78), rf_RR, 0.09, 0.08, m_rust))

    # Twisted roof perimeter rails + crushed two-piece roof sheet (creased down center!)
    parts.append(add_strut('wh_rf_f', rf_FL, rf_FR, 0.07, 0.07, m_char))
    parts.append(add_strut('wh_rf_r', rf_RL, rf_RR, 0.07, 0.07, m_char))
    parts.append(add_strut('wh_rf_l1', rf_FL, rf_ML, 0.07, 0.07, m_char))
    parts.append(add_strut('wh_rf_l2', rf_ML, rf_RL, 0.07, 0.07, m_char))
    parts.append(add_strut('wh_rf_r1', rf_FR, rf_MR, 0.07, 0.07, m_char))
    parts.append(add_strut('wh_rf_r2', rf_MR, rf_RR, 0.07, 0.07, m_char))
    parts.append(add_quad_slab('wh_roof_front', [rf_FL, rf_FR, rf_MR, rf_ML], 0.04, m_rust))
    parts.append(add_quad_slab('wh_roof_rear',  [rf_ML, rf_MR, rf_RR, rf_RL], 0.04, m_char))

    # Sprung, tilted rear trunk deck panel + jagged scrap rib sticking out
    parts.append(add_quad_slab('wh_trunk', [
        (-0.72, 1.18, 0.78),
        ( 0.72, 1.16, 0.82),
        ( 0.68, 1.94, 0.72),
        (-0.70, 1.96, 0.86),
    ], 0.045, m_rust))
    parts.append(add_strut('wh_scrap1', (-0.42, 1.62, 0.45), (-0.18, 2.08, 0.94), 0.04, 0.04, m_steel))

    return make_prop_root('wreck_hulk', parts)

# ==============================================================================
# 8. prop__searchlight (~1.4m X x 1.4m Y x 1.9m Z)
#    Heavy stadium anti-aircraft / arena floodlight projector cannon on an iron
#    tripod yoke, cylindrical ribbed steel housing tilted upward ~55 deg, rear
#    cooling fins, and bright glowing glass lens face (LensGlow).
# ==============================================================================
def build_searchlight():
    parts = []
    # Heavy iron tripod base (3 splayed legs spaced 120 deg -> ~1.4m x 1.4m footprint)
    leg_angles = [math.radians(30), math.radians(150), math.radians(270)]
    foot_r = 0.66
    hub_z = 0.68
    for i, a in enumerate(leg_angles):
        ca, sa = math.cos(a), math.sin(a)
        fx, fy = ca * foot_r, sa * foot_r
        # Heavy bolted iron foot pad at z=0
        parts.append(add_box(f'sl_foot_{i}', (fx, fy, 0.035), (0.24, 0.24, 0.07), m_steel, rot=(0, 0, a), bevel=0.015, segs=1))
        # Main splayed leg strut
        parts.append(add_strut(f'sl_leg_{i}', (fx * 0.96, fy * 0.96, 0.05), (ca * 0.20, sa * 0.20, hub_z), 0.10, 0.10, m_steel))
        # Secondary diagonal stiffener brace
        parts.append(add_strut(f'sl_lbr_{i}', (fx * 0.64, fy * 0.64, 0.26), (0, 0, 0.42), 0.065, 0.065, m_rust))

    # Triangular horizontal stabilizer ring connecting tripod legs at z = 0.25
    for i in range(3):
        a0, a1 = leg_angles[i], leg_angles[(i + 1) % 3]
        p0 = (math.cos(a0) * 0.50, math.sin(a0) * 0.50, 0.25)
        p1 = (math.cos(a1) * 0.50, math.sin(a1) * 0.50, 0.25)
        parts.append(add_strut(f'sl_tie_{i}', p0, p1, 0.065, 0.065, m_rust))

    # Armored ballast / power transformer box mounted on lower tripod deck
    parts.append(add_box('sl_psu', (0.0, 0.18, 0.36), (0.42, 0.32, 0.24), m_yellow, bevel=0.015, segs=1))
    parts.append(add_box('sl_psu_top', (0.0, 0.18, 0.49), (0.36, 0.26, 0.04), m_char))
    # Coiled armored power cable from PSU up to turntable
    parts.append(add_tube('sl_cable', [(0.16, 0.26, 0.46), (0.26, 0.28, 0.66), (0.22, 0.16, 0.86)], 0.024, m_char, segs=6, bevel_res=1))

    # Central bolted azimuth turntable drum (z = 0.52 to 0.86)
    parts.append(add_cyl('sl_turntable', (0, 0, 0.66), 0.25, 0.23, 0.30, m_rust,  verts=16))
    parts.append(add_cyl('sl_tcollar',   (0, 0, 0.83), 0.27, 0.27, 0.06, m_steel, verts=16))

    # Heavy U-shaped trunnion yoke (z = 0.85 to 1.38)
    pivot_z = 1.32
    parts.append(add_box('sl_yoke_base', (0, 0, 0.89), (0.98, 0.24, 0.09), m_steel, bevel=0.015, segs=1))
    for sx in (-1, 1):
        parts.append(add_strut(f'sl_yarm_{sx}', (sx * 0.46, 0, 0.90), (sx * 0.50, 0, pivot_z), 0.10, 0.14, m_rust))
        # Trunnion pivot bearing housing
        parts.append(add_cyl(f'sl_trun_{sx}', (sx * 0.50, 0, pivot_z), 0.105, 0.105, 0.12, m_steel, verts=12, rot=(0, math.pi * 0.5, 0)))
    # Elevation hand-crank wheel on right trunnion (-X)
    parts.append(add_hollow_cyl('sl_wheel', (-0.61, 0, pivot_z), 0.14, 0.105, 0.032, m_char, segs=12, axis='X'))
    parts.append(add_box('sl_wsp1', (-0.61, 0, pivot_z), (0.025, 0.24, 0.03), m_steel))
    parts.append(add_box('sl_wsp2', (-0.61, 0, pivot_z), (0.025, 0.03, 0.24), m_steel))

    # Cylindrical ribbed projector cannon barrel — built along local +Z, then tilted upward 55 deg toward -Y/+Z
    cannon = []
    # Main heavy ribbed steel drum (z = -0.34 to +0.34, radius 0.37)
    cannon.append(add_cyl('sl_drum', (0, 0, 0.00), 0.37, 0.37, 0.68, m_steel, verts=22))
    # 3 protruding structural reinforcement ribs encircling the drum
    for rz in (-0.24, 0.0, 0.24):
        cannon.append(add_cyl(f'sl_rib_{rz}', (0, 0, rz), 0.405, 0.405, 0.065, m_rust, verts=22))
    # Side trunnion mount blocks bridging barrel to yoke pivots
    for sx in (-1, 1):
        cannon.append(add_box(f'sl_tmnt_{sx}', (sx * 0.41, 0, 0.0), (0.14, 0.16, 0.18), m_char))
    # Top iron aiming sight handle rail
    cannon.append(add_box('sl_sight_f', (0, -0.43,  0.22), (0.04, 0.12, 0.04), m_char))
    cannon.append(add_box('sl_sight_r', (0, -0.43, -0.22), (0.04, 0.12, 0.04), m_char))
    cannon.append(add_box('sl_sight_t', (0, -0.48,  0.00), (0.045, 0.045, 0.50), m_steel))

    # Rear tapered cooling housing + 10 radial heat-sink cooling fins
    cannon.append(add_cyl('sl_rear_cone', (0, 0, -0.42), 0.25, 0.36, 0.18, m_char,  verts=18))
    cannon.append(add_cyl('sl_rear_cap',  (0, 0, -0.53), 0.17, 0.22, 0.07, m_steel, verts=14))
    for i in range(10):
        a = 2.0 * math.pi * i / 10
        ca, sa = math.cos(a), math.sin(a)
        cannon.append(add_box(
            f'sl_fin_{i}',
            (ca * 0.34, sa * 0.34, -0.39),
            (0.14, 0.028, 0.24), m_char if i % 2 == 0 else m_rust, rot=(0, 0, a),
        ))

    # Front flared glare-hood collar + caution stripe + bright glowing LensGlow face + protective cross-bars
    cannon.append(add_hollow_cyl('sl_hood',    (0, 0, 0.40), 0.41, 0.345, 0.16, m_steel,  segs=22, axis='Z'))
    cannon.append(add_hollow_cyl('sl_caution', (0, 0, 0.34), 0.415, 0.38, 0.055, m_yellow, segs=22, axis='Z'))
    # Convex glowing glass lens face inside front bezel
    cannon.append(add_sphere('sl_lens', (0, 0, 0.34), 0.34, m_lens, scale=(1.0, 1.0, 0.22), segs=20, rings=10))
    # Thin dark protective crosshair grille across lens front
    cannon.append(add_box('sl_gr1', (0, 0, 0.44), (0.72, 0.024, 0.024), m_char))
    cannon.append(add_box('sl_gr2', (0, 0, 0.44), (0.024, 0.72, 0.024), m_char))

    # Tilt cannon upward 55 deg toward -Y/+Z: local +Z rotated +35 deg around +X -> (0, -sin35, +cos35)
    tilt_mat = Matrix.Translation((0, 0, pivot_z)) @ Matrix.Rotation(math.radians(90 - 55), 4, 'X')
    apply_matrix_to_objs(cannon, tilt_mat)
    parts.extend(cannon)

    return make_prop_root('searchlight', parts)

# ------------------------------------------------------------------------------
# Build all 8 props & export raw GLB
# ------------------------------------------------------------------------------
build_arch_truss()
build_brazier()
build_hydrant()
build_barricade()
build_crane_cab()
build_vent_fan()
build_wreck_hulk()
build_searchlight()

OUT_RAW = '/tmp/map-props-raw.glb'
export_glb(OUT_RAW)

# Clean up temporary weathered texture PNGs generated in /tmp
for p in TEMP_PNGS:
    if os.path.exists(p):
        os.remove(p)
print(f'Cleaned up {len(TEMP_PNGS)} temp texture PNGs.')
