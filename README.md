# SCRAPYARD 9: car combat prototype (v6)

A Twisted Metal-style arena car combat game that runs in the browser (three.js / WebGL), on desktop or phone.
It's last car standing: you pick one of five drivers and face 6-8 AI cars roaming a big city map, and then the JUGGERNAUT boss.

## What's new in v6 (fun pass)
- **Waves + score.** 3 goon/rival waves then the JUGGERNAUT, a breather and restock between waves, score with a x5 kill combo
  (airborne/boost bonuses), a saved best score, hitstop + hit markers + score pops, drift and kills refill turbo, 1.2 s game over, 1.5 s restart.
- **Car classes** (`src/classes.js`, every number in one table): TANK = MOTHER MERCY, MARROW (+ vans/delivery trucks; the
  JUGGERNAUT is a SUPER-TANK), BRUISER = REAPER (+ ambulance, bulldozer), ASSASSIN = WIDOW, HUSH (+ police, taxi). Tanks have
  more HP and win rams, bruisers do bonus damage up close, assassins are fastest and do bonus damage from behind. Driver select
  shows the class and HP / ARMOR / SPEED / HANDLING / RAM bars. One ram can take at most 34% of a car's HP.
- **Cars.** Every car is brought up to REAPER's finish: Blender bevel/smooth pass on the Kenney bodies (`tools/bl_cars_v6.py`),
  clearcoat paint, body-fitted head/tail lights, capsule guns, low roof pods, and trims shaped to the body.
- **Map.** Finished rooftops (facades, parapets you can use as cover, AC units, a water tower, a billboard), the scrapyard
  warehouse (corrugated walls, dock doors, skylights, roof cover), landmarks per zone (CRUSHER with a pit jump, FREEWAY 9
  billboard and toll-plaza cover, a P pylon, blinking corner masts), plus 22 barrier cover clusters and 9 kicker ramps on open ground.
- **Sound.** CC0 sample-based SFX (`assets/audio`, about 520 KB) with an RPM engine model, tyre squeal, layered explosions,
  heartbeat at low HP, zone ambience, stereo pan and distance muffling, and ducking. Music by Josh (`assets/music`): title,
  select, two battle tracks, boss, win and lose stings, loaded one track at a time. Pause menu: Music / SFX volume and mute (M key too).

## What's new in v6 (capture modes)

- Hidden `?autopilot=1` and `?reel=<name>` modes plus a deterministic recorder for vertical trailer and social clips (see "Capture modes" below).
- 9:16 windows get a higher, further-back chase camera so the whole fight fits.
- Cache-busting bumped to `?v=16`.

## What's new in v5 (asset overhaul)
- **Real models instead of boxes.** The city now uses free CC0 packs from Kenney:
  - Downtown blocks are City Kit Commercial buildings, fitted to the same footprints, so collision and AI routes are unchanged.
  - The skyline and a backdrop ring outside the walls use City Kit Commercial low-detail towers and City Kit Industrial plants, tanks and chimneys.
  - Props: dumpsters, traffic lights, highway signs, street lamps and cones from City Kit Roads; barrels, crates and spiked fences from Survival Kit.
  - Burnt and crushed wrecks from Car Kit cars sit along the kerbs, under the freeway and in the scrapyard stacks. Some still burn.
- **Dark, grimy look.** Kenney colormaps are desaturated and darkened at load, and window texels glow warm or cold at night.
  Ground, walls, ramps and metal use Poly Haven CC0 PBR textures (asphalt, worn concrete, rust, corrugated iron, painted concrete) with normal maps.
- **Every vehicle reads at phone size.**
  - REAPER: big chrome scythes, a skull ornament and red eyes.
  - WIDOW: eight jointed spider legs and a red hourglass.
  - HUSH: a porcelain mask with a stitched mouth and cyan eyes.
  - MOTHER MERCY: a raised gold halo, a cross, candles and a cow-catcher.
  - MARROW: a rib cage, spine and skull ram.
  - JUGGERNAUT: a Kenney garbage truck with a spiked dozer blade, armour, glowing stacks and red eyes.
  - Goons are Kenney delivery, police, ambulance, tractor-shovel, taxi and van bodies with welded spikes. The old AI-generated police and van models are gone.
