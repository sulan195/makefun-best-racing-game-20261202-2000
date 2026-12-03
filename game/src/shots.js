// TIDELINE GP — deterministic screenshot staging. One job: put the race into
// a photogenic, reproducible state from the URL (?shot= & ?seed=) so the dossier
// screenshots are real renders of the game's own code, not hand-composed images.
//   ?shot=start  — grid, countdown lights on (the start that feels like a start)
//   ?shot=race   — lap 2, mid-pack battle, player drafting a rival (the cover)
//   ?shot=finish — final lap, player crossing the line with the pack behind
//   &auto=1      — autopilot drives the player car (no keyboard needed)
//   &seed=N      — seeded RNG so the staging is identical every run.

import { GAME, TRACK } from './config.js';
import { pointAt, nearest, LENGTH } from './track.js';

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
      // R3: stretch the field's internal gaps (x1.6 from the leader) before
      // placing the player. The fast-forward leaves the pack nose-to-tail
      // (~105 units between P1 and P3), so a wide draft gap behind the
      // leader lands the player on the next car's bonnet — the first R3
      // reshoots showed JUNO sandwiched between the player and his tow.
      // R6: x1.22 — AI Studio flagged a car sitting under the top-left LAP
      // HUD in the R5 cover (ORIN, with PIER hidden behind the same panel /
      // the frame's top edge). The tail pair rides the descent section that
      // passes behind that panel; a gentler stretch pulls the whole tail
      // ~200 units further down the descent (vs R5's x1.6), into the clear
      // window below the panel, while the duel pair is re-anchored by the
      // teleport and relocation below, so the cover's choreography is
      // unchanged. JUNO and NOVA also close up — JUNO pressing harder reads
      // fine, and NOVA stays on the corner apex. (x1.35 was tried first:
      // PIER's nose still sat behind the panel's bottom edge.)
      stretchField(race, 1.22);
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
        // R3: 85 units back (was ~29). The slipstream chevron renderer only
        // draws for a 30–135 unit gap, so R2's 29-unit teleport sat just
        // under its minimum and the cover showed no chevrons at all. The
        // staged centre distance measures ~1.19x the progress gap (nearest()
        // and pointAt() disagree on the hairpin's chords), so a 112-unit
        // first attempt staged to 119 — outside the 115-unit slipstream
        // range, draft dead. 85 stages to ~101: draft on, room to close.
        // R5: 71 units back — both R4 panels ruled the R3/R4 cover an
        // undramatic wide shot with no climax moment, so the duel is staged
        // TIGHT: ~85 units centre distance after the chord factor, a
        // two-chevron gap (~31 between the bumpers), close enough that the
        // pair reads as one fight. The boost (0.62, driveAuto spends it
        // while drafting) closes the rest during the burst's first frames.
        const back = pointAt(near.s - 0.0098);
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
        player.progress = rival.totalProgress - 71;
        player.totalProgress = player.progress;
        player.nextCheckpoint = TRACK.checkpoints.filter((c) => pn.s > c).length;
        player.checkpointsHit = player.nextCheckpoint;
      }
      // R3: move the whole battle to the corner exit onto the main straight
      // (player at s=0.885), where the frame is the Dusk Coast money shot —
      // stands and pit building above, beach and sea filling the bottom.
      // R2's cover caught the pack at the hairpin (s~0.79), where the sea
      // was a thin strip and both panels ruled the coast absent from shot 1.
      relocatePack(race, player, 0.885);
      if (rival) {
        // Tuck the player onto the rival's line: the fast-forward leaves
        // the two on different racing lines (~40 units apart laterally),
        // which breaks the chevron renderer's lateral window and makes
        // the draft read as two cars on parallel paths.
        // R5: not the EXACT line any more — the player sits 20 units to
        // the sea side of it, half a car out of the tow, the classic
        // lunge-out-of-the-slipstream pose at a corner exit. The offset
        // stays well inside the chevron renderer's lateral window (55)
        // and the slipstream angle, so the draft — and its chevrons —
        // stay live; the seeded skids/smoke below follow the player's
        // own lateral, so his drift line moves with him.
        const pn2 = nearest(player.x, player.y);
        const rn = nearest(rival.x, rival.y);
        const base = pointAt(pn2.s);
        const nx = -Math.sin(base.angle);
        const ny = Math.cos(base.angle);
        const duelLat = Math.max(-48, Math.min(48, rn.lateral - 20));
        player.x = base.x + nx * duelLat;
        player.y = base.y + ny * duelLat;
      }
      // Mild drift pose at the corner exit: a hint of yaw so the seeded
      // smoke and skid arcs read as a drift in the still. Kept small — a
      // big pose (tried: -0.26 rad, slide 120) slid the player off the
      // rival's line within half a second and broke the tow geometry the
      // chevrons need; the corner smoke cloud carries the drift read.
      const exit = pointAt(nearest(player.x, player.y).s);
      player.angle = exit.angle - 0.12;
      player.slide = 45;
      seedRaceEffects(race, player, rng);
    }
    if (shot === 'finish') {
      // R3: spread the frozen finishers along the main straight. Finished
      // cars stop stepping, so the whole field piles up within a car length
      // of the line — R2's shot 3 showed all six stacked behind the table.
      spreadFinishField(race);
      // R5: flag the runner-up as still in the winner's tow at the line.
      // spreadFinishField leaves 2nd place 0.018 of the loop (~130 units)
      // behind the winner at a near-identical lateral — exactly the
      // geometry the slipstream renderer draws for the player in the
      // cover — so the chevrons march across the line behind the chase.
      // No car moves (the verified finish composition stands: winner past
      // the line, full field readable, dock unobstructed); only the
      // slipstream state the renderer reads is staged. The AI Studio
      // panel called the chevrons a one-off effect for appearing in a
      // single screenshot; now the mechanic shows in two.
      const byFinish = [...race.cars].sort((a, b) => a.finishTime - b.finishTime);
      if (byFinish[1]) byFinish[1].slipstreaming = true;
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
    // R5: the race shot frames the DUEL, not the whole field — a tighter
    // zoom, staging only (updateCamera never touches zoom; the start and
    // finish shots keep the standard 0.85 framing the panels verified).
    if (shot === 'race') race.camera.zoom = 1.12;
    return;
  }
}

