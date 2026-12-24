# UNVERIFIED — things the builder cannot check without eyes, ears, fingers or a GPU

Per prompt P.1: anything whose quality cannot be verified programmatically is
listed here instead of being silently shipped as "done".

## Blocking decision

1. **HTTP request count is 50 on mid/high and 40 on low; the spec cap is 22.**
   Breakdown (M8 measurement by static import walk): `index.html`, `style.css`,
   the manifest, 47 module files including `three.module.js` and `three.core.js`,
   of which 10 are postprocessing addons that load only on mid/high. The count
   grew through M4–M8; the M1 measurement was ~17. Options: (a) bundle `src/` into
   one or a few files with a build step (changes the no-build workflow), (b) merge
   modules, (c) accept the overrun and record the cap as changed. Gzip is fine
   (498 KiB against 1 800 KiB). **Needs your call.**

## Added in M8 — check these first

- **M8-1. Clouds and sun glow.** The cloud layer was tuned blind. Check that the
  sky looks overcast rather than patchy, and that the sun glow is not too strong.
  The shader falls back to the plain gradient if it fails to compile; look for
  `shader disabled:` in the console.
- **M8-2. Vegetation mix.** Conifers appear above 35 m, broadleaf below, and
  shrubs everywhere. Densities and colours are unchecked on a GPU. Caps are in
  CONTRACTS.md.
- **M8-3. Road verge.** Vegetation stops at road influence 0.2 (about 12 m from the
  centreline). Check that trees don't crowd the verge or overhang the road.
- **M8-4. Gravel shoulders.** They are placed on the flattened road plateau. Check
  that they don't sink into the terrain or show a seam at the kerb.
- **M8-5. Ground cover palette.** Forest floor, meadow, dry patches and valley soil
  are new. Check them against the golden-hour reference.
- **M8-6. Triangle margin on low.** One-frame sample is 146k of 180k. Walking through
  dense chunks may go higher. Check with `?q=low` in the selftest.

## Added in M7 — check these first

- **M7-1. Portrait FOV.** On a phone held upright the vertical FOV goes to about
  108°. That keeps the horizontal view at 65°, but the top and bottom will look
  stretched or fish-eyed. If it's too much, lower `minHfovDeg` in `core/screen.js`.
- **M7-2. Colour grade look.** Warm highlights, cool shadows, S-curve and vignette
  were chosen blind. Check the golden-hour target. Tune at runtime with
  `__game.post.grade.uniforms`, or turn it off with `?fx=7`.
- **M7-3. Grade shader on a GPU.** The runtime guard compiles the shader and drops
  the grade on failure, so the scene won't go black. The stub GL cannot compile
  GLSL, so the guard itself has only been tested with a fake context. Check the
  console for `shader disabled:`.
- **M7-4. Rotation feel.** The camera re-fits right after a rotation, with no
  animation. Check that the first frame after a rotate doesn't jump.
- **M7-5. Rotate prompt.** Shown only on touch devices held upright, and it can be
  dismissed for the session. Check the wording and that it doesn't block a phone
  user who wants portrait.
- **M7-6. Landscape lock not used.** Browsers only lock orientation in fullscreen,
  and only on some platforms. The game adapts to either orientation instead of
  forcing landscape.
- **M7-7. Short-landscape layout.** The HUD and pad shrink below 500 px height.
  Check that the steering and pedal buttons don't cover the road on a real phone.

## Needs a human with a GPU and a browser (highest priority first)

2. **Look.** Exposure, sun (3.1), hemisphere fill (0.55), fog density (0.00135)
   and fog colour were chosen blind. M6 adds bloom (strength 0.32, threshold
   0.88) and a wet road material. Target: golden hour, wet road, long shadows,
   fog-faded mountains.
3. **Post path on a real GPU.** The composer (HDR half-float, 4× MSAA, bloom,
   output pass) has only been exercised by the stub. Check for banding, edge
   shimmer, a black or washed-out frame, and the cost of the extra passes. Toggle
   with `?fx=0` to compare.
4. **Wet road.** Roughness 0.26 and a darker albedo on the carriageway only. Check
   it reads as wet and not as oil or plastic. Reflections are sky-env only, with no
   planar or screen-space reflection.
