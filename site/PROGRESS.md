# PROGRESS

Last status block: 2026-12-24 · build `m8.0` · branch `arena/01f6d28b-framerateapp`

## Milestones

- [x] **M1** repo skeleton, import map, vendored three@0.188.0, renderer,
      sky+IBL, ACES tonemap, ground, Pages workflow, .nojekyll
- [x] **M2** terrain heightfield + thermal erosion, 200 m chunk streaming with
      LOD + time budget, FogExp2 haze, texel-snapped follow shadows
- [x] **M3** road spline network (loop + spur), banked ribbon, edge lines,
      centre dashes, kerbs, instanced trees/rocks, influence-field blending
- [x] **M4** procedural car: lofted body with 3 LODs (tri caps 12k/4k/1.2k),
      12 fleet profiles, 240 Hz bicycle-model physics (600 s no-NaN soak),
      chase camera (spring follow, speed FOV), procedural engine/skid/wind
      audio (WebAudio, no files), attract autopilot for the preview
- [x] **M5** traffic (10/7/4 by tier, two lanes), driving HUD with toasts,
      pause menu + garage (12 cars, buy/select), economy (credits, persisted
      to localStorage), on-screen touch controls (phones/tablets)

- [~] **M6** (partial) post FX behind `?fx=`: HDR composer with 4× MSAA on
      mid/high, unreal bloom (lazy-loaded addon), ACES/sRGB output pass, wet
      road material, `PCFShadowMap` (the removed PCFSoft fell back with a warning on
      every boot). Not done: height fog, two-cascade CSM, SSAO, time-of-day,
      Worker chunks (see Deviations and Next step).

- [x] **M7** rotation: camera aspect now follows the window (it never did
      before), portrait FOV fit (≥65° horizontal, ≤110° vertical), rotate prompt
      for upright phones, portrait and short-landscape control layouts. Visual:
      colour grade pass (split tone, S-curve, vignette) behind `?fx=8`, guarded
      by a runtime shader compile.

## Verification

| Check | Result |
|---|---|
| `node --check` on every module and test | PASS |
| ESLint `no-undef`, `no-unreachable`, `no-redeclare` over src + test | clean |
| `node site/test/node-test.mjs` | ALL PASS — 67 assertions |
| `NODE_PATH=… node site/test/dom-smoke.mjs` (jsdom) | ALL PASS — 53 checks |
| `NODE_PATH=… node --import ./site/test/boot-register.mjs site/test/boot-smoke.mjs` | ALL PASS — **real `main.js` boots** against a stub WebGL 2; 10 checks |
| Boot variants `?q=low` · `?q=mid&fx=0` · `?q=mid&fx=5` · `?q=high&fx=1` | ALL PASS each (composer on/off, wet on/off) |
| Module line cap (≤300) | max 298 (`main.js`) |
| Gzip payload, boot path + post addons | 503 KB (cap 1 800 KB) |
| HTTP requests | **45** (35 boot-path + 10 lazy post addons) vs spec cap 22 — OVER, see UNVERIFIED #1 |

Stub-GL boot smoke catches wiring, import and runtime errors through the real
three.js renderer, composer and render loop. It cannot judge pixels, GPU timings or
shader correctness.

**Not run here:** `main.js` boot itself (needs WebGL 2), `selftest.html` in a
real browser, and any frame-time or draw-call number. The jsdom harness covers
the UI modules; the 3D path is only covered by the modules it imports.

## Bugs found and fixed in M5

- **Camera key C never worked.** Edge keys fire on press and release and the
  handler toggled on both, so the mode flipped twice. Handlers now act only on
  press (`onAction(name, isDown)`).
- **H (HUD toggle) never fired.** `hud` was not in the boolean action set, so
  no event was emitted. Now it is.
- **Traffic recycle could stack cars.** Recycling picked random loop positions
  with no overlap check; now a slot must be ≥40 m from any car in its lane and
  ≥220 m from the player, otherwise it retries in 2 s.
- **Esc double-toggle.** The menu closed itself on its own keydown and the
  global pause action reopened it. Esc now goes through one path.
- **Unused variables** removed from `chunks.js` (M2) and `traffic.js`.

## M7 verification

| Check | Result |
|---|---|
| node suite | ALL PASS — 94 (67 earlier + 27 M7: orientation, fit, rotate rule, fx flags, grade GLSL/uniform match, shader guard) |
| DOM suite (jsdom) | ALL PASS — 58 (53 + 5 rotate-prompt checks) |
| Boot smoke, 5 variants | ALL PASS — adds b11 portrait re-fit, b12 landscape restore, b13 grade attach |
| Lint, syntax, line cap | clean; max 300 lines (`main.js`, at the cap) |

Real bug found by the rotation check: the camera aspect was set once at boot, so
after rotating the view stretched and the car could leave the frame.

## Bugs found and fixed in M6

- **`PCFSoftShadowMap` was removed in three r18x.** Every boot printed a warning and
  fell back to PCF. Now `PCFShadowMap` with `shadow.radius` for the softness.
- **Composer would have hidden draw counts.** Each composer pass resets
  `renderer.info`, so `diag` would show only the last pass. `autoReset` is off
  while the composer runs and one reset happens per frame.
