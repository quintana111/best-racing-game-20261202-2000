import { pointAt, trackAngleAt } from './track.js';
import * as CFG from './config.js';

const TAU = Math.PI * 2;

function fmtTime(t) {
  if (typeof t !== 'number' || !Number.isFinite(t) || t <= 0) return '--:--.-';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return m + ':' + s.toFixed(1).padStart(4, '0');
}

function kmh(speed) {
  return (speed / CFG.TOP_SPEED) * 240;
}

function rankCars(cars) {
  return [...cars].sort((a, b) => {
    if (a.finished && b.finished) return (a.totalTime || 0) - (b.totalTime || 0);
    if (a.finished) return -1;
    if (b.finished) return 1;
    if (b.lap !== a.lap) return b.lap - a.lap;
    return b.progress - a.progress;
  });
}

function playerCar(state) {
  return state.cars.find((c) => c.isPlayer) || state.cars[0];
}

function playerPosition(state) {
  const ranked = rankCars(state.cars);
  return ranked.indexOf(playerCar(state)) + 1;
}

export function computeView(state, width, height) {
  const player = playerCar(state);
  let zoom = 1.08;
  if (player) {
    zoom = 1.08 - (player.speed / CFG.TOP_SPEED) * 0.23;
  }
  zoom = Math.min(1.15, Math.max(0.85, zoom));
  let cx = player ? player.x : 0;
  let cy = player ? player.y : 0;
  if (state.screen === 'title') {
    zoom = 1.0;
    cy = cy - (height * 0.16) / zoom;
  }
  return { x: cx, y: cy, zoom };
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function trackCentroid(state) {
  const pts = state.track.points;
  let x = 0;
  let y = 0;
  for (const p of pts) {
    x += p.x;
    y += p.y;
  }
  return { x: x / pts.length, y: y / pts.length };
}

function tracePath(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function normAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

function drawGrass(ctx, state, view, width, height) {
  const w = width / view.zoom + 240;
  const h = height / view.zoom + 240;
  ctx.fillStyle = '#4a6b35';
  ctx.fillRect(view.x - w / 2, view.y - h / 2, w, h);
}

function drawLake(ctx, state) {
  const c = trackCentroid(state);
  ctx.fillStyle = '#3a6ea8';
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, 150, 95, 0.4, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#5a8ec4';
  ctx.beginPath();
  ctx.ellipse(c.x - 20, c.y - 12, 105, 62, 0.4, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(240,230,200,0.5)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, 150, 95, 0.4, 0, TAU);
  ctx.stroke();
}

function drawTrack(ctx, state) {
  const pts = state.track.points;
  const half = CFG.TRACK_HALF_WIDTH;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#e8e0d0';
  ctx.lineWidth = half * 2 + 10;
  tracePath(ctx, pts);
  ctx.stroke();
  ctx.strokeStyle = '#33302e';
  ctx.lineWidth = half * 2;
  tracePath(ctx, pts);
  ctx.stroke();
  ctx.strokeStyle = '#d8cfae';
  ctx.lineWidth = 3;
  ctx.setLineDash([16, 20]);
  tracePath(ctx, pts);
  ctx.stroke();
  ctx.setLineDash([]);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[(i - 1 + pts.length) % pts.length];
    const b = pts[i];
    const c = pts[(i + 1) % pts.length];
    const ang1 = Math.atan2(b.y - a.y, b.x - a.x);
    const ang2 = Math.atan2(c.y - b.y, c.x - b.x);
    const d = normAngle(ang2 - ang1);
    if (Math.abs(d) > 0.06) {
      const side = d > 0 ? -1 : 1;
      const p = pointAt(state.track, i / pts.length, side * (half - 4));
      ctx.fillStyle = i % 2 === 0 ? '#d23b2e' : '#f2ede2';
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(ang1);
      ctx.fillRect(-7, -5, 14, 10);
      ctx.restore();
    }
  }
  for (let i = 0; i < pts.length; i += 7) {
    const side = i % 14 === 0 ? 1 : -1;
    const p = pointAt(state.track, i / pts.length, side * (half + 16));
    ctx.fillStyle = '#1c1a18';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 9, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#8a8378';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5, 0, TAU);
    ctx.stroke();
    const cone = pointAt(state.track, ((i + 3) % pts.length) / pts.length, -side * (half + 12));
    ctx.fillStyle = '#e86a1e';
    ctx.beginPath();
    ctx.moveTo(cone.x, cone.y - 7);
    ctx.lineTo(cone.x + 6, cone.y + 5);
    ctx.lineTo(cone.x - 6, cone.y + 5);
    ctx.closePath();
    ctx.fill();
  }
  const standIdx = [Math.floor(pts.length * 0.12), Math.floor(pts.length * 0.45), Math.floor(pts.length * 0.78)];
  for (const idx of standIdx) {
    const p = pointAt(state.track, idx / pts.length, half + 55);
    const a = trackAngleAt(state.track, idx / pts.length);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(a);
    ctx.fillStyle = '#5b4a8a';
    ctx.fillRect(-46, -16, 92, 32);
    ctx.fillStyle = '#7a68ad';
    for (let r = 0; r < 3; r++) ctx.fillRect(-42, -12 + r * 10, 84, 5);
    ctx.restore();
  }
  for (let i = 0; i < pts.length; i += 11) {
    const p = pointAt(state.track, i / pts.length, half + 34);
    ctx.strokeStyle = '#2a1f16';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y + 16);
    ctx.quadraticCurveTo(p.x + 4, p.y, p.x, p.y - 18);
    ctx.stroke();
    ctx.strokeStyle = '#2a1f16';
    ctx.lineWidth = 3;
    for (let f = 0; f < 5; f++) {
      const fa = -Math.PI * 0.85 + f * 0.35;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 18);
      ctx.lineTo(p.x + Math.cos(fa) * 16, p.y - 18 + Math.sin(fa) * 12);
      ctx.stroke();
    }
  }
}