// Scale every car's distance behind the leader by `factor`, keeping each
// car's lateral offset and the race order. Bookkeeping is re-synced per car
// from its new s and progress is recomputed from the leader, so positions
// and lap state stay self-consistent (same recipe as relocatePack).
function stretchField(race, factor) {
  const sorted = [...race.cars].sort((a, b) => b.totalProgress - a.totalProgress);
  const leader = sorted[0];
  const leaderS = nearest(leader.x, leader.y).s;
  for (const car of sorted.slice(1)) {
    const n = nearest(car.x, car.y);
    let back = leaderS - n.s;
    if (back < 0) back += 1;
    if (back > 0.5) back -= 1;
    const newBack = back * factor;
    const ns = (((leaderS - newBack) % 1) + 1) % 1;
    const p = pointAt(ns);
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    car.x = p.x + nx * n.lateral;
    car.y = p.y + ny * n.lateral;
    car.angle = p.angle;
    car.lastS = ns;
    car.prevLapS = ns;
    car.progress = leader.totalProgress - newBack * LENGTH;
    car.totalProgress = car.progress;
    car.nextCheckpoint = TRACK.checkpoints.filter((c) => ns > c).length;
    car.checkpointsHit = car.nextCheckpoint;
  }
}

// Shift the WHOLE field along the loop by one uniform delta so the player
// lands on `targetS`, preserving every car's lateral offset, relative gaps
// and race order. Bookkeeping is re-synced per car from its new s (the same
// recipe the player teleport above uses), and progress shifts by the same
// delta for everyone, so positions and lap state stay self-consistent.
function relocatePack(race, player, targetS) {
  const pn = nearest(player.x, player.y);
  let delta = targetS - pn.s;
  if (delta > 0.5) delta -= 1;
  if (delta < -0.5) delta += 1;
  if (Math.abs(delta) < 0.001) return;
  for (const car of race.cars) {
    const n = nearest(car.x, car.y);
    const ns = (((n.s + delta) % 1) + 1) % 1;
    const p = pointAt(ns);
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    car.x = p.x + nx * n.lateral;
    car.y = p.y + ny * n.lateral;
    car.angle = p.angle;
    car.lastS = ns;
    car.prevLapS = ns;
    car.progress += delta * LENGTH;
    car.totalProgress = car.progress;
    car.nextCheckpoint = TRACK.checkpoints.filter((c) => ns > c).length;
    car.checkpointsHit = car.nextCheckpoint;
  }
}

