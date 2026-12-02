// EMBERLINE GP — canvas rendering. One job: draw the world, the cars, the effects.
// The static track layer is pre-rendered once to an offscreen canvas; each frame
// draws that layer, then skid marks, cars, particles, minimap and vignette.

import { PALETTE, TRACK, GAME } from './config.js';
import { edgePolylines, pointAt, SAMPLE_COUNT } from './track.js';

const WORLD_W = 3600;
const WORLD_H = 2400;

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

  // Base: dusk grass, then the sea band along the bottom (the coast).
  ctx.fillStyle = PALETTE.grass;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  const sea = ctx.createLinearGradient(0, 1980, 0, WORLD_H);
  sea.addColorStop(0, PALETTE.seaShallow);
  sea.addColorStop(1, PALETTE.seaDeep);
  ctx.fillStyle = sea;
  ctx.fillRect(0, 1980, WORLD_W, WORLD_H - 1980);
  // Sand beach between the track and the sea.
  ctx.fillStyle = PALETTE.sand;
  ctx.fillRect(0, 1930, WORLD_W, 60);
  // Animated-looking wave lines (static, but broken into dashes).
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 3;
  for (let y = 2010; y < WORLD_H; y += 46) {
    ctx.beginPath();
    for (let x = 0; x < WORLD_W; x += 90) {
      const wob = Math.sin(x * 0.01 + y) * 8;
      if (x === 0) ctx.moveTo(x, y + wob);
      else ctx.lineTo(x, y + wob);
    }
    ctx.stroke();
  }
  // Grass speckle (noise texture so the ground is not flat colour).
  for (let i = 0; i < 5200; i++) {
    const x = rnd() * WORLD_W;
    const y = rnd() * 1930;
    ctx.fillStyle = rnd() < 0.5 ? PALETTE.grassDark : '#477a3e';
    ctx.globalAlpha = 0.25 + rnd() * 0.3;
    ctx.fillRect(x, y, 3 + rnd() * 5, 3 + rnd() * 5);
  }
  ctx.globalAlpha = 1;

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
  // Start/finish: checkered band across the track.
  const start = pointAt(0);
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(start.angle);
  for (let r = 0; r < 2; r++) {
    for (let col = -5; col < 5; col++) {
      ctx.fillStyle = (r + col) % 2 === 0 ? '#111' : '#fff';
      ctx.fillRect(col * 15, -TRACK.halfWidth + r * 14, 15, 14);
    }
  }
  ctx.restore();
  // Grandstands along the main straight (crowd dots) + trees + tyre stacks.
  drawGrandstand(ctx, 950, 1690, 340, 46, rnd);
  drawGrandstand(ctx, 1450, 1690, 340, 46, rnd);
  drawGrandstand(ctx, 2050, 1680, 300, 46, rnd);
  for (let i = 0; i < 46; i++) {
    const x = 120 + rnd() * 3200;
    const y = 120 + rnd() * 1750;
    if (Math.abs(y - 1900) < 220) continue;
    drawTree(ctx, x, y, 16 + rnd() * 14);
  }
  for (let i = 0; i < 14; i++) {
    const s = samples[(rnd() * samples.length) | 0];
    const a = rnd() * Math.PI * 2;
    drawTyres(ctx, s.x + Math.cos(a) * (TRACK.halfWidth + 60), s.y + Math.sin(a) * (TRACK.halfWidth + 60));
  }
  staticLayer = c;
  return c;
}

function drawGrandstand(ctx, x, y, w, h, rnd) {
  ctx.fillStyle = '#241d33';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#3a2f52';
  ctx.fillRect(x, y, w, 10);
  const cols = ['#ff5a1f', '#2fd4c4', '#ffd23c', '#b46bff', '#f2f0e4', '#ff4d8d'];
  for (let i = 0; i < w / 9; i++) {
    for (let r = 0; r < 3; r++) {
      ctx.fillStyle = cols[(rnd() * cols.length) | 0];
      ctx.fillRect(x + 6 + i * 9, y + 14 + r * 10, 5, 5);
    }
  }
}

function drawTree(ctx, x, y, r) {
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(x + 4, y + 5, r, r * 0.7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1e4d1a';
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2f6b28';
  ctx.beginPath();
  ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.6, 0, Math.PI * 2);
  ctx.fill();
}

function drawTyres(ctx, x, y) {
  ctx.fillStyle = '#15151a';
  for (const [dx, dy] of [[-9, -9], [9, -9], [0, 7]]) {
    ctx.beginPath();
    ctx.arc(x + dx, y + dy, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3a3a44';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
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
  // Name tags: skip a tag that would collide with one already placed, so a
  // bunched grid or a photo finish does not print names on top of each other.
  const tagged = new Set();
  const byY = [...cars].sort((a, b) => a.y - b.y);
  for (const car of byY) {
    if (![...tagged].some((t) => Math.abs(t.x - car.x) < 52 && Math.abs(t.y - car.y) < 30)) tagged.add(car);
  }
  for (const car of cars) drawCar(ctx, car, time, tagged.has(car));
  drawParticles(ctx, particles);
  ctx.restore();
  drawVignette(ctx, width, height);
  if (race.phase === 'countdown' || race.phase === 'racing' || race.phase === 'finished') drawMinimap(ctx, cars, width, height);
}

function drawSkids(ctx, p) {
  ctx.save();
  ctx.lineCap = 'round';
  for (const s of p.skids) {
    ctx.strokeStyle = `rgba(12, 12, 16, ${Math.min(0.5, s.life / 18)})`;
    ctx.lineWidth = 7;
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
  // Name tag above rivals (small, so the field reads as people, not dots).
  if (!car.isPlayer && showTag) {
    ctx.save();
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(245, 239, 223, 0.9)';
    ctx.fillText(car.name, car.x, car.y - 34);
    ctx.restore();
  }
}

// Distinct silhouettes per body type (criterion 4: cars told apart by shape).
function drawBody(ctx, car) {
  const c = car.color;
  const d = car.dark;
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
    ctx.fillStyle = `rgba(200, 200, 205, ${Math.max(0, (s.life / s.maxLife) * 0.4)})`;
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
    ctx.fillStyle = `rgba(255, ${120 + ((f.life * 400) | 0)}, 30, ${Math.max(0, f.life / 0.22)})`;
    ctx.beginPath();
    ctx.arc(f.x, f.y, 7 + f.life * 20, 0, Math.PI * 2);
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
