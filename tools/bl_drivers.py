# SCRAPYARD 9 v7.4 — Stylized-Gritty Full-Body 3D Driver Characters (Driver Select Showroom)
# Exports /tmp/drivers-showroom-raw.glb -> meshopt-compressed assets/models/drivers-showroom.glb
# Each driver sits under root Empty `drv__<id>` with boots planted at z=0, facing -Y (+Z in glTF),
# ~1.84 m tall, with `<id>_body` and `<id>_head` (pivoted at neck) for subtle showroom breathing & head-turn.
import sys, os, math
sys.path.insert(0, os.path.dirname(__file__))
import bpy
from bl_common import (
    clear_scene, gen_weathered_textures, make_mat,
    add_box, add_cyl, add_sphere, add_tube, add_loft,
    box_uv, shade_smooth, join_parts, export_glb,
)

clear_scene()

# Procedural weathered fabric / leather / bone / rust PBR maps (compact 256x256 packed once)
d_lthr, _  = gen_weathered_textures('drv_leather', base_rgb=(26, 24, 27),   rust_rgb=(18, 16, 18),  grime=0.55, scratches=0.12, seed=71, size=256)
d_dust, _  = gen_weathered_textures('drv_duster',  base_rgb=(68, 52, 38),   rust_rgb=(42, 26, 16),  grime=0.65, scratches=0.10, seed=72, size=256)
d_ash,  _  = gen_weathered_textures('drv_ash',     base_rgb=(50, 56, 64),   rust_rgb=(26, 30, 36),  grime=0.55, scratches=0.08, seed=73, size=256)
d_bone, _  = gen_weathered_textures('drv_bone',    base_rgb=(196, 184, 158), rust_rgb=(112, 86, 62), grime=0.40, scratches=0.10, seed=74, size=256)
d_mercy, _ = gen_weathered_textures('drv_mercy',   base_rgb=(28, 24, 28),   rust_rgb=(78, 16, 18),  grime=0.55, scratches=0.08, seed=75, size=256)

# Linear PBR materials calibrated for dark gritty Twisted Metal lighting (no glossy toy-plastic!)
m_black_lthr = make_mat('DrvBlackLeather', (0.04, 0.04, 0.045, 1), metallic=0.04, roughness=0.78, diff_path=d_lthr)
m_pants_dark = make_mat('DrvDarkPants',    (0.025, 0.025, 0.03, 1), metallic=0.02, roughness=0.88)
m_boots      = make_mat('DrvCombatBoot',   (0.02, 0.02, 0.022, 1), metallic=0.08, roughness=0.66)
m_ash_cloak  = make_mat('DrvAshCloak',     (0.09, 0.10, 0.12, 1), metallic=0.02, roughness=0.88, diff_path=d_ash)
m_duster     = make_mat('DrvGraveDuster',  (0.11, 0.085, 0.062, 1), metallic=0.02, roughness=0.90, diff_path=d_dust)
m_habit      = make_mat('DrvMercyHabit',   (0.032, 0.028, 0.032, 1), metallic=0.02, roughness=0.86, diff_path=d_mercy)
m_crimson    = make_mat('DrvBloodCrimson', (0.28, 0.025, 0.035, 1), metallic=0.06, roughness=0.72)
m_widow_suit = make_mat('DrvWidowSuit',    (0.035, 0.022, 0.055, 1), metallic=0.22, roughness=0.48, clearcoat=0.35)
m_widow_arm  = make_mat('DrvWidowArmor',   (0.12, 0.035, 0.22, 1), metallic=0.58, roughness=0.34, clearcoat=0.55)
m_bone       = make_mat('DrvBoneSkull',    (0.68, 0.62, 0.50, 1), metallic=0.04, roughness=0.68, diff_path=d_bone)
m_porcelain  = make_mat('DrvPorcelain',    (0.84, 0.86, 0.88, 1), metallic=0.02, roughness=0.22, clearcoat=0.80)
m_gold       = make_mat('DrvAntiqueGold',  (0.66, 0.46, 0.12, 1), metallic=0.88, roughness=0.34)
m_steel      = make_mat('DrvDarkSteel',    (0.14, 0.15, 0.18, 1), metallic=0.84, roughness=0.40)
m_chrome     = make_mat('DrvChromeBlade',  (0.76, 0.78, 0.82, 1), metallic=0.94, roughness=0.18)
m_rust       = make_mat('DrvRustIron',     (0.22, 0.10, 0.06, 1), metallic=0.64, roughness=0.74)
m_void       = make_mat('DrvShadowVoid',   (0.008, 0.008, 0.01, 1), metallic=0.0, roughness=0.98)
m_visor      = make_mat('DrvVisorGlass',   (0.03, 0.02, 0.05, 1), metallic=0.45, roughness=0.08, clearcoat=1.0)

m_eye_red    = make_mat('DrvEyeRed',    (1.0, 0.08, 0.12, 1), emission=(1.0, 0.08, 0.12, 1), emission_strength=3.6)
m_eye_violet = make_mat('DrvEyeViolet', (0.78, 0.22, 1.0, 1), emission=(0.76, 0.22, 1.0, 1), emission_strength=3.6)
m_eye_cyan   = make_mat('DrvEyeCyan',   (0.28, 0.92, 1.0, 1), emission=(0.25, 0.90, 1.0, 1), emission_strength=3.8)
m_eye_gold   = make_mat('DrvEyeGold',   (1.0, 0.76, 0.24, 1), emission=(1.0, 0.72, 0.18, 1), emission_strength=2.8)
m_eye_amber  = make_mat('DrvEyeAmber',  (1.0, 0.56, 0.14, 1), emission=(1.0, 0.52, 0.10, 1), emission_strength=3.6)

