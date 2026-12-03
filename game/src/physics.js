// TIDELINE GP — arcade car physics. One job: move one car one step.
// DOM-free: Node imports this for the headless AI-vs-AI simulation.

import { GAME, TRACK, clamp, angleDiff } from './config.js';
import { nearest, LENGTH } from './track.js';

// A car is a plain object; createCar fills the fields the race needs.
export function createCar(driver, slot) {
  return {
    driver,
    name: driver.name,
    color: driver.color,
    dark: driver.dark,
    body: driver.body,
    isPlayer: !!driver.isPlayer,
    x: slot.x,
    y: slot.y,
    angle: slot.angle,
    speed: 0,
    slide: 0, // lateral slide velocity (drift)
    steer: 0,
    throttle: 0,
    brake: 0,
    handbrake: false,
    boosting: false,
    boost: 0,
    offTrack: false,
    drifting: false,
    sparking: false,
    lap: 1,
    progress: 0, // unwrapped metres along the loop since the start (monotonic)
    totalProgress: 0, // same as progress; kept as the race-position key
    lastS: 0, // previous spline progress (stepCar); set to the grid s at setup
    prevLapS: 0, // previous spline progress (updateLap); set to the grid s at setup
    nextCheckpoint: 0,
    checkpointsHit: 0,
    lapTimes: [],
    lapStart: 0,
    finished: false,
    finishTime: 0,
    stuckTime: 0,
    reversing: false,
    reverseTime: 0,
  };
}

// One physics step. `input` = {throttle 0..1, brake 0..1, steer -1..1,
// handbrake bool, boost bool}. Returns event flags for particles/audio.
export function stepCar(car, input, dt) {
  const events = { spark: false, skid: false, boostStart: false };
  const near = nearest(car.x, car.y);
  car.offTrack = Math.abs(near.lateral) > TRACK.halfWidth - 6;

  // --- longitudinal ---
  let top = GAME.carTopSpeed;
  const wasBoosting = car.boosting;
  car.boosting = !!input.boost && car.boost > 0.02 && car.speed > 60;
  if (car.boosting) {
    top *= GAME.boostTopSpeedFactor;
    car.boost = Math.max(0, car.boost - GAME.boostDrainPerSec * dt);
    if (!wasBoosting) events.boostStart = true;
  }
  const accel = GAME.carAccel * (car.offTrack ? GAME.offTrackAccelFactor : 1)
    * (car.boosting ? GAME.boostAccelFactor : 1);
  if (input.throttle > 0) car.speed += accel * input.throttle * dt;
  // Brake stops the car; once nearly stopped, holding Down reverses (real
  // games work this way, and the AI's stuck-recovery relies on it).
  if (input.brake > 0 && car.speed > 5) car.speed -= GAME.carBrake * input.brake * dt;
  else if (input.reverse && car.speed <= 5) car.speed -= accel * 0.6 * dt;
  // Drag + rolling resistance; off-track drag is much heavier.
  const drag = GAME.drag + (car.offTrack ? GAME.offTrackDrag : 0);
  car.speed -= car.speed * drag * dt;
  if (!input.throttle && !input.brake) car.speed -= Math.sign(car.speed) * 60 * dt;
  car.speed = clamp(car.speed, -GAME.carReverseSpeed, top);
  if (Math.abs(car.speed) < 2 && !input.throttle) car.speed = 0;

  // --- steering (yaw rate falls off at very low and very high speed) ---
  const speedFactor = clamp(Math.abs(car.speed) / 240, 0.15, 1);
  const grip = car.handbrake && Math.abs(car.speed) > 120 ? GAME.driftGrip : 1;
  const steerRate = GAME.steerRate * speedFactor * (car.handbrake ? GAME.driftSteerBonus : 1);
  const targetSteer = clamp(input.steer, -1, 1);
  car.steer += (targetSteer - car.steer) * Math.min(1, dt * 10);
  car.angle += car.steer * steerRate * dt * Math.sign(car.speed || 1) * grip;
  car.drifting = car.handbrake && Math.abs(car.speed) > 120 && Math.abs(car.steer) > 0.35;
  if (car.drifting) events.skid = true;

  // --- lateral slide: drift keeps the car sliding sideways, grip kills it ---
  const slideDecay = car.drifting ? 0.4 : 3.2;
  car.slide += (0 - car.slide) * Math.min(1, slideDecay * dt);
  if (car.drifting) car.slide += car.steer * 260 * dt;

  // --- integrate ---
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const px = -fy;
  const py = fx;
  car.x += (fx * car.speed + px * car.slide) * dt;
  car.y += (fy * car.speed + py * car.slide) * dt;

  // --- wall collision: clamp inside the track, bleed speed, throw sparks ---
  const after = nearest(car.x, car.y);
  const limit = TRACK.halfWidth - TRACK.carRadius;
  car.sparking = false;
  if (Math.abs(after.lateral) > limit) {
    const over = Math.abs(after.lateral) - limit;
    const sign = Math.sign(after.lateral);
    const nx = -Math.sin(after.angle);
    const ny = Math.cos(after.angle);
    car.x -= nx * sign * over;
    car.y -= ny * sign * over;
    if (Math.abs(car.speed) > 90) {
      car.speed *= GAME.wallSpeedKeep;
      car.sparking = true;
      events.spark = true;
    }
    // Nudge the nose back toward the track direction so a head-on scrape
    // does not pin the car against the wall.
    car.angle += angleDiff(after.angle, car.angle) * 0.12;
  }

  // --- lap progress (unwrap s across the start/finish line) ---
  const now = nearest(car.x, car.y);
  let ds = now.s - car.lastS;
  if (ds > 0.5) ds -= 1;
  if (ds < -0.5) ds += 1;
  car.progress += ds * LENGTH;
  car.lastS = now.s;
  return events;
}

