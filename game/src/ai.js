// TIDELINE GP — rival AI driver. One job: turn a car + the track into inputs.
// DOM-free: Node imports this for the headless AI-vs-AI simulation.

import { GAME, clamp, angleDiff } from './config.js';
import { nearest, pointAt } from './track.js';

// Per-driver skill: top-speed factor, racing-line offset, aggression.
// Rubber-band is applied by the caller via `raceGap` (player progress minus
// this car's progress, in metres): behind the player the AI gains up to +3%,
// ahead it loses up to -2% — the field stays close for a whole race.
export function driveAI(car, skill, raceGap, dt) {
  const near = nearest(car.x, car.y);
  const speed = Math.abs(car.speed);

  // Stuck recovery: barely moving for a while means wedged on a wall —
  // reverse briefly while steering the other way, then resume.
  if (speed < 20) car.stuckTime += dt;
  else car.stuckTime = 0;
  if (car.reversing) {
    car.reverseTime -= dt;
    if (car.reverseTime <= 0) car.reversing = false;
  } else if (car.stuckTime > 1.5) {
    car.reversing = true;
    car.reverseTime = 0.8;
    car.stuckTime = 0;
  }
  if (car.reversing) {
    return { throttle: 0, brake: 0.7, steer: -Math.sign(car.steer || 1), handbrake: false, boost: false, reverse: true };
  }

  // Lookahead grows with speed so the car aims further down fast straights.
  const lookahead = 0.012 + speed * 0.000045;
  const target = pointAt(near.s + lookahead);
  // Each driver holds their own line: offset laterally from the centreline.
  const tx = target.x - Math.sin(target.angle) * skill.lineOffset;
  const ty = target.y + Math.cos(target.angle) * skill.lineOffset;
  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  const steer = clamp(angleDiff(wantAngle, car.angle) * 2.4, -1, 1);

  // Corner speed: the car can only yaw so fast (steerRate), so the fastest
  // speed that still follows the spline is ~ yawRate / curvature. Brake
  // EARLY for hairpins instead of sailing into the wall (criterion 2).
  const aheadNear = pointAt(near.s + lookahead * 1.6);
  const aheadFar = pointAt(near.s + lookahead * 3.2);
  const curve = Math.max(near.curvature, aheadNear.curvature, aheadFar.curvature);
  const cornerSpeed = curve > 0.00005
    ? clamp(2.3 / curve, 150, GAME.carTopSpeed)
    : GAME.carTopSpeed;
  let topSpeed = GAME.carTopSpeed * skill.topSpeedFactor;
  if (raceGap !== undefined) {
    // raceGap > 0: this car trails the player — give it a little help.
    const band = clamp(raceGap / 600, -1, 1);
    topSpeed *= 1 + band * (band > 0 ? 0.03 : 0.02);
  }
  const wantSpeed = Math.min(topSpeed, cornerSpeed);

  let throttle = 0;
  let brake = 0;
  if (speed < wantSpeed) throttle = 0.85 + 0.15 * skill.aggression;
  else if (speed > wantSpeed * 1.06) brake = 0.9;
  else throttle = 0.35;

  // AI never drifts on purpose; it lifts instead — keeps it believable and
  // leaves the spectacular slides to the player.
  return { throttle, brake, steer, handbrake: false, boost: false, reverse: false };
}

// Autopilot for the player car (screenshot staging + attract mode): the same
// driver, but with the player's skill and no rubber-band. Unlike the rivals it
// USES the boost it charges: while drafting with charge it holds boost, so the
// boost flames and the slipstream actually appear in staged frames (R2 —
// the R1 autopilot never boosted, which is why the panels saw zero boost VFX).
// `car.slipstreaming` is the previous step's value (main.js computes it after
// the input is read); a one-frame lag is invisible.
export function driveAuto(car, dt) {
  const skill = { topSpeedFactor: 0.99, lineOffset: -18, aggression: 0.9 };
  const out = driveAI(car, skill, 0, dt);
  out.boost = !!car.slipstreaming && car.boost > 0.3;
  return out;
}

// Default skill table, one per rival (index matches DRIVERS order, player excluded).
export function skillFor(index, rng) {
  const table = [
    { topSpeedFactor: 0.99, lineOffset: -24, aggression: 0.95 },
    { topSpeedFactor: 0.97, lineOffset: 22, aggression: 0.9 },
    { topSpeedFactor: 0.95, lineOffset: -10, aggression: 0.85 },
    { topSpeedFactor: 0.93, lineOffset: 28, aggression: 0.8 },
    { topSpeedFactor: 0.91, lineOffset: 0, aggression: 0.75 },
  ];
  const s = table[index % table.length];
  // Tiny per-race jitter so no two races are identical.
  return {
    topSpeedFactor: s.topSpeedFactor + (rng() - 0.5) * 0.008,
    lineOffset: s.lineOffset + (rng() - 0.5) * 8,
    aggression: s.aggression,
  };
}
