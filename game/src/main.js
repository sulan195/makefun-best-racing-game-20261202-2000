// EMBERLINE GP — race orchestration. One job: the game loop + race state machine.
// Title → countdown → racing → finished, camera, slipstream, particles, HUD, audio.

import { GAME, DRIVERS, TRACK, clamp } from './config.js';
import { gridSlot, nearest, pointAt, LENGTH } from './track.js';
import { createCar, stepCar, updateLap } from './physics.js';
import { driveAI, driveAuto, skillFor } from './ai.js';
import {
  createParticles, emitSmoke, emitSparks, emitFlame, emitSpeedLine,
  addSkid, updateParticles,
} from './particles.js';
import {
  createAudio, ensureAudio, setEngine, setSkid,
  beepCountdown, beepBoost, fanfare, toggleMute,
} from './audio.js';
import { createHud, updateHud, showCenter, hideCenter, showLights, showGo, showResults, hideResults, fmtTime } from './hud.js';
import { createInput, readDriveInput, consumeFlag } from './input.js';
import { renderFrame } from './render.js';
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
  };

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
    race.positions = [...race.cars];
    race.phase = 'title';
    race.clock = 0;
    race.countdownStep = 0;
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
    showLights(hud, 0);
    beepCountdown(audio, false);
  }

  function step(dt, silent = false) {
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
      if (lapEvent === 'lap' && car.isPlayer) {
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
          emitFlame(particles, car.x, car.y, car.angle);
          if (events.boostStart) beepBoost(audio);
        }
      }
    }
    if (!silent) {
      sortPositions();
      updateParticles(particles, dt);
      // Speed lines at the screen edge when the player is flat out.
      if (player && Math.abs(player.speed) > 400 && Math.random() < 0.5) {
        const a = player.angle + (Math.random() - 0.5) * 2.4;
        emitSpeedLine(particles, player.x + Math.cos(a) * 420, player.y + Math.sin(a) * 420, player.angle);
      }
    }
  }

  function updateCamera(dt) {
    const player = race.cars.find((c) => c.isPlayer);
    if (!player) return;
    const look = GAME.cameraLookahead;
    const tx = player.x + Math.cos(player.angle) * look;
    const ty = player.y + Math.sin(player.angle) * look;
    const k = Math.min(1, dt * 4);
    race.camera.x += (tx - race.camera.x) * k;
    race.camera.y += (ty - race.camera.y) * k;
    if (race.shake > 0) {
      race.camera.x += (Math.random() - 0.5) * race.shake;
      race.camera.y += (Math.random() - 0.5) * race.shake;
      race.shake *= Math.max(0, 1 - dt * 6);
      if (race.shake < 0.3) race.shake = 0;
    }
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
        showLights(hud, stepNo);
        if (stepNo < 3) beepCountdown(audio, false);
      }
      if (elapsed >= GAME.countdownStepMs * 3) {
        race.phase = 'racing';
        race.clock = 0;
        for (const car of race.cars) car.lapStart = 0;
        showGo(hud);
        beepCountdown(audio, true);
        hideCenter(hud);
      }
    }
    if (race.phase === 'racing') step(dt);
    if (race.phase === 'racing' || race.phase === 'countdown' || race.phase === 'finished') {
      updateCamera(dt);
    }
    const player = race.cars.find((c) => c.isPlayer);
    if (player) {
      setEngine(audio, Math.abs(player.speed) / GAME.carTopSpeed, player.boosting, race.phase === 'racing');
      setSkid(audio, player.drifting && race.phase === 'racing');
    }
    if (race.phase === 'racing' || race.phase === 'finished') updateHud(hud, race);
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
    hud.title.classList.add('hidden');
    // The start shot is staged mid-countdown: light the two red lamps now so
    // the first rendered frame already shows them.
    if (race.shot === 'start') showLights(hud, 2);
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
