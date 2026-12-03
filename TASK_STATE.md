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

## R4 — focused staging/presentation pass on R3 (3 Dec, subagent; R3 panels both PERBAIKI DULU: Gemini web 6.4 ~#780, AI Studio 5.8 ~#1,250)

Presentation/staging only — no physics/gameplay changes. All six panel items
answered; each verified by eye at full resolution + native-res crops:

- [x] 1. Finish composition: `#hud-results` docked to the bottom edge over
  the sea (was centred), compacted (h2 34→27px, cells 9→6px padding, panel
  ~490→~370px tall), alpha 0.94→0.90; finished-phase camera eases +55 world
  units south so the field rides higher; 2nd place re-staged to the north
  lateral (-30, was +26) so its tag clears the panel top. Verified in
  3-finish.jpg: TIDE fully visible just past the line, VEX + tag fully
  visible behind it, all six cars separated, table readable, HUD 0:43.5 =
  table, distinct totals 43.5/43.7/44.3/45.1/45.7/45.9.
- [x] 2. Start lights: cluster moved off the gantry beam to the SOUTH
  gantry post (lateral halfWidth+32, along-track row, dark mounting plate
  with amber outline) — clear of every car. Verified in 2-start.jpg: two
  red lamps lit on the plate over the sand, no lamp touches a nose.
- [x] 3. Smoke + skidmarks: smoke is now radial-gradient puffs with
  per-puff size/density/life variance (seeded rng, was Math.random);
  skid arcs re-seeded on the player's OWN lateral through the corner
  (was centreline), darker/wider render (0.74 alpha cap, 10px). Verified
  in 1-race.jpg: soft dispersed cloud at the corner exit (no pearl
  necklace) + dark curved skid arcs sweeping the corner behind the field.
- [x] 4. Chevrons: arms 15→18, stroke 4.5→6, spacing 22→16, dark
  under-stroke (10px, near-black) under the cyan pass, blur 10. Verified
  in 1-race.jpg + crop: THREE bright cyan chevrons between TIDE and VEX.
- [x] 5. Dusk grade: sunset wash on the sea (west-weighted amber, glint
  band off the beach), world warm wash 0.06→0.11, screen-space grade in
  renderFrame (warm west → indigo east, ≤0.13 alpha), vignette warmed.
  Verified: cover sea carries an amber sunset tint, scene light is warm,
  no readability loss. (No fake horizon — light graded, per scope.)
