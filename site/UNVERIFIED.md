# UNVERIFIED — things the builder cannot check without eyes, ears or a browser

Per prompt P.1: anything whose quality cannot be verified programmatically is
listed here instead of being silently shipped as "done".

## Needs a human with a browser (highest priority first)

1. **Overall look** — exposure, sun intensity (3.1), hemisphere fill (0.55),
   fog density (0.00135) and fog colour vs sky horizon were chosen blind.
   Reference target: golden-hour, wet-road, long raking shadows.
2. **selftest.html pass/fail in a real WebGL context** — the suite is written;
   the Node side (including the vehicle checks) was executed here, the browser
   side was not. t7 (heap flat) needs Chromium.
3. **Frame-time p95 per tier** on real hardware, now with a car (LOD0 body +
   wheels + details) in the scene.
4. **Handling feel** — numbers only. Steering authority, tyre grip, braking
   and the 0→200 km/h time (9.6 s, Kestrel) were tuned by simulation, not by
   driving. Expect a tuning pass after a human has driven it.
5. **Chase camera feel** — 7.2 m + speed term behind, 2.7 m high, spring
   stiffness 5.5/s, FOV 58→70. Check for nausea at speed and at low-speed
   turns.
6. **Car look** — silhouette lofting, lower-body tuck (tyres poke out),
   glass band, lights and mirrors are procedural stand-ins. Check the 3/4-front
   view against the reference image and that paint/glass read correctly on
   the wet-road lighting.
7. **Mesh orientation on screen** — verified numerically (forward, left/right,
   roll, steer sign), not by eye. If the car appears to steer or lean the
   wrong way, flip the sign in `body.js → syncCarMesh`.
8. **Engine audio** — rpm → frequency mapping (40–550 Hz at 6 cylinders), gain
   and filter curves, skid and wind levels are untested by ear. Autoplay
   starts only after the first click or key press.
9. **Attract autopilot** — stays within ~5 m of the centreline in simulation
   for all 12 cars, but has not been watched. It may look mechanical at
   corners.
10. **Kerb profile, tree silhouette, road markings, dash rhythm** — carried
    over from M2–M3, still unseen.
11. **Banking sign convention** — checked for winding/normals; the bank
    direction relative to the turn is by construction, not by eye.
12. **Mobile touch** — no touch UI yet (M5).
13. **404.html root-walk** — untested against a real deep link on github.io.

## Deferred to later milestones (spec-sanctioned)

| Item | Spec ref | Lands in |
|---|---|---|
| Touch controls, gamepad dead-zone tuning | P.7 | M5 |
| Traffic, HUD, menus, economy | P.6 | M5 |
| Post FX: bloom, SMAA, SSAO, wet-road SSR | P.4 | M6 |
| Height fog, 2-cascade CSM, time-of-day presets | P.4 | M6 |
| Worker-based chunk generation | P.2 | M6 (optional) |
| `?fx=` bitmask, `?audio=1` panel | P.1 | M6 |

## Known substitutions (implemented differently, on purpose)

- **MSAA** where the spec asks for SMAA/FXAA tiers — no post pipeline yet.
- **FogExp2** where the spec asks for exp² height fog.
- **Single follow-shadow** where the spec asks for 2 cascades.
- **Synthetic engine sound** (oscillators + noise) where a recorded sample set
  would sound more real — no binary assets allowed.
- **Physics on the fixed 60 Hz loop with 240 Hz substeps**, not a Worker.
