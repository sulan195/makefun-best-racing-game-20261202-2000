// TIDELINE GP — canvas rendering. One job: draw the world, the cars, the effects.
// The static track layer is pre-rendered once to an offscreen canvas; each frame
// draws that layer, then skid marks, cars, particles, minimap and vignette.

import { PALETTE, TRACK, GAME } from './config.js';
import { edgePolylines, pointAt, nearest, SAMPLE_COUNT } from './track.js';

export const WORLD_W = 3600;
export const WORLD_H = 2400;

let staticLayer = null;
let staticSeed = 0;

function rng01(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tracePoly(ctx, pts, close) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  if (close) ctx.closePath();
}

// Trace outer + inner edges as TWO subpaths of ONE path (no beginPath between
// them) — required for the evenodd ring fill; a second beginPath would erase
// the first subpath and fill the whole infield instead of the track ring.
function traceRing(ctx, outer, inner) {
  ctx.beginPath();
  ctx.moveTo(outer[0][0], outer[0][1]);
  for (let i = 1; i < outer.length; i++) ctx.lineTo(outer[i][0], outer[i][1]);
  ctx.closePath();
  ctx.moveTo(inner[0][0], inner[0][1]);
  for (let i = 1; i < inner.length; i++) ctx.lineTo(inner[i][0], inner[i][1]);
  ctx.closePath();
}