- **Still phone-fast.**
  - Models are bundled into three GLBs (meshopt-compressed city kit, simplified wrecks) and merged per material per 200 m chunk.
  - Buildings and wrecks cast shadows from cheap box proxies.
  - Medium and low quality use Kenney's low-detail buildings downtown.
  - The whole game is about 7 MB.
- Asset pipeline: `tools/buildkit.mjs` (gltf-transform + meshoptimizer) rebuilds `assets/models/kit-*.glb` from the downloaded packs.
- Cache-busting is now `?v=16`.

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
- **Cache-busting:** every script, style and model URL ends in `?v=16`, so phones fetch the new build. Bump it in every file for the next version.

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


## Capture modes (for trailers and clips)

Hidden URL flags, not linked anywhere in the game UI. Normal play is unchanged.

- `?autopilot=1&autostart` lets the game's own AI drive your car (hunts, shoots, uses your driver's special, grabs pickups).
- `?reel=<name>` stages a scripted highlight with real game mechanics: `reaper`, `widow`, `hush`, `mercy`, `marrow`, `boss`, `flyover`.
  Placement, timing, slow-mo and cameras are scripted, the hero car takes reduced damage, and some enemies start pre-damaged so the moment always plays out.
- `?seed=N` makes a run reproducible, `?clean` hides the HUD, `?rec` lets a recorder step frames at a fixed rate (the page sits still without it).

## Credits / licenses

### v6 audio and music
- Music generated by Josh Henthorne with Google Gemini.
- Sound effects: CC0 recordings from BigSoundBank / LaSonotheque (Joseph SARDIN, Dorian CLAIR) and Kenney's Impact,
  Sci-fi and Interface sound packs (CC0). Full per-file list: `assets/licenses/AUDIO-CREDITS.md`.

All third-party assets are CC0 (public domain) except REAPER's car (CC BY 4.0), the fonts (OFL) and three.js (MIT).
- **Kenney** (https://kenney.nl), **CC0 1.0**. Licence files are in `assets/licenses/`.
  - City Kit Commercial (buildings, skyscrapers, low-detail buildings): https://kenney.nl/assets/city-kit-commercial
  - City Kit Industrial (factories, tanks, chimneys, water tower): https://kenney.nl/assets/city-kit-industrial
  - City Kit Roads (street lamps, traffic lights, dumpsters, highway signs, cones, construction props): https://kenney.nl/assets/city-kit-roads
  - Survival Kit (barrels, crates, spiked fences): https://kenney.nl/assets/survival-kit
  - Car Kit (driver, goon and boss bodies, wrecks, flying debris): https://kenney.nl/assets/car-kit
- **Poly Haven** (https://polyhaven.com), **CC0 1.0**. The textures were resized to 512 px or 1 k, and painted concrete was desaturated.
  - Asphalt 02, by Rob Tuytel
  - Concrete Floor Worn 001, by Dimitrios Savva and Rico Cilliers
  - Rusty Metal 02, by Rob Tuytel
  - Corrugated Iron 02, by Jenelle van Heerden and Sergej Majboroda
  - Painted Concrete, by Dario Barresi and Dimitrios Savva
- **REAPER's car:** "CarConcept" by Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH, from the Khronos glTF-Sample-Assets
  repository (https://github.com/KhronosGroup/glTF-Sample-Assets), licensed **CC BY 4.0** (https://creativecommons.org/licenses/by/4.0/).
  **Modified:** I removed the interior, engine and logo/plate meshes, simplified the geometry, resized and recompressed the
  textures, and added weapons and trim in code. File: `assets/models/roadster.glb`.
- **MOTHER MERCY's car (v7):** modelled from scratch in Blender for this project (body, paint, blood and grime, bull bar,
  interior), baked to `assets/models/mother-mercy-v2.glb`. Its tyres and rims are reused from the same "CarConcept" model above
  (Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH, **CC BY 4.0**), simplified.
- The weapons, trims, effects, UI, containers, neon signs and sounds were made procedurally in code for this project.
- Fonts: Russo One and Rajdhani (SIL Open Font License, see `assets/fonts`).
- three.js: MIT (see `vendor/three/LICENSE`). meshoptimizer decoder: MIT.
