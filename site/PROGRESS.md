# PROGRESS

Last status block: 2026-12-24 · build `m5.1` · branch `arena/583f0adc-framerateapp`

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

## Verification

| Check | Result |
|---|---|
| `node --check` on every module and test | PASS |
| ESLint `no-undef`, `no-unreachable`, `no-redeclare` over src + test | clean |
| `node site/test/node-test.mjs` | ALL PASS — 67 assertions (terrain/roads/chunks/props 22 · vehicle 23 · M5 22) |
| `NODE_PATH=… node site/test/dom-smoke.mjs` (jsdom) | ALL PASS — 53 checks: 48 UI-module interactions + 5 M5 selftests |
| Vehicle selftests t7, t10–t15 via `vehicleChecks()` | PASS (7/7) |
| Traffic 10 min, 10 cars, same-lane min gap | 40 m, no overlaps, finite |
| Bump / near-miss / cooldown / autopilot-not-rewarded | PASS (node) |
| Economy save round-trip, corrupt save, sanitize, credit floor | PASS |
| Garage swap keeps place, zero speed, no scene leak | PASS |
| Module line cap (≤300) | max 290 (`main.js`) |
| Preview server serves all M5 modules | 200 |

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

## Deviations from the prompt spec (each also in UNVERIFIED.md)

1. **One shadow cascade, not two** — three.js applies each light's shadow only
   to that light's own contribution; a real CSM needs onBeforeCompile work (M6).
2. **FogExp2, not exponential-squared height fog** — uniform haze; height fog
   lands with the M6 post pass.
3. **Chunk generation on the main thread** with a 6 ms/frame budget instead of
   a Worker; workers are an M6 option.
4. **Program ceiling 18, not 14** — shadow depth programs add ~1 per casting
   material; counted separately in selftest t5 detail.
5. **Docs live in `site/`, not repo root** — repo root belongs to the Android
   app; the game stays a self-contained folder for Pages upload.
6. **MSAA instead of SMAA** for high/mid AA until the M6 post pipeline exists.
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

## Spec note

The original build-spec file (`gh-pages-3d-driving-game-prompt.md`) is no
longer on disk in this workspace. M5 was built from the scope recorded in the
build notes (traffic, HUD/menus, touch, economy), not from the spec's written
M5 acceptance numbers. Re-check those against the spec before calling M5 done.

## Next step

M5 is complete. M6 (post FX: bloom, SMAA, SSAO, wet-road reflections, 2-cascade
shadows, height fog, time-of-day) starts only on an explicit go. Before that, a
human should run `selftest.html` in a desktop browser, drive the car, and try
the garage and touch controls on a phone (see UNVERIFIED.md).