- [x] 6. Car silhouettes: tapered noses (coupe/wedge paths), protruding
  wheel blocks (17×10 at ±15.5 lateral) with hubcaps, fender bulges, rear
  wing on ALL bodies (struts + colour endplates), twin lengthwise livery
  stripes (dark on ORIN's white), nose grille. Verified in crops: wheels,
  wing, stripes and roundel read on every car at native resolution.
- [x] Tests 19/19, sim OK (same as baseline; no physics touched).
- [x] Screenshots: 1-race.jpg = reshoot burst race-0 (3 chevrons, corner
  skids, P2 draft, 198 km/h); 2-start.jpg = start-0 (grid, 2 red lamps on
  the post plate, P1/6); 3-finish.jpg = finish-shot.mjs attempt 1 (TIDE
  1st, 0:43.5).
- [ ] 11. (Main session) Submit T-30 (4 Dec 02:30) per the user's decision;
  bundle + kit check are the main session's gate, as before.

## R4 GATE + SUBMIT ARMED (main session, 3 Dec evening)
- [x] Re-panel R4 (commit ab9dcd1): Gemini web 6.2/10 win 54.7% ~#950 PERBAIKI DULU; AI Studio 6.0/10 win 54% ~#1,500-2,500 PERBAIKI DULU. Verdicts: ~/workspace/goals/make-fun-open-competitions-check/hidden_files/tideline-r4-panel-verdicts.md. User decision 17:17 WIB stands: submit 02:30 regardless.
- [x] Bundle: ~/workspace/makefun/runner/tideline-r4-bundle.tar.gz sha256 d37fc77035097315a4eb8247340cb9c5fa805f6aad3390fc432d254d673600cf (trim main-session-trimmed-racing.jsonl seq>=41680 + racing-prompt.txt "kamu kerjain sendiri ya, aku tinggal tidur." + usage-racing.jsonl 155 rows). Kit check: 13 passed, 0 failed (thinking_in_window/reproduces/priced/run_record all pass).
- [x] Submit job armed: cron submit-tideline-r4-20261204-0230 (runonce 4 Dec 02:30 WIB, preflight sha+HEAD+no-duplicate, then signed submit --keypair w37x, verify, record, report; failure -> WhatsApp).
- [x] Final-result chain armed: cron hasil-final-best-racing-game-20261202-2000-r1 (from 4 Dec 06:00, every 2h, silent until final; then WhatsApp + ops chat, FILE_STATE update, post-mortem if lost, self-disable).

## R5 — dusk consistency + staged duel cover (subagent, 3 Dec evening; user decision 18:07 WIB: "Lanjut R5 fokus, submit tetap 02:30")
Presentation/staging only, same fence as R4: no physics, no gameplay, no AI changes; car sprite base shape untouched. Built on R4 HEAD ab9dcd1. Targets = the two R4 panels' verified findings.
- [x] 1. DUSK GRADE CONSISTENCY (AI Studio: grade vanishes in the finish shot). ROOT CAUSE found, not phase-gating: renderFrame applies the screen-space grade in every phase, but the STATIC layer's sea wash (seaGlow) was a world-space gradient fading to alpha 0 at the east shore (~0.12 at mid-world) — so the grade's strength depended on which sea the camera framed. The cover frames the west sea (strong amber); the finish camera frames the centre sea + deep band, where the wash had died. FIX (render.js, static layer): seaGlow stops 0.34 / 0.23 @0.45 / 0.15 @1 (floor instead of fade-to-zero) + glint band alpha 0.20→0.26, height 120→150. Screen-space grade untouched. EVIDENCE (mean RGB of open water, x40–340/y600–780): finish sea R4 (75.2, 67.6, 71.0) R−B +4.2 (neutral) → R5 (91.3, 75.7, 71.2) R−B +20.1 (amber), same family as R5 cover (+38.3) and start (+23.5); verified by eye in full-res frames + side-by-side native crops.
- [x] 2. COVER COMPOSITION (both panels: undramatic, no climax). shots.js race staging: draft teleport gap 85→71 progress units (staged centre distance ~85, bumper gap ~31 → chevrons in frame from frame 0); player tucked 20 units to the SEA side of the rival's line (lunge-out-of-the-tow pose, still inside the chevron renderer's lateral window and the slipstream angle, so the draft stays live); race-shot camera zoom 0.85→1.12 (staging only — updateCamera never writes zoom; start/finish keep 0.85). PICK: burst race-0 — TIDE nose-to-tail on VEX mid-exit with THREE chevrons in the gap, boost flames lit, JUNO pressing from behind, NOVA drifting at the corner with smoke, layered skid band through the bend, warm sea across the bottom third, stands + PIT LANE up top. HUD: LAP 2/3, P2/6, 0:26.1, 209 km/h, "SLIPSTREAM! charging…". Verified full-res + native crop of the duel (chevrons crisp, no car clipped by a frame edge inside the action group).
- [x] 3. SKIDMARKS (both panels PARTIAL: "thin, sporadic, 2–3 arcs"). render.js drawSkids: width 10→12, alpha cap 0.74→0.82. shots.js seedRaceEffects: single pair replaced by THREE layered passes pushed directly (addSkid fixes life at 9; ~172 segments total, cap 500) — main pair on the player's line, span extended s−0.075→s−0.002, life 11; second pair +7 lateral, life 8 (the field's earlier laps); faint pair −6 lateral, mid-corner only, life 5.5. drawSkids maps life→alpha so the passes read as strata. EVIDENCE: native crop of the cover corner — a broad dark rubbered-in band with a darker core line follows the bend behind NOVA's drift smoke, vs R4's two thin arcs.
- [x] 4. CHEVRON PRESENCE (AI Studio: one-off effect, one shot only). render.js drawSlipstream generalized: chevrons now draw for ANY car carrying the slipstreaming flag (live play unchanged — step() only ever sets the flag on the player). shots.js finish staging: after spreadFinishField, the runner-up (VEX, 0.018 of the loop ≈130 units behind TIDE at near-identical lateral — the exact geometry the renderer draws for the player) is flagged slipstreaming. NO car moved: winner past the line, full field readable, results dock unobstructed — the verified R3/R4 finish composition stands. EVIDENCE: final 3-finish.jpg shows FOUR cyan chevrons marching from VEX across the checkered line toward TIDE (five in the burst frame). Chevrons now appear in 2 of 3 screenshots.
- [x] All 3 screenshots re-shot from the R5 build (reshoot.mjs bursts + finish-shot.mjs attempt 1: TIDE 1st). Finish HUD clock 0:43.5 = results table 0:43.5; totals distinct 43.5/43.7/44.3/45.1/45.7/45.9 (same family as R3/R4).
- [x] Tests 19/19 pass; sim OK (avg lap 15.1s over 12 laps, field close, no stalls) — re-run on the final tree.
- [ ] R5 commit + push (this section's sha recorded by the commit itself; see git log "TIDELINE GP R5 — dusk consistency + staged duel cover").
- [ ] SUBMIT CHAIN = MAIN SESSION (successor of item 11/R4 note): the armed job submit-tideline-r4-20261204-0230 is PINNED to the R4 bundle sha d37fc770… + HEAD ab9dcd1 and will STOP on the R5 mismatch by design. Main session must re-bundle + re-kit-check on the R5 commit and update the job's pins before 02:30. Signed submit stays 4 Dec 02:30 WIB, deadline 03:00.

## R6 — boost VFX + cover staging + finish HUD state (subagent, 3 Dec night; R5 panels both PERBAIKI DULU: Gemini web 6.3 ~#950, AI Studio 5.8 ~#1,800)
Presentation/staging only, same fence as R4/R5: no physics, no gameplay, no AI changes; car sprite base shape untouched; PIT LANE layout finding explicitly OUT of scope (not touched). Built on R5 HEAD 85715ae. Targets = the four cheap verified fixes from the R5 synthesis.
- [x] 1. BOOST FLAMES RESHAPE (both panels: solid orange ovals, the one behind the player car-sized and covering JUNO's nose). ROOT CAUSES (two, compounding): (a) flames rendered as two concentric solid discs, radius up to ~15 live / ~22 seeded; (b) shots.js seeded life 0.5 against the renderer's 0.22 life scale → fully opaque 44-unit discs; (c) emitFlame gave puffs a pure world-space backward velocity (260, no inheritance), so they fell ~160 units behind the car and piled onto the follower. FIX: render.js draws each flame as three layered tapered tongues (outer orange / mid yellow / pale core, leaf path bulging at 40% of run), length ≤ ~28 units, width ≤ 13 (body ~34), scale factor clamped at FLAME_LIFE; particles.js exports FLAME_LIFE 0.16 and emitFlame now inherits 78% of the car's velocity + a 150 u/s exhaust jet, with a per-puff flicker factor and stored heading; main.js passes the car's velocity at the emit site. EVIDENCE: native crop of the shipped cover — one tapered tongue with a bright core trails TIDE's exhaust, tip well clear of JUNO's nose (JUNO's body fully uncovered); no disc/oval anywhere in the frame.
- [x] 2. COVER SMOKE BALANCE (AI Studio: thick cluster behind JUNO, NOVA's drift only thin haze). shots.js seedRaceEffects: the player's trail puffs thinned (density factor ~halved, gentler radius growth) and the player's rear-tyre cluster reduced (a 0.85–1.15 → 0.55–0.8); NEW NOVA plume — 6 dense puffs at NOVA's rear tyres + an 8-puff arc trailing her through the bend, the largest radii/densities in the cover's smoke system. EVIDENCE: shipped cover + native crop — the prominent white plume sits at the corner behind NOVA (the drifting car); around JUNO only light haze remains; the layered skid band still reads through the bend.
- [x] 3. COVER FRAME — NO CAR UNDER THE HUD (AI Studio: ORIN #6 partly behind the LAP box; main-session verification added: PIER was hidden behind the same panel / the frame's top edge). FIX: stretchField factor 1.6 → 1.22 in the race staging — the tail pair rides the descent section behind the panel, and the gentler stretch pulls the whole tail ~200 units further down it into the clear window below the panel; the duel pair is re-anchored by the teleport + relocatePack, so the choreography is unchanged (JUNO closes to ~104 centre units behind the player, NOVA stays on the apex). x1.35 was tried first — PIER's nose still sat behind the panel's bottom edge (native crop evidence). EVIDENCE: shipped cover (burst race-0) — all six cars fully visible: PIER + ORIN complete with tags on the descent, clear of the panel; NOVA/JUNO/TIDE/VEX in the duel group; nothing under any HUD element. NOTE: the seeded flames needed a LIFE RESERVOIR (0.55/0.47/0.39 s) to survive the ~0.4 s of live frames before the first burst capture (the burst page runs without auto=1, so the player never boosts live); the renderer's clamp keeps the reservoir from ever inflating the tongues.
- [x] 4. FINISH-PHASE HUD STATE (both panels: 0 km/h + "BOOST — draft a rival to charge" at the winning moment). hud.js updateHud: in the finished phase the top-right panel now shows the player's final time in the big slot (the same finishTime as the top-left clock and the results table — the three can never disagree), the unit reads FINISH, and the boost line reads RACE COMPLETE. Results dock, staged finish composition and the clock==table invariant untouched. EVIDENCE: shipped 3-finish.jpg — top-right "0:43.5 / FINISH / RACE COMPLETE"; top-left FINISH P1/6 0:43.5 = table 0:43.5; totals distinct 43.5/43.7/44.3/45.1/45.7/45.9; 4 chevrons across the line; winner past the line, full field readable, dock unobstructed. The start shot keeps its correct countdown state (0 km/h + draft invitation on the grid) — the finish state is phase-gated, not global.
- [x] All 3 screenshots re-shot from the R6 build (reshoot.mjs burst race-0 + start-0 — start byte-identical to R5's, deterministic; finish-shot.mjs attempt 1: TIDE 1st), self-checked full-res edge to edge + native crops (duel/flames, NOVA plume, tail pair vs HUD panel, finish HUD).
- [x] Tests 19/19 pass; sim OK (avg lap 15.1s over 12 laps, field close, no stalls) — re-run on the final tree. Dossier builds clean via main.ts (3 screenshots, 550,260 bytes).
- [ ] R6 commit + push (this section's sha recorded by the commit itself; see git log "TIDELINE GP R6 — boost VFX + cover staging + finish HUD state").
- [ ] SUBMIT CHAIN = MAIN SESSION: the armed job submit-tideline-r4-20261204-0230 is currently PINNED to the R5 bundle + HEAD 85715ae and will STOP on the R6 mismatch by design. Main session must re-bundle + re-kit-check on the R6 commit and update the job's pins before 02:30. Signed submit stays 4 Dec 02:30 WIB, deadline 03:00.
