import * as CFG from './config.js';
import { mulberry32 } from './random.js';
import { pointAt, trackAngleAt } from './track.js';
import { createWorld, stepWorld } from './world.js';
import { render, computeView } from './render.js';
import { createInput, bindInput } from './input.js';
import { createAudio } from './audio.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const parsedSeed = Number.parseInt(params.get('seed') || '1', 10);
const baseSeed = Number.isFinite(parsedSeed) ? parsedSeed : 1;
const frozen = shot === 'start' || shot === 'play' || shot === 'end';

let seedCounter = baseSeed;
let state = createWorld(baseSeed);

const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
const input = createInput();
const audio = createAudio();

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

function placeCar(car, progress, lateral, speed, angleOffset) {
  const p = pointAt(state.track, progress, lateral);
  car.x = p.x;
  car.y = p.y;
  car.angle = trackAngleAt(state.track, progress) + (angleOffset || 0);
  car.progress = progress;
  car.lateral = lateral;
  car.speed = speed;
}

function carByName(name, fallbackIndex) {
  const found = state.cars.find((c) => c.name === name);
  return found || state.cars[fallbackIndex];
}

function stageStart() {
  const rng = mulberry32(baseSeed);
  state.screen = 'title';
  state.countdown = 3;
  state.lap = 1;
  state.raceTime = 0;
  state.bestLap = 0;
  state.message = null;
  state.messageTimer = 0;
  state.startLight = true;
  const grid = [
    { progress: 0.985, lateral: -30 },
    { progress: 0.985, lateral: 30 },
    { progress: 0.970, lateral: -30 },
    { progress: 0.970, lateral: 30 },
  ];
  state.cars.forEach((car, i) => {
    const slot = grid[i % grid.length];
    const jitter = (rng() - 0.5) * 2;
    placeCar(car, slot.progress, slot.lateral + jitter, 0);
    car.lap = 1;
    car.lapStart = 0;
    car.lapTimes = [];
    car.finished = false;
    car.totalTime = 0;
    car.drift = false;
    car.passedHalf = false;
    car.offTrack = false;
    car.boost = false;
  });
}

function stagePlay() {
  const rng = mulberry32(baseSeed);
  state.screen = 'racing';
  state.lap = 2;
  state.raceTime = 36;
  state.bestLap = 17.5;
  state.message = null;
  state.messageTimer = 0;
  state.skidMarks = [];
  state.particles = [];
  const player = state.cars[0];
  placeCar(player, 0.72, 8, 320, 0.35);
  player.lap = 2;
  player.drift = true;
  player.lapTimes = [17.5];
  player.lapStart = 18.5;
  player.finished = false;
  const behind1 = state.cars[1];
  placeCar(behind1, 0.70, -18, 305);
  behind1.lap = 2;
  behind1.finished = false;
  const behind2 = state.cars[2];
  placeCar(behind2, 0.69, 22, 298);
  behind2.lap = 2;
  behind2.finished = false;
  const ahead = state.cars[3];
  placeCar(ahead, 0.75, -6, 315);
  ahead.lap = 2;
  ahead.finished = false;
  const dirX = Math.cos(player.angle);
  const dirY = Math.sin(player.angle);
  const perpX = -dirY;
  const perpY = dirX;
  for (let i = 0; i < 10; i++) {
    const back = 24 + i * 16 + (rng() - 0.5) * 3;
    const side = (i % 2 === 0 ? -9 : 9) + (rng() - 0.5) * 2;
    state.skidMarks.push({
      x: player.x - dirX * back + perpX * side,
      y: player.y - dirY * back + perpY * side,
      angle: player.angle,
      life: 14,
    });
  }
  state.particles.push({
    x: player.x - dirX * 34,
    y: player.y - dirY * 34,
    vx: -dirX * 12,
    vy: -dirY * 12,
    life: 1.2,
    maxLife: 1.6,
    kind: 'smoke',
    radius: 14,
  });
}

function stageEnd() {
  state.screen = 'finished';
  state.finished = true;
  state.lap = 3;
  state.raceTime = 54.0;
  state.bestLap = 17.4;
  state.message = null;
  state.messageTimer = 0;
  const rows = [
    { name: 'Ember', index: 0, progress: 0.02, totalTime: 54.0, lateral: 0, lapTimes: [17.4, 18.2, 18.4] },
    { name: 'Teal', index: 1, progress: 0.995, totalTime: 57.1, lateral: -24, lapTimes: [18.1, 19.3, 19.7] },
    { name: 'Violet', index: 2, progress: 0.99, totalTime: 58.8, lateral: 24, lapTimes: [18.4, 19.6, 20.8] },
    { name: 'Lime', index: 3, progress: 0.985, totalTime: 60.2, lateral: -8, lapTimes: [18.8, 20.0, 21.4] },
  ];
  rows.forEach((row) => {
    const car = carByName(row.name, row.index);
    placeCar(car, row.progress, row.lateral, 120);
    car.lap = 3;
    car.finished = true;
    car.totalTime = row.totalTime;
    car.lapTimes = row.lapTimes.slice();
    car.lapStart = 0;
    car.drift = false;
    car.passedHalf = true;
    car.offTrack = false;
    car.boost = false;
  });
}

function applyShot() {
  if (shot === 'start') stageStart();
  else if (shot === 'play') stagePlay();
  else if (shot === 'end') stageEnd();
}

applyShot();

let prevPlayerLap = state.cars[0] ? state.cars[0].lap : 1;
let prevBoost = false;

function startRace() {
  if (frozen) return;
  state.screen = 'countdown';
  state.countdown = 3;
  state.message = null;
  state.messageTimer = 0;
}

function restartRace() {
  seedCounter += 1;
  state = createWorld(seedCounter);
  if (frozen) applyShot();
  prevPlayerLap = state.cars[0] ? state.cars[0].lap : 1;
  prevBoost = false;
}

bindInput(input, canvas, {
  onStart: startRace,
  onRestart: restartRace,
  onMute: () => audio.setMuted(!audio.muted),
});

const STEP = 1 / 60;
let last = performance.now();
let acc = 0;

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.25) dt = 0.25;
  if (!frozen) {
    acc += dt;
    while (acc >= STEP) {
      if (state.screen === 'racing' || state.screen === 'countdown') {
        stepWorld(state, input.state, STEP);
      }
      acc -= STEP;
    }
    const player = state.cars[0];
    if (player) {
      if (player.lap > prevPlayerLap) audio.chime();
      prevPlayerLap = player.lap;
      if (player.boost && !prevBoost) audio.boost();
      prevBoost = player.boost;
      if (player.scrape) audio.scrape();
      audio.engine(Math.min(1, Math.max(0, player.speed / CFG.TOP_SPEED)));
    }
  }
  const view = computeView(state, canvas.width, canvas.height);
  render(ctx, state, view, canvas.width, canvas.height);
}

render(ctx, state, computeView(state, canvas.width, canvas.height), canvas.width, canvas.height);
requestAnimationFrame(frame);