5. **Shadow softness.** `PCFShadowMap` with radius 1.6 replaced the removed
   PCFSoft. Look for acne, peter-panning and edge quality on the car and trees.
6. **selftest.html on a real GPU.** The Node suite (67), the jsdom UI suite (53)
   and the stub boot smoke (10 × 4 variants) all pass. The browser-side checks
   (t1–t20) have not run on hardware. t7 (heap) needs Chromium.
7. **Frame time p95 and draw calls per tier.** M6 raises the count by about 14
   per frame with the composer on (41 → 59 on the stub at mid). The 320 draw
   budget is not measured on hardware.
8. **Handling feel.** Steering authority, tyre grip, braking and 0→200 km/h
   (9.6 s, Kestrel) were tuned by simulation, not by driving.
9. **Chase camera.** 7.2 m + speed term behind, 2.7 m high, FOV 58→70. Check for
   nausea at speed and in low-speed turns.
10. **Car look.** Silhouette, lower-body tuck, glass, lights and mirrors are
    procedural stand-ins. Check the 3/4-front view against the reference.
11. **Mesh orientation.** Verified numerically, not by eye. If the car steers or
    leans the wrong way, flip the sign in `body.js → syncCarMesh`.
12. **Engine audio.** rpm → frequency (40–550 Hz at 6 cylinders), gain and filter
    curves, skid and wind levels are untested by ear.
13. **Traffic feel.** Lane offset (2.1 m), cruise speeds (12–19 m/s), the follow
    rule, and whether two lanes read as a road. Bumps shove the player
    `vLat ±2.5`; check it feels like contact, not a glitch.
14. **Near-miss and bump thresholds.** Bump box 4.4 × 1.9 m, near-miss band to
    2.9 m lateral.
15. **Economy balance.** 1 cr per 20 m of human driving, +15 per near-miss,
    +1 per second of drift, −20 per bump; garage prices 700–2 500 cr; starting
    wallet 300 cr.
16. **Garage and menu UX.** Layout, focus rings, status line wording, and whether
    Esc-from-garage returning to the main menu feels right.
17. **Touch on a real phone.** Button sizes and placement, multi-touch (GAS + steer
    together), landscape layout, and that the touch layer hides while the menu is
    open. Only the DOM logic is tested.
18. **HUD readability.** Speed, gear, rpm bar and toasts at 640 px and on a phone.
19. **Known gap.** Space is bound to handbrake and also activates focused menu
    buttons. Keyboard-only garage use may need a different key.
20. **Traffic side.** Both lanes run; the convention (left or right) is not set.
    Decide whether it matches the intended feel.
21. **Mobile, 404.html deep link and Pages.** Still unseen (carried from M1).

## Deferred to later milestones (spec-sanctioned, not started)

| Item | Spec ref | Status |
|---|---|---|
| Height fog (exp² with height term) | P.4 | deferred — needs material shader injection |
| Two-cascade CSM | P.4 | deferred — `CSM` addon or custom split |
| SSAO | P.4 | deferred — extra depth/normal pass |
| Time-of-day presets | P.4 | deferred |
| SMAA (currently MSAA on the composer target) | P.4 | deferred — more addon files |
| Worker-based chunk generation | P.2 | optional, deferred |
| `?fx=` bits beyond 1/2/4 | P.1 | none planned |
| Gamepad dead-zone tuning beyond 0.16 | P.7 | deferred |

## Known substitutions (implemented differently, on purpose)

- **MSAA on the composer target** where the spec asks for SMAA.
- **FogExp2** where the spec asks for exp² height fog.
- **Single follow-shadow** where the spec asks for 2 cascades.
- **Wet road by material**, not by a reflection pass.
- **Synthetic engine sound** (oscillators + noise); no recorded samples allowed.
- **Kinematic traffic** rather than tyre-modelled AI; traffic bodies have no wheels.
- **On-screen buttons instead of a virtual joystick** for touch.
- **Economy stored in localStorage** (on-device only), no server, no account.
- **Stub-GL boot smoke** instead of a real browser run (no GPU or browser in the build sandbox).
