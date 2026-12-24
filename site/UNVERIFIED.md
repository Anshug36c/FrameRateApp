# UNVERIFIED — things the builder cannot check without eyes, ears, fingers or a browser

Per prompt P.1: anything whose quality cannot be verified programmatically is
listed here instead of being silently shipped as "done".

## Needs a human with a browser (highest priority first)

1. **Overall look** — exposure, sun intensity (3.1), hemisphere fill (0.55),
   fog density (0.00135) and fog colour vs sky horizon were chosen blind.
   Reference target: golden-hour, wet-road, long raking shadows.
2. **selftest.html in a real WebGL context** — the Node side (67) and the UI
   side (53, jsdom) pass. The browser side (t1–t20, incl. t16–t20 M5 checks)
   has not run. t7 (heap flat) needs Chromium.
3. **Frame-time p95 and draw calls per tier** on real hardware. M5 added 10 traffic
   bodies (2 draw calls each, high tier) plus the HUD. The 320 draw budget (t4)
   is unmeasured.
4. **Does `main.js` boot?** It cannot run in the sandbox (needs WebGL 2). ESLint
   finds no undefined names, and each module it imports is tested, but the
   wiring has never executed end to end.
5. **Handling feel** — steering authority, tyre grip, braking and the 0→200
   km/h time (9.6 s, Kestrel) were tuned by simulation, not by driving.
6. **Chase camera feel** — 7.2 m + speed term behind, 2.7 m high, FOV 58→70.
   Check for nausea at speed and in low-speed turns.
7. **Car look** — silhouette, lower-body tuck, glass band, lights and mirrors
   are procedural stand-ins. Check the 3/4-front view against the reference.
8. **Mesh orientation on screen** — verified numerically, not by eye. If the car
   steers or leans the wrong way, flip the sign in `body.js → syncCarMesh`.
9. **Engine audio** — rpm → frequency (40–550 Hz at 6 cylinders), gain and
   filter curves, skid and wind levels are untested by ear.
10. **Traffic feel** — lane offset (2.1 m), cruise speeds (12–19 m/s), the
    follow rule, and whether two lanes read as a road. Bumps shove the player
    `vLat ±2.5`; check this feels like contact, not a glitch.
11. **Near-miss and bump thresholds** — bump box 4.4 × 1.9 m, near-miss band to
    2.9 m lateral. Check they match what the eye sees.
12. **Economy balance** — 5 cr per 100 m of human driving, +15 per near-miss,
    +1 per second of drift, −20 per bump; garage prices 700–2 500 cr; starting
    wallet 300 cr. A player may earn too slowly or too fast.
13. **Garage and menu UX** — layout, focus rings, the status line wording, and
    whether Esc-from-garage returning to the main menu feels right.
14. **Touch controls on a real phone** — button sizes and placement, multi-touch
    (GAS + steer together), landscape layout, and that the touch layer hides
    while the menu is open. Only the DOM logic is tested.
15. **HUD readability** — speed, gear, rpm bar and toasts at 640 px width and on a
    phone. Toast timing is 2.2 s.
16. **Known gap:** Space is bound to handbrake and also activates focused menu
    buttons. Keyboard-only garage use may need a different key.
17. **Drive-on-the-left?** Traffic runs both lanes; the convention is not set. Decide
    whether that matches the intended feel.
18. **Mobile, 404.html deep link and Pages** — still unseen (carried from M1).

## Deferred to later milestones (spec-sanctioned)

| Item | Spec ref | Lands in |
|---|---|---|
| Post FX: bloom, SMAA, SSAO, wet-road reflections | P.4 | M6 |
| Height fog, 2-cascade CSM, time-of-day presets | P.4 | M6 |
| Worker-based chunk generation | P.2 | M6 (optional) |
| `?fx=` bitmask, `?audio=1` panel | P.1 | M6 |
| Gamepad dead-zone tuning beyond the current 0.16 | P.7 | M6 |

## Known substitutions (implemented differently, on purpose)

- **MSAA** where the spec asks for SMAA/FXAA tiers — no post pipeline yet.
- **FogExp2** where the spec asks for exp² height fog.
- **Single follow-shadow** where the spec asks for 2 cascades.
- **Synthetic engine sound** (oscillators + noise) — no recorded samples allowed.
- **Kinematic traffic** rather than tyre-modelled AI, and bodies without wheels.
- **On-screen buttons instead of a virtual joystick** for touch.
- **Economy stored in localStorage** (on-device only) — no server, no account.
