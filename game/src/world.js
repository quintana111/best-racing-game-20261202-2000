// world.js — game state: cars, physics step, AI drivers, laps, timing,
// barrier/grass/boost interaction, drift and skid marks.
// Top-down 2D racer ("Duskline Grand Prix"). Plain JS, no DOM, no network.
// Deterministic given the seed: all randomness flows from mulberry32.

import {
  WORLD_WIDTH,
  WORLD_HEIGHT,
  TRACK_POINTS,
  TRACK_HALF_WIDTH,
  LAP_COUNT,
  CARS,
  TOP_SPEED,
  ACCEL,
  BRAKE,
  GRASS_SLOW,
  BOOST_PADS,
} from './config.js';
import { mulberry32 } from './random.js';
import {
  buildTrack,
  nearestOnTrack,
  pointAt,
  racingLinePoint,
  trackAngleAt,
} from './track.js';

const GRID_LATERAL = 26;
const WALL_EXTRA = 26;
const CRUISE_SPEED = 120;
const BOOST_SURGE = 1.4;
const BOOST_TIME = 0.9;
const BOOST_COOLDOWN = 1.2;
const MAX_SKID_MARKS = 600;

// ---------------------------------------------------------------- helpers

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// Shortest signed progress distance from a to b on the [0, 1) loop.
function progressDelta(a, b) {
  let d = b - a;
  while (d > 0.5) d -= 1;
  while (d < -0.5) d += 1;
  return d;
}

function padProgress(pad) {
  return typeof pad === 'number' ? pad : pad.progress;
}

// ------------------------------------------------------------------ cars

function makeCars(state) {
  return CARS.map((def, i) => {
    const row = Math.floor(i / 2);
    const col = i % 2;
    const progress = 0.985 - row * 0.008;
    const lateral = col === 0 ? -GRID_LATERAL : GRID_LATERAL;
    const spot = pointAt(state.track, progress, lateral);
    return {
      x: spot.x,
      y: spot.y,
      angle: trackAngleAt(state.track, progress),
      speed: 0,
      progress,
      lateral,
      lap: 1,
      lapStart: 0,
      lapTimes: [],
      finished: false,
      totalTime: 0,
      color: def.color,
      name: def.name,
      nose: def.nose,
      isPlayer: i === 0,
      skill: typeof def.skill === 'number' ? def.skill : 0.5,
      aggression: typeof def.aggression === 'number' ? def.aggression : 0.5,
      drift: 0,
      offTrack: false,
      scrape: false,
      boost: 0,
      boostCooldown: 0,
      mistake: 0,
      mistakeTimer: 1 + state.rng() * 3,
      wobble: 0,
      passedHalf: false,
    };
  });
}

// ------------------------------------------------------------------ state

export function createWorld(seed = 1) {
  const state = {
    seed,
    rng: mulberry32(seed),
    track: null,
    cars: [],
    lap: 1,
    raceTime: 0,
    bestLap: 0,
    screen: 'title',
    countdown: 3,
    message: '',
    messageTimer: 0,
    skidMarks: [],
    particles: [],
    finished: false,
  };
  state.track = buildTrack(TRACK_POINTS, TRACK_HALF_WIDTH);
  state.cars = makeCars(state);
  return state;
}

export function resetRace(state, seed = state.seed) {
  state.seed = seed;
  state.rng = mulberry32(seed);
  state.cars = makeCars(state);
  state.lap = 1;
  state.raceTime = 0;
  state.bestLap = 0;
  state.screen = 'countdown';
  state.countdown = 3;
  state.message = '';
  state.messageTimer = 0;
  state.skidMarks = [];
  state.particles = [];
  state.finished = false;
}

// ------------------------------------------------------------- standings

export function standings(state) {
  return [...state.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.totalTime - b.totalTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    if (a.lap !== b.lap) return b.lap - a.lap;
    return b.progress - a.progress;
  });
}

export function raceFinished(state) {
  return state.cars.length > 0 && state.cars.every((c) => c.finished);
}

// -------------------------------------------------------------- particles

