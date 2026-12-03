// TIDELINE GP — particles & skid marks. One job: visual feedback for actions.
// DOM-free state (plain arrays); rendering lives in render.js.

export function createParticles() {
  return {
    smoke: [], // {x, y, vx, vy, r, life, maxLife}
    sparks: [], // {x, y, vx, vy, life}
    flames: [], // {x, y, vx, vy, ang, f, life} — rendered as tapered tongues
    lines: [], // speed lines {x, y, len, life}
    skids: [], // {x1, y1, x2, y2, life} — fade slowly so drift reads on the track
  };
}

function push(arr, item, cap) {
  arr.push(item);
  if (arr.length > cap) arr.splice(0, arr.length - cap);
}

export function emitSmoke(p, x, y, vx, vy) {
  push(p.smoke, { x, y, vx: vx * 0.25, vy: vy * 0.25, r: 7 + Math.random() * 6, life: 0.7, maxLife: 0.7 }, 220);
}

export function emitSparks(p, x, y, nx, ny) {
  for (let i = 0; i < 5; i++) {
    const a = Math.atan2(ny, nx) + (Math.random() - 0.5) * 1.8;
    const sp = 140 + Math.random() * 220;
    push(p.sparks, { x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.35 + Math.random() * 0.2 }, 160);
  }
}

// Boost-flame lifetime (s). render.js scales tongue size/alpha off this, and
// shots.js seeds staged flames inside the same scale — R5 seeded life 0.5
// against a 0.22 render scale, which drew fully opaque 44-unit discs: the
// giant orange oval both R5 panels flagged behind the player's car.
export const FLAME_LIFE = 0.16;

export function emitFlame(p, x, y, angle, cvx = 0, cvy = 0) {
  const back = angle + Math.PI;
  // Exhaust gas leaves in the car's own frame: it keeps most of the car's
  // velocity and jets backward from the pipe. A pure world-space backward
  // velocity (R5: 260, no inheritance) made each puff a free-floating disc
  // that fell ~160 units behind the car and piled onto the car following.
  // Inherited velocity + a short life keep the whole trail within ~a car
  // length of the exhaust, so the tongues read as one flame at the pipe.
  push(p.flames, {
    x: x + Math.cos(back) * 20, y: y + Math.sin(back) * 20,
    vx: cvx * 0.78 + Math.cos(back) * 150,
    vy: cvy * 0.78 + Math.sin(back) * 150,
    ang: angle,
    f: 0.8 + Math.random() * 0.35, // per-puff flicker factor (render)
    life: FLAME_LIFE,
  }, 120);
}

export function emitSpeedLine(p, x, y, angle) {
  push(p.lines, { x, y, len: 26 + Math.random() * 30, angle, life: 0.3 }, 90);
}

export function addSkid(p, x1, y1, x2, y2) {
  push(p.skids, { x1, y1, x2, y2, life: 9 }, 500);
}

export function updateParticles(p, dt) {
  for (const list of [p.smoke, p.sparks, p.flames, p.lines]) {
    for (let i = list.length - 1; i >= 0; i--) {
      const it = list[i];
      it.life -= dt;
      if (it.life <= 0) { list.splice(i, 1); continue; }
      if (it.vx !== undefined) { it.x += it.vx * dt; it.y += it.vy * dt; }
      if (it.r !== undefined) it.r += 14 * dt;
    }
  }
  for (let i = p.skids.length - 1; i >= 0; i--) {
    p.skids[i].life -= dt;
    if (p.skids[i].life <= 0) p.skids.splice(i, 1);
  }
}