- **Bloom without the composer did nothing.** Bit 1 now implies the composer path.

## Deviations from the prompt spec (each also in UNVERIFIED.md)

1. **One shadow cascade, not two** — three.js applies each light's shadow only
   to that light's own contribution; a real CSM needs onBeforeCompile work (M6).
2. **FogExp2, not exponential-squared height fog** — uniform haze. Height fog is
   still deferred (needs a material shader injection).
3. **Chunk generation on the main thread** with a 6 ms/frame budget instead of
   a Worker; workers are an M6 option.
4. **Program ceiling 18, not 14** — shadow depth programs add ~1 per casting
   material; counted separately in selftest t5 detail.
5. **Docs live in `site/`, not repo root** — repo root belongs to the Android
   app; the game stays a self-contained folder for Pages upload.
6. **MSAA instead of SMAA** for high/mid AA. MSAA now sits on the composer's HDR
   target (4×); SMAA is still not added (it needs more addon files).
7. **Tyre stiffness ×4.5 (≈60–80 kN/rad per axle)** — at 15 kN/rad a 0.4 g
   corner needed ~20° of slip, so cars slid off the line.
8. **Steering authority ∝ 1/(1+0.01·v²)** — keeps the actuator inside the
   grip-limited turn at speed.
9. **Autopilot steers on the direction of travel and brakes on a
   braking-distance profile**, capped at 22 m/s (~80 km/h).
10. **Physics runs at 240 Hz inside the 60 Hz fixed step** — deterministic; no Worker.
11. **Engine audio is synthetic** (detuned oscillators + filtered noise). No
    recorded samples, by spec.
12. **Traffic is kinematic, not tyre-modelled.** Cheaper, deterministic, and it
    avoids the lane-keeping problems the physics autopilot had. Traffic cars
    are drawn as bodies only (no wheels) to keep draw calls down.
13. **Traffic count capped by tier** (high 10, mid 7, low 4). The draw-call
    cost is estimated, not measured — see UNVERIFIED.md.
14. **Economy is local.** Credits and garage state live in `localStorage`
    under `valemoor.save`. Nothing is sent anywhere, and no cookies are set.
15. **Touch is on-screen buttons only** (no virtual joystick): hold buttons for
    steer, gas, brake, handbrake, nitro; tap buttons for camera and menu. Drag on the
    canvas orbits the camera.
16. **Post addons are lazy-loaded** with dynamic `import()` after frame 1 (10 files).
    The boot path and the low tier do not wait for them. Cost: 10 extra requests.
17. **Wet road is a material change, not a reflection pass.** Lower roughness plus
    the sky env map, and a darker albedo. No planar or screen-space reflections.
18. **Bloom threshold 0.88 on linear HDR**, strength 0.32, radius 0.45. Chosen
    blind; tune by eye.

## Spec note

The original build-spec file (`gh-pages-3d-driving-game-prompt.md`) is no
longer on disk in this workspace. M5 was built from the scope recorded in the
build notes (traffic, HUD/menus, touch, economy), not from the spec's written
M5 acceptance numbers. Re-check those against the spec before calling M5 done.

## M8 — environment (in progress, not yet merged)

- [x] ground cover palette in `colorAt` (forest floor, meadow, dry patches, valley soil)
- [x] `roadInfluenceAt` export; vegetation clears the road verge
- [x] conifers, shrubs and a second broadleaf type in `props.js`; clumped forest mask
- [x] gravel road shoulders (seventh road layer)
- [x] cloud layer and wider sun glow in `sky.js`, with a fallback if the shader fails
- [x] `glcheck.js`: shared shader-compile guard (`grade.js` delegates to it)
- [x] node 94/94, DOM all pass, boot smoke all pass on six configurations, eslint clean
- [ ] visual check on a real GPU (clouds, ground cover, vegetation mix) — not done
- [ ] request count (50 on mid/high, 40 on low; cap 22) — blocking, not changed
- [ ] Gradle wrapper for the Android build — not changed

Measured in the jsdom boot run (one frame, default start position):

| tier | draws (cap) | triangles (cap) |
|------|-------------|-----------------|
| high | 66 (320)    | 210k (1.2M)     |
| mid  | 66 (220)    | 184k (500k)     |
| low  | 47 (120)    | 146k (180k)     |

Gzip of all shipped files: 498 KiB (cap 1 800 KiB).

## Next step (after M7)

Still open, unchanged from M6: height fog, two-cascade CSM, SSAO, time-of-day.
New in M7: the grade shader and the portrait FOV need a look on a real GPU. The
request count (45 vs cap 22) is still the blocking decision.

## Next step (superseded)

M6 is partly done: post FX, wet road, PCF fix. Still open:

- height fog (exp² with a height term) on terrain, road and prop materials
- two-cascade CSM (three's `CSM` addon or a custom split)
- SSAO and time-of-day presets
- Worker chunk generation (optional in the spec)

Blocking item before more features: the request count is 45, not 22. Decide
whether to bundle the modules (a build step) or to accept the overrun. Then a
human should open `selftest.html` and the game in a desktop browser, look at the
golden-hour scene, and try the garage and touch controls on a phone (UNVERIFIED.md).