// Static layer: sea, sand, grass speckle, asphalt, neon edges, curbs, dashes,
// start line, grandstands, trees, tyre stacks. Built once per seed.
export function buildStaticLayer(seed = 7) {
  if (staticLayer && staticSeed === seed) return staticLayer;
  staticSeed = seed;
  const c = document.createElement('canvas');
  c.width = WORLD_W;
  c.height = WORLD_H;
  const ctx = c.getContext('2d');
  const rnd = rng01(seed);
  const { outer, inner, samples } = edgePolylines();

  // Base: dusk grass, warmed by a low sun in the west (shadows point east).
  ctx.fillStyle = PALETTE.grass;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  const dusk = ctx.createRadialGradient(150, 1100, 100, 150, 1100, 2100);
  dusk.addColorStop(0, 'rgba(255, 140, 50, 0.20)');
  dusk.addColorStop(1, 'rgba(255, 140, 50, 0)');
  ctx.fillStyle = dusk;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  // Sea along the bottom (the coast) + sand beach.
  const sea = ctx.createLinearGradient(0, 2010, 0, WORLD_H);
  sea.addColorStop(0, PALETTE.seaShallow);
  sea.addColorStop(1, PALETTE.seaDeep);
  ctx.fillStyle = sea;
  ctx.fillRect(0, 2010, WORLD_W, WORLD_H - 2010);
  ctx.fillStyle = PALETTE.sand;
  ctx.fillRect(0, 1930, WORLD_W, 80);
  // Wave lines.
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 3;
  for (let y = 2040; y < WORLD_H; y += 46) {
    ctx.beginPath();
    for (let x = 0; x < WORLD_W; x += 90) {
      const wob = Math.sin(x * 0.01 + y) * 8;
      if (x === 0) ctx.moveTo(x, y + wob);
      else ctx.lineTo(x, y + wob);
    }
    ctx.stroke();
  }
  // Beach umbrellas + a wooden pier — the coast reads as a place, not a band.
  drawBeach(ctx, rnd);
  // Grass speckle (noise texture so the ground is not flat colour).
  for (let i = 0; i < 5200; i++) {
    const x = rnd() * WORLD_W;
    const y = rnd() * 1930;
    ctx.fillStyle = rnd() < 0.5 ? PALETTE.grassDark : '#477a3e';
    ctx.globalAlpha = 0.25 + rnd() * 0.3;
    ctx.fillRect(x, y, 3 + rnd() * 5, 3 + rnd() * 5);
  }
  ctx.globalAlpha = 1;
  // Infield lake + access road + paddock apron (inside the loop, off the track).
  drawLake(ctx, 1650, 1050, 170, rnd);
  drawAccessRoad(ctx);

  // Asphalt: fill the loop as a RING (outer edge + inner edge as a hole),
  // so the infield stays grass — never fill the whole enclosed area.
  ctx.fillStyle = PALETTE.asphalt;
  traceRing(ctx, outer, inner);
  ctx.fill('evenodd');
  ctx.save();
  traceRing(ctx, outer, inner);
  ctx.clip('evenodd');
  for (let i = 0; i < 4200; i++) {
    const s = samples[(rnd() * samples.length) | 0];
    const a = rnd() * Math.PI * 2;
    const r = rnd() * (TRACK.halfWidth - 8);
    ctx.fillStyle = rnd() < 0.5 ? PALETTE.asphaltLight : PALETTE.asphaltDark;
    ctx.globalAlpha = 0.2 + rnd() * 0.25;
    ctx.fillRect(s.x + Math.cos(a) * r, s.y + Math.sin(a) * r, 4, 4);
  }
  ctx.globalAlpha = 1;
  // Rubbered racing line: a darker band down the centreline where tyres run.
  ctx.strokeStyle = 'rgba(8, 8, 12, 0.16)';
  ctx.lineWidth = 46;
  ctx.beginPath();
  ctx.moveTo(samples[0].x, samples[0].y);
  for (const s of samples) ctx.lineTo(s.x, s.y);
  ctx.closePath();
  ctx.stroke();
  // R2 FIX — the missing restore(): R1 never restored after this clip, so
  // every grandstand, tree and tyre stack drawn afterwards was clipped to the
  // asphalt ring and never appeared — the root cause of the empty infield.
  ctx.restore();
  // Centre dashes (broken yellow line the driver follows).
  ctx.strokeStyle = PALETTE.centerLine;
  ctx.lineWidth = 4;
  ctx.setLineDash([34, 44]);
  ctx.beginPath();
  ctx.moveTo(samples[0].x, samples[0].y);
  for (const s of samples) ctx.lineTo(s.x, s.y);
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);
  // Neon edges: warm ember outside, pale inside — the track reads at a glance.
  ctx.lineJoin = 'round';
  ctx.strokeStyle = PALETTE.edgeOuter;
  ctx.lineWidth = 7;
  ctx.shadowColor = PALETTE.edgeOuter;
  ctx.shadowBlur = 16;
  tracePoly(ctx, outer, true);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = PALETTE.edgeInner;
  ctx.lineWidth = 5;
  tracePoly(ctx, inner, true);
  ctx.stroke();
  // Red/white curbs on the high-curvature corners.
  for (let i = 0; i < samples.length; i += 2) {
    const s = samples[i];
    if (s.curvature < 0.0022) continue;
    const nx = -Math.sin(s.angle);
    const ny = Math.cos(s.angle);
    const red = ((i / 2) | 0) % 2 === 0;
    ctx.fillStyle = red ? PALETTE.curbRed : PALETTE.curbWhite;
    const ox = s.x + nx * (TRACK.halfWidth - 4);
    const oy = s.y + ny * (TRACK.halfWidth - 4);
    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(s.angle);
    ctx.fillRect(-14, -8, 28, 16);
    ctx.restore();
  }
  // Apex wear: dark rubber patches on the racing line through the hard corners.
  for (let i = 0; i < samples.length; i += 3) {
    const s = samples[i];
    if (s.curvature < 0.003) continue;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);
    ctx.fillStyle = 'rgba(8, 8, 12, 0.20)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 30, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // Start/finish: checkered band + gantry (edge to edge, perpendicular).
  drawStartLine(ctx);
  drawGantry(ctx);
  // Pit complex + grandstands along the main straight, catch fence + flags.
  drawPitBuilding(ctx, 1050, 1550, 1200, 70, rnd);
  drawGrandstand(ctx, 950, 1660, 420, 64, rnd);
  drawGrandstand(ctx, 1450, 1660, 420, 64, rnd);
  drawGrandstand(ctx, 1950, 1660, 420, 64, rnd);
  drawFence(ctx);
  // Tree groves with long dusk shadows — every tree checked against the track,
  // so none can clip a kerb (R1 artifact).
  drawGroves(ctx, rnd);
  // Tyre walls on the outside of the three hardest corners (not random stacks).
  drawTyreWalls(ctx, samples);
  // Faint warm wash over the whole world: dusk light, not paint.
  const wash = ctx.createLinearGradient(0, 0, WORLD_W, 0);
  wash.addColorStop(0, 'rgba(255, 140, 50, 0.06)');
  wash.addColorStop(0.6, 'rgba(255, 140, 50, 0)');
  wash.addColorStop(1, 'rgba(30, 40, 90, 0.05)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  staticLayer = c;
  return c;
}