# ------------------------------------------------------------------------------
# Sculpted anatomical helpers using continuous multi-ring lofts (zero ball joints!)
# ------------------------------------------------------------------------------
def ellipse_ring(cx, cy, cz, rx, ry, segs=12, rot_z=0.0):
    cr, sr = math.cos(rot_z), math.sin(rot_z)
    pts = []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        lx = math.cos(a) * rx
        ly = math.sin(a) * ry
        pts.append((cx + lx * cr - ly * sr, cy + lx * sr + ly * cr, cz))
    return pts

def loft_limb(name, rings, mat):
    """Build a smooth continuous lofted limb/torso from [(cx, cy, cz, rx, ry), ...]."""
    sections = [ellipse_ring(cx, cy, cz, rx, ry, segs=12) for (cx, cy, cz, rx, ry) in rings]
    o = add_loft(name, sections, mat, cap_ends=True, smooth_angle=55)
    box_uv(o, 0.5)
    return o

def build_anatomical_body(prefix, *, build_w=1.0, h=1.0, female=False,
                          pants_mat=m_pants_dark, torso_mat=m_black_lthr,
                          boot_mat=m_boots, belt_mat=m_steel, stance=0.17):
    """Build organic heroic-proportioned lower body + tapered torso + neck (feet planted at z=0)."""
    parts = []
    w = build_w
    hip_x = (0.095 if female else 0.108) * w
    # Sculpted A-stance legs (boot -> calf -> knee -> tapered thigh -> hip)
    for sx in (-1, 1):
        ax = sx * stance * w
        kx = sx * (stance * 0.78) * w
        tx = sx * hip_x
        # Heavy combat boot foot + treaded sole
        yaw = -sx * 0.16
        parts.append(add_box(f'{prefix}_sole_{sx}', (ax, -0.055, 0.025 * h), (0.11 * w, 0.28, 0.05 * h), boot_mat, rot=(0, 0, yaw), bevel=0.01))
        parts.append(add_box(f'{prefix}_toe_{sx}',  (ax, -0.095, 0.068 * h), (0.10 * w, 0.18, 0.075 * h), boot_mat, rot=(0, 0, yaw), bevel=0.02))
        # Boot shaft (ankle -> upper shin)
        boot_rings = [
            (ax, 0.00, 0.04 * h, 0.054 * w, 0.072),
            (ax * 0.94, 0.015, 0.16 * h, 0.058 * w, 0.066),
            (ax * 0.87, 0.018, 0.30 * h, 0.074 * w, 0.080),
            (kx, 0.005, 0.42 * h, 0.068 * w, 0.072),
        ]
        parts.append(loft_limb(f'{prefix}_boot_{sx}', boot_rings, boot_mat))
        # Upper leg (knee -> thigh -> hip) seamlessly overlapping boot top
        thigh_r = (0.088 if female else 0.094) * w
        leg_rings = [
            (kx, 0.00, 0.39 * h, 0.064 * w, 0.068),
            (kx * 0.96, -0.015, 0.49 * h, 0.066 * w, 0.074),
            ((kx + tx) * 0.5, -0.005, 0.68 * h, thigh_r, thigh_r * 1.06),
            (tx, 0.005, 0.88 * h, thigh_r * 1.05, thigh_r * 1.08),
            (tx * 0.72, 0.005, 0.95 * h, 0.085 * w, 0.095),
        ]
        parts.append(loft_limb(f'{prefix}_leg_{sx}', leg_rings, pants_mat))
        # Armored angular kneepad
        parts.append(add_box(f'{prefix}_knee_{sx}', (kx, -0.068, 0.48 * h), (0.085 * w, 0.045, 0.11 * h), m_steel, bevel=0.015))

    # Sculpted pelvis -> tapered waist -> athletic chest -> shoulders -> neck
    waist_rx = (0.135 if female else 0.165) * w
    waist_ry = (0.095 if female else 0.115) * w
    hip_rx   = (0.185 if female else 0.180) * w
    chest_rx = (0.190 if female else 0.242) * w
    chest_ry = (0.128 if female else 0.145) * w
    sh_rx    = (0.205 if female else 0.258) * w
    torso_rings = [
        (0,  0.005, 0.84 * h, hip_rx * 0.92, 0.115),
        (0,  0.005, 0.93 * h, hip_rx,        0.125),
        (0,  0.000, 1.03 * h, waist_rx,      waist_ry),
        (0, -0.012, 1.18 * h, chest_rx * 0.92, chest_ry * 0.95),
        (0, -0.018, 1.33 * h, chest_rx,      chest_ry),
        (0, -0.005, 1.44 * h, sh_rx,         0.120),
        (0,  0.005, 1.50 * h, 0.115 * w,     0.085),
        (0,  0.005, 1.57 * h, 0.062 * w,     0.062),
    ]
    parts.append(loft_limb(f'{prefix}_torso', torso_rings, torso_mat))
    # Tactical belt + buckle
    belt_rings = [
        (0, 0.0, 0.945 * h, hip_rx * 1.04, 0.132),
        (0, 0.0, 1.010 * h, waist_rx * 1.08, waist_ry * 1.12),
    ]
    parts.append(loft_limb(f'{prefix}_belt', belt_rings, belt_mat))
    parts.append(add_box(f'{prefix}_buckle', (0, -waist_ry * 1.16, 0.98 * h), (0.085, 0.032, 0.072), m_chrome, bevel=0.008))
    return parts, 1.60 * h

