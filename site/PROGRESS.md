# PROGRESS

Last status block: 2026-12-24 · build `m3.1` · branch `arena/583f0adc-framerateapp`

## Milestones

- [x] **M1** repo skeleton, import map, vendored three@0.188.0, renderer,
      sky+IBL, ACES tonemap, ground, orbit-ish camera, Pages workflow, .nojekyll
- [x] **M2** terrain heightfield + thermal erosion, 200 m chunk streaming with
      LOD + time budget, FogExp2 haze, texel-snapped follow shadows
- [x] **M3** road spline network (loop + spur), banked ribbon, edge lines,
      centre dashes, kerbs, instanced trees/rocks, influence-field blending

## Verification run (this session)

| Check | Result |
|---|---|
| `node --check` on all 13 modules | PASS |
| `node site/test/node-test.mjs` (22 assertions) | ALL PASS |
| HTTP smoke of all 20 assets | 200 × 20 |
| Payload raw / gzipped | 2.25 MB / ≈460 KB (budget 1.8 MB gz) |
| Requests to first frame | ~17 (budget 22) |
| Road network | 9 937 m (M3 asks ≥ 6 km) |
| Road triangles | 62 k (budget: report only) |
| Terrain determinism | grid 589 824 cells identical ×2, hash `c950095f` |

## Known-broken / open

- `selftest.html` has NOT been executed in a real browser yet (no browser in
  the build sandbox). Node tests cover terrain/roads/chunks/props only.
- Visual look is unverified: exposure, sun intensity, fog density, canopy
  silhouette, kerb profile — all numbers chosen blind. Expect tuning.
- t7 (hot-loop allocation counter) is PENDING until M4 physics pools exist.
- Cinematic camera speed (16 m/s) and chase distance (14 m) are placeholders.

## Deviations from the prompt spec (each also listed in UNVERIFIED.md)

1. **One shadow cascade, not two** — three.js applies each light's shadow only
   to that light's own contribution; a real CSM needs onBeforeCompile work (M6).
2. **FogExp2, not exponential-squared height fog** — uniform distance haze for
   M2; height fog injection lands with M6 post pass.
3. **Chunk generation on the main thread** with a 6 ms/frame budget instead of
   a Worker — no measurable hitch observed in tests; workers are an M6 option.
4. **Program ceiling 18, not 14** — shadow depth programs add ~1 per casting
   material; counted separately in selftest t5 detail.
5. **Docs live in `site/`, not repo root** — repo root belongs to the Android
   app; the game stays a self-contained folder for Pages upload.
6. **MSAA instead of SMAA** for high/mid AA until the M6 post pipeline exists.

## Next step

Run `selftest.html` in a desktop browser, capture the six P.9 screenshots,
tune exposure/fog against the golden-hour reference, then start M4
(vehicle body + arcade physics + chase cam + engine audio).