function addParticle(state, x, y, vx, vy, life, kind) {
  state.particles.push({ x, y, vx, vy, life, maxLife: life, kind });
}

function dustPuff(state, car) {
  addParticle(
    state,
    car.x - Math.cos(car.angle) * 10,
    car.y - Math.sin(car.angle) * 10,
    (state.rng() - 0.5) * 40,
    (state.rng() - 0.5) * 40,
    0.5 + state.rng() * 0.4,
    'dust',
  );
}

function smokePuff(state, car) {
  addParticle(
    state,
    car.x - Math.cos(car.angle) * 12,
    car.y - Math.sin(car.angle) * 12,
    (state.rng() - 0.5) * 24,
    (state.rng() - 0.5) * 24,
    0.6 + state.rng() * 0.5,
    'smoke',
  );
}

function sparkBurst(state, car) {
  for (let i = 0; i < 6; i++) {
    const a = state.rng() * Math.PI * 2;
    const s = 60 + state.rng() * 120;
    addParticle(
      state,
      car.x,
      car.y,
      Math.cos(a) * s,
      Math.sin(a) * s,
      0.25 + state.rng() * 0.25,
      'spark',
    );
  }
}

// ------------------------------------------------------- shared track rules

// Wall clamp + grass cap, shared by racing cars and finished cruisers.
// Returns nothing; mutates the car.
function applyBarriers(state, car) {
  const half = TRACK_HALF_WIDTH;
  car.offTrack = false;
  car.scrape = false;
  const lat = car.lateral;
  if (Math.abs(lat) > half) {
    car.offTrack = true;
    const cap = TOP_SPEED * GRASS_SLOW;
    if (car.speed > cap) car.speed = cap;
    if (state.rng() < 0.5) dustPuff(state, car);
  }
  if (Math.abs(lat) > half + WALL_EXTRA) {
    const side = lat > 0 ? 1 : -1;
    const wall = pointAt(state.track, car.progress, side * (half + WALL_EXTRA));
    car.x = wall.x;
    car.y = wall.y;
    car.lateral = side * (half + WALL_EXTRA);
    car.speed *= 0.72;
    car.scrape = true;
    sparkBurst(state, car);
  }
}

// Recompute progress/lateral after a car has moved, then apply the shared
// track rules plus boost pads and lap counting. prevProgress is the car's
// progress before this step's move.
function applyTrack(state, car, prevProgress) {
  const near = nearestOnTrack(state.track, car.x, car.y);
  car.progress = near.progress;
  car.lateral = near.lateral;
  applyBarriers(state, car);

  // Boost pads: a short surge, gated by a cooldown so one pad cannot
  // retrigger every frame while the car sits on it.
  if (car.boostCooldown <= 0) {
    for (const pad of BOOST_PADS) {
      if (Math.abs(progressDelta(car.progress, padProgress(pad))) < 0.012) {
        car.boost = BOOST_TIME;
        car.boostCooldown = BOOST_COOLDOWN;
        addParticle(state, car.x, car.y, 0, 0, 0.4, 'boost');
        break;
      }
    }
  }

  // Lap arming: the car must have passed the halfway point of the loop
  // before a start-line wrap can count as a lap. Cars start on the grid
  // just before the line (progress ~0.985), so the wrap right after GO
  // must not count — the first counted lap is a full loop.
  if (prevProgress < 0.5 && car.progress >= 0.5) {
    car.passedHalf = true;
  }
  if (prevProgress > 0.9 && car.progress < 0.1 && car.passedHalf) {
    car.passedHalf = false;
    const lapTime = state.raceTime - car.lapStart;
    car.lapTimes.push(lapTime);
    car.lapStart = state.raceTime;
    if (car.isPlayer && (state.bestLap === 0 || lapTime < state.bestLap)) {
      state.bestLap = lapTime;
    }
    if (car.lap >= LAP_COUNT) {
      car.finished = true;
      car.totalTime = state.raceTime;
    } else {
      car.lap += 1;
      if (car.isPlayer) {
        state.lap = car.lap;
        state.message = car.lap >= LAP_COUNT ? 'FINAL LAP' : 'LAP ' + car.lap;
        state.messageTimer = 2.2;
      }
    }
  }
}