def add_sculpted_arm(parts, name, pts, radii, mat_sleeve, mat_glv):
    """Smooth lofted arm along 4 control points [shoulder, mid-bicep, elbow, wrist] + sculpted gauntlet hand."""
    # Build continuous tube sections perpendicular-ish along path using rings
    n = len(pts)
    # Upper arm + sleeve (pts[0]..pts[2])
    def build_seg(seg_name, spts, srads, mat):
        sections = []
        for idx, (p, rad) in enumerate(zip(spts, srads)):
            if idx == 0:
                tx, ty, tz = spts[1][0] - p[0], spts[1][1] - p[1], spts[1][2] - p[2]
            elif idx == len(spts) - 1:
                tx, ty, tz = p[0] - spts[idx - 1][0], p[1] - spts[idx - 1][1], p[2] - spts[idx - 1][2]
            else:
                tx, ty, tz = spts[idx + 1][0] - spts[idx - 1][0], spts[idx + 1][1] - spts[idx - 1][1], spts[idx + 1][2] - spts[idx - 1][2]
            L = math.sqrt(tx*tx + ty*ty + tz*tz) or 1.0
            tx, ty, tz = tx/L, ty/L, tz/L
            # Orthonormal basis (u, v) perpendicular to tangent
            ux, uy, uz = (0.0, 1.0, 0.0) if abs(ty) < 0.85 else (1.0, 0.0, 0.0)
            vx = uy*tz - uz*ty; vy = uz*tx - ux*tz; vz = ux*ty - uy*tx
            vL = math.sqrt(vx*vx + vy*vy + vz*vz) or 1.0
            vx, vy, vz = vx/vL, vy/vL, vz/vL
            ux = ty*vz - tz*vy; uy = tz*vx - tx*vz; uz = tx*vy - ty*vx
            ring = []
            for k in range(10):
                a = 2.0 * math.pi * k / 10
                ca, sa = math.cos(a), math.sin(a)
                ring.append((p[0] + (ux*ca + vx*sa)*rad, p[1] + (uy*ca + vy*sa)*rad, p[2] + (uz*ca + vz*sa)*rad))
            sections.append(ring)
        o = add_loft(seg_name, sections, mat, cap_ends=True, smooth_angle=55)
        box_uv(o, 0.4)
        return o

    parts.append(build_seg(name + '_sleeve', pts[:3], radii[:3], mat_sleeve))
    parts.append(build_seg(name + '_fore',   pts[2:], radii[2:], mat_glv))
    # Angular gloved fist (beveled box, NOT round ball!)
    hx, hy, hz = pts[-1]
    parts.append(add_box(name + '_hand', (hx, hy, hz), (radii[-1]*2.1, radii[-1]*2.3, radii[-1]*2.1), mat_glv, bevel=0.012))

def add_open_coat_tails(parts, name, z_bot, z_top, r_bot, r_top, mat, open_half_deg=34, segs=11):
    """Build dramatic OPEN-FRONT split trench/duster coat skirt wrapping back & sides (legs stay visible in front!)."""
    # -Y is front (angle -90 deg = -pi/2). Sweep from (-90 + open) around back (+90) to (270 - open).
    a0 = math.radians(-90 + open_half_deg)
    a1 = math.radians(270 - open_half_deg)
    # Thickened shell via two nested arcs or double-sided open ribbon with thickness
    z_mid = z_bot + (z_top - z_bot) * 0.55
    r_mid = r_bot * 0.45 + r_top * 0.55
    for layer, dr in [('out', 0.012), ('in', -0.012)]:
        sections = []
        for z, rad in [(z_bot, r_bot + dr), (z_mid, r_mid + dr), (z_top, r_top + dr)]:
            ring = []
            for i in range(segs):
                t = i / (segs - 1)
                a = a0 + (a1 - a0) * t
                # Subtle natural vertical drape ripples
                ripple = 1.0 + 0.055 * math.sin(t * math.pi * 5.0) * (1.0 - (z - z_bot) / (z_top - z_bot))
                rx = rad * ripple * 1.12
                ry = rad * ripple * 0.86
                ring.append((math.cos(a) * rx, math.sin(a) * ry, z))
            sections.append(ring)
        # Build ribbon mesh (open front) by connecting consecutive vertices without closing loop
        mesh = bpy.data.meshes.new(f'{name}_{layer}')
        verts = [p for sec in sections for p in sec]
        faces = []
        m = len(sections[0])
        for si in range(len(sections) - 1):
            b0, b1 = si * m, (si + 1) * m
            for j in range(m - 1):
                if layer == 'out':
                    faces.append((b0 + j, b0 + j + 1, b1 + j + 1, b1 + j))
                else:
                    faces.append((b0 + j, b1 + j, b1 + j + 1, b0 + j + 1))
        mesh.from_pydata(verts, [], faces)
        mesh.update()
        o = bpy.data.objects.new(f'{name}_{layer}', mesh)
        bpy.context.collection.objects.link(o)
        o.data.materials.append(mat)
        box_uv(o, 0.7)
        shade_smooth(o, 50)
        parts.append(o)

