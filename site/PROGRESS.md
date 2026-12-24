# PROGRESS

Last status block: 2026-12-24 · build `m4.1` · branch `arena/583f0adc-framerateapp`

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

## Verification run (M4)

| Check | Result |
|---|---|
| `node --check` on every module and test | PASS |
| `node site/test/node-test.mjs` | ALL PASS — 45 assertions (22 terrain/roads/chunks/props + 23 vehicle) |
| Vehicle selftests t7, t10–t15 executed in node via `vehicleChecks()` | PASS (7/7) |
| Physics 600 s soak, 12 cars, random inputs | finite |
| 0→200 km/h (Kestrel, spawn car) | 9.6 s |
| Steady-state turn check (yaw ≈ vδ/L, sideslip settles) | PASS |
| Mesh orientation vs physics frame (forward, left/right, roll, steer) | PASS |
| Attract autopilot, 10 min, all 12 cars | worst 4.9 m off centreline (caravan), never lost |
| Static import graph (21 modules, relative paths, `three` via importmap) | no missing targets |
| Module line cap (≤300) | max 288 (`main.js`) |
| HTTP smoke, preview server | all M4 modules 200 |

Still open: `selftest.html` has not been run in a real WebGL browser; t7
(heap-flat assert) needs Chromium's `performance.memory` and reports "not
measured" elsewhere.

## Deviations from the prompt spec (each also listed in UNVERIFIED.md)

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
7. **Tyre stiffness ×4.5 (≈60–80 kN/rad per axle)** — the first pass at
   15 kN/rad made a 0.4 g corner need ~20° of slip, so cars slid off the line.
   Calibrated so that normal driving stays in the linear region.
8. **Steering authority ∝ 1/(1+0.01·v²)** — keeps the actuator from exceeding
   the grip-limited turn at speed (the earlier 1/(1+0.045·v) did not).
9. **Autopilot steers on the direction of travel and brakes on a
   braking-distance profile**, capped at 22 m/s (~80 km/h) — heading-based
   steering and a single-point curvature check both lost the line.
10. **Physics runs at 240 Hz inside the 60 Hz fixed step** — substeps are
    deterministic; no Worker.
11. **Engine audio is synthetic** (detuned oscillators + filtered noise). No
    recorded samples, by spec.

## Next step

M4 is complete and committed. M5 (traffic, HUD/menus, touch, economy) is
deferred until the user says go. Before M5, a human should run
`selftest.html` in a desktop browser and drive the car once (see UNVERIFIED.md).