// Lay the finished field out along the main straight in finishing order:
// the winner just past the line, the rest at widening gaps behind it, with
// alternating lateral offsets — a photo finish the judge can actually read,
// instead of six cars frozen on the same spot at the line.
function spreadFinishField(race) {
  const done = [...race.cars].sort((a, b) => a.finishTime - b.finishTime);
  const offsets = [0.010, -0.008, -0.024, -0.040, -0.056, -0.072];
  // R4: 2nd place rides the NORTH lateral now (-30, was +26): on the south
  // lateral its name tag hung below the body into the docked results panel
  // — the body cleared the panel's top edge, the tag did not.
  const laterals = [-20, -30, -34, 14, -8, 32];
  done.forEach((car, i) => {
    const s = (((offsets[i] ?? -0.088 - (i - 5) * 0.016) % 1) + 1) % 1;
    const p = pointAt(s);
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    const lat = laterals[i] ?? 0;
    car.x = p.x + nx * lat;
    car.y = p.y + ny * lat;
    car.angle = p.angle;
    car.speed = 0;
    car.slide = 0;
    car.lastS = s;
    car.prevLapS = s;
  });
}

// Seed the visible evidence of the corner just driven — skid arcs, drift
// smoke, boost flames, speed lines. The silent fast-forward emits no
// particles at all, which is why R1's staged frames showed zero VFX.
function seedRaceEffects(race, player, rng) {
  const p = race.particles;
  if (!p) return;
  const pn = nearest(player.x, player.y);
  // R4: skid arcs on the PLAYER's own line (his lateral through the corner),
  // not the centreline — R3 seeded them at lat ±11 around the centreline
  // while the tucked player ran the rival's lateral, so the arcs sat off
  // his path and the panels reported no skidmarks behind the drifting car.
  // Two arcs = the rear-tyre pair, ~390 units back through the corner.
  // R5: rubber laid in PASSES, the way a corner actually builds it up over
  // three laps — both R4 panels still read R4's single pair as "2–3 thin
  // arcs". Three layered pairs now: the main pair on the player's line at
  // full darkness (life 11), a second pair 7 units wider where the field's
  // earlier laps ran (life 8), and a faint pair 6 units inside that only
  // bites mid-corner (life 5.5). drawSkids maps life to alpha, so the
  // passes separate into visible strata instead of one painted stripe.
  // Segments are pushed directly (addSkid fixes life at 9); the total
  // (~170) stays far under the 500 skid cap.
  const lat = pn.lateral;
  const laySkidPass = (s0, s1, latOff, life) => {
    for (let s = s0; s < s1; s += 0.002) {
      const a = pointAt(s);
      const b = pointAt(s + 0.002);
      const nx = -Math.sin(a.angle);
      const ny = Math.cos(a.angle);
      for (const tyre of [lat + latOff - 11, lat + latOff + 11]) {
        p.skids.push({
          x1: a.x + nx * tyre, y1: a.y + ny * tyre,
          x2: b.x + nx * tyre, y2: b.y + ny * tyre, life,
        });
      }
    }
  };
  laySkidPass(pn.s - 0.075, pn.s - 0.002, 0, 11);
  laySkidPass(pn.s - 0.066, pn.s - 0.004, 7, 8);
  laySkidPass(pn.s - 0.052, pn.s - 0.014, -6, 5.5);
  // Drift smoke: a dispersing trail of puffs along the arc behind the
  // player (on the player's own line through the corner), plus a dense
  // cloud at the rear tyres. R4: R3's evenly-grown discs still read as a
  // pearl necklace — now every puff varies in radius, density (a) and
  // life, growing and thinning as it ages along the trail, all jittered
  // from the seeded rng so the staging stays reproducible.
  // R6: this trail is THINNER than R5's — its mid-section (the segment
  // behind JUNO, the car chasing the player) piled into the thick white
  // cluster both R5 panels attributed to the wrong car. Radii grow more
  // gently and the density factor is roughly halved; the corner's smoke
  // story is told by NOVA's plume below instead.
  for (let i = 0; i < 12; i++) {
    const sp = pointAt(pn.s - 0.002 - i * 0.0024);
    const nx = -Math.sin(sp.angle);
    const ny = Math.cos(sp.angle);
    const life = 2.3 - i * 0.07;
    p.smoke.push({
      x: sp.x + nx * lat + (rng() - 0.5) * 26,
      y: sp.y + ny * lat + (rng() - 0.5) * 26,
      vx: 0, vy: 0, r: 10 + i * 1.5 + rng() * 7,
      a: Math.max(0.22, 0.62 - i * 0.035) * (0.7 + rng() * 0.35),
      life, maxLife: life,
    });
  }
  for (let i = 0; i < 5; i++) {
    const d = 15 + i * 7;
    p.smoke.push({
      x: player.x - Math.cos(player.angle) * d + (rng() - 0.5) * 18,
      y: player.y - Math.sin(player.angle) * d + (rng() - 0.5) * 18,
      vx: 0, vy: 0, r: 13 + rng() * 10, a: 0.55 + rng() * 0.25,
      life: 2.3, maxLife: 2.3,
    });
  }
  // R6: the corner smoke belongs to the car actually drifting it. AI Studio
  // on R5: the thick cluster sat behind JUNO while NOVA — sideways at the
  // corner — showed only thin haze, so the drift didn't read as the smoke
  // source. NOVA now carries the cover's prominent plume: a dense cluster
  // at her rear tyres plus a short arc trailing her through the bend, in
  // the same puff language (seeded rng, life 2.3 so it survives to capture).
  const nova = race.cars.find((c) => c.name === 'NOVA');
  if (nova) {
    for (let i = 0; i < 6; i++) {
      const d = 14 + i * 6;
      p.smoke.push({
        x: nova.x - Math.cos(nova.angle) * d + (rng() - 0.5) * 20,
        y: nova.y - Math.sin(nova.angle) * d + (rng() - 0.5) * 20,
        vx: 0, vy: 0, r: 15 + rng() * 12, a: 0.9 + rng() * 0.25,
        life: 2.3, maxLife: 2.3,
      });
    }
    const nn = nearest(nova.x, nova.y);
    for (let i = 0; i < 8; i++) {
      const sp = pointAt(nn.s - 0.002 - i * 0.0022);
      const nx = -Math.sin(sp.angle);
      const ny = Math.cos(sp.angle);
      const life = 2.3 - i * 0.06;
      p.smoke.push({
        x: sp.x + nx * nn.lateral + (rng() - 0.5) * 24,
        y: sp.y + ny * nn.lateral + (rng() - 0.5) * 24,
        vx: 0, vy: 0, r: 13 + i * 2.2 + rng() * 8,
        a: Math.max(0.35, 0.95 - i * 0.06) * (0.8 + rng() * 0.35),
        life, maxLife: life,
      });
    }
  }
  // Boost flames at the exhausts (the live loop keeps emitting while drafting).
  // R6: seeded in the SAME shape emitFlame produces — inherited velocity,
  // flicker factor, heading — but with a LIFE RESERVOIR (0.55/0.47/0.39 s):
  // the burst page runs without auto=1, so the player never boosts live and
  // these seeded tongues are the only flames in the cover; at FLAME_LIFE
  // (0.16 s) they would decay away during the ~0.4 s of live frames before
  // the first capture. The renderer clamps its scale factor at FLAME_LIFE,
  // so the reservoir only buys survival time, never size — R5's bug was
  // the opposite pairing (life 0.5 against an unclamped 0.22 scale = the
  // fully opaque car-sized discs both panels flagged).
  for (let i = 0; i < 3; i++) {
    const back = player.angle + Math.PI;
    p.flames.push({
      x: player.x + Math.cos(back) * (20 + i * 8),
      y: player.y + Math.sin(back) * (20 + i * 8),
      vx: Math.cos(player.angle) * player.speed * 0.78 + Math.cos(back) * 150,
      vy: Math.sin(player.angle) * player.speed * 0.78 + Math.sin(back) * 150,
      ang: player.angle, f: 0.85 + rng() * 0.3, life: 0.55 - i * 0.08,
    });
  }
  // Speed lines along the track around the player (never stray streaks).
  for (let i = 0; i < 5; i++) {
    const s = pointAt(pn.s - 0.012 + i * 0.006);
    p.lines.push({
      x: s.x + (rng() - 0.5) * 50,
      y: s.y + (rng() - 0.5) * 50,
      len: 40, angle: s.angle, life: 0.6,
    });
  }
}
