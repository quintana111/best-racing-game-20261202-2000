// Duskline Grand Prix — static configuration.
// World size, track shape, car roster, physics constants, boost pads.
// Plain data + constants only; no logic lives here.

export const WORLD_WIDTH = 3200;
export const WORLD_HEIGHT = 2200;

// Closed-loop control points (x, y), clockwise around the circuit.
// The loop runs: long main straight (bottom) -> tight hairpin (right)
// -> back straight (top) -> fast S-curves (left) -> sweeping final
// corner back onto the main straight.
export const TRACK_POINTS = [
  [300, 1750],   // start/finish on the main straight
  [900, 1800],
  [1600, 1820],
  [2300, 1780],
  [2750, 1650],  // run into the hairpin
  [2920, 1350],
  [2830, 1050],  // hairpin tip, tightest turn on the lap
  [2600, 850],
  [2200, 700],
  [1700, 640],   // back straight
  [1150, 620],
  [750, 700],    // S-curve entry
  [520, 950],
  [650, 1180],   // S-curve flick left
  [480, 1420],
  [300, 1580],   // sweeping final corner
];

export const TRACK_HALF_WIDTH = 55;

export const LAP_COUNT = 3;

// First entry is the player. Nose shapes are drawn by the renderer:
// 'pointed' (sharp wedge), 'flat' (blunt front), 'rounded' (soft nose),
// 'wide' (broad front with a wide spoiler).
export const CARS = [
  { id: 'ember',  name: 'Ember',  color: '#f59e0b', nose: 'pointed', skill: 0.97, aggression: 0.55 },
  { id: 'teal',   name: 'Teal',   color: '#14b8a6', nose: 'flat',    skill: 0.95, aggression: 0.80 },
  { id: 'violet', name: 'Violet', color: '#8b5cf6', nose: 'rounded', skill: 0.90, aggression: 0.65 },
  { id: 'lime',   name: 'Lime',   color: '#a3e635', nose: 'wide',    skill: 0.82, aggression: 0.45 },
];

// Speeds are in px/s internally; the HUD converts to km/h.
export const TOP_SPEED = 420;   // ~240 km/h on the straight
export const ACCEL = 260;       // px/s^2
export const BRAKE = 520;       // px/s^2
export const GRASS_SLOW = 0.4;  // grass caps speed to 40% of top speed

// Boost pads, located by progress along the loop (0..1).
// One on the main straight, one on the back straight.
export const BOOST_PADS = [
  { at: 0.08, length: 0.03 },
  { at: 0.52, length: 0.03 },
];
