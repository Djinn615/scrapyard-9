// v6 car classes: ONE table for every class number (HP included), so balance is tuned here only.
// Multipliers apply on top of the base car in cars.js STATS (player base for you, police base for AI rivals/goons,
// boss base for the JUGGERNAUT). Matchups: TANK beats BRUISER head-on, BRUISER catches ASSASSIN, ASSASSIN flanks TANK.
export const CLASSES = {
  tank: {
    name: 'TANK', icon: '▮', color: '#ffb02a', blurb: 'Soaks damage, wins every ram. Slow to turn.',
    hp: 1.4, armor: 0.95,           // HP x1.4; takes 95% damage from everything
    accel: 0.74, max: 0.88, turn: 0.85, grip: 0.92, drift: 0.85,
    mass: 1.7, radius: 1.75,
    ramDmg: 1.3, ramTaken: 0.75,   // damage dealt / taken in collisions
    close: 0, rear: 1,              // weapon bonuses (close-range, hit-from-behind)
    bars: { hp: 5, armor: 5, speed: 2, handling: 2, ram: 5 },
  },
  bruiser: {
    name: 'BRUISER', icon: '◆', color: '#ff3a4a', blurb: 'Baseline brawler. Bonus damage up close.',
    hp: 1.0, armor: 1.0,
    accel: 1.0, max: 1.0, turn: 1.0, grip: 1.0, drift: 1.0,
    mass: 1.0, radius: 1.5,
    ramDmg: 1.0, ramTaken: 1.0,
    close: 0.2, closeRange: 28, rear: 1, // +20% weapon damage inside 28 m
    bars: { hp: 3, armor: 3, speed: 3, handling: 3, ram: 3 },
  },
  assassin: {
    name: 'ASSASSIN', icon: '▲', color: '#c13cff', blurb: 'Fastest and sharpest. Hit them from behind.',
    hp: 0.68, armor: 1.0,
    evade: 0.75, evadeSpeed: 24,    // weapon damage x0.75 while moving faster than 24 m/s (hard to track)
    accel: 1.3, max: 1.12, turn: 1.22, grip: 1.12, drift: 1.25,
    mass: 0.72, radius: 1.45,
    ramDmg: 0.7, ramTaken: 1.35,    // loses ram contests
    close: 0, rear: 1.5,            // +50% weapon damage when the target is facing away
    bars: { hp: 2, armor: 2, speed: 5, handling: 5, ram: 1 },
  },
  superTank: { // the JUGGERNAUT only
    name: 'SUPER-TANK', icon: '■', color: '#ff2020', blurb: 'Boss.',
    hp: 1.0, armor: 0.85, accel: 1, max: 1, turn: 1, grip: 1, drift: 1, mass: 1.25, radius: null,
    ramDmg: 1.8, ramTaken: 0.5, close: 0, rear: 1,
    bars: { hp: 5, armor: 5, speed: 2, handling: 1, ram: 5 },
  },
};
// drivers keep the 2-1-2 roster; goons: vans/delivery/garbage trucks = tank, taxis/police = assassin, rest = bruiser
export const DRIVER_CLASS = { reaper: 'bruiser', widow: 'assassin', hush: 'assassin', mercy: 'tank', marrow: 'tank' };
export const GOON_CLASS = { 'BOXCUTTER': 'tank', 'RUST BUCKET': 'tank', 'BADGE 13': 'assassin', 'NIGHTSHADE': 'assassin', 'RED SIREN': 'bruiser', 'BULLDOZER': 'bruiser', 'JUGGERNAUT': 'superTank' };

// base stats -> class stats
export function applyClass(st, cls) {
  const C = CLASSES[cls] || CLASSES.bruiser;
  return { ...st, hp: Math.round(st.hp * C.hp), accel: st.accel * C.accel, max: st.max * C.max, turboMax: st.turboMax * C.max,
    turn: st.turn * C.turn, grip: st.grip * C.grip, mass: st.mass * C.mass, radius: C.radius ?? st.radius };
}