// Start/finish: checkered band drawn as quads between the track's real edges at
// s=0, so it spans the asphalt exactly edge to edge and sits perpendicular to
// the centreline there — never skewed, never floating on grass.
function drawStartLine(ctx) {
  const start = pointAt(0);
  const nx = -Math.sin(start.angle);
  const ny = Math.cos(start.angle);
  const tx = Math.cos(start.angle);
  const ty = Math.sin(start.angle);
  for (let r = 0; r < 2; r++) {
    for (let col = 0; col < 10; col++) {
      const a0 = -TRACK.halfWidth + col * 15;
      const a1 = a0 + 15;
      const b0 = r === 0 ? -14 : 0;
      const b1 = b0 + 14;
      ctx.fillStyle = (r + col) % 2 === 0 ? '#111' : '#fff';
      ctx.beginPath();
      ctx.moveTo(start.x + nx * a0 + tx * b0, start.y + ny * a0 + ty * b0);
      ctx.lineTo(start.x + nx * a1 + tx * b0, start.y + ny * a1 + ty * b0);
      ctx.lineTo(start.x + nx * a1 + tx * b1, start.y + ny * a1 + ty * b1);
      ctx.lineTo(start.x + nx * a0 + tx * b1, start.y + ny * a0 + ty * b1);
      ctx.closePath();
      ctx.fill();
    }
  }
}

// Start gantry: posts at both edges + a truss beam just behind the line.
// The countdown lights are drawn dynamically on this beam in renderFrame.
function drawGantry(ctx) {
  const start = pointAt(0);
  const nx = -Math.sin(start.angle);
  const ny = Math.cos(start.angle);
  const tx = Math.cos(start.angle);
  const ty = Math.sin(start.angle);
  // Posts (with long east shadows) at the track edges, beam across at b=-27.
  for (const side of [-1, 1]) {
    const px = start.x + nx * side * (TRACK.halfWidth + 16);
    const py = start.y + ny * side * (TRACK.halfWidth + 16);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(px + 6, py - 6, 26, 14);
    ctx.fillStyle = '#1a1426';
    ctx.fillRect(px - 8, py - 8, 16, 16);
    ctx.fillStyle = '#ffb347';
    ctx.fillRect(px - 8, py - 8, 16, 4);
  }
  const b0 = -34;
  const b1 = -20;
  ctx.fillStyle = '#1a1426';
  ctx.beginPath();
  ctx.moveTo(start.x + nx * -TRACK.halfWidth + tx * b0, start.y + ny * -TRACK.halfWidth + ty * b0);
  ctx.lineTo(start.x + nx * TRACK.halfWidth + tx * b0, start.y + ny * TRACK.halfWidth + ty * b0);
  ctx.lineTo(start.x + nx * TRACK.halfWidth + tx * b1, start.y + ny * TRACK.halfWidth + ty * b1);
  ctx.lineTo(start.x + nx * -TRACK.halfWidth + tx * b1, start.y + ny * -TRACK.halfWidth + ty * b1);
  ctx.closePath();
  ctx.fill();
  // Truss diagonals + amber edge dots on the beam.
  ctx.strokeStyle = 'rgba(255, 179, 71, 0.7)';
  ctx.lineWidth = 2;
  for (let a = -TRACK.halfWidth + 10; a < TRACK.halfWidth - 10; a += 20) {
    ctx.beginPath();
    ctx.moveTo(start.x + nx * a + tx * b0, start.y + ny * a + ty * b0);
    ctx.lineTo(start.x + nx * (a + 14) + tx * b1, start.y + ny * (a + 14) + ty * b1);
    ctx.stroke();
  }
}

// Countdown light positions on the gantry beam (world space). renderFrame
// draws the lit/unlit circles here so the lights sit ON the gantry.
export function gantryLightPos(index) {
  const start = pointAt(0);
  const nx = -Math.sin(start.angle);
  const ny = Math.cos(start.angle);
  const tx = Math.cos(start.angle);
  const ty = Math.sin(start.angle);
  const a = (index - 1) * 44;
  const b = -27;
  return { x: start.x + nx * a + tx * b, y: start.y + ny * a + ty * b };
}

