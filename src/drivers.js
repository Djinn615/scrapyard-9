// Driver roster as plain data, so story mode / tournament can reuse it later.
// v6: handling/armour/HP come from the driver's class (src/classes.js: DRIVER_CLASS / GOON_CLASS / CLASSES).
export const DRIVERS = [
  {
    id: 'reaper', name: 'REAPER', car: 'roadster', color: '#ff2a4a',
    bio: 'Died on this highway once. Came back to collect the rest of them.',
    special: { id: 'scythe', name: 'SCYTHE', desc: 'Spinning blade ring: shreds and flings everything close', recharge: 14 },
    trim: 'scythe',
  },
  {
    id: 'widow', name: 'WIDOW', car: 'race-future', model: 'widow-v2', // v7.2: own GLB; race-future = fallback
    color: '#c13cff', paintHex: '#3d1452',
    bio: 'Three husbands, three funerals, one very fast car.',
    special: { id: 'widow', name: 'BROOD', desc: 'Drops 3 spider mines that crawl after the nearest car', recharge: 13 },
    trim: 'widow',
  },
  {
    id: 'hush', name: 'HUSH', car: 'sedan-sports', model: 'hush-v2', color: '#9fe8ff', paintHex: '#b9c4cc', // v7.4: own GLB; sedan-sports = fallback
    bio: 'Silenced a whole choir. Still hums their song when she drives.',
    special: { id: 'ghost', name: 'GHOST', desc: '5 s cloak: AI loses you, missiles lose their lock', recharge: 18 },
    trim: 'hush',
  },
  {
    id: 'mercy', name: 'MOTHER MERCY', car: 'suv', model: 'mercy-v2', color: '#ffd36a', paintHex: '#1b1a20', // v7: own GLB; suv = fallback
    bio: 'Prays for every driver she flattens. Out loud. Slowly.',
    special: { id: 'rites', name: 'LAST RITES', desc: '3 s of holy fire: invulnerable charge that burns what it hits', recharge: 16 },
    trim: 'mercy',
  },
  {
    id: 'marrow', name: 'MARROW', car: 'truck', model: 'marrow-v2', color: '#e8e0c8', paintHex: '#cfc3a0', // v7.4: own GLB; truck = fallback
    bio: 'Dug graves for forty years. Got tired of waiting for customers.',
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
export const BOSS = { kind: 'boss', name: 'JUGGERNAUT', color: '#ff2020', mines: 4, supers: 1, car: 'garbage-truck', model: 'juggernaut-v2', paintHex: '#2a2626', trim: 'jugg' };
