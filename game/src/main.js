// TIDELINE GP — race orchestration. One job: the game loop + race state machine.
// Title → countdown → racing → finished, camera, slipstream, particles, HUD, audio.

import { GAME, DRIVERS, TRACK, clamp } from './config.js';
import { gridSlot, nearest, pointAt, LENGTH } from './track.js';
import { createCar, stepCar, updateLap, separateCars } from './physics.js';
import { driveAI, driveAuto, skillFor } from './ai.js';
import {
  createParticles, emitSmoke, emitSparks, emitFlame, emitSpeedLine,
  addSkid, updateParticles,
} from './particles.js';
import {
  createAudio, ensureAudio, setEngine, setSkid,
  beepCountdown, beepBoost, fanfare, toggleMute,
} from './audio.js';
import { createHud, updateHud, showCenter, hideCenter, showResults, hideResults, fmtTime } from './hud.js';
import { createInput, readDriveInput, consumeFlag } from './input.js';
import { renderFrame, WORLD_W, WORLD_H } from './render.js';
import { parseShot, stageShot } from './shots.js';
import { mulberry32 } from './config.js';

export function createRace(canvas, hudRoot, opts = {}) {
  const seed = opts.seed || 7;
  const rng = mulberry32(seed);
  const ctx = canvas.getContext('2d');
  const hud = createHud(hudRoot);
  const input = createInput();
  const audio = createAudio();
  const particles = createParticles();

  const race = {
    seed,
    cars: [],
    skills: [],
    positions: [],
    phase: 'title', // title | countdown | racing | paused | finished
    clock: 0,
    countdownAt: 0,
    countdownElapsed: 0, // ms of countdown shown (accumulated from frame dt)
    countdownStep: 0,
    camera: { x: 1600, y: 1100, zoom: GAME.cameraZoom },
    auto: !!opts.auto,
    shot: opts.shot || '',
    message: '',
    messageAt: 0,
    lastTime: 0,
    shake: 0,
    resultsFinal: false, // set once the results table shows every finisher
  };
  // Exposed for screenshot staging (shots.js seeds particles for the cover).
  race.particles = particles;

  function reset() {
    race.cars = DRIVERS.map((driver, i) => {
      const slot = gridSlot(i);
      const car = createCar(driver, slot);
      car.grid = i;
      const near = nearest(slot.x, slot.y);
      car.lastS = near.s;
      car.prevLapS = near.s;
      car.lapStart = 0;
      return car;
    });
    race.skills = race.cars.map((car, i) => (car.isPlayer ? null : skillFor(i - 1, rng)));
    // Grid order: the player starts on the front row (grid slot 0), so the
    // opening position is P1/6 — R1 showed P6/6 because the HUD was never
    // updated during the countdown and the markup hardcoded P6/6.
    race.positions = [...race.cars];
    race.phase = 'title';
    race.clock = 0;
    race.countdownStep = 0;
    race.resultsFinal = false;
    race.auto = !!opts.auto;
    particles.smoke.length = 0;
    particles.sparks.length = 0;
    particles.flames.length = 0;
    particles.lines.length = 0;
    particles.skids.length = 0;
    hideResults(hud);
    hideCenter(hud);
    hud.title.classList.remove('hidden');
  }

  function sortPositions() {
    race.positions = [...race.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
  }

  // Slipstream: player tucked behind a rival charges boost. Returns true while drafting.
  function slipstreamCheck(player) {
    let best = null;
    let bestD = Infinity;
    for (const other of race.cars) {
      if (other === player) continue;
      if (other.totalProgress <= player.totalProgress) continue;
      const dx = other.x - player.x;
      const dy = other.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d > GAME.slipstreamRange || d >= bestD) continue;
      const ang = Math.atan2(dy, dx);
      let diff = Math.abs(((ang - player.angle + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      if (diff < GAME.slipstreamAngle) {
        best = other;
        bestD = d;
      }
    }
    return best !== null;
  }

  function startCountdown() {
    race.phase = 'countdown';
    race.countdownAt = performance.now();
    race.countdownElapsed = 0;
    race.countdownStep = 0;
    hud.title.classList.add('hidden');
    beepCountdown(audio, false);
  }

  function step(dt, silent = false) {
    // The clock runs while racing AND through a silent fast-forward — the
    // rivals need the advancing clock for their own finish times, or the
    // staged table shows identical totals for all six cars (R2's first
    // reshoot: every row 0:43.5). The HUD never shows the raw clock after
    // the player finishes — updateHud displays the player's frozen
    // finishTime instead, so HUD and table always agree.
    if (race.phase === 'racing' || silent) {
      race.clock += dt * 1000;
    }
    const player = race.cars.find((c) => c.isPlayer);
    for (let i = 0; i < race.cars.length; i++) {
      const car = race.cars[i];
      if (car.finished) continue;
      let inputState;
      if (car.isPlayer && !race.auto) {
        inputState = readDriveInput(input);
        if (race.phase !== 'racing') inputState = { throttle: 0, brake: 0, steer: 0, handbrake: false, boost: false, reverse: false };
      } else {
        const gap = race.positions.indexOf(player) >= 0
          ? player.totalProgress - car.totalProgress : 0;
        inputState = car.isPlayer
          ? driveAuto(car, dt)
          : driveAI(car, race.skills[i], gap, dt);
      }
      // Player boost: only while drafting-charged.
      if (car.isPlayer) {
        car.slipstreaming = slipstreamCheck(car);
        if (car.slipstreaming && !car.boosting) {
          car.boost = Math.min(1, car.boost + GAME.boostChargePerSec * dt);
        }
        inputState.boost = inputState.boost && car.boost > 0.02;
      }
      const prevX = car.x;
      const prevY = car.y;
      const events = stepCar(car, inputState, dt);
      const lapEvent = updateLap(car, race.clock);
      // Lap/finish transitions are state, not effects: they run even during
      // a silent fast-forward, so a staged finish shows its results table.
      // The centre banner, though, is a live effect: during a silent
      // fast-forward it schedules its own hide 1.6 s later, so the banner
      // was still up over the cars when the burst captured the cover.
      if (lapEvent === 'lap' && car.isPlayer && !silent) {
        const lapNo = Math.min(car.lap, GAME.laps);
        showCenter(hud, lapNo === GAME.laps ? 'FINAL LAP' : `LAP ${lapNo}/${GAME.laps}`, lapNo === GAME.laps ? 'Make it count.' : `Best ${fmtTime(Math.min(...car.lapTimes))}`);
        setTimeout(() => { hideCenter(hud); }, 1600);
      }
      if (lapEvent === 'finish' && car.isPlayer) {
        race.phase = 'finished';
        fanfare(audio);
        sortPositions();
        showResults(hud, race);
      }
      if (!silent) {
        if (events.skid) {
          emitSmoke(particles, car.x - Math.cos(car.angle) * 20, car.y - Math.sin(car.angle) * 20, -Math.cos(car.angle) * car.speed * 0.2, -Math.sin(car.angle) * car.speed * 0.2);
          const wx = car.x - Math.cos(car.angle) * 18;
          const wy = car.y - Math.sin(car.angle) * 18;
          addSkid(particles, prevX, prevY, wx, wy);
        }
        if (events.spark) {
          emitSparks(particles, car.x, car.y, Math.cos(car.angle), Math.sin(car.angle));
          race.shake = Math.max(race.shake, 5);
        }
        if (car.boosting) {
          // Pass the car's velocity so the flame inherits it (see emitFlame).
          emitFlame(particles, car.x, car.y, car.angle,
            Math.cos(car.angle) * car.speed, Math.sin(car.angle) * car.speed);
          if (events.boostStart) beepBoost(audio);
        }
      }
    }
    // Cars are solid: separate any pair that overlapped this step (R2 — R1
    // let cars pass straight through each other, including at the finish).
    separateCars(race.cars);
    // Once every car has finished, re-render the results table with final
    // totals for the whole field (the table drawn at the player's finish
    // shows unfinished rivals as "LAP 3/3"). Live this never fires — the loop
    // stops stepping once the player finishes — but a staged fast-forward
    // keeps stepping, so the staged finish table is complete.
    if (race.phase === 'finished' && !race.resultsFinal && race.cars.every((c) => c.finished)) {
      race.resultsFinal = true;
      sortPositions();
      showResults(hud, race);
    }
    if (!silent) {
      sortPositions();
      updateParticles(particles, dt);
      // Speed lines at the screen edge when the player is flat out — but
      // only when the streak lands near the road. R1 spawned them at random
      // offsets, so stray white streaks floated on the grass and read as
      // artifacts in the screenshots.
      if (player && Math.abs(player.speed) > 400 && Math.random() < 0.5) {
        const a = player.angle + (Math.random() - 0.5) * 2.4;
        const lx = player.x + Math.cos(a) * 420;
        const ly = player.y + Math.sin(a) * 420;
        if (Math.abs(nearest(lx, ly).lateral) < TRACK.halfWidth + 40) {
          emitSpeedLine(particles, lx, ly, player.angle);
        }
      }
    }
  }

  function updateCamera(dt, viewW, viewH) {
    const player = race.cars.find((c) => c.isPlayer);
    if (!player) return;
    const look = GAME.cameraLookahead;
    const tx = player.x + Math.cos(player.angle) * look;
    let ty = player.y + Math.sin(player.angle) * look;
    // R4: once finished, ease the camera south so the field rides higher in
    // the frame — the results panel is docked to the bottom edge now, and
    // the winner must stay visible above it, not behind it (R3 defect).
    if (race.phase === 'finished') ty += 55;
    const k = Math.min(1, dt * 4);
    race.camera.x += (tx - race.camera.x) * k;
    race.camera.y += (ty - race.camera.y) * k;
    if (race.shake > 0) {
      race.camera.x += (Math.random() - 0.5) * race.shake;
      race.camera.y += (Math.random() - 0.5) * race.shake;
      race.shake *= Math.max(0, 1 - dt * 6);
      if (race.shake < 0.3) race.shake = 0;
    }
    // Keep the viewport inside the world: R2's cover showed a dark void
    // strip where the camera looked past the world's west edge.
    const hw = viewW / 2 / race.camera.zoom;
    const hh = viewH / 2 / race.camera.zoom;
    if (hw * 2 < WORLD_W) race.camera.x = clamp(race.camera.x, hw, WORLD_W - hw);
    if (hh * 2 < WORLD_H) race.camera.y = clamp(race.camera.y, hh, WORLD_H - hh);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - (race.lastTime || now)) / 1000 || 0.016);
    race.lastTime = now;

    if (consumeFlag(input, 'restart')) {
      reset();
      startCountdown();
    }
    if (consumeFlag(input, 'mute')) toggleMute(audio);
    if (consumeFlag(input, 'pause')) {
      if (race.phase === 'racing') {
        race.phase = 'paused';
        showCenter(hud, 'PAUSED', 'Press P to resume');
      } else if (race.phase === 'paused') {
        race.phase = 'racing';
        hideCenter(hud);
      }
    }
    if (input.anyKey) {
      ensureAudio(audio);
      input.anyKey = false;
    }

    if (race.phase === 'title' && (input._keys.size > 0 || race.shot)) {
      startCountdown();
    }
    if (race.phase === 'countdown') {
      // Countdown advances on frame dt, not the wall clock, so a staged
      // screenshot (or a throttled tab) shows the lights it was staged with.
      race.countdownElapsed += dt * 1000;
      const elapsed = race.countdownElapsed;
      const stepNo = Math.floor(elapsed / GAME.countdownStepMs);
      if (stepNo !== race.countdownStep && stepNo <= 3) {
        race.countdownStep = stepNo;
        if (stepNo < 3) beepCountdown(audio, false);
      }
      if (elapsed >= GAME.countdownStepMs * 3) {
        race.phase = 'racing';
        race.clock = 0;
        for (const car of race.cars) car.lapStart = 0;
        beepCountdown(audio, true);
        hideCenter(hud);
      }
    }
    if (race.phase === 'racing') step(dt);
    if (race.phase === 'racing' || race.phase === 'countdown' || race.phase === 'finished') {
      updateCamera(dt, canvas.width, canvas.height);
    }
    const player = race.cars.find((c) => c.isPlayer);
    if (player) {
      setEngine(audio, Math.abs(player.speed) / GAME.carTopSpeed, player.boosting, race.phase === 'racing');
      setSkid(audio, player.drifting && race.phase === 'racing');
    }
    // The HUD also updates during the countdown: the staged start shot must
    // show the grid position (P1/6), not the markup's static default.
    if (race.phase === 'racing' || race.phase === 'finished' || race.phase === 'countdown') updateHud(hud, race);
    renderFrame(ctx, { width: canvas.width, height: canvas.height }, {
      cars: race.cars, particles, race, time: now / 1000, camera: race.camera, seed,
    });
  }

  // Public handle (also used by the headless sim through step()).
  race.step = step;
  race.reset = reset;
  race.startCountdown = startCountdown;
  race.sortPositions = sortPositions;
  race.LAP_LENGTH = LENGTH;
  race.gridSlot = gridSlot;

  reset();
  if (race.shot) {
    race.auto = race.auto || parseShot().auto;
    stageShot(race, race.shot, rng);
    // Staged shots never show the title screen — the shot IS the frame.
    // (The start shot is staged mid-countdown with two red gantry lamps lit;
    // the lights are drawn on the canvas gantry by renderFrame.)
    hud.title.classList.add('hidden');
    if (race.phase === 'title') startCountdown();
  }
  race.lastTime = performance.now();
  requestAnimationFrame(frame);
  return race;
}

export function boot(canvas, hudRoot) {
  const shot = parseShot();
  return createRace(canvas, hudRoot, { seed: shot.seed, auto: shot.auto, shot: shot.shot });
}