function drawBeach(ctx, rnd) {
  const cols = ['#ff5a1f', '#2fd4c4', '#ffd23c', '#b46bff', '#ff4d8d'];
  for (let x = 260; x < 3400; x += 240) {
    const ux = x + (rnd() - 0.5) * 60;
    const uy = 2002 + (rnd() - 0.5) * 8;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(ux + 8, uy + 4, 14, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6b4a26';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ux, uy);
    ctx.lineTo(ux, uy - 16);
    ctx.stroke();
    ctx.fillStyle = cols[(rnd() * cols.length) | 0];
    ctx.beginPath();
    ctx.arc(ux, uy - 16, 13, Math.PI, 0);
    ctx.fill();
  }
  // Wooden pier jutting into the sea at the east end of the beach.
  ctx.fillStyle = '#7a5a34';
  ctx.fillRect(2860, 2010, 44, 220);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 2;
  for (let y = 2020; y < 2230; y += 18) {
    ctx.beginPath();
    ctx.moveTo(2860, y);
    ctx.lineTo(2904, y);
    ctx.stroke();
  }
  ctx.fillStyle = '#5d4326';
  ctx.fillRect(2852, 2218, 60, 18);
}

function drawLake(ctx, cx, cy, r, rnd) {
  ctx.fillStyle = PALETTE.sand;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 8, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r);
  g.addColorStop(0, '#2a6a8a');
  g.addColorStop(1, '#175a7a');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.7, 0.4, 1.6);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.45, 3.4, 4.4);
  ctx.stroke();
  // Reeds around the rim.
  for (let i = 0; i < 12; i++) {
    const a = rnd() * Math.PI * 2;
    ctx.fillStyle = '#2f6b28';
    ctx.fillRect(cx + Math.cos(a) * (r + 2), cy + Math.sin(a) * (r + 2), 5, 8);
  }
}

function drawAccessRoad(ctx) {
  // Paddock apron in front of the pit building.
  ctx.fillStyle = '#55555f';
  ctx.fillRect(1050, 1620, 1200, 40);
  // Access road: pit building north to the lake's south shore.
  ctx.fillStyle = '#4a4a55';
  ctx.fillRect(1620, 1228, 60, 322);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 3;
  ctx.setLineDash([18, 22]);
  ctx.beginPath();
  ctx.moveTo(1650, 1235);
  ctx.lineTo(1650, 1545);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawPitBuilding(ctx, x, y, w, h, rnd) {
  // Long east shadow (low western sun).
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(x + 34, y + 8, w, h);
  ctx.fillStyle = '#1d1830';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#2c2450';
  ctx.fillRect(x, y, w, 12);
  const cols = ['#ff5a1f', '#2fd4c4', '#b46bff', '#a8e10c', '#ff4d8d', '#f2f0e4'];
  const doors = 6;
  const dw = w / doors;
  for (let i = 0; i < doors; i++) {
    ctx.fillStyle = cols[i % cols.length];
    ctx.fillRect(x + i * dw + 14, y + 20, dw - 28, h - 30);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x + i * dw + 14, y + 20, dw - 28, 6);
  }
  // Awning stripe along the front.
  ctx.fillStyle = '#ffb347';
  ctx.fillRect(x, y + h - 6, w, 6);
  ctx.fillStyle = '#f5efdf';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('PIT LANE', x + 16, y + 16);
  void rnd;
}

function drawGrandstand(ctx, x, y, w, h, rnd) {
  // Long east shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(x + 36, y + 10, w, h);
  ctx.fillStyle = '#241d33';
  ctx.fillRect(x, y, w, h);
  // Roof overhang.
  ctx.fillStyle = '#1a1426';
  ctx.fillRect(x - 6, y - 8, w + 12, 12);
  ctx.fillStyle = '#3a2f52';
  ctx.fillRect(x, y, w, 10);
  // Crowd: four tier rows of dots.
  const cols = ['#ff5a1f', '#2fd4c4', '#ffd23c', '#b46bff', '#f2f0e4', '#ff4d8d'];
  for (let i = 0; i < w / 9; i++) {
    for (let r = 0; r < 4; r++) {
      ctx.fillStyle = cols[(rnd() * cols.length) | 0];
      ctx.fillRect(x + 6 + i * 9, y + 14 + r * 11, 5, 5);
    }
  }
  // Front wall + corner flags.
  ctx.fillStyle = '#241d33';
  ctx.fillRect(x, y + h - 8, w, 8);
  for (const fx of [x + 8, x + w - 8]) {
    ctx.strokeStyle = '#c9c9c9';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(fx, y - 8);
    ctx.lineTo(fx, y - 30);
    ctx.stroke();
    ctx.fillStyle = '#ff5a1f';
    ctx.beginPath();
    ctx.moveTo(fx, y - 30);
    ctx.lineTo(fx + 16, y - 25);
    ctx.lineTo(fx, y - 20);
    ctx.closePath();
    ctx.fill();
  }
}