function drawBoostPads(ctx, state) {
  for (const pad of CFG.BOOST_PADS) {
    const p = pointAt(state.track, pad.at, 0);
    const a = trackAngleAt(state.track, pad.at);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(a);
    ctx.shadowColor = '#22e6ff';
    ctx.shadowBlur = 18;
    ctx.fillStyle = 'rgba(34,230,255,0.85)';
    ctx.fillRect(-(pad.length || 60) / 2, -CFG.TRACK_HALF_WIDTH + 6, pad.length || 60, CFG.TRACK_HALF_WIDTH * 2 - 12);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#e8fbff';
    ctx.beginPath();
    ctx.moveTo(-6, -22);
    ctx.lineTo(14, 0);
    ctx.lineTo(-6, 22);
    ctx.lineTo(2, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawStartLine(ctx, state) {
  const p = pointAt(state.track, 0, 0);
  const a = trackAngleAt(state.track, 0);
  const half = CFG.TRACK_HALF_WIDTH;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(a);
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 10; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#141210' : '#f5f2e8';
      ctx.fillRect(-9 + r * 9, -half + c * (half * 2 / 10), 9, half * 2 / 10);
    }
  }
  ctx.fillStyle = '#2c2620';
  ctx.fillRect(-26, -half - 16, 8, 14);
  ctx.fillRect(-26, half + 2, 8, 14);
  ctx.fillRect(-30, -half - 18, 16, 8);
  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.translate(-34, 0);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('DUSKLINE', 0, 0);
  ctx.restore();
  ctx.restore();
}

function drawSkidMarks(ctx, state) {
  for (const m of state.skidMarks || []) {
    ctx.strokeStyle = 'rgba(15,12,10,0.55)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (m.x1 !== undefined) {
      ctx.moveTo(m.x1, m.y1);
      ctx.lineTo(m.x2, m.y2);
    } else {
      const dx = Math.cos(m.angle) * 8;
      const dy = Math.sin(m.angle) * 8;
      ctx.moveTo(m.x - dx, m.y - dy);
      ctx.lineTo(m.x + dx, m.y + dy);
    }
    ctx.stroke();
  }
}

