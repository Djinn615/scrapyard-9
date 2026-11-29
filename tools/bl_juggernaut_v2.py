# SCRAPYARD 9 v7.4 — JUGGERNAUT custom Blender boss war-rig (juggernaut-v2.glb)
# Monstrous armored heavy crusher truck (~8.4 m long): riveted steel cab, massive curved hydraulic
# serrated dozer blade with spikes, caged windshield with crimson eyes, rear crusher hopper,
# twin glowing soot-black exhaust stacks, and oversized armored war-rig wheels.
import sys, os, math
sys.path.insert(0, os.path.dirname(__file__))
import bpy
from bl_common import (
    clear_scene, gen_weathered_textures, make_mat, import_wheels,
    add_loft, add_box, add_cyl, add_sphere, add_tube, join_parts, export_glb,
)

clear_scene()

# Heavy soot-charred gunmetal & scorched hazard armor PBR textures
dp, rp = gen_weathered_textures('jugg', base_rgb=(64, 60, 62), rust_rgb=(118, 44, 22), grime=0.62, scratches=0.65, seed=303)
m_paint = make_mat('Paint', (0.24, 0.22, 0.23, 1), metallic=0.68, roughness=0.46, clearcoat=0.18, diff_path=dp, rough_path=rp)
m_blade = make_mat('BladeSteel', (0.44, 0.42, 0.40, 1), metallic=0.86, roughness=0.36)
m_rust = make_mat('RustArmor', (0.30, 0.14, 0.09, 1), metallic=0.72, roughness=0.65)
m_dark = make_mat('DarkChassis', (0.10, 0.10, 0.11, 1), metallic=0.75, roughness=0.52)
m_hazard = make_mat('HazardYellow', (0.85, 0.56, 0.06, 1), metallic=0.25, roughness=0.55)
m_chrome = make_mat('ChromeSpike', (0.78, 0.78, 0.80, 1), metallic=0.95, roughness=0.18)
m_glass = make_mat('GlassGame', (0.04, 0.04, 0.05, 1), metallic=0.2, roughness=0.08, clearcoat=1.0)
m_head = make_mat('Head', (1.0, 0.10, 0.06, 1), metallic=0.0, roughness=0.1, emission=(1.0, 0.08, 0.05, 1), emission_strength=5.5)
m_glow_stack = make_mat('StackGlow', (1.0, 0.42, 0.08, 1), metallic=0.0, roughness=0.1, emission=(1.0, 0.38, 0.06, 1), emission_strength=4.5)
m_tail = make_mat('Tail', (1.0, 0.08, 0.04, 1), metallic=0.0, roughness=0.1, emission=(1.0, 0.06, 0.03, 1), emission_strength=2.6)

# 1. Import oversized war-rig wheels (front y=-2.15, back y=+2.05, wide track ±1.44)
import_wheels({
    'wheel-front-left':  ( 1.44, -2.15, None),
    'wheel-front-right': (-1.44, -2.15, None),
    'wheel-back-left':   ( 1.44,  2.05, None),
    'wheel-back-right':  (-1.44,  2.05, None),
}, scale_x=1.65, scale_r=1.62)

parts = []

# 2. Massive steel chassis frame + armored wheel-well shrouds
parts.append(add_box('Frame', (0, 0.10, 0.72), (2.20, 7.20, 0.44), m_dark, bevel=0.04))
for sx in (-1, 1):
    for wy, nm in [(-2.15, 'F'), (2.05, 'R')]:
        parts.append(add_box(f'WheelArmor_{nm}_{sx}', (sx * 1.46, wy, 1.48), (0.68, 1.62, 0.24), m_rust, bevel=0.03))
    # Armored fuel tanks / side skirt shields between axles
    parts.append(add_box(f'SideTank_{sx}', (sx * 1.38, -0.05, 0.92), (0.58, 2.35, 0.74), m_paint, bevel=0.05))
    parts.append(add_box(f'SideHazard_{sx}', (sx * 1.68, -0.05, 0.88), (0.06, 2.10, 0.16), m_hazard, bevel=0.01))

# 3. Brutal sloped armored war-cab (front hood y=-3.25..-2.0, tall armored cab y=-2.0..-0.2)
parts.append(add_box('EngineHood', (0, -2.62, 1.54), (2.56, 1.45, 1.06), m_paint, bevel=0.08))
parts.append(add_box('HoodArmorPlate', (0, -2.65, 2.10), (2.15, 1.25, 0.12), m_rust, rot=(0.08, 0, 0), bevel=0.025))
parts.append(add_box('MainCab', (0, -1.08, 2.12), (2.82, 1.95, 2.08), m_paint, bevel=0.09))
parts.append(add_box('CabRoofBrow', (0, -2.08, 3.04), (2.94, 0.48, 0.22), m_rust, rot=(0.24, 0, 0), bevel=0.03))

# Caged windshield + sinister glowing crimson JUGGERNAUT eyes
parts.append(add_box('CabGlass', (0, -2.05, 2.54), (2.42, 0.12, 0.68), m_glass, rot=(0.12, 0, 0), bevel=0.02))
for i in range(-4, 5):
    parts.append(add_box(f'CageBarV_{i}', (i * 0.28, -2.14, 2.54), (0.045, 0.05, 0.72), m_dark, rot=(0.12, 0, 0)))
