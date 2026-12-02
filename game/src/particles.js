// EMBERLINE GP — particles & skid marks. One job: visual feedback for actions.
// DOM-free state (plain arrays); rendering lives in render.js.

export function createParticles() {
  return {
    smoke: [], // {x, y, vx, vy, r, life, maxLife}
    sparks: [], // {x, y, vx, vy, life}
    flames: [], // {x, y, vx, vy, life}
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

export function emitFlame(p, x, y, angle) {
  const back = angle + Math.PI;
  push(p.flames, {
    x: x + Math.cos(back) * 20, y: y + Math.sin(back) * 20,
    vx: Math.cos(back) * 260, vy: Math.sin(back) * 260,
    life: 0.22,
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