// ------------------------------------------------------------ player step

function stepPlayer(state, car, input, dt) {
  const absSpeed = Math.abs(car.speed);
  const speedRatio = clamp(absSpeed / TOP_SPEED, 0, 1);
  const steerInput = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  const dir = car.speed >= 0 ? 1 : -1;

  // Steering authority: none when parked, calmer at high speed, and
  // reversed when reversing so the car turns the way it is travelling.
  const authority =
    clamp(absSpeed / 60, 0, 1) * (1 - 0.45 * speedRatio);
  let turnRate = 2.9 * authority * dir;

  const drifting =
    input.handbrake && steerInput !== 0 && absSpeed > 40;

  if (drifting) {
    // Handbrake drift: the car rotates much faster, the rear steps out,
    // speed bleeds a little, skid marks and smoke are left behind.
    turnRate *= 1.8;
    car.drift += (-steerInput * 0.45 - car.drift) * Math.min(1, dt * 6);
    car.speed *= 1 - 0.25 * dt;
    state.skidMarks.push({
      x: car.x - Math.cos(car.angle) * 10,
      y: car.y - Math.sin(car.angle) * 10,
      angle: car.angle,
      life: 1,
    });
    if (state.skidMarks.length > MAX_SKID_MARKS) {
      state.skidMarks.splice(0, state.skidMarks.length - MAX_SKID_MARKS);
    }
    if (state.rng() < 0.6) smokePuff(state, car);
  } else {
    car.drift += (0 - car.drift) * Math.min(1, dt * 5);
  }

  car.angle += steerInput * turnRate * dt;

  // Pedals.
  const top = car.boost > 0 ? TOP_SPEED * BOOST_SURGE : TOP_SPEED;
  if (input.up) {
    car.speed += ACCEL * dt;
  } else if (input.down) {
    if (car.speed > 5) {
      car.speed -= BRAKE * dt;
    } else {
      // Nearly stopped: Down reverses slowly.
      car.speed -= ACCEL * 0.5 * dt;
    }
  } else {
    // Rolling drag when neither pedal is pressed; drag grows with speed.
    const dragK = 0.25 + 0.8 * speedRatio;
    car.speed -= car.speed * dragK * dt;
  }
  // Extra speed-proportional drag so the top speed is a soft ceiling.
  car.speed -= car.speed * speedRatio * 0.35 * dt;
  car.speed = clamp(car.speed, -TOP_SPEED * 0.25, top);

  // Advance along the heading, with the drift slide offset.
  const moveAngle = car.angle + car.drift;
  car.x += Math.cos(moveAngle) * car.speed * dt;
  car.y += Math.sin(moveAngle) * car.speed * dt;
}

// ---------------------------------------------------------------- AI step

function stepAI(state, car, dt) {
  const player = state.cars[0];
  const absSpeed = Math.abs(car.speed);
  const speedRatio = clamp(absSpeed / TOP_SPEED, 0, 1);

  // Occasional small seeded mistakes: a wobble / wide line that costs a
  // little time and keeps the field human-looking.
  car.mistakeTimer -= dt;
  if (car.mistakeTimer <= 0) {
    car.mistakeTimer = 2 + state.rng() * 4;
    car.mistake = (state.rng() - 0.5) * 0.5;
  }
  car.wobble += (car.mistake - car.wobble) * Math.min(1, dt * 2);
  car.mistake *= 1 - Math.min(1, dt * 0.8);

  // Aim at a racing-line point ahead — further ahead at higher speed,
  // slightly further for more aggressive drivers.
  const ahead = 0.015 + speedRatio * 0.035 + car.aggression * 0.004;
  const target = racingLinePoint(state.track, car.progress + ahead);
  const desired = Math.atan2(target.y - car.y, target.x - car.x) + car.wobble;
  const diff = wrapAngle(desired - car.angle);
  const turnRate = 2.6 * clamp(absSpeed / 50, 0, 1);
  car.angle += clamp(diff, -turnRate * dt, turnRate * dt);

  // Target speed: drops in corners by the curvature ahead, rises with
  // skill; aggression adds a touch of cornering bravery.
  const a1 = trackAngleAt(state.track, car.progress);
  const a2 = trackAngleAt(state.track, car.progress + 0.03);
  const curve = Math.abs(wrapAngle(a2 - a1));
  let targetSpeed =
    TOP_SPEED *
    (0.82 + 0.13 * car.skill) *
    (1 - Math.min(0.55, curve * 2.5)) *
    (1 + car.aggression * 0.04);

  // Slight rubber-banding so the field stays close for the whole race:
  // faster when behind the player, slower when ahead.
  if (player && !car.isPlayer) {
    const gap =
      player.lap + player.progress - (car.lap + car.progress);
    if (gap > 0.15) targetSpeed *= 1.06;
    else if (gap < -0.15) targetSpeed *= 0.94;
  }

  if (car.speed < targetSpeed) {
    car.speed += ACCEL * 0.9 * dt;
  } else {
    car.speed -= BRAKE * 0.7 * dt;
  }
  car.speed = clamp(car.speed, 0, TOP_SPEED);

  car.x += Math.cos(car.angle) * car.speed * dt;
  car.y += Math.sin(car.angle) * car.speed * dt;
}