function drawCar(ctx, car) {
  const L = 68;
  const W = 32;
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(3, 5, L / 2, W / 2 + 2, 0, 0, TAU);
  ctx.fill();
  ctx.rotate(car.angle);
  ctx.fillStyle = '#141210';
  ctx.fillRect(-L / 2 + 4, -W / 2 - 3, 16, 7);
  ctx.fillRect(-L / 2 + 4, W / 2 - 4, 16, 7);
  ctx.fillRect(L / 2 - 20, -W / 2 - 3, 16, 7);
  ctx.fillRect(L / 2 - 20, W / 2 - 4, 16, 7);
  ctx.fillStyle = car.color;
  ctx.beginPath();
  if (car.nose === 'pointed') {
    ctx.moveTo(-L / 2 + 6, -W / 2);
    ctx.lineTo(L / 2 - 8, -W / 2);
    ctx.lineTo(L / 2 + 8, 0);
    ctx.lineTo(L / 2 - 8, W / 2);
    ctx.lineTo(-L / 2 + 6, W / 2);
    ctx.quadraticCurveTo(-L / 2 - 2, 0, -L / 2 + 6, -W / 2);
  } else if (car.nose === 'flat') {
    roundRectPath(ctx, -L / 2, -W / 2, L, W, 4);
  } else if (car.nose === 'rounded') {
    ctx.moveTo(-L / 2 + 4, -W / 2);
    ctx.lineTo(L / 2 - 14, -W / 2);
    ctx.quadraticCurveTo(L / 2 + 6, -W / 2, L / 2 + 6, 0);
    ctx.quadraticCurveTo(L / 2 + 6, W / 2, L / 2 - 14, W / 2);
    ctx.lineTo(-L / 2 + 4, W / 2);
    ctx.quadraticCurveTo(-L / 2 - 2, 0, -L / 2 + 4, -W / 2);
  } else {
    ctx.moveTo(-L / 2 + 6, -(W / 2 + 3));
    ctx.lineTo(L / 2 - 4, -(W / 2 + 3));
    ctx.lineTo(L / 2 + 2, -(W / 2 - 6));
    ctx.lineTo(L / 2 + 2, W / 2 - 6);
    ctx.lineTo(L / 2 - 4, W / 2 + 3);
    ctx.lineTo(-L / 2 + 6, W / 2 + 3);
    ctx.quadraticCurveTo(-L / 2 - 2, 0, -L / 2 + 6, -(W / 2 + 3));
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(20,16,14,0.85)';
  roundRectPath(ctx, -8, -9, 22, 18, 6);
  ctx.fill();
  ctx.fillStyle = car.nose === 'wide' ? '#141210' : 'rgba(20,16,14,0.9)';
  const spoilerW = car.nose === 'wide' ? W + 16 : W + 2;
  ctx.fillRect(-L / 2 - 2, -spoilerW / 2, 7, spoilerW);
  if (car.isPlayer) {
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, -L / 2 - 3, -W / 2 - 3, L + 8, W + 6, 8);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCars(ctx, state) {
  for (const car of state.cars) drawCar(ctx, car);
}

function drawParticles(ctx, state) {
  for (const p of state.particles || []) {
    const t = p.maxLife ? Math.max(0, p.life / p.maxLife) : 1;
    if (p.kind === 'smoke') {
      const r = p.radius || p.size || 12;
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      g.addColorStop(0, 'rgba(225,225,225,' + (0.28 * t).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(225,225,225,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, TAU);
      ctx.fill();
    } else if (p.kind === 'dust') {
      ctx.fillStyle = 'rgba(198,178,138,' + (0.35 * t).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius || p.size || 6, 0, TAU);
      ctx.fill();
    } else if (p.kind === 'spark') {
      ctx.strokeStyle = 'rgba(255,217,74,' + t.toFixed(3) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - (p.vx || 0) * 0.05, p.y - (p.vy || 0) * 0.05);
      ctx.stroke();
    } else if (p.kind === 'flash') {
      const r = p.radius || p.size || 18;
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      g.addColorStop(0, 'rgba(255,244,180,' + (0.8 * t).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(255,244,180,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, TAU);
      ctx.fill();
    }
  }
}

function drawFlag(ctx, state) {
  if (state.screen !== 'finished') return;
  const p = pointAt(state.track, 0, CFG.TRACK_HALF_WIDTH + 22);
  const wave = Math.sin(state.raceTime * 3);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.strokeStyle = '#2c2620';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -46);
  ctx.stroke();
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 4; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#141210' : '#f5f2e8';
      ctx.fillRect(2 + c * 9, -46 + r * 10 + wave * (c + 1), 9, 10);
    }
  }
  ctx.restore();
}

