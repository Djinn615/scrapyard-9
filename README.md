# SCRAPYARD 9: car combat prototype (v2)

A Twisted Metal-style arena car combat game that runs in the browser (three.js / WebGL), on desktop or phone.
It's last car standing: you, REAPER, against four AI cars that also fight each other.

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
| Special: drop mine / flamethrower (hold) | Q or I |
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
- Tapping to start also unlocks sound and asks for fullscreen. In portrait you'll see a "rotate your phone" prompt and the game pauses.

### Gamepad (standard mapping, e.g. Xbox / PlayStation)
RT gas, LT brake/reverse, left stick steer, A machine gun, X missile, Y special, B handbrake, LB turbo,
RB or D-pad swaps the special, Start pauses, Back/Select flips the car (or restarts from the pause/end screen).
A starts the game from the menus. Hits make the controller rumble where the browser supports it.

## Gameplay
- Pickups respawn every 14 s: green = armor, orange = +4 missiles, yellow = +150 MG rounds, blue = turbo,
  red 💣 = +3 mines, orange 🔥 = full flamethrower fuel.
- Mines arm after 0.8 s and blow cars into the air. The flamethrower sets targets on fire for a few seconds.
- Cars flip, roll and tumble off ramps, from explosions, mines and hard T-bones. A flipped car auto-rights after about
  2 s of resting, or press F / ⟲ / Back to right it straight away.
- Damage shows on the cars: paint darkens, panels dent where hits land, parts fly off, and the car smokes, then sparks, then burns.
- The AI picks up health and specials, drops mines on cars chasing it, steers around armed mines, and uses the flamethrower up close.

## Graphics quality
Three tiers: HIGH (default on desktop), MEDIUM (default on phones and tablets) and LOW. You can change the tier in the pause menu.
While "auto" is on, the game first lowers the render resolution and then the tier when the frame rate drops below about 45 fps.
URL options: `?q=high|medium|low`, `?pr=1` caps the pixel ratio, `?noauto` turns off auto-adjust, `?autostart` skips the title screen,
`?touch` forces the touch UI.

## Tech
- three.js r170 (vendored in `vendor/three`, MIT), no build step, plain ES modules plus an import map.
- Custom arcade vehicle physics: ground driving with suspension feel, and a rigid-body air/tumble mode
  (quaternion orientation, angular velocity, oriented-box ground contact, roll-over and auto-righting).
- PBR materials, sky-based environment reflections, soft shadows, HDR bloom, ACES tone mapping, vignette, and chromatic aberration on turbo and impacts.
- GPU particle explosions, fire, smoke, sparks, flying car parts, shockwaves, scorch decals and flash lights.
- Synthesized WebAudio sound effects, so there are no audio files.

## Credits / licenses
- **Player car:** "CarConcept" by Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH, from the Khronos glTF-Sample-Assets
  repository (https://github.com/KhronosGroup/glTF-Sample-Assets), licensed **CC BY 4.0** (https://creativecommons.org/licenses/by/4.0/).
  **Modified:** I removed the interior, engine and logo/plate meshes, simplified the geometry, resized and recompressed the
  textures, and added weapons in code. File: `assets/models/roadster.glb`.
- **Flying debris parts:** Kenney "Car Kit" (https://kenney.nl), **CC0 1.0**. See `assets/models/kenney/License.txt`.
- **Enemy vehicles** `car_police_hd.glb` and `car_van_hd.glb`: from the OpenGame repo (nexu-io/opengame, Apache-2.0),
  template `shanghai-vice`. Their metadata labels them as AI-generated (Tripo).
- The arena, effects, UI and sounds were made procedurally in code for this project.
- Fonts: Russo One and Rajdhani (SIL Open Font License, see `assets/fonts`).
- three.js: MIT (see `vendor/three/LICENSE`).
