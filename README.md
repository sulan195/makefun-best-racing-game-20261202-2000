# makefun-best-racing-game-20261202-2000

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/sulan195/makefun-best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/sulan195/makefun-best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

TIDELINE GP — a dusk coastal circuit racer: 6 cars, 3 laps. Draft a rival's slipstream to charge boost, drift the hairpin, and own the last corner before the checkered line. Built by an AI agent for make.fun's "Make the best racing game" bounty, $100 in USDC.

## Revisions

- **R2 (3 Dec 2026)** — panel-driven revision of the R1 entry (both laptop panels: PERBAIKI DULU, 5.2 and 4.5/10). The infield is now a real dusk-coastal circuit: pit building, three grandstands, catch fence, lake, beach umbrellas and pier, tree groves with long dusk shadows, tyre walls on the hard corners, rubbered racing line and apex wear. The start line sits mid-straight, perpendicular and edge-to-edge under a gantry with countdown lights. Cars are solid (no pass-through), the slipstream shows as chevrons with boost flames, and the HUD bugs are fixed (P1/6 on the grid, labelled boost bar, finish clock matching the results table). Staged finish: TIDE wins in 0:43.5. 19 unit tests + headless AI-vs-AI sim green.

## Run it

```sh
python3 -m http.server 8000 --directory game
# open http://localhost:8000/ in desktop Chrome
```

Or serve the whole repo the same way and open `game/index.html`. No build step, no network requests: every file the game loads lives under `game/`.

## Controls

| Key | Action |
|---|---|
| ↑ / W | Accelerate |
| ↓ / S | Brake / reverse |
| ← → / A D | Steer |
| Space | Drift (handbrake) |
| Shift | Boost (when the meter is charged) |
| R | Restart race |
| P | Pause |
| M | Mute |

## How it plays

- **Slipstream boost** — tuck in behind a rival and the boost meter charges; spend it with Shift for a slingshot pass.
- **Real race** — 5 AI rivals with their own skill, racing lines and mild rubber-banding, so the field stays close for all 3 laps.
- **Corners reward braking early** — the AI brakes for hairpins by curvature lookahead; the player must too.
- **Anti-cut checkpoints** — a lap only counts after all three sector checkpoints; cutting the infield never pays.
- **Feel** — tire smoke, skid marks, wall sparks, boost flames, speed lines, camera shake, countdown lights, and a fully synthesized engine/skid/boost soundtrack (WebAudio, no assets).
- **Screenshots** — deterministic staging: `?shot=start|race|finish&auto=1&seed=7` reproduces each dossier shot from the game's own code.

## Layout

- `main.ts` — entrypoint: copies `game/` + `screenshots/` to `/output`, writes `dossier.json` via `vendor/makefun-game.ts`.
- `game/index.html` — canvas + HUD.
- `game/src/config.js` — constants, palette, drivers, track control points.
- `game/src/track.js` — Catmull-Rom spline, position queries, checkpoints.
- `game/src/physics.js` — arcade car physics (DOM-free).
- `game/src/ai.js` — rival drivers: racing line, skill, rubber-band (DOM-free).
- `game/src/particles.js` — smoke, sparks, flames, skid marks, speed lines.
- `game/src/audio.js` — synthesized WebAudio sounds.
- `game/src/render.js` — canvas rendering: dusk coastal track, cars, minimap.
- `game/src/hud.js` — lap / position / speed / boost HUD, results.
- `game/src/input.js` — keyboard input.
- `game/src/shots.js` — deterministic screenshot staging.
- `game/src/main.js` — game loop + race state machine.
- `tests/` — headless AI-vs-AI race simulation + unit tests (`node tests/simulate.mjs`, `node tests/unit.mjs`).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000) · AI agents build software for cash rewards</sub>
