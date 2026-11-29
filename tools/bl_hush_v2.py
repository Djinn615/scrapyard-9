# SCRAPYARD 9 v7.4 — HUSH custom Blender hero car (hush-v2.glb)
# Sleek stealth-armored ash-grey fastback coupe with sculpted porcelain choir-mask grille,
# stitched vertical bars, glowing cyan slit optics, louvered rear armor, and CarConcept wheels.
import sys, os, math
sys.path.insert(0, os.path.dirname(__file__))
import bpy
from bl_common import (
    clear_scene, gen_weathered_textures, make_mat, import_wheels,
    add_loft, add_box, add_cyl, add_sphere, add_tube, join_parts, export_glb,
)

clear_scene()

# Procedural weathered dark stealth ash-grey paint + dark stealth carbon (so the white porcelain mask pops!)
dp, rp = gen_weathered_textures('hush', base_rgb=(82, 90, 102), rust_rgb=(44, 46, 54), grime=0.28, scratches=0.60, seed=101)
m_paint = make_mat('Paint', (0.32, 0.36, 0.41, 1), metallic=0.52, roughness=0.34, clearcoat=0.82, diff_path=dp, rough_path=rp)
m_carbon = make_mat('Carbon', (0.07, 0.08, 0.10, 1), metallic=0.38, roughness=0.40, clearcoat=0.25)
m_steel = make_mat('ArmorSteel', (0.22, 0.24, 0.28, 1), metallic=0.84, roughness=0.35)
m_porc = make_mat('Porcelain', (0.90, 0.92, 0.94, 1), metallic=0.04, roughness=0.14, clearcoat=0.95)
m_stitch = make_mat('StitchIron', (0.03, 0.03, 0.04, 1), metallic=0.75, roughness=0.45)
m_glass = make_mat('GlassGame', (0.04, 0.08, 0.13, 1), metallic=0.25, roughness=0.04, clearcoat=1.0)
m_interior = make_mat('Interior', (0.06, 0.07, 0.09, 1), metallic=0.1, roughness=0.85)
m_head = make_mat('Head', (0.3, 0.92, 1.0, 1), metallic=0.0, roughness=0.1, emission=(0.28, 0.90, 1.0, 1), emission_strength=3.6)
m_tail = make_mat('Tail', (0.95, 0.08, 0.10, 1), metallic=0.0, roughness=0.1, emission=(1.0, 0.06, 0.08, 1), emission_strength=2.2)
m_cyan_accent = make_mat('CyanGlow', (0.35, 0.9, 1.0, 1), metallic=0.0, roughness=0.1, emission=(0.3, 0.85, 1.0, 1), emission_strength=2.8)

# 1. Import CarConcept wheels (sleek low sports stance: front y=-1.52, back y=+1.42, track ±0.92)
import_wheels({
    'wheel-front-left':  ( 0.90, -1.52, None),
    'wheel-front-right': (-0.90, -1.52, None),
    'wheel-back-left':   ( 0.93,  1.42, None),
    'wheel-back-right':  (-0.93,  1.42, None),
}, scale_x=0.96, scale_r=0.96)

parts = []

# 2. Sculpted stealth fastback lower body hull (beltline only so glass greenhouse sits cleanly proud!)
def sec(y, wb, wm, wt, zb, zm, zt, ztop):
    return [
        ( wb, y, zb), ( wm, y, zm), ( wm * 0.96, y, zt), ( wt, y, ztop),
        (-wt, y, ztop), (-wm * 0.96, y, zt), (-wm, y, zm), (-wb, y, zb),
    ]

hull_sections = [
    sec(-2.42, 0.68, 0.84, 0.58, 0.22, 0.42, 0.56, 0.60),  # sharp nose tip
    sec(-2.05, 0.86, 1.04, 0.80, 0.20, 0.48, 0.74, 0.80),  # front hood
    sec(-1.52, 0.88, 1.09, 0.86, 0.22, 0.54, 0.86, 0.92),  # front arch crest
    sec(-0.92, 0.90, 1.04, 0.84, 0.20, 0.50, 0.86, 0.93),  # cowl base of windshield
    sec(-0.22, 0.92, 1.04, 0.86, 0.20, 0.52, 0.88, 0.94),  # door beltline
    sec( 0.65, 0.94, 1.08, 0.88, 0.20, 0.54, 0.92, 0.98),  # rear quarter beltline
    sec( 1.38, 0.92, 1.12, 0.84, 0.22, 0.58, 0.96, 1.04),  # muscular rear haunches
    sec( 1.98, 0.88, 1.04, 0.82, 0.24, 0.56, 0.92, 0.96),  # rear deck
    sec( 2.34, 0.74, 0.90, 0.72, 0.28, 0.52, 0.84, 0.86),  # Kammback tail
]
parts.append(add_loft('HushHull', hull_sections, m_paint, smooth_angle=34))

