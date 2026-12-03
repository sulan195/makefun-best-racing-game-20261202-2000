// TIDELINE GP — deterministic screenshot staging. One job: put the race into
// a photogenic, reproducible state from the URL (?shot= & ?seed=) so the dossier
// screenshots are real renders of the game's own code, not hand-composed images.
//   ?shot=start  — grid, countdown lights on (the start that feels like a start)
//   ?shot=race   — lap 2, mid-pack battle, player drafting a rival (the cover)
//   ?shot=finish — final lap, player crossing the line with the pack behind
//   &auto=1      — autopilot drives the player car (no keyboard needed)
//   &seed=N      — seeded RNG so the staging is identical every run.

import { GAME, TRACK } from './config.js';
import { pointAt, nearest } from './track.js';
import { addSkid } from './particles.js';

export function parseShot() {
  const q = new URLSearchParams(window.location.search);
  return {
    shot: q.get('shot') || '',
    auto: q.get('auto') === '1',
    seed: parseInt(q.get('seed') || '7', 10) || 7,
  };
}

// Fast-forward a fresh race by `seconds` of AI driving (all six cars), so a
// screenshot can show lap 2 or the finish without playing it in real time.
// Runs the FULL duration even after the player finishes: the race clock is
// frozen at the player's finish time (step() only advances it while racing),
// and the pack needs the remaining seconds to cross the line so the staged
// finish table shows final totals for every car, not "LAP 3/3" rows.
export function fastForward(race, seconds) {
  const dt = 1 / 60;
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) {
    race.step(dt, true);
  }
}

// Stage the race for a screenshot. Called once after reset, before the first frame.
export function stageShot(race, shot, rng) {
  if (shot === 'start') {
    race.phase = 'countdown';
    race.countdownAt = performance.now();
    // Stage mid-countdown: two red lights lit, cars still on the grid.
    race.countdownElapsed = GAME.countdownStepMs * 2 + 100;
    race.countdownStep = 2;
    // Snap the camera onto the grid now — R2's first start frame showed the
    // lake and stands because the camera was still lerping from its spawn.
    const player = race.cars.find((c) => c.isPlayer);
    race.camera.x = player.x + Math.cos(player.angle) * GAME.cameraLookahead;
    race.camera.y = player.y + Math.sin(player.angle) * GAME.cameraLookahead;
    return;
  }
  if (shot === 'race' || shot === 'finish') {
    race.phase = 'racing';
    race.clock = 0;
    // R2: the autopilot MUST drive the player during the fast-forward. R1 set
    // auto only after it, so the player sat still for the whole 44 s and the
    // staged finish showed P6/6 with a 1:27 total (sim says P2, 43.7 s).
    race.auto = true;
    // Finish needs the full field across the line (slowest rival ~46 s);
    // the clock stays frozen at the player's finish time either way.
    const seconds = shot === 'race' ? 26 : 50;
    fastForward(race, seconds);
    // Re-sync lap clocks to the staged moment.
    for (const car of race.cars) {
      car.lapStart = 0;
      car.lapTimes = car.lapTimes.slice(-1);
    }
    const player = race.cars.find((c) => c.isPlayer);
    if (shot === 'race') {
      // Put the player right on the bumper of the car immediately ahead, so
      // the slipstream reads. If the player leads, drop back behind P2: a
      // battle for the lead is the cover, a lonely lead is not (R2's first
      // reshoot had the player P1 with nobody ahead — no draft, no boost,
      // no flames in the frame).
      const order = [...race.cars].sort((a, b) => b.totalProgress - a.totalProgress);
      const pi = order.indexOf(player);
      const rival = pi === 0 ? order[1] : order[pi - 1];
      if (rival) {
        const near = nearest(rival.x, rival.y);
        const back = pointAt(near.s - 0.004);
        player.x = back.x;
        player.y = back.y;
        player.angle = back.angle;
        player.speed = rival.speed;
        player.boost = 0.62;
        player.slipstreaming = true;
        // Re-sync the player's lap bookkeeping to the new spot, or the
        // progress unwrap would jump a whole lap and the checkpoint state
        // would be stale (R1's LAP 2/3 at 0:26.1 came from exactly this).
        const pn = nearest(player.x, player.y);
        player.lastS = pn.s;
        player.prevLapS = pn.s;
        player.progress = rival.totalProgress - 26;
        player.totalProgress = player.progress;
        player.nextCheckpoint = TRACK.checkpoints.filter((c) => pn.s > c).length;
        player.checkpointsHit = player.nextCheckpoint;
        seedRaceEffects(race, player);
      }
    }
    // Snap the camera so the FIRST rendered frame is already framed on the
    // action — R1's camera was still lerping from its spawn point, which is
    // why the cover cut a car at the top edge and the pack sat off-centre.
    // Centre between the player and the car it is drafting (race shot).
    const order = [...race.cars].sort((a, b) => b.totalProgress - a.totalProgress);
    const pi = order.indexOf(player);
    const rival = shot === 'race' ? (pi === 0 ? order[1] : order[pi - 1]) : null;
    const cx = rival ? (player.x + rival.x) / 2 : player.x;
    const cy = rival ? (player.y + rival.y) / 2 : player.y;
    race.camera.x = cx + Math.cos(player.angle) * GAME.cameraLookahead;
    race.camera.y = cy + Math.sin(player.angle) * GAME.cameraLookahead;
    return;
  }
}

// Seed the visible evidence of the corner just driven — skid arcs, drift
// smoke, boost flames, speed lines. The silent fast-forward emits no
// particles at all, which is why R1's staged frames showed zero VFX.
function seedRaceEffects(race, player) {
  const p = race.particles;
  if (!p) return;
  const pn = nearest(player.x, player.y);
  // Two skid arcs along the centreline behind the player (~330 units back).
  for (let s = pn.s - 0.045; s < pn.s - 0.002; s += 0.002) {
    const a = pointAt(s);
    const b = pointAt(s + 0.002);
    const nx = -Math.sin(a.angle);
    const ny = Math.cos(a.angle);
    for (const lat of [-11, 11]) {
      addSkid(p, a.x + nx * lat, a.y + ny * lat, b.x + nx * lat, b.y + ny * lat);
    }
  }
  // Drift smoke puffs at the player's rear.
  for (let i = 0; i < 6; i++) {
    const d = 24 + i * 14;
    p.smoke.push({
      x: player.x - Math.cos(player.angle) * d + (Math.random() - 0.5) * 14,
      y: player.y - Math.sin(player.angle) * d + (Math.random() - 0.5) * 14,
      vx: 0, vy: 0, r: 10 + Math.random() * 6, life: 1.5, maxLife: 1.5,
    });
  }
  // Boost flames at the exhausts (the live loop keeps emitting while drafting).
  for (let i = 0; i < 3; i++) {
    const back = player.angle + Math.PI;
    p.flames.push({
      x: player.x + Math.cos(back) * (20 + i * 8),
      y: player.y + Math.sin(back) * (20 + i * 8),
      vx: Math.cos(back) * 260, vy: Math.sin(back) * 260, life: 0.5,
    });
  }
  // Speed lines along the track around the player (never stray streaks).
  for (let i = 0; i < 5; i++) {
    const s = pointAt(pn.s - 0.012 + i * 0.006);
    p.lines.push({
      x: s.x + (Math.random() - 0.5) * 50,
      y: s.y + (Math.random() - 0.5) * 50,
      len: 40, angle: s.angle, life: 0.6,
    });
  }
}
