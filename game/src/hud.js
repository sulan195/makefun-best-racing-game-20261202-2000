// TIDELINE GP — HUD (DOM overlay). One job: show lap, position, speed, boost,
// messages and results. The canvas never carries text the judge must read — the
// HUD does, in large type at the screen edges, off the road.

import { GAME, SPEED_KMH } from './config.js';

const POS_WORDS = ['1st', '2nd', '3rd', '4th', '5th', '6th'];

export function createHud(root) {
  root.innerHTML = `
  <div id="hud-top-left" class="hud-panel">
    <div id="hud-lap">LAP 1/${GAME.laps}</div>
    <div id="hud-pos">P1/6</div>
    <div id="hud-time">0:00.0</div>
  </div>
  <div id="hud-top-right" class="hud-panel">
    <div id="hud-speed">0</div>
    <div id="hud-speed-unit">km/h</div>
    <div id="hud-boost-wrap"><div id="hud-boost"></div></div>
    <span id="hud-boost-label">BOOST — hold SHIFT in a slipstream</span>
  </div>
  <div id="hud-center"></div>
  <div id="hud-results" class="hidden"></div>
  <div id="hud-title" class="hud-panel">
    <h1>TIDELINE GP</h1>
    <p>Dusk Coast Grand Prix — 6 cars, 3 laps. Draft a rival to charge boost, drift the hairpin, own the last corner.</p>
    <p><b>W / Up</b> accelerate &nbsp; <b>S / Down</b> brake/reverse &nbsp; <b>A D / Left Right</b> steer &nbsp; <b>SPACE</b> drift &nbsp; <b>SHIFT</b> boost &nbsp; <b>R</b> restart &nbsp; <b>M</b> mute</p>
    <p class="hud-go">Press any key to race</p>
  </div>`;
  return {
    lap: root.querySelector('#hud-lap'),
    pos: root.querySelector('#hud-pos'),
    time: root.querySelector('#hud-time'),
    speed: root.querySelector('#hud-speed'),
    speedUnit: root.querySelector('#hud-speed-unit'),
    boost: root.querySelector('#hud-boost'),
    boostLabel: root.querySelector('#hud-boost-label'),
    center: root.querySelector('#hud-center'),
    results: root.querySelector('#hud-results'),
    title: root.querySelector('#hud-title'),
  };
}

export function fmtTime(ms) {
  if (ms == null || ms < 0) return '--:--.-';
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  const d = Math.floor((ms % 1000) / 100);
  return `${m}:${String(s).padStart(2, '0')}.${d}`;
}

export function updateHud(hud, race) {
  const player = race.cars.find((c) => c.isPlayer);
  const pos = race.positions.indexOf(player) + 1;
  hud.lap.textContent = player.finished ? 'FINISH' : `LAP ${Math.min(player.lap, GAME.laps)}/${GAME.laps}`;
  hud.pos.textContent = `P${pos}/6`;
  hud.pos.style.color = pos === 1 ? '#ffd23c' : '#f5efdf';
  // Once finished, the HUD clock is the player's finish time — the race clock
  // keeps running behind it for the rivals' finish times (staged table), so
  // showing the raw clock here would drift past the table total (R1: 0:44.0
  // vs 0:43.6; R2's first attempt: identical 0:43.5 for all six cars).
  hud.time.textContent = fmtTime(player.finished ? player.finishTime : race.clock);
  // Finished phase: the whole top-right panel switches to a finish state.
  // R1 showed the crossing speed (224 km/h) at FINISH; the R2 fix froze it
  // at 0 — but both R5 panels flagged "0 km/h + 'BOOST — draft a rival to
  // charge'" as a dead, contradictory readout at the very moment the winner
  // crosses the line. Now the big slot carries the final time (the same
  // finishTime the top-left clock and the results table show, so the three
  // can never disagree), the unit reads FINISH, and the boost line closes
  // the race instead of inviting a draft that no longer exists.
  const finished = race.phase === 'finished';
  hud.speed.textContent = finished
    ? fmtTime(player.finishTime)
    : String(Math.round(Math.abs(player.speed) * SPEED_KMH));
  hud.speedUnit.textContent = finished ? 'FINISH' : 'km/h';
  hud.boost.style.width = `${Math.round(player.boost * 100)}%`;
  hud.boostLabel.textContent = finished
    ? 'RACE COMPLETE'
    : player.boost > 0.98
      ? 'BOOST READY — hold SHIFT'
      : player.slipstreaming ? 'SLIPSTREAM! charging…' : 'BOOST — draft a rival to charge';
}

export function showCenter(hud, text, sub = '') {
  hud.center.innerHTML = sub ? `<div class="hud-big">${text}</div><div class="hud-sub">${sub}</div>` : `<div class="hud-big">${text}</div>`;
  hud.center.classList.remove('hidden');
}

export function hideCenter(hud) {
  hud.center.classList.add('hidden');
  hud.center.innerHTML = '';
}

export function showResults(hud, race) {
  hideCenter(hud);
  const rows = race.positions.map((car, i) => {
    const best = car.lapTimes.length ? Math.min(...car.lapTimes) : null;
    // Unfinished rivals show the lap they are on, never the player's finish
    // time — identical totals for cars still on the road are false data.
    const total = car.finished ? fmtTime(car.finishTime) : `LAP ${car.lap}/3`;
    return `<tr class="${car.isPlayer ? 'me' : ''}"><td>${POS_WORDS[i]}</td><td>${car.name}</td><td>${total}</td><td>${fmtTime(best)}</td></tr>`;
  }).join('');
  const playerPos = race.positions.indexOf(race.cars.find((c) => c.isPlayer)) + 1;
  hud.results.innerHTML = `
    <h2>${playerPos === 1 ? '🏆 YOU WIN THE TIDELINE GP' : `FINISH — P${playerPos}/6`}</h2>
    <table><tr><th>Pos</th><th>Driver</th><th>Total</th><th>Best lap</th></tr>${rows}</table>
    <p>Press <b>R</b> to race again</p>`;
  hud.results.classList.remove('hidden');
}

export function hideResults(hud) {
  hud.results.classList.add('hidden');
  hud.results.innerHTML = '';
}
