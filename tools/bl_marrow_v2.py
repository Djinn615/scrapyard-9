# SCRAPYARD 9 v7.4 — MARROW custom Blender hero car (marrow-v2.glb)
# Lifted apocalyptic bone-white & rusted war-pickup with curved steel rib-cage bed exoskeleton,
# roof spine roll-bar, spiked skull-ram bumper, armored glass slats, and wide off-road wheels.
import sys, os, math
sys.path.insert(0, os.path.dirname(__file__))
import bpy
from bl_common import (
    clear_scene, gen_weathered_textures, make_mat, import_wheels,
    add_loft, add_box, add_cyl, add_sphere, add_tube, join_parts, export_glb,
)

clear_scene()

# Procedural weathered bone-parchment paint + oxidized iron rust
dp, rp = gen_weathered_textures('marrow', base_rgb=(210, 198, 170), rust_rgb=(112, 52, 26), grime=0.52, scratches=0.50, seed=202)
m_paint = make_mat('Paint', (0.82, 0.77, 0.66, 1), metallic=0.18, roughness=0.48, clearcoat=0.35, diff_path=dp, rough_path=rp)
m_bone = make_mat('BoneSteel', (0.86, 0.82, 0.72, 1), metallic=0.12, roughness=0.58, clearcoat=0.15)
m_rust = make_mat('RustIron', (0.28, 0.16, 0.10, 1), metallic=0.72, roughness=0.68)
m_steel = make_mat('DarkSteel', (0.14, 0.14, 0.16, 1), metallic=0.82, roughness=0.45)
m_chrome = make_mat('ChromePipe', (0.72, 0.70, 0.66, 1), metallic=0.92, roughness=0.25)
m_glass = make_mat('GlassGame', (0.06, 0.08, 0.10, 1), metallic=0.25, roughness=0.06, clearcoat=1.0)
m_interior = make_mat('Interior', (0.08, 0.07, 0.07, 1), metallic=0.05, roughness=0.9)
m_head = make_mat('Head', (1.0, 0.88, 0.62, 1), metallic=0.0, roughness=0.1, emission=(1.0, 0.86, 0.56, 1), emission_strength=4.2)
m_tail = make_mat('Tail', (0.95, 0.08, 0.05, 1), metallic=0.0, roughness=0.1, emission=(1.0, 0.06, 0.04, 1), emission_strength=2.2)

# 1. Import lifted, beefy off-road wheels (front y=-1.68, back y=+1.58, wider track ±1.04)
import_wheels({
    'wheel-front-left':  ( 1.04, -1.68, None),
    'wheel-front-right': (-1.04, -1.68, None),
    'wheel-back-left':   ( 1.04,  1.58, None),
    'wheel-back-right':  (-1.04,  1.58, None),
}, scale_x=1.22, scale_r=1.18)

parts = []

# 2. Heavy lifted chassis frame rails + underbody skid plate
parts.append(add_box('Chassis', (0, -0.05, 0.44), (1.36, 4.65, 0.24), m_steel, bevel=0.02))
parts.append(add_box('SkidPlate', (0, -2.28, 0.42), (1.42, 0.65, 0.10), m_rust, rot=(0.45, 0, 0), bevel=0.02))

# 3. Sculpted boxy-beveled war-pickup front clip & fenders
def sec(y, wb, wm, wt, zb, zm, zt, ztop):
    return [
        ( wb, y, zb), ( wm, y, zm), ( wm * 0.98, y, zt), ( wt, y, ztop),
        (-wt, y, ztop), (-wm * 0.98, y, zt), (-wm, y, zm), (-wb, y, zb),
    ]

