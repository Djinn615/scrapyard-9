# SCRAPYARD 9: car combat prototype (v4)

A Twisted Metal-style arena car combat game that runs in the browser (three.js / WebGL), on desktop or phone.
It's last car standing: you pick one of five drivers and face 6-8 AI cars roaming a big city map, and then the JUGGERNAUT boss.

## What's new in v4
- **Five playable drivers**, each with their own car, paint, trim, stats and a recharging special weapon (☠ slot, Q / Y / touch special button):

  | Driver | Car | Speed / Armor / Handling | Special |
  |---|---|---|---|
  | REAPER | roadster, blood red, scythe blades | 4 / 3 / 4 | **SCYTHE**: spinning blade ring, 48 damage and a fling within 10 m (14 s) |
  | WIDOW | low racer, deep purple | 5 / 2 / 5 | **BROOD**: 3 spider mines that crawl toward the nearest car (13 s) |
  | HUSH | sports sedan, ash grey | 4 / 3 / 4 | **GHOST**: 5 s cloak. The AI loses you and missiles lose lock (18 s) |
  | MOTHER MERCY | SUV, black with a gold halo | 2 / 5 / 2 | **LAST RITES**: 3 s invulnerable turbo charge; rams burn (16 s) |
  | MARROW | pickup truck, bone white, rib cage | 2 / 5 / 1 | **BONE MORTAR**: lobbed shell, 70 damage, 11 m blast (12 s) |

  The other four drivers are your rivals in every match, plus generic goons and the JUGGERNAUT boss.
  Drivers are plain data in `src/drivers.js`, so story mode and the tournament can be added later.
- **Driver select screen** (after the title). Use the chips or arrows to choose, then DRIVE. It works with touch, ← / → / A / D + Space / Enter,
  and the gamepad D-pad or stick + A (B goes back). The game remembers your pick. URL: `?driver=widow`.
- **Intro flyover:** a camera tour of the city with zone banners. Tap or press any key or button to skip it (`?nointro` turns it off).
- You now start on a street at the edge of downtown, not in the plaza.
- **Smarter AI:** side whiskers for steering, a progress watchdog that backs out and blacklists goals it can't reach, and more use of rooftops and the freeway.
  Rival specials recharge more slowly on easier difficulties.
- **Brighter parking garage** with ceiling lamps and painted lines. The scrapyard streets have crushed-car stacks, tyre piles, scrap heaps, oil and fire barrels.
- **Fewer draw calls for phones:** shadows come from merged proxy casters only near the player, pickups are instanced, distant cars drop detail and shadows,
  and car parts are merged.
- **Cache-busting:** every script, style and model URL ends in `?v=4`, so phones fetch the new build. Bump it in every file for the next version.

## What's new in v3
- **Big map (560 m × 560 m, about 7x the drivable area of v2)** with six zones joined by boulevards and alleys:
  - **Downtown:** a 4×4 grid of city blocks with towers, alleys and parks, plus a rooftop route. Ramp up at the
    plaza corner, jump roof to roof, and there's a SKYFALL super weapon on the last roof.
  - **Scrapyard:** a shipping-container maze, a container-top stunt line with a gap, junk mounds, a crane, and a
    warehouse you can drive up onto.
  - **Freeway:** two elevated decks crossing over the streets, with on-ramps, a broken-bridge gap jump and kickers.
    You can drive underneath.
  - **Parking garage:** two levels plus a roof, with an inside ramp up to the roof. A second SKYFALL waits on the roof.
  - **Tunnel:** a covered stretch of the main boulevard, with a ramp onto its roof.
  - **Plaza:** the central arena from v2.
- Destructible props: crates, exploding barrels, street lamps and cones.
- Full-map view: press **N**, press **D-pad up**, or tap the minimap. The minimap rotates and shows the zone name.
- **Difficulty** on the title screen: Easy / Normal / Hard / Twisted. Normal is clearly harder than v2.
  - Enemies roam and hunt. Only a few hunt you at a time (more on harder levels), and they flank instead of all ramming at once.
  - They lead their shots, dodge missiles, retreat to grab health, and pick up weapons, including SKYFALL.
  - After a few kills (or when only one enemy is left), the **JUGGERNAUT** boss shows up. You win by wrecking it.
- **SKYFALL** super missile: rare. It's a big, slow, hard-homing missile with a huge blast radius.
- Holding missile fires only one missile. Tap again for the next.

## Play
Serve this folder with any static web server and open `index.html`. It won't load from file://
because of ES modules.

    python3 -m http.server 8777

## Controls

### Keyboard / mouse
| Action | Keys |
|---|---|
| Drive / steer | W A S D or arrow keys |
| Twin machine gun | Space, J, or left mouse button |
| Homing missile (locks on to the target in the dashed ring) | E, K, or right mouse button |
| Special: driver special (☠) / drop mine / flamethrower (hold) / SKYFALL | Q or I |
| Full map | N |
| Difficulty (title screen) | ← / → or click |
| Swap special | Tab |
| Turbo | Shift |
| Handbrake (drift) | Ctrl or L |
| Flip back over / unstick | F, or R during play |
| Look back | C (hold) |
| Pause | P or Esc |
| Mute | M |
| Restart | R when paused or on the end screen (Enter also works on the end screen) |