for j in (-0.18, 0.18):
    parts.append(add_box(f'CageBarH_{j}', (0, -2.14, 2.54 + j), (2.50, 0.05, 0.045), m_dark, rot=(0.12, 0, 0)))
# Twin glowing red headlights + cab brow red eyes
for sx in (-1, 1):
    parts.append(add_box(f'HeadEye_{sx}', (sx * 0.78, -3.35, 1.56), (0.58, 0.10, 0.16), m_head, rot=(0, 0, sx * -0.14), bevel=0.02))
    parts.append(add_box(f'CabEye_{sx}', (sx * 0.68, -2.10, 2.52), (0.48, 0.08, 0.14), m_head, rot=(0.12, 0, sx * -0.12), bevel=0.02))

# 4. Giant Armored Rear Crusher Hopper (y=+0.05..+3.95) with welded steel ribs & spiked tail
parts.append(add_box('CrusherBody', (0, 1.88, 2.18), (2.92, 3.72, 2.14), m_paint, bevel=0.10))
parts.append(add_box('CrusherRearSlope', (0, 3.82, 1.98), (2.82, 0.85, 1.72), m_rust, rot=(-0.28, 0, 0), bevel=0.08))
# External structural armor ribs wrapping the hopper
for ry in (0.35, 1.15, 1.95, 2.75, 3.45):
    parts.append(add_box(f'HopperRibTop_{ry}', (0, ry, 3.28), (3.04, 0.16, 0.14), m_rust, bevel=0.02))
    for sx in (-1, 1):
        parts.append(add_box(f'HopperRibSide_{ry}_{sx}', (sx * 1.50, ry, 2.20), (0.14, 0.16, 2.16), m_rust, bevel=0.02))
# Side welded armor spikes
for sx in (-1, 1):
    for ry in (0.75, 1.55, 2.35, 3.15):
        parts.append(add_cyl(f'SideSpike_{ry}_{sx}', (sx * 1.68, ry, 1.55), 0.10, 0.01, 0.36, m_chrome, verts=6, rot=(0, sx * math.pi / 2, 0)))

# 5. Massive Curved Hydraulic Serrated Dozer Blade at front (y=-4.15)
blade_secs = [
    [(-1.72, -4.22, 0.22), (-1.72, -4.02, 0.22), (-1.72, -3.72, 0.92), (-1.72, -3.96, 1.56), (-1.72, -4.16, 1.56), (-1.72, -3.96, 0.92)],
    [( 0.00, -4.46, 0.20), ( 0.00, -4.24, 0.20), ( 0.00, -3.94, 0.92), ( 0.00, -4.18, 1.62), ( 0.00, -4.38, 1.62), ( 0.00, -4.18, 0.92)],
    [( 1.72, -4.22, 0.22), ( 1.72, -4.02, 0.22), ( 1.72, -3.72, 0.92), ( 1.72, -3.96, 1.56), ( 1.72, -4.16, 1.56), ( 1.72, -3.96, 0.92)],
]
parts.append(add_loft('DozerBlade', blade_secs, m_blade, smooth_angle=32))
# Hydraulic push arms connecting blade to chassis
for sx in (-1.05, 1.05):
    parts.append(add_box(f'PushArm_{sx}', (sx, -3.55, 0.72), (0.24, 1.35, 0.26), m_dark, bevel=0.02))
    parts.append(add_cyl(f'HydPiston_{sx}', (sx, -3.55, 1.26), 0.09, 0.09, 1.25, m_chrome, verts=10, rot=(1.35, 0, 0)))
# 9 vicious chrome ram teeth along lower edge of the dozer blade
for i in range(9):
    sx = -1.48 + i * 0.37
    vy = -4.42 + abs(sx) * 0.14
    parts.append(add_cyl(f'BladeTooth_{i}', (sx, vy - 0.18, 0.34), 0.11, 0.012, 0.42, m_chrome, verts=6, rot=(math.pi / 2, 0, 0)))
# Hazard stripe bar on top of blade
parts.append(add_box('BladeHazard', (0, -4.14, 1.58), (3.10, 0.14, 0.14), m_hazard, bevel=0.02))

# 6. Twin tall glowing vertical exhaust stacks behind cab + glowing tail lights
for sx in (-1.22, 1.22):
    parts.append(add_cyl(f'ExhaustStack_{sx}', (sx, -0.02, 2.65), 0.16, 0.16, 2.30, m_chrome, verts=12))
    parts.append(add_cyl(f'ExhaustGuard_{sx}', (sx, -0.02, 2.30), 0.21, 0.21, 1.20, m_rust, verts=12))
    parts.append(add_cyl(f'ExhaustGlow_{sx}', (sx, -0.02, 3.82), 0.14, 0.12, 0.16, m_glow_stack, verts=12))
    parts.append(add_box(f'Tail_{sx}', (sx * 0.86, 4.18, 1.28), (0.48, 0.10, 0.22), m_tail, bevel=0.02))

join_parts(parts, 'JuggernautBody')
export_glb('/tmp/juggernaut-v2-raw.glb')