front_secs = [
    sec(-2.55, 0.94, 1.06, 0.92, 0.48, 0.78, 1.08, 1.15),  # aggressive bluff nose
    sec(-2.15, 0.98, 1.14, 0.98, 0.44, 0.80, 1.16, 1.24),  # front fenders
    sec(-1.10, 1.00, 1.15, 1.02, 0.44, 0.82, 1.20, 1.28),  # cowl
    sec( 0.48, 1.00, 1.12, 1.00, 0.44, 0.82, 1.22, 1.28),  # lower cab doors
]
parts.append(add_loft('MarrowCab', front_secs, m_paint, smooth_angle=35))

# Upper cab greenhouse + dark tinted glass + roof cap + bolted visor slats
cab_glass = [
    sec(-1.05, 0.94, 0.96, 0.90, 1.24, 1.26, 1.28, 1.29),
    sec(-0.62, 0.94, 0.96, 0.86, 1.26, 1.56, 1.78, 1.85),
    sec( 0.46, 0.94, 0.96, 0.86, 1.26, 1.56, 1.78, 1.85),
]
parts.append(add_loft('CabGlass', cab_glass, m_glass, smooth_angle=30))
parts.append(add_box('CabRoof', (0, -0.08, 1.88), (1.84, 1.18, 0.10), m_paint, bevel=0.03))
parts.append(add_box('CabRearWall', (0, 0.46, 1.56), (1.92, 0.14, 0.66), m_paint, bevel=0.02))
for sx in (-1, 1):
    parts.append(add_box(f'CabAPillar_{sx}', (sx * 0.92, -0.84, 1.56), (0.09, 0.62, 0.09), m_paint, rot=(0.86, 0, 0), bevel=0.015))
parts.append(add_box('CabInterior', (0, -0.08, 1.46), (1.56, 0.95, 0.50), m_interior, bevel=0.04))

# Hood blower / intake scoop
parts.append(add_box('HoodScoop', (0, -1.78, 1.32), (0.68, 0.96, 0.18), m_rust, rot=(-0.05, 0, 0), bevel=0.03))
parts.append(add_box('ScoopIntake', (0, -2.25, 1.32), (0.58, 0.08, 0.11), m_steel, bevel=0.01))
for i in range(3):
    parts.append(add_box(f'VisorSlat_{i}', (0, -0.96 + i * 0.12, 1.40 + i * 0.16), (1.80, 0.06, 0.045), m_rust, rot=(0.86, 0, 0), bevel=0.008))

# 4. Open reinforced pickup truck bed (side walls, floor, tailgate, flared arches)
parts.append(add_box('BedFloor', (0, 1.54, 0.62), (1.88, 2.18, 0.14), m_rust, bevel=0.02))
for sx in (-1, 1):
    parts.append(add_box(f'BedWall_{sx}', (sx * 1.00, 1.54, 0.92), (0.24, 2.24, 0.66), m_paint, bevel=0.03))
    parts.append(add_box(f'BedRail_{sx}', (sx * 1.00, 1.54, 1.27), (0.28, 2.26, 0.06), m_rust, bevel=0.015))
    for wy, nm in [(-1.68, 'F'), (1.58, 'R')]:
        pts = [(sx * 1.14, wy + math.cos(a) * 0.58, 0.54 + math.sin(a) * 0.56) for a in [math.radians(d) for d in range(10, 175, 22)]]
        parts.append(add_tube(f'Flare_{nm}_{sx}', pts, 0.075, m_steel, segs=8))
parts.append(add_box('Tailgate', (0, 2.60, 0.90), (2.06, 0.18, 0.62), m_paint, bevel=0.03))
parts.append(add_box('RearBumper', (0, 2.74, 0.54), (2.22, 0.24, 0.24), m_rust, bevel=0.03))

# 5. Signature MARROW Rib-Cage Exoskeleton arching bold & tall over bed + Vertebrae Spine Roll-Bar on roof
for i in range(5):
    ry = 0.66 + i * 0.44
    arch_h = 2.04 - i * 0.08
    for sx in (-1, 1):
        pts = [
            (sx * 1.04, ry, 1.24),
            (sx * 1.20, ry, 1.56),
            (sx * 0.98, ry, arch_h - 0.10),
            (sx * 0.52, ry, arch_h + 0.04),
            (sx * 0.12, ry, arch_h),
        ]
        parts.append(add_tube(f'Rib_{i}_{sx}', pts, 0.066 - i * 0.003, m_bone, segs=8))
