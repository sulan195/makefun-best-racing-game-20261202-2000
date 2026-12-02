// EMBERLINE GP — deterministic screenshot staging. One job: put the race into
// a photogenic, reproducible state from the URL (?shot= & ?seed=) so the dossier
// screenshots are real renders of the game's own code, not hand-composed images.
//   ?shot=start  — grid, countdown lights on (the start that feels like a start)
//   ?shot=race   — lap 2, mid-pack battle, player drafting a rival (the cover)
//   ?shot=finish — final lap, player crossing the line with the pack behind
//   &auto=1      — autopilot drives the player car (no keyboard needed)
//   &seed=N      — seeded RNG so the staging is identical every run.

import { GAME } from './config.js';
import { pointAt, nearest } from './track.js';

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
export function fastForward(race, seconds) {
  const dt = 1 / 60;
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) race.step(dt, true);
}

// Stage the race for a screenshot. Called once after reset, before the first frame.
export function stageShot(race, shot, rng) {
  if (shot === 'start') {
    race.phase = 'countdown';
    race.countdownAt = performance.now();
    // Stage mid-countdown: two red lights lit, cars still on the grid.
    race.countdownElapsed = GAME.countdownStepMs * 2 + 100;
    race.countdownStep = 2;
    return;
  }
  if (shot === 'race' || shot === 'finish') {
    race.phase = 'racing';
    race.clock = 0;
    // Drive everyone with AI for a while, then hand the player to autopilot.
    const seconds = shot === 'race' ? 26 : 44;
    fastForward(race, seconds);
    // Re-sync lap clocks to the staged moment.
    for (const car of race.cars) {
      car.lapStart = 0;
      car.lapTimes = car.lapTimes.slice(-1);
    }
    race.clock = seconds * 1000;
    race.auto = true;
    if (shot === 'race') {
      // Put the player right on a rival's bumper so the slipstream reads.
      const player = race.cars.find((c) => c.isPlayer);
      const rival = race.cars.find((c) => !c.isPlayer && c.totalProgress > player.totalProgress);
      if (rival) {
        const near = nearest(rival.x, rival.y);
        const back = pointAt(near.s - 0.004);
        player.x = back.x;
        player.y = back.y;
        player.angle = back.angle;
        player.speed = rival.speed;
        player.boost = 0.62;
        player.slipstreaming = true;
      }
    }
    return;
  }
}
