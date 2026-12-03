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

## R3 — staging/visibility pass on R2 (3 Dec, subagent; R2 panels both PERBAIKI DULU, substitute models: 6.1 ~#680 / 6.0 ~#430)

- [x] 1. Cover restaged on the coastal main straight: new `relocatePack` in
  shots.js shifts the whole field (uniform wrapped delta, per-car bookkeeping
  re-synced) so the staged battle sits at s=0.885 — sea ≈38% of frame 1,
  beach + umbrellas along the bottom, stands + PIT LANE building across the
  top, start line + gantry in frame. R2's cover sat at the hairpin (sea a
  thin strip); both panels ruled the coast absent from shot 1.
- [x] 2. Smoke + chevrons visible in the cover: (a) `stretchField` (x1.6 gaps
  from the leader) before placement — the FF pack is nose-to-tail, so a wide
  draft gap otherwise lands the player on the next car's bonnet; (b) draft
  teleport gap 29 → 85 progress units (staged centre distance measures
  ~1.19x the progress gap — nearest()/pointAt() disagree on hairpin chords;
  112 staged to 119, outside the 115 slipstream range, draft dead; 85 stages
  to ~97, draft ON, closes to ~75 in 1 s of live frames); (c) player tucked
  onto the rival's exact lateral after relocation; (d) drift pose cut to
  -0.12 rad / slide 45 (the -0.30/170 first attempt slid the player off the
  tow line); (e) chevrons re-rendered: drawn AFTER the cars, bumper-to-
  bumper at fixed 22-unit spacing, 15-unit arms, 4.5px, cyan glow, lateral
  gate 40 → 55; (f) seeded smoke reworked to a soft corner trail (10 puffs
  along the arc, r 13-31 growing, alpha factor 0.55) + rear-tyre puffs.
  Verified at full-res crops: cyan chevron between TIDE and VEX, smoke cloud
  around NOVA at the corner exit, HUD reads SLIPSTREAM! charging...
- [x] 3. Legibility: finish table font 19px (was ~15), panel min-width 560px,
  bg alpha 0.94, cell padding 9px 12px, h2 34px; HUD clock 17px; boost label
  13.5px weight 600 opacity 1; name tags 15px. Verified: table fully readable
  at native resolution without zoom; FINISH P1/6 0:43.5 = table 1st row.
- [x] 4. Finish separation: `spreadFinishField` re-stages the finished field
  at s offsets +0.010..-0.072 with alternating laterals, in finish-time
  order. Visible cars in 3-finish.jpg (PIER/ORIN/NOVA/JUNO) are clearly
  separated, none stacked. NOTE: TIDE (1st) and VEX (2nd) sit behind the
  centred results panel — standard results-screen composition; their order
  is in the table itself.
- [x] 5. Car silhouette detail (cheap/safe only): four dark wheel blocks per
  car + a rear wing slab for non-hatch bodies, inside drawBody (render-only).
  Visible in crops: wheels read as dark blocks at the body sides, TIDE's
  wing reads at his rear.
- [x] Tests 19/19, sim OK (totals ~43.5-45.9, field close, no stalls).
- [x] Screenshots picked by eye from bursts + finish-shot poll, self-checked
  full-res edge to edge: 1-race.jpg = race-1 (coastal cover: sea/stands/
  line, 6 cars separated, chevron + flames + corner smoke, SLIPSTREAM!
  label); 2-start.jpg = start-2 (grid, green lights, P1/6, legible BOOST
  label, coast in frame); 3-finish.jpg = finish-shot.mjs attempt 1 (TIDE
  P1 0:43.5; distinct totals 43.5/43.7/44.3/45.1/45.7/45.9).
- [ ] 10. (Main session) Re-panel on the R3 commit exactly; submit T-30
  (4 Dec 02:30) only if the re-panel passes; quota check + full-res visual
  scan first. Build freeze 4 Dec 02:00.