spine_pts = [(0, -0.58, 1.96), (0, 0.10, 2.02), (0, 0.66, 2.06), (0, 1.55, 1.88), (0, 2.45, 1.66)]
parts.append(add_tube('SpineBeam', spine_pts, 0.082, m_bone, segs=8))
for i in range(9):
    sy = -0.40 + i * 0.34
    sz = 2.06 - max(0, sy - 0.4) * 0.19
    parts.append(add_cyl(f'Vertebra_{i}', (0, sy, sz + 0.09), 0.08, 0.015, 0.25, m_bone, verts=6, rot=(0.25, 0, 0)))

# 6. Brutal Spiked Skull-Ram Front Bumper + armored grille
parts.append(add_box('RamBumper', (0, -2.72, 0.66), (2.34, 0.26, 0.34), m_rust, bevel=0.03))
parts.append(add_box('GrilleFrame', (0, -2.56, 0.94), (1.46, 0.12, 0.38), m_steel, bevel=0.02))
# Menacing angular steel skull emblem (brow, cheeks, hollow sockets, nasal cavity, fang teeth)
parts.append(add_sphere('SkullCranium', (0, -2.64, 1.03), 0.22, m_bone, scale=(1.08, 0.62, 0.85)))
parts.append(add_box('SkullBrow', (0, -2.74, 1.05), (0.44, 0.10, 0.07), m_bone, rot=(0.15, 0, 0), bevel=0.02))
parts.append(add_box('SkullJaw', (0, -2.68, 0.78), (0.30, 0.18, 0.20), m_bone, bevel=0.03))
for sx in (-0.11, 0.11):
    parts.append(add_box(f'SkullEye_{sx}', (sx, -2.78, 0.96), (0.11, 0.07, 0.09), m_steel, rot=(0, sx * -0.2, sx * -0.15), bevel=0.01))
    parts.append(add_box(f'SkullCheek_{sx}', (sx * 1.45, -2.71, 0.88), (0.12, 0.10, 0.12), m_bone, bevel=0.02))
parts.append(add_cyl('SkullNose', (0, -2.79, 0.87), 0.045, 0.01, 0.08, m_steel, verts=3))
for i in range(-2, 3):
    parts.append(add_box(f'SkullTooth_{i}', (i * 0.055, -2.78, 0.76), (0.028, 0.04, 0.10), m_steel))
for i in range(6):
    sx = -0.96 + i * 0.384
    parts.append(add_cyl(f'RamSpike_{i}', (sx, -2.96, 0.66), 0.075, 0.008, 0.36, m_chrome, verts=8, rot=(math.pi / 2, 0, 0)))

# 7. Twin vertical rusted exhaust stacks behind cab + glowing headlights & tail clusters
for sx in (-0.98, 0.98):
    parts.append(add_cyl(f'Stack_{sx}', (sx, 0.56, 1.56), 0.075, 0.075, 1.15, m_chrome, verts=10))
    parts.append(add_cyl(f'StackTip_{sx}', (sx, 0.60, 2.16), 0.082, 0.065, 0.16, m_rust, verts=10, rot=(-0.45, 0, 0)))
    # Headlights (recessed dual-lamp pods) & taillights
    parts.append(add_box(f'Head_{sx}', (sx * 0.84, -2.56, 0.94), (0.30, 0.10, 0.18), m_head, bevel=0.02))
    parts.append(add_box(f'Tail_{sx}', (sx * 0.90, 2.68, 0.96), (0.20, 0.08, 0.32), m_tail, bevel=0.02))

join_parts(parts, 'MarrowBody')
export_glb('/tmp/marrow-v2-raw.glb')
