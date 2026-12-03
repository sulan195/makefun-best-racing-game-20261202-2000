# TIDELINE GP — R2 revision (push-keras takeover) — TASK_STATE

Worklist: `~/workspace/goals/make-fun-open-competitions-check/hidden_files/tideline-gp-r2-worklist.md`
Panels (3 Dec 05:31–05:46): Gemini web 5.2/10 ~#950 PERBAIKI DULU; AI Studio 4.5/10 ~#620 PERBAIKI DULU.
Deadline final 4 Dec 03:00 WIB; freeze 02:00; submit 02:30 only if re-panel passes.
Repo HEAD at start: 5c31213. Baseline verified 3 Dec ~10:00 WIB: tests 14/14, sim OK (TIDE P2, 43.7s).

## Root causes found by own inspection (verified, not panel claims)
- R1 finish P6/6: player reads ZERO keyboard input during staged fast-forward
  (`race.auto` set only AFTER `fastForward`), so the player sat still for 44 s.
- HUD clock vs table mismatch: `race.clock` kept advancing in silent FF after the
  player finished (clock advanced whenever `silent`, regardless of phase).
- Boost label invisible: `#hud-boost-label` is INSIDE `#hud-boost-wrap`
  (height 10px, overflow hidden) — clipped, not missing.
- P6/6 at start: initial markup hardcodes `P6/6`; `updateHud` never runs during countdown.
- Zero VFX in staged shots: fast-forward is silent, so no skid/smoke/flame particles
  were ever emitted; speed lines spawn at random offsets and read as stray white streaks.
- Start line skewed: s=0 sits at control point [700,1900] where the spline bends (~7°);
  the band's ends float over grass where the road curves away.
- Trees can land ON the track (random placement, no track-distance check);
  tyre stacks placed at random angles read as black circles.
- No car-car separation anywhere: cars pass through each other by design.

## Work log (verified results only)
- [x] Baseline: tests 14/14, sim OK, TIDE P2 43.7s (seed 7).
- [x] 1. Infield/environment — static layer rebuilt: pit building, 3 big grandstands,
  fence+flags, lake, access road, beach umbrellas+pier, dusk glow, long shadows,
  rubbered racing line, apex wear. ROOT CAUSE found: R1 never restored after the
  asphalt clip, so all grandstands/trees/tyres were clipped away (infield empty).
- [x] 2. Start/finish line — TRACK_POINTS reordered (s=0 now mid-straight, heading
  -1.6 deg, curvature 0.0001); band drawn as quads between the real track edges.
  LENGTH unchanged (7250). Gantry with truss beam at the line.
- [x] 3. Car separation (separateCars in physics.js, tested) + camera snap after staging.
- [x] 4. Mechanics in pixels — seeded skids/smoke/flames/speed-lines in stageShot,
  slipstream chevrons in render, driveAuto boosts while drafting (tested).
- [x] 5. HUD bugs — P1/6 start (markup + updateHud during countdown), boost label moved
  out of the clipped 10px wrap, clock frozen at finishTime, speed 0 at finish,
  name-tag pills, no tags on the grid.
- [x] 6. Artifacts — trees checked vs track distance, tyre walls at 3 hardest corners,
  gantry + canvas lights (DOM lights removed), speed lines gated to near-track.
- [x] Tests 18/18 (4 new), sim OK. One test fixed, not weakened: off-track test now
  picks a curvy teleport spot (s=0.5 moved to a straight with the reorder).
- [x] 7a. Second reshoot round: lap banner suppressed during silent FF; FF runs full
  duration so the finish table completes; box separation (51x27); camera clamped
  to the world; race shot drafts the car immediately ahead (P2 battle, not a
  lonely lead); tags offset to the car's left; HUD clock shows the player's
  finishTime while the race clock advances for rivals' totals.
- [x] 7b. Dossier screenshots picked by eye from bursts + finish-shot poll:
  1-race.jpg = race-4 (full 6-car pack, flames, beach+stands, P2 161 km/h);
  2-start.jpg = start-0 (P1/6 grid, perpendicular line, gantry lights);
  3-finish.jpg = finish-shot.mjs attempt 1 (TIDE P1 0:43.5; distinct totals
  43.5/43.7/44.3/45.1/45.7/45.9; HUD 0:43.5 = table; speed 0).
- [x] 7c. Tests 19/19, sim OK, main.ts dossier builds (3 screenshots, 490 KB).
- [x] 8. Committed + pushed: c2e0899 (14 files, +844/-109). Remote HEAD matches.
  No racing kit exists locally, so no kit check was run — that is the main
  session's submit-gate job (bundle + kit check on this commit). Dossier
  builds clean via main.ts (3 screenshots, 490 KB).
- [ ] 9. (Main session) Re-panel on c2e0899 exactly; submit T-30 (4 Dec 02:30)
  only if the re-panel passes; quota check + full-res visual scan first.
