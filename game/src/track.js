// EMBERLINE GP — track geometry: a closed Catmull-Rom spline through TRACK_POINTS.
// One job: turn control points into a drivable loop and answer position queries.
// Everything here is DOM-free so Node can import it for the headless AI-vs-AI sim.

import { TRACK_POINTS, TRACK, clamp, angleDiff } from './config.js';

// ---- Catmull-Rom sampling -------------------------------------------------

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildSamples() {
  const pts = TRACK_POINTS;
  const n = pts.length;
  const per = TRACK.samplesPerSegment;
  const raw = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let j = 0; j < per; j++) {
      raw.push(catmullRom(p0, p1, p2, p3, j / per));
    }
  }
  // Cumulative arc length, so `s` is true progress (0..1) along the loop.
  const samples = [];
  let total = 0;
  for (let i = 0; i < raw.length; i++) {
    const next = raw[(i + 1) % raw.length];
    const dx = next[0] - raw[i][0];
    const dy = next[1] - raw[i][1];
    const segLen = Math.hypot(dx, dy);
    samples.push({ x: raw[i][0], y: raw[i][1], dist: total, segLen });
    total += segLen;
  }
  // Heading + curvature per sample (from neighbours, wrapped).
  const m = samples.length;
  for (let i = 0; i < m; i++) {
    const a = samples[(i - 1 + m) % m];
    const b = samples[(i + 1) % m];
    const s = samples[i];
    s.angle = Math.atan2(b.y - a.y, b.x - a.x);
    const a1 = Math.atan2(s.y - a.y, s.x - a.x);
    const a2 = Math.atan2(b.y - s.y, b.x - s.x);
    const turn = Math.abs(angleDiff(a2, a1));
    const span = (s.segLen + samples[(i + 1) % m].segLen) / 2 || 1;
    s.curvature = turn / span;
    s.s = s.dist / total;
  }
  return { samples, total };
}

const { samples, total } = buildSamples();

export const LENGTH = total;
export const WIDTH = TRACK.width;
export const HALF_WIDTH = TRACK.halfWidth;
export const SAMPLE_COUNT = samples.length;

// ---- Queries ---------------------------------------------------------------

// Point on the centreline at progress s (0..1, wraps).
export function pointAt(s) {
  const wrapped = ((s % 1) + 1) % 1;
  const target = wrapped * total;
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].dist <= target) lo = mid;
    else hi = mid - 1;
  }
  const a = samples[lo];
  const b = samples[(lo + 1) % samples.length];
  const span = b.dist > a.dist ? b.dist - a.dist : total - a.dist + b.dist;
  const t = span > 0 ? clamp((target - a.dist) / span, 0, 1) : 0;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: a.angle,
    curvature: a.curvature,
    s: wrapped,
  };
}

// Nearest centreline sample to (x, y): progress, signed lateral offset
// (positive = left of travel direction), curvature, and distance to centreline.
export function nearest(x, y) {
  // Coarse pass: every 4th sample, then refine around the best.
  let best = -1;
  let bestD2 = Infinity;
  for (let i = 0; i < samples.length; i += 4) {
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = i;
    }
  }
  const m = samples.length;
  for (let k = -4; k <= 4; k++) {
    const i = (best + k + m) % m;
    const dx = samples[i].x - x;
    const dy = samples[i].y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = i;
    }
  }
  const s = samples[best];
  const dx = x - s.x;
  const dy = y - s.y;
  // Lateral offset: cross product of tangent and offset vector.
  const lateral = -Math.sin(s.angle) * dx + Math.cos(s.angle) * dy;
  return {
    s: s.s,
    lateral,
    curvature: s.curvature,
    dist: Math.sqrt(bestD2),
    angle: s.angle,
    x: s.x,
    y: s.y,
  };
}

export function isOffTrack(x, y) {
  return Math.abs(nearest(x, y).lateral) > HALF_WIDTH - 6;
}

// Start/finish pose: grid slots behind the line, two rows of three.
export function gridSlot(index) {
  const start = pointAt(0);
  const row = Math.floor(index / 3);
  const col = index % 3;
  const back = 66 + row * 52;
  const side = (col - 1) * 44;
  const dx = Math.cos(start.angle);
  const dy = Math.sin(start.angle);
  return {
    x: start.x - dx * back - dy * side,
    y: start.y - dy * back + dx * side,
    angle: start.angle,
  };
}

// Track outline polylines (outer/inner edge) for rendering + minimap.
export function edgePolylines() {
  const outer = [];
  const inner = [];
  for (const s of samples) {
    const nx = -Math.sin(s.angle);
    const ny = Math.cos(s.angle);
    outer.push([s.x + nx * HALF_WIDTH, s.y + ny * HALF_WIDTH]);
    inner.push([s.x - nx * HALF_WIDTH, s.y - ny * HALF_WIDTH]);
  }
  return { outer, inner, samples };
}

// Sanity: the loop must not cross itself — minimum distance between
// non-adjacent samples must stay well above the track width.
export function selfIntersectionGap() {
  let min = Infinity;
  const m = samples.length;
  for (let i = 0; i < m; i += 2) {
    for (let j = i + 30; j < m - 30 + i; j += 2) {
      const k = j % m;
      if (Math.abs(k - i) < 30 || Math.abs(k - i) > m - 30) continue;
      const d = Math.hypot(samples[i].x - samples[k].x, samples[i].y - samples[k].y);
      if (d < min) min = d;
    }
  }
  return min;
}
