// Driver roster as plain data, so story mode / tournament can reuse it later.
// spd / arm / hnd are multipliers on the base player car (1 = REAPER); bars are 1-5 for the select screen.
export const DRIVERS = [
  {
    id: 'reaper', name: 'REAPER', car: 'roadster', color: '#ff2a4a',
    bio: 'Died on this highway once. Came back to collect the rest of them.',
    spd: 1.0, arm: 1.0, hnd: 1.0, bars: { speed: 4, armor: 3, handling: 4 },
    special: { id: 'scythe', name: 'SCYTHE', desc: 'Spinning blade ring: shreds and flings everything close', recharge: 14 },
    trim: 'scythe',
  },
  {
    id: 'widow', name: 'WIDOW', car: 'race-future', color: '#c13cff', paintHex: '#3d1452',
    bio: 'Three husbands, three funerals, one very fast car.',
    spd: 1.12, arm: 0.78, hnd: 1.12, bars: { speed: 5, armor: 2, handling: 5 },
    special: { id: 'widow', name: 'BROOD', desc: 'Drops 3 spider mines that crawl after the nearest car', recharge: 13 },
    trim: 'widow',
  },
  {
    id: 'hush', name: 'HUSH', car: 'sedan-sports', color: '#9fe8ff', paintHex: '#b9c4cc',
    bio: 'Silenced a whole choir. Still hums their song when she drives.',
    spd: 1.05, arm: 0.92, hnd: 1.05, bars: { speed: 4, armor: 3, handling: 4 },
    special: { id: 'ghost', name: 'GHOST', desc: '5 s cloak: AI loses you, missiles lose their lock', recharge: 18 },
    trim: 'hush',
  },
  {
    id: 'mercy', name: 'MOTHER MERCY', car: 'suv', color: '#ffd36a', paintHex: '#1b1a20',
    bio: 'Prays for every driver she flattens. Out loud. Slowly.',
    spd: 0.9, arm: 1.35, hnd: 0.88, bars: { speed: 2, armor: 5, handling: 2 },
    special: { id: 'rites', name: 'LAST RITES', desc: '3 s of holy fire: invulnerable charge that burns what it hits', recharge: 16 },
    trim: 'mercy',
  },
  {
    id: 'marrow', name: 'MARROW', car: 'truck', color: '#e8e0c8', paintHex: '#cfc3a0',
    bio: 'Dug graves for forty years. Got tired of waiting for customers.',
    spd: 0.86, arm: 1.5, hnd: 0.82, bars: { speed: 2, armor: 5, handling: 1 },
    special: { id: 'mortar', name: 'BONE MORTAR', desc: 'Lobbed shell arcs over walls onto your target, huge blast', recharge: 12 },
    trim: 'marrow',
  },
];
export const driverById = id => DRIVERS.find(d => d.id === id) || DRIVERS[0];

// generic goons fill out the field: Kenney Car Kit (CC0) bodies, grimy paint, welded-on spikes
export const GOONS = [
  { kind: 'truck', name: 'BOXCUTTER', color: '#ffb02a', fuel: 60, car: 'delivery', paintHex: '#a8741c', trim: 'goon' },
  { kind: 'police', name: 'BADGE 13', color: '#3aa0ff', car: 'police', trim: 'goon' },
  { kind: 'police', name: 'RED SIREN', color: '#ff3a4a', car: 'ambulance', paintHex: '#8a1a1a', trim: 'goon' },
  { kind: 'truck', name: 'BULLDOZER', color: '#7dff5a', mines: 2, car: 'tractor-shovel', paintHex: '#4a6a22', trim: 'goon' },
  { kind: 'police', name: 'NIGHTSHADE', color: '#8a66ff', mines: 3, car: 'taxi', paintHex: '#3a2a66', trim: 'goon' },
  { kind: 'truck', name: 'RUST BUCKET', color: '#c87a3a', car: 'van', paintHex: '#7a4a26', trim: 'goon' },
];
export const BOSS = { kind: 'boss', name: 'JUGGERNAUT', color: '#ff2020', mines: 4, supers: 1, car: 'garbage-truck', paintHex: '#2a2626', trim: 'jugg' };