### Touch (phone, landscape)
- **Left thumb:** a floating joystick. Touch anywhere on the left half of the screen. Push up for gas and down for brake/reverse; left and right steer.
- **Right thumb:** a big **FIRE** button (machine gun, hold), **MSL** (missile, with ammo badge), the special button (💣 mines / 🔥 flame, with count; the small ⇄ button swaps), **NOS** (turbo, with a fill gauge), **DRIFT** (handbrake), and **⟲** (flip back over; shows up when you're flipped or stuck).
- **Pause:** the ❚❚ button in the top-left corner.
- **Map:** tap the minimap to open the full map. Tap again to close it.
- Tapping to start also unlocks sound and asks for fullscreen. In portrait you'll see a "rotate your phone" prompt and the game pauses.

### Gamepad (standard mapping, e.g. Xbox / PlayStation)
RT gas, LT brake/reverse, left stick steer, A machine gun, X missile, Y special, B handbrake, LB turbo,
RB or D-pad down swaps the special, D-pad up opens the map, D-pad left/right changes difficulty on the title screen, Start pauses, Back/Select flips the car (or restarts from the pause/end screen).
A starts the game from the menus. Hits make the controller rumble where the browser supports it.

## Gameplay
- About 60 pickups spread across the zones respawn every 16 s: green = armor, orange = +4 missiles, yellow = +150 MG rounds, blue = turbo,
  red 💣 = +3 mines, orange 🔥 = full flamethrower fuel. Purple ★ = SKYFALL. There are only two, both hard to reach, and they respawn every 75 s.
- Mines arm after 0.8 s and blow cars into the air. The flamethrower sets targets on fire for a few seconds.
- Cars flip, roll and tumble off ramps, from explosions, mines and hard T-bones. A flipped car auto-rights after about
  2 s of resting, or press F / ⟲ / Back to right it straight away.
- Damage shows on the cars: paint darkens, panels dent where hits land, parts fly off, and the car smokes, then sparks, then burns.
- The AI picks up health and specials, drops mines on cars chasing it, steers around armed mines, and uses the flamethrower up close.

## Graphics quality
Three tiers: HIGH (default on desktop), MEDIUM (default on phones and tablets) and LOW. You can change the tier in the pause menu.
While "auto" is on, the game first lowers the render resolution and then the tier when the frame rate drops below about 45 fps.
URL options: `?diff=easy|normal|hard|twisted`, `?q=high|medium|low`, `?pr=1` caps the pixel ratio, `?noauto` turns off auto-adjust, `?autostart` skips the title screen,
`?touch` forces the touch UI.

## Tech
- The city's static geometry is merged per material in 200 m chunks, with distance culling, fog, and shadows only near the player.
- AI pathfinding uses a two-layer grid (street level, plus decks and roofs) with A*.
- three.js r170 (vendored in `vendor/three`, MIT), no build step, plain ES modules plus an import map.
- Custom arcade vehicle physics: ground driving with suspension feel, and a rigid-body air/tumble mode
  (quaternion orientation, angular velocity, oriented-box ground contact, roll-over and auto-righting).
- PBR materials, sky-based environment reflections, soft shadows, HDR bloom, ACES tone mapping, vignette, and chromatic aberration on turbo and impacts.
- GPU particle explosions, fire, smoke, sparks, flying car parts, shockwaves, scorch decals and flash lights.
- Synthesized WebAudio sound effects, so there are no audio files.

## Credits / licenses
- **REAPER's car:** "CarConcept" by Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH, from the Khronos glTF-Sample-Assets
  repository (https://github.com/KhronosGroup/glTF-Sample-Assets), licensed **CC BY 4.0** (https://creativecommons.org/licenses/by/4.0/).
  **Modified:** I removed the interior, engine and logo/plate meshes, simplified the geometry, resized and recompressed the
  textures, and added weapons in code. File: `assets/models/roadster.glb`.
- **Driver cars and flying debris parts:** Kenney "Car Kit" (https://kenney.nl), **CC0 1.0**: `race-future`, `sedan-sports`, `suv` and `truck`
  (repainted and given trim in code) plus the debris parts. See `assets/models/kenney/License.txt`.
- **Enemy vehicles** `car_police_hd.glb` and `car_van_hd.glb`: from the OpenGame repo (nexu-io/opengame, Apache-2.0),
  template `shanghai-vice`. Their metadata labels them as AI-generated (Tripo).
- The arena, effects, UI and sounds were made procedurally in code for this project.
- Fonts: Russo One and Rajdhani (SIL Open Font License, see `assets/fonts`).
- three.js: MIT (see `vendor/three/LICENSE`).
