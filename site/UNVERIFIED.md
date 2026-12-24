# UNVERIFIED — things the builder cannot check without eyes or a browser

Per prompt P.1: anything whose quality cannot be verified programmatically is
listed here instead of being silently shipped as "done".

## Needs a human with a browser (highest priority first)

1. **Overall look** — exposure, sun intensity (3.1), hemisphere fill (0.55),
   fog density (0.00135) and fog colour vs sky horizon were chosen blind.
   Reference target: golden-hour, wet-road, long raking shadows.
2. **selftest.html pass/fail in a real WebGL context** — the suite is written
   but only the Node-side tests were executed in this sandbox.
3. **Frame-time p95 per tier** on real hardware (integrated GPU especially).
   Budgets are asserted in t4 but only on whatever GPU runs the test.
4. **Cinematic camera feel** — 16 m/s, 14 m chase distance, 1.2 % look-ahead,
   sinusoidal bob. Purely numeric; may feel floaty or nauseating.
5. **Kerb profile** — 0.13 m lip, 0.4 m width, −0.7 m skirt. Unseen; may read
   as a concrete barrier rather than a kerb.
6. **Tree silhouette** — flattened icosahedron canopy. The art-direction
   reference has layered deciduous canopies; this is a stand-in.
7. **Road markings contrast** and dash rhythm (9 m / 6 m) at speed.
8. **Banking sign convention** — unit-tested for winding/normals, but the
   *direction* of bank relative to turn is verified only by construction
   reasoning, not by eye. If the road banks into turns, flip `-f.turn * 34`.
9. **Mobile touch** — no touch UI yet (M5); landscape layout untested.
10. **404.html root-walk** — logic is straightforward but untested against a
    real deep link on github.io.

## Deferred to later milestones (spec-sanctioned)

| Item | Spec ref | Lands in |
|---|---|---|
| Hot-loop allocation assert (t7) | P.9 | M4 |
| Real physics NaN test (t2 extension) | P.9 | M4 |
| Touch controls, gamepad dead-zone tuning | P.7 | M5 |
| Post FX: bloom, SMAA, SSAO, wet-road SSR | P.4 | M6 |
| Height fog, 2-cascade CSM, time-of-day presets | P.4 | M6 |
| Worker-based chunk generation | P.2 | M6 (optional) |
| `?fx=` bitmask, `?audio=1` panel | P.1 | M6 |
| Vehicle, traffic, HUD, menus | P.6 | M4–M5 |

## Known substitutions (implemented differently, on purpose)

- **MSAA** where the spec asks for SMAA/FXAA tiers — no post pipeline yet.
- **FogExp2** where the spec asks for exp² height fog.
- **Single follow-shadow** where the spec asks for 2 cascades.
- **Shoulder+kerb strip in one mesh** — no separate city kerb system (M6).