def add_open_hood(parts, name, hz, mat, open_half_deg=56, rx_scale=1.0, segs=12):
    """Build a dark gothic hood/wimple wrapping back, sides & top overhang while leaving the front (-Y) face cleanly framed."""
    a0 = math.radians(-90 + open_half_deg)
    a1 = math.radians(270 - open_half_deg)
    # 5 vertical rings from neck base up to pointed cowl crown
    ring_specs = [
        (hz - 0.02, 0.140 * rx_scale, 0.145, 0.020),
        (hz + 0.07, 0.145 * rx_scale, 0.155, 0.015),
        (hz + 0.16, 0.148 * rx_scale, 0.162, 0.005),
        (hz + 0.23, 0.125 * rx_scale, 0.145, 0.015),
        (hz + 0.28, 0.055 * rx_scale, 0.085, 0.060),
    ]
    for layer, dr in [('out', 0.010), ('in', -0.010)]:
        sections = []
        for z, rx, ry, cy in ring_specs:
            ring = []
            for i in range(segs):
                a = a0 + (a1 - a0) * (i / (segs - 1))
                ring.append((math.cos(a) * (rx + dr), cy + math.sin(a) * (ry + dr), z))
            sections.append(ring)
        mesh = bpy.data.meshes.new(f'{name}_{layer}')
        verts = [p for sec in sections for p in sec]
        faces = []
        for si in range(len(sections) - 1):
            b0, b1 = si * segs, (si + 1) * segs
            for j in range(segs - 1):
                faces.append((b0 + j, b0 + j + 1, b1 + j + 1, b1 + j) if layer == 'out' else (b0 + j, b1 + j, b1 + j + 1, b0 + j + 1))
        mesh.from_pydata(verts, [], faces)
        mesh.update()
        o = bpy.data.objects.new(f'{name}_{layer}', mesh)
        bpy.context.collection.objects.link(o)
        o.data.materials.append(mat)
        box_uv(o, 0.45)
        shade_smooth(o, 50)
        parts.append(o)
    # Overhanging brow peak at top of hood (casts dramatic shadow without blocking face)
    parts.append(add_box(f'{name}_browpeak', (0, -0.035, hz + 0.245), (0.21 * rx_scale, 0.18, 0.038), mat, rot=(-0.18, 0, 0), bevel=0.016))

def build_sculpted_skull(prefix, hz, mat_skull, mat_eye, jaw_offset=0.0):
    """Build an angular badass sculpted skull (cranium, brow ridge, cheekbones, hollow sockets, nasal cavity, teeth)."""
    hp = []
    # Cranium loft (jaw -> cheeks -> brow -> dome)
    skull_rings = [
        (0, -0.025, hz + 0.015, 0.058, 0.068),
        (0, -0.020, hz + 0.065, 0.088, 0.098),
        (0, -0.008, hz + 0.130, 0.104, 0.118),
        (0,  0.005, hz + 0.190, 0.098, 0.114),
        (0,  0.012, hz + 0.232, 0.062, 0.072),
    ]
    hp.append(loft_limb(f'{prefix}_cranium', skull_rings, mat_skull))
    # Fierce overhanging brow ridge + flared cheekbones
    hp.append(add_box(f'{prefix}_brow', (0, -0.105, hz + 0.138), (0.145, 0.042, 0.032), mat_skull, rot=(0.12, 0, 0), bevel=0.008))
    for sx in (-1, 1):
        hp.append(add_box(f'{prefix}_cheek_{sx}', (sx * 0.072, -0.088, hz + 0.072), (0.048, 0.048, 0.042), mat_skull, rot=(0, 0, sx * 0.25), bevel=0.01))
        # Deep dark sunken eye socket + glowing eye pinpoint inside
        hp.append(add_box(f'{prefix}_sock_{sx}', (sx * 0.042, -0.105, hz + 0.112), (0.044, 0.032, 0.034), m_void, rot=(0, 0, sx * 0.14), bevel=0.006))
        hp.append(add_sphere(f'{prefix}_eye_{sx}', (sx * 0.042, -0.118, hz + 0.112), 0.013, mat_eye, scale=(1.35, 0.6, 0.65)))
    # Dark nasal triangle cavity
    hp.append(add_box(f'{prefix}_nose', (0, -0.112, hz + 0.080), (0.024, 0.026, 0.032), m_void, rot=(0.15, 0, 0), bevel=0.004))
    # Angular jaw + grinning teeth grille
    hp.append(add_box(f'{prefix}_jaw', (0, -0.075, hz + 0.025 + jaw_offset), (0.102, 0.082, 0.052), mat_skull, bevel=0.012))
    hp.append(add_box(f'{prefix}_mouthgap', (0, -0.112, hz + 0.044 + jaw_offset), (0.086, 0.018, 0.026), m_void))
    for i in range(5):
        tx = -0.032 + i * 0.016
        hp.append(add_box(f'{prefix}_tooth_{i}', (tx, -0.118, hz + 0.044 + jaw_offset), (0.010, 0.012, 0.028), mat_skull, bevel=0.002))
    return hp

def make_driver_root(driver_id, body_parts, head_parts, head_pivot_z):
    root = bpy.data.objects.new(f'drv__{driver_id}', None)
    bpy.context.collection.objects.link(root)
    body = join_parts(body_parts, f'{driver_id}_body')
    body.parent = root
    head = join_parts(head_parts, f'{driver_id}_head')
    for v in head.data.vertices:
        v.co.z -= head_pivot_z
    head.data.update()
    head.location = (0, 0, head_pivot_z)
    head.parent = root
    return root

