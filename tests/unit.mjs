// EMBERLINE GP — unit tests (Node, no DOM).
// Covers track math, lap/checkpoint logic, physics basics, and AI sanity.
// Run: node tests/unit.mjs

import assert from 'node:assert/strict';
import { pointAt, nearest, LENGTH, selfIntersectionGap, gridSlot } from '../game/src/track.js';
import { createCar, stepCar, updateLap } from '../game/src/physics.js';
import { driveAI, skillFor } from '../game/src/ai.js';
import { DRIVERS, TRACK, mulberry32 } from '../game/src/config.js';

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}

// --- track ---
check('track length is sane (5.5km–9km loop)', () => {
  assert.ok(LENGTH > 5500 && LENGTH < 9000, `LENGTH=${LENGTH}`);
});
check('pointAt wraps: pointAt(0) == pointAt(1)', () => {
  const a = pointAt(0);
  const b = pointAt(1);
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1);
});
check('pointAt s is monotonic along the loop', () => {
  let prev = pointAt(0);
  for (let i = 1; i <= 40; i++) {
    const p = pointAt(i / 40);
    const d = Math.hypot(p.x - prev.x, p.y - prev.y);
    assert.ok(d > 5 && d < 400, `step ${i}: ${d}`);
    prev = p;
  }
});
check('nearest() round-trips: pointAt(s) is nearest to itself', () => {
  for (const s of [0.05, 0.3, 0.55, 0.8, 0.97]) {
    const p = pointAt(s);
    const n = nearest(p.x, p.y);
    assert.ok(Math.abs(n.s - s) < 0.01, `s=${s} got ${n.s}`);
    assert.ok(Math.abs(n.lateral) < 2, `lateral=${n.lateral}`);
  }
});
check('track does not cross itself (gap > 2x width)', () => {
  const gap = selfIntersectionGap();
  assert.ok(gap > TRACK.width * 2, `gap=${gap}`);
});
check('grid slots sit on the track, behind the line', () => {
  for (let i = 0; i < 6; i++) {
    const slot = gridSlot(i);
    const n = nearest(slot.x, slot.y);
    assert.ok(Math.abs(n.lateral) < TRACK.halfWidth - 20, `slot ${i} lateral=${n.lateral}`);
    assert.ok(n.s > 0.97 || n.s < 0.03, `slot ${i} s=${n.s}`);
  }
});