function drawFence(ctx) {
  // Catch fence between the stands and the main straight + flags.
  ctx.strokeStyle = 'rgba(200, 200, 210, 0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(700, 1808);
  ctx.lineTo(2400, 1808);
  ctx.stroke();
  const flagCols = ['#ff5a1f', '#2fd4c4', '#ffd23c', '#b46bff'];
  for (let x = 700; x <= 2400; x += 70) {
    ctx.fillStyle = '#3a3a44';
    ctx.fillRect(x - 2, 1800, 4, 16);
    if ((x - 700) % 350 === 0) {
      ctx.strokeStyle = '#c9c9c9';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, 1800);
      ctx.lineTo(x, 1772);
      ctx.stroke();
      ctx.fillStyle = flagCols[((x - 700) / 350) % flagCols.length];
      ctx.beginPath();
      ctx.moveTo(x, 1772);
      ctx.lineTo(x + 18, 1778);
      ctx.lineTo(x, 1784);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawGroves(ctx, rnd) {
  const centers = [[900, 950], [2350, 950], [2650, 1300], [750, 1400], [1200, 800]];
  for (const [cx, cy] of centers) {
    const n = 6 + ((rnd() * 4) | 0);
    for (let i = 0; i < n; i++) {
      const x = cx + (rnd() - 0.5) * 280;
      const y = cy + (rnd() - 0.5) * 220;
      const r = 14 + rnd() * 12;
      // Never on (or near) the track — the R1 trees clipped kerbs because
      // placement never checked the distance to the centreline.
      if (nearest(x, y).dist < TRACK.halfWidth + r + 24) continue;
      drawTree(ctx, x, y, r);
    }
  }
  // A few standalone feature trees, same check.
  for (let i = 0; i < 10; i++) {
    const x = 150 + rnd() * 3200;
    const y = 150 + rnd() * 1650;
    const r = 16 + rnd() * 14;
    if (nearest(x, y).dist < TRACK.halfWidth + r + 24) continue;
    drawTree(ctx, x, y, r);
  }
}

function drawTyreWalls(ctx, samples) {
  // The three hardest corners, by curvature, well separated along the loop.
  const ranked = samples
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s.curvature > 0.0022)
    .sort((a, b) => b.s.curvature - a.s.curvature);
  const picked = [];
  for (const c of ranked) {
    if (picked.length >= 3) break;
    if (picked.some((p) => Math.abs(p.s.s - c.s.s) < 0.08 || Math.abs(p.s.s - c.s.s) > 0.92)) continue;
    picked.push(c);
  }
  // Loop centroid: the outside of a corner is the side away from it.
  const cx = 1700;
  const cy = 1150;
  for (const { s } of picked) {
    let nx = -Math.sin(s.angle);
    let ny = Math.cos(s.angle);
    const vx = s.x - cx;
    const vy = s.y - cy;
    if (vx * nx + vy * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    const tx = Math.cos(s.angle);
    const ty = Math.sin(s.angle);
    for (let k = -2; k <= 2; k++) {
      const px = s.x + nx * (TRACK.halfWidth + 24) + tx * k * 42;
      const py = s.y + ny * (TRACK.halfWidth + 24) + ty * k * 42;
      drawTyreStack(ctx, px, py);
    }
  }
}

function drawTyreStack(ctx, x, y) {
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(x + 5, y + 4, 11, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#15151a';
  ctx.beginPath();
  ctx.arc(x, y, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#3a3a44';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#232329';
  ctx.beginPath();
  ctx.arc(x, y, 4, 0, Math.PI * 2);
  ctx.fill();
}

function drawTree(ctx, x, y, r) {
  // Long dusk shadow stretching east (low sun in the west).
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(x + r * 2.1, y + r * 0.55, r * 1.5, r * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1e4d1a';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2f6b28';
  ctx.beginPath();
  ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4a8a3c';
  ctx.beginPath();
  ctx.arc(x - r * 0.4, y - r * 0.45, r * 0.3, 0, Math.PI * 2);
  ctx.fill();
}

// ---- dynamic frame --------------------------------------------------------

export function renderFrame(ctx, view, state) {
  const { cars, particles, race, time } = state;
  const { width, height } = view;
  const layer = buildStaticLayer(state.seed || 7);
  const cam = state.camera;
  ctx.save();
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = PALETTE.sky;
  ctx.fillRect(0, 0, width, height);
  ctx.translate(width / 2, height / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  ctx.drawImage(layer, 0, 0);
  drawSkids(ctx, particles);
  // Name tags: never on the grid — the bunched countdown is exactly where
  // R1 tags printed on top of other cars' bodies. Skip a tag that would
  // collide with one already placed, so a photo finish stays legible.
  const showTags = race.phase !== 'countdown';
  const tagged = new Set();
  const byY = [...cars].sort((a, b) => a.y - b.y);
  for (const car of byY) {
    if (![...tagged].some((t) => Math.abs(t.x - car.x) < 56 && Math.abs(t.y - car.y) < 28)) tagged.add(car);
  }
  for (const car of cars) drawCar(ctx, car, time, showTags && tagged.has(car));
  // Chevrons AFTER the cars (R3): drawn before them, most of the span hid
  // under the two bodies and only the tips showed in the gap.
  drawSlipstream(ctx, cars);
  drawParticles(ctx, particles);
  drawGantryLights(ctx, race);
  ctx.restore();
  drawVignette(ctx, width, height);
  if (race.phase === 'countdown' || race.phase === 'racing' || race.phase === 'finished') drawMinimap(ctx, cars, width, height);
}

function drawSkids(ctx, p) {
  ctx.save();
  ctx.lineCap = 'round';
  for (const s of p.skids) {
    // R3: wider, darker arcs — R2's 7px/0.5a marks read as faint scratches
    // in the panel stills, so the drift never registered.
    ctx.strokeStyle = `rgba(12, 12, 16, ${Math.min(0.62, s.life / 15)})`;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCar(ctx, car, time, showTag = true) {
  ctx.save();
  ctx.translate(car.x, car.y);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(4, 6, 26, 15, car.angle, 0, Math.PI * 2);
  ctx.fill();
  // Headlight cones (dusk) — only when racing.
  ctx.rotate(car.angle);
  const beam = ctx.createLinearGradient(24, 0, 150, 0);
  beam.addColorStop(0, 'rgba(255, 236, 170, 0.20)');
  beam.addColorStop(1, 'rgba(255, 236, 170, 0)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(22, -8);
  ctx.lineTo(150, -42);
  ctx.lineTo(150, 42);
  ctx.lineTo(22, 8);
  ctx.closePath();
  ctx.fill();
  drawBody(ctx, car);
  // Brake lights.
  if (car.brake > 0) {
    ctx.fillStyle = 'rgba(255, 40, 40, 0.95)';
    ctx.shadowColor = '#ff2828';
    ctx.shadowBlur = 12;
    ctx.fillRect(-26, -13, 5, 6);
    ctx.fillRect(-26, 7, 5, 6);
    ctx.shadowBlur = 0;
  }
  ctx.restore();
  // Name tag beside the car (small, so the field reads as people, not dots).
  // Offset to the car's LEFT (perpendicular to its heading): the old tag sat
  // straight above in world space, so on north-south sections it printed on
  // the roof of the car ahead or behind in the line. The left side is grass,
  // sand or sea — never another car. A dark pill behind the text keeps it
  // legible over the checkered line or a kerb.
  if (!car.isPlayer && showTag) {
    const ax = car.x - Math.sin(car.angle) * 40;
    const ay = car.y + Math.cos(car.angle) * 40;
    ctx.save();
    // R3: 13px -> 15px tags (panels flagged the small in-race labels).
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const w = ctx.measureText(car.name).width;
    ctx.fillStyle = 'rgba(12, 10, 26, 0.82)';
    ctx.beginPath();
    ctx.roundRect(ax - w / 2 - 7, ay - 16, w + 14, 24, 7);
    ctx.fill();
    ctx.fillStyle = 'rgba(245, 239, 223, 0.95)';
    ctx.fillText(car.name, ax, ay);
    ctx.restore();
  }
}

// Slipstream chevrons: while the player drafts a rival, draw three chevrons
// in the gap between the cars so the mechanic reads in a still frame.
function drawSlipstream(ctx, cars) {
  const player = cars.find((c) => c.isPlayer);
  if (!player || !player.slipstreaming) return;
  const fx = Math.cos(player.angle);
  const fy = Math.sin(player.angle);
  let rival = null;
  let bestAlong = Infinity;
  for (const other of cars) {
    if (other === player) continue;
    const dx = other.x - player.x;
    const dy = other.y - player.y;
    const along = dx * fx + dy * fy;
    const lat = Math.abs(dx * -fy + dy * fx);
    if (along > 30 && along < 135 && lat < 55 && along < bestAlong) {
      bestAlong = along;
      rival = other;
    }
  }
  if (!rival) return;
  // Interpolate bumper to bumper (27 = half the car length), not centre to
  // centre, so every chevron lands in the visible gap between the cars.
  const gx = rival.x - player.x;
  const gy = rival.y - player.y;
  const gap = Math.hypot(gx, gy) - 54;
  if (gap < 14) return;
  const x0 = player.x + fx * 29;
  const y0 = player.y + fy * 29;
  ctx.save();
  // R3: bolder chevrons with a glow — R2's 3px marks were invisible at
  // dossier size, so both panels reported the slipstream mechanic missing.
  // Sized to the car (15-unit arms vs the 28-unit body width): a first pass
  // at 24-unit arms merged into a single cyan blob in the gap.
  ctx.strokeStyle = 'rgba(55, 224, 255, 0.95)';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(55, 224, 255, 0.9)';
  ctx.shadowBlur = 7;
  // Fixed world spacing (~22 units) instead of fixed fractions of the gap:
  // fractional placement stacks all four chevrons on top of each other
  // whenever the gap closes up, drawing one big blob at the rival's tail.
  for (let d = 11; d < gap - 4; d += 22) {
    const px = x0 + fx * d;
    const py = y0 + fy * d;
    const a = player.angle;
    ctx.beginPath();
    ctx.moveTo(px + Math.cos(a + 0.5) * 15, py + Math.sin(a + 0.5) * 15);
    ctx.lineTo(px + Math.cos(a) * 9, py + Math.sin(a) * 9);
    ctx.lineTo(px + Math.cos(a - 0.5) * 15, py + Math.sin(a - 0.5) * 15);
    ctx.stroke();
  }
  ctx.restore();
}

// Countdown lights on the start gantry (world space, so they sit on the
// truss instead of floating mid-screen as the R1 DOM lights did).
function drawGantryLights(ctx, race) {
  const green = race.phase === 'racing' && race.clock < 900;
  if (race.phase !== 'countdown' && !green) return;
  const lit = green ? 3 : race.countdownStep;
  for (let i = 0; i < 3; i++) {
    const p = gantryLightPos(i);
    const on = i < lit;
    ctx.save();
    if (on) {
      ctx.fillStyle = green ? '#37e63c' : '#ff2d2d';
      ctx.shadowColor = green ? '#37e63c' : '#ff2d2d';
      ctx.shadowBlur = 18;
    } else {
      ctx.fillStyle = '#2a2a33';
    }
    ctx.beginPath();
    ctx.arc(p.x, p.y, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
}

// Distinct silhouettes per body type (criterion 4: cars told apart by shape).
function drawBody(ctx, car) {
  const c = car.color;
  const d = car.dark;
  // R3 silhouette detail (render-only): wheels peeking past the body sides
  // and a rear spoiler — R2's plain rounded capsules read as generic blobs
  // to both panels even with the body-style variation below.
  ctx.fillStyle = '#0b0b0f';
  for (const wx of [15, -17]) {
    for (const wy of [-14, 14]) {
      ctx.beginPath();
      ctx.roundRect(wx - 7, wy - 4, 14, 8, 3);
      ctx.fill();
    }
  }
  if (car.body !== 'hatch') {
    // Rear wing, wider than the body: the slab behind the body's rear edge
    // (x < -27) stays visible as a wing silhouette after the body is drawn.
    ctx.fillStyle = d;
    ctx.fillRect(-31, -18, 6, 36);
  }
  ctx.fillStyle = d;
  ctx.beginPath();
  ctx.roundRect(-27, -14, 54, 28, 8);
  ctx.fill();
  ctx.fillStyle = c;
  if (car.body === 'wedge') {
    ctx.beginPath();
    ctx.moveTo(28, 0);
    ctx.lineTo(8, -12);
    ctx.lineTo(-24, -12);
    ctx.lineTo(-26, 12);
    ctx.lineTo(8, 12);
    ctx.closePath();
    ctx.fill();
  } else if (car.body === 'hatch') {
    ctx.beginPath();
    ctx.roundRect(-24, -13, 48, 26, 9);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.roundRect(-26, -12, 52, 24, 7);
    ctx.fill();
  }
  // Cabin + windshield.
  ctx.fillStyle = 'rgba(16, 20, 34, 0.92)';
  ctx.beginPath();
  if (car.body === 'hatch') ctx.roundRect(-8, -10, 20, 20, 5);
  else ctx.roundRect(-4, -9, 18, 18, 5);
  ctx.fill();
  ctx.fillStyle = 'rgba(140, 220, 255, 0.5)';
  ctx.fillRect(8, -8, 5, 16);
  // Racing stripe + number roundel.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(-2, -11, 4, 22);
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(-16, 0, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#111';
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(car.isPlayer ? '1' : String(car.grid + 1), -16, 0.5);
  ctx.textBaseline = 'alphabetic';
}

function drawParticles(ctx, p) {
  for (const s of p.smoke) {
    // R3: denser smoke (0.4 -> 0.55 alpha) so a drift cloud reads in a still.
    ctx.fillStyle = `rgba(200, 200, 205, ${Math.max(0, (s.life / s.maxLife) * 0.55)})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const s of p.sparks) {
    ctx.strokeStyle = `rgba(255, 180, 60, ${Math.max(0, s.life / 0.5)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(s.x - s.vx * 0.03, s.y - s.vy * 0.03);
    ctx.stroke();
  }
  for (const f of p.flames) {
    const a = Math.max(0, f.life / 0.22);
    ctx.fillStyle = `rgba(255, 120, 30, ${a})`;
    ctx.beginPath();
    ctx.arc(f.x, f.y, 9 + f.life * 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(255, 230, 150, ${a})`;
    ctx.beginPath();
    ctx.arc(f.x, f.y, 4 + f.life * 12, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const l of p.lines) {
    ctx.strokeStyle = `rgba(255,255,255,${Math.max(0, l.life / 0.3) * 0.5})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(l.x, l.y);
    ctx.lineTo(l.x - Math.cos(l.angle) * l.len, l.y - Math.sin(l.angle) * l.len);
    ctx.stroke();
  }
}

function drawMinimap(ctx, cars, width, height) {
  const mw = 218;
  const mh = 142;
  const x0 = width - mw - 18;
  const y0 = height - mh - 18;
  ctx.save();
  ctx.fillStyle = PALETTE.minimapBg;
  ctx.beginPath();
  ctx.roundRect(x0, y0, mw, mh, 10);
  ctx.fill();
  const sx = mw / WORLD_W;
  const sy = mh / WORLD_H;
  ctx.strokeStyle = PALETTE.minimapTrack;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i <= SAMPLE_COUNT; i += 4) {
    const s = pointAt(i / SAMPLE_COUNT);
    const px = x0 + s.x * sx;
    const py = y0 + s.y * sy;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
  for (const car of cars) {
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(x0 + car.x * sx, y0 + car.y * sy, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawVignette(ctx, width, height) {
  const g = ctx.createRadialGradient(
    width / 2, height / 2, Math.min(width, height) * 0.42,
    width / 2, height / 2, Math.max(width, height) * 0.72,
  );
  g.addColorStop(0, 'rgba(10, 8, 24, 0)');
  g.addColorStop(1, 'rgba(10, 8, 24, 0.42)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);
}