# ==============================================================================
# 1. REAPER — Open-front black leather trench coat, blood-red inner vest & lapels,
#             spiked steel pauldron, shadowed hood + chrome skull mask, crimson eyes,
#             jagged steel combat scythe held cleanly at outer right side
# ==============================================================================
bp, hz = build_anatomical_body('reaper', build_w=1.06, h=1.02, pants_mat=m_pants_dark, torso_mat=m_black_lthr, stance=0.18)
# Open-front flaring leather trench coat tails (shows combat boots & dark legs in front!)
add_open_coat_tails(bp, 'reaper_coat', 0.24, 1.00, 0.30, 0.20, m_black_lthr, open_half_deg=36)
# Blood-crimson inner chest harness + sharp angular coat lapels + high gothic collar
bp.append(add_box('reaper_vest', (0, -0.132, 1.24), (0.20, 0.04, 0.34), m_crimson, bevel=0.012))
for sx in (-1, 1):
    bp.append(add_box(f'reaper_lapel_{sx}', (sx * 0.14, -0.145, 1.30), (0.085, 0.045, 0.38), m_black_lthr, rot=(0, sx * 0.16, -sx * 0.22), bevel=0.01))
    bp.append(add_box(f'reaper_strap_{sx}', (sx * 0.09, -0.148, 1.24), (0.032, 0.022, 0.42), m_steel, rot=(0, sx * 0.32, 0)))
bp.append(add_box('reaper_collar', (0, 0.045, 1.54), (0.34, 0.20, 0.18), m_black_lthr, bevel=0.025))
# Layered spiked iron shoulder pauldron (left shoulder)
bp.append(add_box('reaper_pauldron', (0.29, -0.01, 1.46), (0.17, 0.22, 0.11), m_steel, rot=(0, 0.35, 0), bevel=0.025))
for a in (-0.45, 0.0, 0.45):
    bp.append(add_cyl(f'reaper_sp_{a}', (0.38, math.sin(a) * 0.075, 1.51 + abs(a) * 0.01), 0.022, 0.003, 0.15, m_chrome, verts=6, rot=(0, 1.05, a)))
# Sculpted arms: left hand on hip/belt, right gripping tall combat scythe outside right flank
add_sculpted_arm(bp, 'reaper_L',
    [(0.24, -0.01, 1.44), (0.32, -0.03, 1.26), (0.35, -0.05, 1.10), (0.22, -0.12, 0.98)],
    [0.068, 0.056, 0.050, 0.042], m_black_lthr, m_steel)
add_sculpted_arm(bp, 'reaper_R',
    [(-0.24, -0.01, 1.44), (-0.34, -0.04, 1.28), (-0.42, -0.10, 1.14), (-0.46, -0.18, 1.12)],
    [0.068, 0.056, 0.050, 0.042], m_black_lthr, m_steel)
# Tall serrated reaper scythe planted firmly at outer right (blade sweeps OUTWARD, never blocking face!)
bp.append(add_tube('reaper_staff', [(-0.46, -0.18, 0.02), (-0.46, -0.18, 1.94)], 0.020, m_steel, segs=8))
bp.append(add_box('reaper_sc_collar', (-0.46, -0.18, 1.90), (0.07, 0.07, 0.09), m_crimson, bevel=0.01))
bp.append(add_tube('reaper_blade1', [(-0.46, -0.18, 1.92), (-0.64, -0.22, 1.98), (-0.84, -0.25, 1.84), (-0.96, -0.26, 1.62)], 0.028, m_chrome, segs=6))
bp.append(add_tube('reaper_blade_edge', [(-0.50, -0.18, 1.86), (-0.66, -0.22, 1.91), (-0.82, -0.24, 1.78)], 0.012, m_eye_red, segs=6))
# Head: sculpted chrome skull mask framed inside open-front shadowed black hood
hp = build_sculpted_skull('reaper', hz, m_chrome, m_eye_red)
add_open_hood(hp, 'reaper_hood', hz, m_black_lthr, open_half_deg=56, rx_scale=1.02)
make_driver_root('reaper', bp, hp, hz)

# ==============================================================================
# 2. WIDOW — Sleek cyber-assassin female silhouette, dark carbon & deep metallic
#            violet armor suit, contoured biker boots, arachnid visor helmet with
#            4 glowing violet eyes, 4 articulated spider-legs with laser tips
# ==============================================================================
bp, hz = build_anatomical_body('widow', build_w=0.90, h=0.98, female=True,
                               pants_mat=m_widow_suit, torso_mat=m_widow_suit, boot_mat=m_boots, belt_mat=m_crimson, stance=0.14)
# Contoured metallic violet armored breastplate, shoulder guards & thigh holsters
bp.append(add_box('widow_plate', (0, -0.112, 1.28), (0.28, 0.055, 0.22), m_widow_arm, bevel=0.022))
bp.append(add_box('widow_hourglass', (0, -0.142, 1.28), (0.042, 0.015, 0.085), m_crimson, rot=(0, 0, 0.78)))
for sx in (-1, 1):
    bp.append(add_box(f'widow_sh_{sx}', (sx * 0.22, -0.01, 1.41), (0.11, 0.14, 0.07), m_widow_arm, rot=(0, sx * 0.28, 0), bevel=0.018))
    bp.append(add_box(f'widow_hol_{sx}', (sx * 0.155, -0.01, 0.70), (0.055, 0.09, 0.16), m_steel, bevel=0.01))