// ------------------------------------------------- finished-car circulation

// A finished car does not coast off the circuit: it keeps driving the
// racing line at a gentle cruising speed, stays inside the barriers, and
// never records further laps.
function stepFinishedCar(state, car, dt) {
  const ahead = 0.02;
  const target = racingLinePoint(state.track, car.progress + ahead);
  const desired = Math.atan2(target.y - car.y, target.x - car.x);
  const diff = wrapAngle(desired - car.angle);
  const turnRate = 2.6 * clamp(Math.abs(car.speed) / 50, 0, 1);
  car.angle += clamp(diff, -turnRate * dt, turnRate * dt);

  if (car.speed < CRUISE_SPEED) {
    car.speed += ACCEL * 0.5 * dt;
  } else {
    car.speed -= BRAKE * 0.5 * dt;
  }
  car.speed = clamp(car.speed, 0, TOP_SPEED);

  car.x += Math.cos(car.angle) * car.speed * dt;
  car.y += Math.sin(car.angle) * car.speed * dt;

  // Same wall clamp and grass cap as racing cars; progress/lateral are
  // recomputed every step, but no lap logic runs here.
  const near = nearestOnTrack(state.track, car.x, car.y);
  car.progress = near.progress;
  car.lateral = near.lateral;
  applyBarriers(state, car);
}

// --------------------------------------------------------------- main step

export function stepWorld(state, input, dt) {
  dt = Math.min(dt, 0.05);

  if (state.screen === 'countdown') {
    state.countdown -= dt;
    if (state.countdown <= 0) {
      state.screen = 'racing';
      state.message = 'GO!';
      state.messageTimer = 2.0;
      for (const car of state.cars) car.lapStart = 0;
    }
    return;
  }

  if (state.screen !== 'racing') return;

  state.raceTime += dt;
  if (state.messageTimer > 0) state.messageTimer -= dt;

  for (const car of state.cars) {
    if (car.boost > 0) car.boost -= dt;
    if (car.boostCooldown > 0) car.boostCooldown -= dt;

    if (car.finished) {
      stepFinishedCar(state, car, dt);
      continue;
    }

    const prevProgress = car.progress;
    if (car.isPlayer) stepPlayer(state, car, input, dt);
    else stepAI(state, car, dt);
    applyTrack(state, car, prevProgress);
  }

  // Skid marks fade; particles drift and expire.
  for (const mark of state.skidMarks) mark.life -= dt * 0.15;
  state.skidMarks = state.skidMarks.filter((m) => m.life > 0);
  for (const p of state.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);

  // Keep every car inside the world bounds.
  for (const car of state.cars) {
    car.x = clamp(car.x, 0, WORLD_WIDTH);
    car.y = clamp(car.y, 0, WORLD_HEIGHT);
  }

  if (raceFinished(state)) {
    state.finished = true;
    state.screen = 'finished';
  }
}