// Car-car separation (R2): cars are solid — two cars may rub, never pass through
// each other. Positional only (no velocity change, so no energy is invented).
// A car is a 54x28 box, so overlap is tested in the car's own frame (along /
// across its heading) and the pair is pushed apart along the axis of least
// penetration. Thresholds (51 along, 27 across) sit just inside the box, and
// just outside the parked grid's spacing (rows 52 apart, columns 44), so a
// grid does not self-separate while a photo finish never shows stacked cars.
// Call once per step, after every car has moved. DOM-free so the headless sim
// and unit tests can use it.
export function separateCars(cars) {
  const ALONG = 51;
  const LAT = 27;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      if (Math.abs(dx) > 60 || Math.abs(dy) > 60) continue;
      const fx = Math.cos(a.angle);
      const fy = Math.sin(a.angle);
      const along = dx * fx + dy * fy;
      const lat = dx * -fy + dy * fx;
      const aa = Math.abs(along);
      const al = Math.abs(lat);
      if (aa >= ALONG || al >= LAT) continue;
      const penAlong = ALONG - aa;
      const penLat = LAT - al;
      if (penAlong <= penLat) {
        const push = penAlong / 2;
        const s = along >= 0 ? 1 : -1;
        a.x -= fx * s * push;
        a.y -= fy * s * push;
        b.x += fx * s * push;
        b.y += fy * s * push;
      } else {
        const push = penLat / 2;
        const s = lat >= 0 ? 1 : -1;
        a.x += fy * s * push;
        a.y -= fx * s * push;
        b.x -= fy * s * push;
        b.y += fx * s * push;
      }
    }
  }
}

// Checkpoint + lap bookkeeping. Call once per step after stepCar.
// `nowMs` is the race clock. Returns 'lap' | 'finish' | null.
// Note: stepCar already moved car.lastS to the current s, so lap crossing is
// detected here against car.prevLapS, which only updateLap advances.
export function updateLap(car, nowMs) {
  const near = nearest(car.x, car.y);
  const cps = TRACK.checkpoints;
  // Hit the next checkpoint in order.
  if (car.nextCheckpoint < cps.length
    && near.s >= cps[car.nextCheckpoint] - 0.02
    && near.s < cps[car.nextCheckpoint] + 0.15) {
    car.nextCheckpoint++;
    car.checkpointsHit++;
  }
  // Crossing the line (s wraps from ~1 to ~0) with every checkpoint hit.
  let result = null;
  if (car.prevLapS > 0.9 && near.s < 0.1 && car.checkpointsHit >= cps.length) {
    const lapTime = nowMs - car.lapStart;
    car.lapTimes.push(lapTime);
    car.lapStart = nowMs;
    car.nextCheckpoint = 0;
    car.checkpointsHit = 0;
    car.lap++;
    if (car.lap > GAME.laps) {
      car.finished = true;
      car.finishTime = nowMs;
      result = 'finish';
    } else {
      result = 'lap';
    }
  }
  car.prevLapS = near.s;
  // Race progress is the unwrapped distance; it grows monotonically, so
  // positions are a plain sort by totalProgress (finished cars first).
  car.totalProgress = car.progress;
  return result;
}