# Hands poised on hips (confident lethal stance)
add_sculpted_arm(bp, 'widow_L',
    [(0.20, -0.01, 1.39), (0.29, -0.02, 1.23), (0.31, -0.02, 1.09), (0.19, -0.07, 0.96)],
    [0.052, 0.044, 0.039, 0.034], m_widow_suit, m_widow_arm)
add_sculpted_arm(bp, 'widow_R',
    [(-0.20, -0.01, 1.39), (-0.29, -0.02, 1.23), (-0.31, -0.02, 1.09), (-0.19, -0.07, 0.96)],
    [0.052, 0.044, 0.039, 0.034], m_widow_suit, m_widow_arm)
# Armored arachnid dorsal rig + 4 sleek black-steel spider legs with glowing violet tips
bp.append(add_box('widow_pack', (0, 0.135, 1.28), (0.24, 0.11, 0.30), m_steel, bevel=0.025))
for sx in (-1, 1):
    for j, (dz, spread, peak) in enumerate([(0.09, 0.42, 1.88), (-0.07, 0.56, 1.56)]):
        p0 = (sx * 0.10, 0.15, 1.30 + dz)
        p1 = (sx * (0.26 + j * 0.08), 0.24, peak)
        p2 = (sx * (spread + 0.14), 0.10, peak - 0.24)
        p3 = (sx * (spread + 0.24), -0.06, peak - 0.54)
        bp.append(add_tube(f'widow_leg_{sx}_{j}', [p0, p1, p2, p3], 0.019, m_steel, segs=6))
        bp.append(add_sphere(f'widow_jt_{sx}_{j}', p1, 0.028, m_eye_violet))
        bp.append(add_cyl(f'widow_tip_{sx}_{j}', p3, 0.018, 0.003, 0.10, m_widow_arm, verts=6, rot=(0.3, 0, 0)))
# Head: sleek faceted dark carbon-violet cyber-helmet with angular visor & 4 glowing spider eyes
hp = []
helm_rings = [
    (0, -0.015, hz + 0.015, 0.062, 0.078),
    (0, -0.018, hz + 0.080, 0.092, 0.112),
    (0, -0.005, hz + 0.145, 0.102, 0.122),
    (0,  0.010, hz + 0.200, 0.090, 0.108),
    (0,  0.020, hz + 0.238, 0.050, 0.062),
]
hp.append(loft_limb('widow_helm', helm_rings, m_widow_arm))
hp.append(add_box('widow_visor', (0, -0.102, hz + 0.115), (0.145, 0.048, 0.065), m_visor, rot=(0.08, 0, 0), bevel=0.012))
hp.append(add_box('widow_chin',  (0, -0.096, hz + 0.052), (0.095, 0.048, 0.048), m_steel, rot=(-0.12, 0, 0), bevel=0.01))
for sx in (-1, 1):
    hp.append(add_sphere(f'widow_e1_{sx}', (sx * 0.036, -0.124, hz + 0.114), 0.015, m_eye_violet, scale=(1.5, 0.5, 0.65)))
    hp.append(add_sphere(f'widow_e2_{sx}', (sx * 0.064, -0.114, hz + 0.130), 0.010, m_eye_violet, scale=(1.2, 0.5, 0.65)))
make_driver_root('widow', bp, hp, hz)

# ==============================================================================
# 3. HUSH — Dark weathered ash-charcoal assassin cloak (open front showing dark
#           tactical boots & cyan EMP rig), stark white porcelain stitched-mouth
#           mask inside deep dark cowl, slim gloved "shush" finger near chin
# ==============================================================================
bp, hz = build_anatomical_body('hush', build_w=0.96, h=1.01, pants_mat=m_pants_dark, torso_mat=m_ash_cloak, boot_mat=m_boots, belt_mat=m_steel, stance=0.15)
# Open-front dark ash assassin cloak tails + draped tactical poncho shoulders
add_open_coat_tails(bp, 'hush_cloak', 0.14, 1.04, 0.31, 0.21, m_ash_cloak, open_half_deg=32)
bp.append(add_box('hush_mantle', (0, 0.01, 1.40), (0.48, 0.28, 0.18), m_ash_cloak, bevel=0.04))
# Subtle glowing ice-cyan EMP core strips along chest & tactical belt
bp.append(add_box('hush_emp_core', (0, -0.135, 1.24), (0.032, 0.022, 0.28), m_eye_cyan, bevel=0.005))
bp.append(add_box('hush_emp_frame', (0, -0.128, 1.24), (0.068, 0.024, 0.32), m_steel, bevel=0.008))
# Left arm relaxed holding a sleek suppressed pistol downward; right arm raised cleanly to chin ("shush")
add_sculpted_arm(bp, 'hush_L',
    [(0.23, -0.01, 1.43), (0.29, -0.02, 1.24), (0.30, -0.04, 1.07), (0.25, -0.10, 0.90)],
    [0.060, 0.050, 0.044, 0.036], m_ash_cloak, m_black_lthr)