function drawSpeedLines(ctx, state, width, height) {
  const player = playerCar(state);
  if (!player || kmh(player.speed) <= 200) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.20)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 10; i++) {
    const edge = i % 2 === 0;
    const x = edge ? 6 + (i * 37) % 60 : width - 6 - (i * 53) % 60;
    const y = (i * 173) % height;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + 46);
    ctx.stroke();
  }
  ctx.restore();
}

function drawHUD(ctx, state, width, height) {
  const player = playerCar(state);
  const pos = playerPosition(state);
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(255,248,235,0.88)';
  roundRectPath(ctx, 16, 16, 250, 132, 10);
  ctx.fill();
  ctx.fillStyle = '#1d1712';
  ctx.textAlign = 'left';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText('LAP ' + state.lap + '/' + CFG.LAP_COUNT, 32, 58);
  ctx.textAlign = 'right';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText('P' + pos, 250, 56);
  ctx.textAlign = 'left';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('TIME ' + fmtTime(state.raceTime), 32, 94);
  ctx.fillText('BEST ' + fmtTime(state.bestLap), 32, 124);
  const mw = 190;
  const mh = 130;
  const mx = width - mw - 16;
  const my = 16;
  ctx.fillStyle = 'rgba(255,248,235,0.88)';
  roundRectPath(ctx, mx, my, mw, mh, 10);
  ctx.fill();
  const pts = state.track.points;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const scale = Math.min((mw - 28) / (maxX - minX), (mh - 28) / (maxY - minY));
  const ox = mx + mw / 2 - ((minX + maxX) / 2) * scale;
  const oy = my + mh / 2 - ((minY + maxY) / 2) * scale;
  ctx.strokeStyle = '#3a332c';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(pts[0].x * scale + ox, pts[0].y * scale + oy);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x * scale + ox, pts[i].y * scale + oy);
  ctx.closePath();
  ctx.stroke();
  for (const car of state.cars) {
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(car.x * scale + ox, car.y * scale + oy, car.isPlayer ? 5 : 4, 0, TAU);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(car.x * scale + ox, car.y * scale + oy, 6, 0, TAU);
      ctx.stroke();
    }
  }
  const sw = 210;
  const sh = 88;
  const sx = width - sw - 16;
  const sy = height - sh - 16;
  ctx.fillStyle = 'rgba(255,248,235,0.88)';
  roundRectPath(ctx, sx, sy, sw, sh, 10);
  ctx.fill();
  ctx.fillStyle = '#1d1712';
  ctx.textAlign = 'left';
  ctx.font = 'bold 46px system-ui, sans-serif';
  const speedText = String(Math.round(kmh(player ? player.speed : 0)));
  ctx.fillText(speedText, sx + 18, sy + 54);
  const numW = ctx.measureText(speedText).width;
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('km/h', sx + 18 + numW + 10, sy + 54);
  ctx.restore();
}