// --- physics ---
function freshCar() {
  const slot = gridSlot(0);
  const car = createCar(DRIVERS[0], slot);
  const n = nearest(slot.x, slot.y);
  car.lastS = n.s;
  car.prevLapS = n.s;
  return car;
}
check('car accelerates toward top speed on the main straight', () => {
  const car = freshCar();
  const input = { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: false, reverse: false };
  // 100 steps ≈ 1.7 s ≈ 500 units — still on the 1700-unit main straight.
  for (let i = 0; i < 100; i++) stepCar(car, input, 1 / 60);
  assert.ok(car.speed > 400, `speed=${car.speed}`);
  assert.ok(!car.offTrack, 'car left the straight');
});
check('brake stops the car, then reverse engages', () => {
  const car = freshCar();
  const go = { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: false, reverse: false };
  for (let i = 0; i < 180; i++) stepCar(car, go, 1 / 60);
  const stop = { throttle: 0, brake: 1, steer: 0, handbrake: false, boost: false, reverse: true };
  for (let i = 0; i < 300; i++) stepCar(car, stop, 1 / 60);
  assert.ok(car.speed < 0, `speed=${car.speed} (expected reversing)`);
});
check('wall collision keeps the car inside the track', () => {
  const car = freshCar();
  // Point the car straight at the outside wall and floor it.
  car.angle = Math.PI / 2;
  const input = { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: false, reverse: false };
  let sparked = false;
  for (let i = 0; i < 600; i++) {
    const ev = stepCar(car, input, 1 / 60);
    if (ev.spark) sparked = true;
    const n = nearest(car.x, car.y);
    assert.ok(Math.abs(n.lateral) < TRACK.halfWidth, `escaped: lateral=${n.lateral}`);
  }
  assert.ok(sparked, 'expected at least one wall spark');
});
check('off-track terminal speed is far below on-track', () => {
  const car = freshCar();
  const input = { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: false, reverse: false };
  // On the straight: 100 steps reaches ~500.
  for (let i = 0; i < 100; i++) stepCar(car, input, 1 / 60);
  const onTrack = car.speed;
  assert.ok(onTrack > 400, `on-track=${onTrack}`);
  // Teleport the car deep into the sand and keep flooring it.
  const p = pointAt(0.5);
  car.x = p.x - Math.sin(p.angle) * 160;
  car.y = p.y + Math.cos(p.angle) * 160;
  car.speed = 0;
  car.angle = p.angle;
  assert.ok(car.offTrack || Math.abs(nearest(car.x, car.y).lateral) > TRACK.halfWidth - 6,
    'teleport did not land off-track');
  for (let i = 0; i < 180; i++) stepCar(car, input, 1 / 60);
  assert.ok(car.speed < onTrack * 0.4, `off=${car.speed} on=${onTrack}`);
});
check('lap completes only with all checkpoints', () => {
  const car = freshCar();
  // Drive one full lap with AI steering.
  const rng = mulberry32(1);
  const skill = skillFor(0, rng);
  let events = 0;
  for (let i = 0; i < 60 * 120; i++) {
    const inp = driveAI(car, skill, 0, 1 / 60);
    stepCar(car, inp, 1 / 60);
    const ev = updateLap(car, i * (1000 / 60));
    if (ev === 'lap') events++;
    if (car.lap > 1) break;
  }
  assert.equal(events, 1, `lap events=${events}, lap=${car.lap}`);
  assert.equal(car.lapTimes.length, 1);
});
check('corner-cutting does not count a lap', () => {
  const car = freshCar();
  // Teleport across the line without checkpoints: no lap.
  const p = pointAt(0.01);
  car.x = p.x;
  car.y = p.y;
  car.prevLapS = 0.99;
  car.lastS = 0.01;
  const ev = updateLap(car, 5000);
  assert.equal(ev, null);
  assert.equal(car.lap, 1);
});

// --- AI ---
check('AI drives a full lap without getting stuck', () => {
  const car = freshCar();
  const rng = mulberry32(2);
  const skill = skillFor(0, rng);
  let maxStuck = 0;
  for (let i = 0; i < 60 * 90; i++) {
    const inp = driveAI(car, skill, 0, 1 / 60);
    stepCar(car, inp, 1 / 60);
    updateLap(car, i * (1000 / 60));
    if (car.speed < 20) maxStuck++;
    if (car.lap > 1) break;
  }
  assert.ok(car.lap > 1, `lap=${car.lap} after 90s`);
  assert.ok(maxStuck < 120, `stuck frames=${maxStuck}`);
});
check('AI brakes for the hairpin (speed drops in high-curvature zones)', () => {
  const car = freshCar();
  const rng = mulberry32(3);
  const skill = skillFor(0, rng);
  let minSpeedInHairpin = Infinity;
  for (let i = 0; i < 60 * 90; i++) {
    const inp = driveAI(car, skill, 0, 1 / 60);
    stepCar(car, inp, 1 / 60);
    updateLap(car, i * (1000 / 60));
    const n = nearest(car.x, car.y);
    if (n.curvature > 0.004) minSpeedInHairpin = Math.min(minSpeedInHairpin, Math.abs(car.speed));
    if (car.lap > 1) break;
  }
  assert.ok(minSpeedInHairpin < 380, `hairpin speed=${minSpeedInHairpin}`);
});

console.log(`\n${passed} tests passed, 0 failed`);