bp.append(add_box('hush_pistol', (0.25, -0.19, 0.86), (0.034, 0.24, 0.055), m_steel, rot=(0.25, 0, 0), bevel=0.006))
bp.append(add_cyl('hush_suppr',  (0.25, -0.36, 0.82), 0.016, 0.016, 0.16, m_chrome, verts=8, rot=(math.pi/2 + 0.25, 0, 0)))
# Right arm angled cleanly out to side then up with gloved finger near chin ("shush") without covering the white mask!
add_sculpted_arm(bp, 'hush_R',
    [(-0.23, -0.01, 1.43), (-0.34, -0.06, 1.27), (-0.32, -0.18, 1.24), (-0.13, -0.20, 1.50)],
    [0.056, 0.046, 0.040, 0.032], m_ash_cloak, m_black_lthr)
bp.append(add_cyl('hush_finger', (-0.09, -0.20, 1.59), 0.010, 0.008, 0.11, m_black_lthr, verts=8, rot=(0.06, 0.32, 0)))
# Head: stark white porcelain mask with vertical black stitch sutures & glowing cyan eye slits framed by open dark hood
hp = []
mask_rings = [
    (0, -0.035, hz + 0.020, 0.058, 0.068),
    (0, -0.040, hz + 0.090, 0.090, 0.098),
    (0, -0.030, hz + 0.160, 0.094, 0.100),
    (0, -0.010, hz + 0.215, 0.068, 0.078),
]
hp.append(loft_limb('hush_mask', mask_rings, m_porcelain))
hp.append(add_box('hush_mouth', (0, -0.132, hz + 0.058), (0.088, 0.014, 0.012), m_void))
for i in range(5):
    hp.append(add_box(f'hush_st_{i}', (-0.032 + i * 0.016, -0.136, hz + 0.058), (0.008, 0.014, 0.036), m_steel))
for sx in (-1, 1):
    hp.append(add_box(f'hush_esock_{sx}', (sx * 0.038, -0.128, hz + 0.122), (0.036, 0.016, 0.018), m_void))
    hp.append(add_box(f'hush_eye_{sx}',   (sx * 0.038, -0.134, hz + 0.122), (0.026, 0.010, 0.010), m_eye_cyan))
add_open_hood(hp, 'hush_hood', hz, m_ash_cloak, open_half_deg=58, rx_scale=1.02)
make_driver_root('hush', bp, hp, hz)

# ==============================================================================
# 4. MOTHER MERCY — Blood-stained charcoal gothic habit, crimson shoulder mantle,
#                   antique gold stole & chest cross, pale veiled inquisitor face
#                   with golden eyes, barbed iron halo, tall gold crucifix staff
# ==============================================================================
bp, hz = build_anatomical_body('mercy', build_w=0.98, h=1.01, female=True,
                               pants_mat=m_habit, torso_mat=m_habit, boot_mat=m_boots, belt_mat=m_gold, stance=0.13)
# Dramatic flared gothic habit robe (slight front split showing dark boots)
add_open_coat_tails(bp, 'mercy_robe', 0.08, 1.02, 0.34, 0.20, m_habit, open_half_deg=18)
# Deep blood-crimson shoulder cape/mantle + hanging antique gold embroidered stole
bp.append(add_box('mercy_mantle', (0, 0.015, 1.41), (0.45, 0.27, 0.16), m_crimson, bevel=0.04))
for sx in (-1, 1):
    bp.append(add_box(f'mercy_stole_{sx}', (sx * 0.095, -0.142, 0.92), (0.068, 0.022, 0.88), m_gold, rot=(0.06, 0, 0), bevel=0.006))
bp.append(add_box('mercy_ch_v', (0, -0.150, 1.24), (0.030, 0.024, 0.20), m_gold, bevel=0.004))
bp.append(add_box('mercy_ch_h', (0, -0.150, 1.28), (0.125, 0.024, 0.030), m_gold, bevel=0.004))
# Sculpted arms: left gripping prayer censer/rosary at waist, right gripping tall iron-gold crucifix staff
add_sculpted_arm(bp, 'mercy_L',
    [(0.22, -0.01, 1.41), (0.29, -0.04, 1.24), (0.29, -0.10, 1.09), (0.18, -0.16, 1.04)],
    [0.056, 0.048, 0.044, 0.035], m_habit, m_crimson)
add_sculpted_arm(bp, 'mercy_R',
    [(-0.22, -0.01, 1.41), (-0.32, -0.05, 1.24), (-0.38, -0.12, 1.12), (-0.42, -0.19, 1.12)],
    [0.056, 0.048, 0.044, 0.035], m_habit, m_crimson)
# Tall antique-gold & iron crucifix crozier planted cleanly beside right side
bp.append(add_tube('mercy_staff', [(-0.42, -0.19, 0.02), (-0.42, -0.19, 2.02)], 0.020, m_steel, segs=8))
bp.append(add_box('mercy_cross_v', (-0.42, -0.19, 1.94), (0.044, 0.044, 0.34), m_gold, bevel=0.006))
bp.append(add_box('mercy_cross_h', (-0.42, -0.19, 1.98), (0.24, 0.044, 0.044), m_gold, bevel=0.006))
# Head: pale veiled gothic face with glowing gold eyes inside dark nun wimple + barbed antique-gold halo
hp = []
face_rings = [
    (0, -0.028, hz + 0.020, 0.054, 0.062),
    (0, -0.032, hz + 0.088, 0.084, 0.092),
    (0, -0.022, hz + 0.155, 0.088, 0.094),
    (0, -0.008, hz + 0.210, 0.064, 0.072),
]
hp.append(loft_limb('mercy_face', face_rings, m_bone))
for sx in (-1, 1):
    hp.append(add_box(f'mercy_es_{sx}', (sx * 0.034, -0.118, hz + 0.118), (0.032, 0.015, 0.016), m_void))
    hp.append(add_sphere(f'mercy_eye_{sx}', (sx * 0.034, -0.124, hz + 0.118), 0.011, m_eye_gold, scale=(1.2, 0.6, 0.7)))