function drawCountdown(ctx, state, width, height) {
  const lit = Math.max(0, Math.min(3, Math.ceil(state.countdown)));
  const cy = 120;
  for (let i = 0; i < 3; i++) {
    const cx = width / 2 + (i - 1) * 76;
    ctx.save();
    if (i < lit) {
      ctx.shadowColor = '#e5322b';
      ctx.shadowBlur = 22;
      ctx.fillStyle = '#e5322b';
    } else {
      ctx.fillStyle = '#3a2a28';
    }
    ctx.beginPath();
    ctx.arc(cx, cy, 26, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  if (state.countdown <= 0) {
    ctx.save();
    ctx.fillStyle = '#2fae4e';
    ctx.font = 'bold 54px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GO!', width / 2, cy + 20);
    ctx.restore();
  }
}

function drawTitle(ctx, state, width, height) {
  const pw = 620;
  const ph = 330;
  const px = (width - pw) / 2;
  const py = 48;
  ctx.save();
  ctx.fillStyle = 'rgba(20,12,28,0.74)';
  roundRectPath(ctx, px, py, pw, ph, 14);
  ctx.fill();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 3;
  roundRectPath(ctx, px, py, pw, ph, 14);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.fillText('DUSKLINE', width / 2, py + 80);
  ctx.fillStyle = '#f5efe2';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText('GRAND PRIX', width / 2, py + 126);
  ctx.font = '22px system-ui, sans-serif';
  ctx.fillText('3 laps — beat the field', width / 2, py + 166);
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText('Up / W accelerate · Down / S brake · Left / Right steer · Space drift', width / 2, py + 206);
  ctx.fillText('R restart · M mute', width / 2, py + 234);
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('Click or press Enter to race', width / 2, py + 278);
  if (state.startLight) {
    const ly = py + ph + 64;
    ctx.save();
    ctx.shadowColor = '#e5322b';
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#e5322b';
    ctx.beginPath();
    ctx.arc(width / 2, ly, 24, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawBanner(ctx, state, width, height) {
  ctx.save();
  ctx.fillStyle = 'rgba(20,12,28,0.72)';
  roundRectPath(ctx, width / 2 - 170, height / 2 - 150, 340, 64, 12);
  ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 38px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(state.message, width / 2, height / 2 - 106);
  ctx.restore();
}

function drawResults(ctx, state, width, height) {
  const sorted = [...state.cars].sort((a, b) => (a.totalTime || Infinity) - (b.totalTime || Infinity));
  const player = playerCar(state);
  const place = sorted.indexOf(player) + 1;
  const winner = sorted[0];
  const pw = Math.min(width * 0.55, 520);
  const px = 24;
  const py = 172;
  const rowH = 34;
  const ph = 96 + sorted.length * rowH + 40;
  ctx.save();
  ctx.fillStyle = 'rgba(255,248,235,0.93)';
  roundRectPath(ctx, px, py, pw, ph, 12);
  ctx.fill();
  ctx.fillStyle = '#1d1712';
  ctx.textAlign = 'left';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('P' + place + ' — RACE COMPLETE', px + 20, py + 38);
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('TOTAL ' + fmtTime(player.totalTime) + '   BEST ' + fmtTime(state.bestLap), px + 20, py + 68);
  ctx.font = '20px system-ui, sans-serif';
  sorted.forEach((car, i) => {
    const y = py + 96 + i * rowH;
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(px + 30, y - 6, 7, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#1d1712';
    ctx.textAlign = 'left';
    ctx.fillText((i + 1) + '. ' + car.name, px + 46, y);
    ctx.textAlign = 'right';
    if (i === 0) {
      ctx.fillText('Winner', px + pw - 20, y);
    } else {
      const gap = (car.totalTime || 0) - (winner.totalTime || 0);
      ctx.fillText('+' + gap.toFixed(1) + 's', px + pw - 20, y);
    }
  });
  ctx.textAlign = 'left';
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillStyle = '#5a5148';
  ctx.fillText('Race again (R)', px + 20, py + ph - 14);
  ctx.restore();
}

export function render(ctx, state, view, width, height) {
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#2b1a4e');
  sky.addColorStop(0.45, '#7a2d5e');
  sky.addColorStop(0.75, '#e2603f');
  sky.addColorStop(1, '#f7a44a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.scale(view.zoom, view.zoom);
  ctx.translate(-view.x, -view.y);
  drawGrass(ctx, state, view, width, height);
  drawLake(ctx, state);
  drawTrack(ctx, state);
  drawBoostPads(ctx, state);
  drawStartLine(ctx, state);
  drawSkidMarks(ctx, state);
  drawCars(ctx, state);
  drawParticles(ctx, state);
  drawFlag(ctx, state);
  ctx.restore();

  drawSpeedLines(ctx, state, width, height);
  if (state.screen === 'title') drawTitle(ctx, state, width, height);
  if (state.screen === 'countdown') drawCountdown(ctx, state, width, height);
  if (state.screen === 'racing' || state.screen === 'countdown' || state.screen === 'finished') {
    drawHUD(ctx, state, width, height);
  }
  if (state.screen === 'racing' && state.message) drawBanner(ctx, state, width, height);
  if (state.screen === 'finished') drawResults(ctx, state, width, height);
}