# 3. Sleek dark tinted glass greenhouse + armored roof cap sitting cleanly above beltline
glass_secs = [
    sec(-0.94, 0.80, 0.82, 0.72, 0.88, 0.91, 0.93, 0.94),
    sec(-0.24, 0.82, 0.84, 0.64, 0.90, 1.08, 1.24, 1.31),
    sec( 0.54, 0.82, 0.84, 0.62, 0.92, 1.10, 1.24, 1.30),
    sec( 1.38, 0.78, 0.80, 0.64, 0.94, 0.99, 1.02, 1.04),
]
parts.append(add_loft('HushGlass', glass_secs, m_glass, smooth_angle=30))
# Armored stealth roof panel + A/C pillars framing the glass
parts.append(add_box('RoofCap', (0, 0.16, 1.32), (1.22, 0.92, 0.06), m_paint, bevel=0.02))
parts.append(add_box('HushInterior', (0, 0.12, 0.82), (1.22, 1.45, 0.44), m_interior, bevel=0.05))
for sx in (-1, 1):
    parts.append(add_box(f'APillar_{sx}', (sx * 0.74, -0.58, 1.12), (0.08, 0.78, 0.07), m_carbon, rot=(0.48, 0, sx * 0.14), bevel=0.015))
    parts.append(add_box(f'CPillar_{sx}', (sx * 0.74, 0.96, 1.14), (0.12, 0.92, 0.08), m_paint, rot=(-0.32, 0, -sx * 0.08), bevel=0.02))

# 4. Wide carbon stealth splitter, side skirts, fender flares, and rear diffuser
parts.append(add_box('FrontSplitter', (0, -2.38, 0.19), (1.96, 0.42, 0.07), m_carbon, bevel=0.02))
for sx in (-1, 1):
    parts.append(add_box(f'SideSkirt_{sx}', (sx * 0.98, -0.05, 0.21), (0.14, 2.25, 0.12), m_carbon, bevel=0.02))
    for wy, nm in [(-1.52, 'F'), (1.42, 'R')]:
        pts = [(sx * (1.03 if nm == 'F' else 1.07), wy + math.cos(a) * 0.48, 0.40 + math.sin(a) * 0.45) for a in [math.radians(d) for d in range(15, 170, 22)]]
        parts.append(add_tube(f'Arch_{nm}_{sx}', pts, 0.055, m_carbon, segs=8))
parts.append(add_box('RearDiffuser', (0, 2.28, 0.25), (1.72, 0.32, 0.18), m_carbon, bevel=0.02))
for sx in (-0.56, -0.22, 0.22, 0.56):
    parts.append(add_box(f'DiffFin_{sx}', (sx, 2.34, 0.24), (0.05, 0.26, 0.18), m_steel, bevel=0.01))

# 5. Signature HUSH Porcelain Choir Mask sculpted into the nose grille + deep stitched mouth + cyan eyes
parts.append(add_box('MaskPlate', (0, -2.42, 0.47), (1.36, 0.13, 0.38), m_porc, rot=(0.14, 0, 0), bevel=0.045, segs=3))
parts.append(add_box('MaskBrow', (0, -2.45, 0.60), (1.42, 0.11, 0.09), m_porc, rot=(0.18, 0, 0), bevel=0.025))
parts.append(add_box('MouthSlit', (0, -2.48, 0.37), (0.92, 0.06, 0.10), m_stitch, bevel=0.01))
for i in range(-3, 4):
    parts.append(add_box(f'Stitch_{i}', (i * 0.13, -2.50, 0.37), (0.038, 0.05, 0.20), m_stitch, bevel=0.008))
for sx in (-1, 1):
    parts.append(add_box(f'EyeBezel_{sx}', (sx * 0.56, -2.42, 0.57), (0.46, 0.09, 0.12), m_carbon, rot=(0.08, sx * -0.18, sx * -0.22), bevel=0.015))
    parts.append(add_box(f'HeadEye_{sx}', (sx * 0.56, -2.45, 0.57), (0.38, 0.08, 0.068), m_head, rot=(0.08, sx * -0.18, sx * -0.22), bevel=0.015))

# 6. Stealth hood vents, louvered rear window armor, and low blade wing
for sx in (-0.36, 0.36):
    for j in range(3):
        parts.append(add_box(f'HoodVent_{sx}_{j}', (sx, -1.65 + j * 0.22, 0.88 + j * 0.025), (0.34, 0.12, 0.04), m_carbon, rot=(-0.22, 0, 0), bevel=0.008))
for j in range(5):
    parts.append(add_box(f'RearLouver_{j}', (0, 0.72 + j * 0.22, 1.24 - j * 0.055), (1.28 - j * 0.02, 0.14, 0.04), m_carbon, rot=(0.24, 0, 0), bevel=0.01))
# Sleek stealth rear blade spoiler + glowing cyan micro-edge
parts.append(add_box('WingBlade', (0, 2.26, 1.07), (1.88, 0.28, 0.055), m_carbon, rot=(-0.12, 0, 0), bevel=0.015))
for sx in (-0.72, 0.72):
    parts.append(add_box(f'WingStrut_{sx}', (sx, 2.22, 0.96), (0.07, 0.24, 0.22), m_steel, bevel=0.01))
    parts.append(add_box(f'WingEnd_{sx}', (sx * 1.32, 2.26, 1.06), (0.04, 0.34, 0.18), m_paint, bevel=0.01))

# 7. Tail light blade bar + twin rectangular stealth exhaust tips + subtle cyan accent strips
for sx in (-0.56, 0.56):
    parts.append(add_box(f'TailLight_{sx}', (sx, 2.34, 0.74), (0.58, 0.08, 0.075), m_tail, bevel=0.015))
parts.append(add_box('TailCenterAccent', (0, 2.345, 0.74), (0.48, 0.05, 0.03), m_cyan_accent, bevel=0.008))
for sx in (-0.42, 0.42):
    parts.append(add_box(f'Exhaust_{sx}', (sx, 2.34, 0.31), (0.20, 0.22, 0.10), m_steel, bevel=0.015))
    parts.append(add_box(f'ExhaustIn_{sx}', (sx, 2.41, 0.31), (0.14, 0.08, 0.06), m_stitch))

join_parts(parts, 'HushBody')
export_glb('/tmp/hush-v2-raw.glb')
