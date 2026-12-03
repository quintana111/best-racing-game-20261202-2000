// Centreline math for the Duskline circuit.
// The track is a smooth closed Catmull-Rom spline through the control
// points, densely sampled once at build time. Cars are located by
// (progress along the loop, lateral offset from the centreline).

import { TRACK_HALF_WIDTH } from './config.js';

const SAMPLES_PER_SEGMENT = 48;

// Catmull-Rom interpolation between p1 and p2, with p0 and p3 as the
// neighbouring control points. t runs 0..1 along the segment.
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t
      + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
      + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    y: 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t
      + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
      + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  };
}

// Build the sampled track from closed-loop control points.
// Returns { points, cumLen, length, halfWidth } where points[i] is
// {x, y, angle} and cumLen[i] is the arc length up to that sample.
export function buildTrack(points, halfWidth = TRACK_HALF_WIDTH) {
  const n = points.length;
  const samples = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s++) {
      samples.push(catmullRom(p0, p1, p2, p3, s / SAMPLES_PER_SEGMENT));
    }
  }
  // Heading of each sample, from the next sample (wraps around).
  const m = samples.length;
  const pts = samples.map((p, i) => {
    const q = samples[(i + 1) % m];
    return { x: p.x, y: p.y, angle: Math.atan2(q.y - p.y, q.x - p.x) };
  });
  // Cumulative arc length.
  const cumLen = [0];
  for (let i = 1; i < m; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    cumLen.push(cumLen[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const closing = Math.hypot(pts[0].x - pts[m - 1].x, pts[0].y - pts[m - 1].y);
  const length = cumLen[m - 1] + closing;
  return { points: pts, cumLen, length, halfWidth };
}

function wrapProgress(p) {
  p %= 1;
  return p < 0 ? p + 1 : p;
}

// Locate (x, y) against the centreline.
// Returns { progress (0..1), lateral (signed px, + = left of travel),
// distance (px to the nearest sample) }.
export function nearestOnTrack(track, x, y) {
  const pts = track.points;
  let best = -1;
  let bestD2 = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const dx = pts[i].x - x;
    const dy = pts[i].y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = i;
    }
  }
  const p = pts[best];
  const ahead = pts[(best + 1) % pts.length];
  // Project onto the short segment best -> ahead for sub-sample accuracy.
  const segX = ahead.x - p.x;
  const segY = ahead.y - p.y;
  const segLen2 = segX * segX + segY * segY || 1;
  let t = ((x - p.x) * segX + (y - p.y) * segY) / segLen2;
  t = Math.max(0, Math.min(1, t));
  const segLen = Math.sqrt(segLen2);
  const along = track.cumLen[best] + t * segLen;
  const progress = wrapProgress(along / track.length);
  // Signed lateral: cross product of travel direction and offset.
  const px = p.x + t * segX;
  const py = p.y + t * segY;
  const ox = x - px;
  const oy = y - py;
  const ux = segX / segLen;
  const uy = segY / segLen;
  const lateral = ux * oy - uy * ox;
  return { progress, lateral, distance: Math.sqrt(bestD2) };
}

// World position at a given progress and lateral offset.
// Returns { x, y, angle } with angle the centreline heading.
export function pointAt(track, progress, lateral = 0) {
  const p = wrapProgress(progress);
  const target = p * track.length;
  const pts = track.points;
  const cum = track.cumLen;
  // Binary search the sample whose arc length brackets the target.
  let lo = 0;
  let hi = pts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cum[mid] <= target) lo = mid;
    else hi = mid - 1;
  }
  const i = lo;
  const j = (i + 1) % pts.length;
  const span = (j === 0 ? track.length : cum[j]) - cum[i];
  const f = span > 0 ? (target - cum[i]) / span : 0;
  const a = pts[i];
  const b = pts[j];
  const x = a.x + (b.x - a.x) * f;
  const y = a.y + (b.y - a.y) * f;
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  // Lateral offset is applied to the left of the heading.
  const nx = -Math.sin(angle);
  const ny = Math.cos(angle);
  return { x: x + nx * lateral, y: y + ny * lateral, angle };
}

// A point on the ideal racing line: pulled toward the inside of each
// corner, so the AI cuts the apex instead of hugging the centreline.
export function racingLinePoint(track, progress) {
  const ahead = pointAt(track, progress, 0);
  const further = pointAt(track, progress + 0.02, 0);
  // Curvature sign from the change in heading over the look-ahead.
  let turn = further.angle - ahead.angle;
  while (turn > Math.PI) turn -= 2 * Math.PI;
  while (turn < -Math.PI) turn += 2 * Math.PI;
  // Inside of a left turn is +lateral, of a right turn -lateral.
  const inside = Math.max(-1, Math.min(1, turn * 9));
  const cut = inside * track.halfWidth * 0.42;
  return pointAt(track, progress, cut);
}

// Centreline heading angle at a progress value.
export function trackAngleAt(track, progress) {
  return pointAt(track, progress, 0).angle;
}