add_open_hood(hp, 'mercy_wimple', hz, m_habit, open_half_deg=54, rx_scale=1.02)
# Barbed gold-iron crown halo behind head (metallic gold + subtle emissive spikes so it doesn't wash out face!)
halo_pts = [(math.cos(i * math.pi / 10) * 0.22, 0.09, hz + 0.15 + math.sin(i * math.pi / 10) * 0.22) for i in range(21)]
hp.append(add_tube('mercy_halo', halo_pts, 0.014, m_gold, segs=6))
for i in range(0, 12):
    a = i * math.pi / 6
    cx, cz = math.cos(a) * 0.24, hz + 0.15 + math.sin(a) * 0.24
    hp.append(add_cyl(f'mercy_hsp_{i}', (cx, 0.09, cz), 0.012, 0.002, 0.07, m_eye_gold, verts=5, rot=(0, math.pi/2 - a, 0)))
make_driver_root('mercy', bp, hp, hz)

# ==============================================================================
# 5. MARROW — Broad-shouldered gravedigger in dirt-stained brown leather duster
#             (OPEN front showing dark jeans, heavy boots & bone rib-harness),
#             battered wide-brim mortician hat, angular bone skull with amber eyes,
#             heavy rusted cemetery shovel resting across right shoulder
# ==============================================================================
bp, hz = build_anatomical_body('marrow', build_w=1.10, h=1.03, pants_mat=m_pants_dark, torso_mat=m_duster, boot_mat=m_rust, belt_mat=m_rust, stance=0.19)
# Open-front weathered gravedigger duster coat tails
add_open_coat_tails(bp, 'marrow_duster', 0.22, 1.02, 0.33, 0.22, m_duster, open_half_deg=38)
# Sculpted bone rib-cage harness strapped across dark inner vest (super readable!)
bp.append(add_box('marrow_vest', (0, -0.140, 1.24), (0.24, 0.04, 0.36), m_pants_dark, bevel=0.012))
for k, rz in enumerate([1.14, 1.23, 1.32]):
    for sx in (-1, 1):
        bp.append(add_tube(f'marrow_rib_{sx}_{k}',
            [(sx * 0.04, -0.165, rz), (sx * 0.16, -0.145, rz + 0.01), (sx * 0.24, -0.04, rz + 0.02)],
            0.017, m_bone, segs=6))
# Duster wide lapels & weathered shoulder cape
for sx in (-1, 1):
    bp.append(add_box(f'marrow_lapel_{sx}', (sx * 0.17, -0.150, 1.34), (0.095, 0.045, 0.34), m_duster, rot=(0, sx * 0.14, -sx * 0.18), bevel=0.012))
# Sculpted arms: left hand gripping heavy iron chain/belt, right resting heavy rusted shovel over shoulder
add_sculpted_arm(bp, 'marrow_L',
    [(0.26, -0.01, 1.46), (0.35, -0.03, 1.27), (0.37, -0.06, 1.10), (0.25, -0.13, 0.96)],
    [0.072, 0.060, 0.052, 0.044], m_duster, m_boots)
add_sculpted_arm(bp, 'marrow_R',
    [(-0.26, -0.01, 1.46), (-0.37, -0.06, 1.34), (-0.42, -0.14, 1.32), (-0.34, -0.18, 1.48)],
    [0.072, 0.060, 0.052, 0.044], m_duster, m_boots)
# Heavy rusted cemetery shovel resting across right shoulder (clear of face!)
bp.append(add_tube('marrow_handle', [(-0.40, -0.44, 1.26), (-0.32, 0.44, 1.72)], 0.022, m_duster, segs=8))
bp.append(add_box('marrow_blade',  (-0.31, 0.56, 1.78), (0.24, 0.32, 0.026), m_rust, rot=(0.45, 0, -0.08), bevel=0.008))
bp.append(add_box('marrow_spade_edge', (-0.30, 0.70, 1.85), (0.22, 0.05, 0.020), m_chrome, rot=(0.45, 0, -0.08)))
# Head: angular weathered bone skull with dark sockets & burning amber eyes + battered wide-brim mortician hat
hp = build_sculpted_skull('marrow', hz, m_bone, m_eye_amber)
hp.append(add_cyl('marrow_hat_brim',  (0, -0.01, hz + 0.198), 0.255, 0.268, 0.020, m_black_lthr, verts=18, rot=(0.10, 0, -0.05)))
hp.append(add_cyl('marrow_hat_crown', (0, -0.005, hz + 0.270), 0.132, 0.115, 0.135, m_black_lthr, verts=16, rot=(0.10, 0, -0.05)))
hp.append(add_cyl('marrow_hat_band',  (0, -0.008, hz + 0.215), 0.138, 0.136, 0.032, m_rust, verts=16, rot=(0.10, 0, -0.05)))
make_driver_root('marrow', bp, hp, hz)

export_glb('/tmp/drivers-showroom-raw.glb')
print('WROTE /tmp/drivers-showroom-raw.glb')
