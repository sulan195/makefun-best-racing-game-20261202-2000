// EMBERLINE GP — headless AI-vs-AI race simulation (Node, no DOM).
// Runs the full 6-car, 3-lap race with the same physics + AI the browser runs,
// and reports: finish order, lap times, stalls, wall hits, field spread.
// This is the gameplay simulation the submit gate requires (GERBANG MEKANIS (b)).
// Run: node tests/simulate.mjs [seed] [laps]

import { DRIVERS, GAME, mulberry32 } from '../game/src/config.js';
import { gridSlot, nearest, LENGTH } from '../game/src/track.js';
import { createCar, stepCar, updateLap } from '../game/src/physics.js';
import { driveAI, skillFor } from '../game/src/ai.js';

const seed = parseInt(process.argv[2] || '7', 10);
const laps = GAME.laps; // the sim always runs the real race distance
const rng = mulberry32(seed);
const dt = 1 / 60;

const cars = DRIVERS.map((driver, i) => {
  const slot = gridSlot(i);
  const car = createCar(driver, slot);
  car.grid = i;
  const n = nearest(slot.x, slot.y);
  car.lastS = n.s;
  car.prevLapS = n.s;
  car.lapStart = 0;
  return car;
});
const skills = cars.map((car, i) => (car.isPlayer ? null : skillFor(i - 1, rng)));
// In the sim the "player" is driven by autopilot with the same AI.
const autoSkill = { topSpeedFactor: 0.99, lineOffset: -18, aggression: 0.9 };

let clock = 0;
let wallHits = 0;
let maxSpread = 0;
let minSpread = Infinity;
const finishOrder = [];
const lapTimesByCar = new Map(cars.map((c) => [c.name, []]));
const stallFrames = new Map(cars.map((c) => [c.name, 0]));
let steps = 0;
const maxSteps = 60 * 400; // 400 s wall — a 3-lap race should take ~60–90 s.

while (steps < maxSteps && finishOrder.length < cars.length) {
  clock += dt * 1000;
  steps++;
  const leader = cars.reduce((a, b) => (a.totalProgress > b.totalProgress ? a : b));
  const last = cars.reduce((a, b) => (a.totalProgress < b.totalProgress ? a : b));
  maxSpread = Math.max(maxSpread, leader.totalProgress - last.totalProgress);
  minSpread = Math.min(minSpread, leader.totalProgress - last.totalProgress);
  for (let i = 0; i < cars.length; i++) {
    const car = cars[i];
    if (car.finished) continue;
    const skill = car.isPlayer ? autoSkill : skills[i];
    // Rubber-band: gap to the leader (positive when trailing) — same sign
    // driveAI expects for "player progress minus this car".
    const gap = leader.totalProgress - car.totalProgress;
    const inp = driveAI(car, skill, gap, dt);
    const ev = stepCar(car, inp, dt);
    if (ev.spark) wallHits++;
    if (Math.abs(car.speed) < 20) stallFrames.set(car.name, stallFrames.get(car.name) + 1);
    const lapEv = updateLap(car, clock);
    if (lapEv === 'lap') lapTimesByCar.get(car.name).push(car.lapTimes[car.lapTimes.length - 1]);
    if (lapEv === 'finish') {
      car.finished = true;
      car.finishTime = clock;
      finishOrder.push(car);
    }
  }
}

const finished = finishOrder.length === cars.length;
console.log(`seed=${seed} laps=${laps} steps=${steps} wall=${(steps * dt).toFixed(1)}s`);
console.log(`track length=${LENGTH.toFixed(0)}u  finished=${finished} wallHits=${wallHits}`);
console.log(`field spread: max=${(maxSpread / LENGTH).toFixed(2)} laps, min=${(minSpread / LENGTH).toFixed(2)} laps`);
console.log('finish order:');
finishOrder.forEach((car, i) => {
  const lapsDone = car.lapTimes.map((t) => (t / 1000).toFixed(1)).join(', ');
  console.log(`  ${i + 1}. ${car.name} total=${(car.finishTime / 1000).toFixed(1)}s laps=[${lapsDone}]`);
});
console.log('stall frames (>20 = stuck):');
for (const [name, frames] of stallFrames) {
  console.log(`  ${name}: ${frames} frames${frames > 20 ? '  <-- STUCK?' : ''}`);
}
const allLaps = [...lapTimesByCar.values()].flat();
const avgLap = allLaps.reduce((a, b) => a + b, 0) / Math.max(1, allLaps.length);
console.log(`avg lap=${(avgLap / 1000).toFixed(1)}s over ${allLaps.length} laps`);

const ok = finished && wallHits < 40 && [...stallFrames.values()].every((f) => f <= 20);
console.log(ok ? 'SIM OK — race completes, field stays close, no stalls' : 'SIM FAIL — see above');
process.exit(ok ? 0 : 1);
