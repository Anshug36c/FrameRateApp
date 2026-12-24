# CONTRACTS — module interfaces

Read this before writing any file; update it after changing one. Signatures are
authoritative — callers may depend on them without reading the implementation.

Flags (URL query): `?q=low|mid|high` tier override · `?cam=free|cinematic`
camera mode · `?stats=1` on-screen HUD · (`?fx=`, `?audio=` reserved for M6).

## src/core/loop.js
```js
createLoop({ fixedStep, update, render, onError }) → {
  start(), stop(), running: boolean, updateHz: number
}
```
`update(dt)` runs at fixedStep; `render(alpha)` gets interpolation alpha ∈ [0,1).
Any throw in update/render stops the loop and calls `onError(err)`.

## src/core/input.js
```js
createInput({ canvas, onAction }) → {
  actions: { throttle, brake, steer, handbrake, nitro,
             camera, reset, pause },   // numbers 0..1 / -1..1, booleans
  look: { dx, dy, dragging, active },
  update(),                            // call once per fixed step (gamepad)
  consumeLook() → { dx, dy },          // drains pointer delta
  simulate(code, down),                // selftest hook — emits real handlers
  dispose()
}
```
`onAction(actionName, isDown)` fires for boolean edges (camera/reset/pause/hud…).
Bindings live in KEY_MAP: WASD/arrows, Space, Shift, C, M, R, H, Esc.

## src/core/diag.js
```js
createDiag({ renderer, scene, tier, build }) → {
  frame(ms), reportError(err), set(key, value), errors: string[],
  snapshot() → report           // same object window.__diag() returns
}
window.__diag() → { build, tier, fps, frameMs:{p50,p95,max}, drawCalls,
  triangles, geometries, materials, textures, programs, heapMB,
  chunks:{loaded,generated,queue}, vehicles, player:{x,y,z,kmh,gear},
  seed, flags, errors }
```

## src/core/camera.js
```js
createCameraRig({ roads, startMode }) → {
  camState: { mode, t, pos, look, baseLook, orbitYaw, orbitPitch,
              yaw, pitch, dist, speed, kmh, freeVel },
  update(dt, look, actions),   // dispatches cinematic vs free-fly
  toggleMode() → mode          // persists localStorage["valemoor.cam"]
}
```

## src/core/selftest.js
```js
runSelfTests(game) → Promise<{ build, tier, pass, results:[{id,label,pass,detail}] }>
```
`game` is `window.__game`. PENDING entries pass with detail prefixed "PENDING".

## src/render/renderer.js
```js
detectTier(override?) → "low"|"mid"|"high"   // ?q= wins, then GPU heuristics
createRenderer(canvas, tier) → { renderer, size:{w,h,dpr}, resize() }
```

## src/render/sky.js
```js
createSky(renderer, scene) → {
  update(),                        // bakes env when dirty
  setSun(elevationRad, azimuthRad),
  sunDir: Vector3, sunColor: Color,
  envTexture: Texture|null, dispose()
}
```
Two materials share uniforms: display (tonemapped) + env (raw, for PMREM).
Golden-hour default: el 0.24 rad, az 3.7 rad.

## src/render/shadows.js
```js
createShadows(sunLight, sunDir, tier) → {
  follow(targetVec3), extent: number, mapSize: number
}
```
Texel-snapped follow camera. One cascade (deviation — see UNVERIFIED.md).

## src/world/terrain.js
```js
WORLD_SIZE = 6000                    // XZ ∈ [-3000, 3000]
initTerrain(seed)
buildHeightfield(seed) → Float32Array(COARSE²)   // pure, deterministic
heightAt(x, z) → number              // coarse + detail + road blend
baseHeight(x, z) → number            // pre-road (for spline elevation)
normalAt(x, z, out?) → Vector3
colorAt(h, ny, x, z, out) → Color
heightHash() → string                // determinism probe (selftest t11)
setRoadField({ res, cell, inf, hgt })  // called by roads.buildRoads
getTerrainSeed(), isReady(), vnoise(x, z, s)
```

## src/world/chunks.js
```js
CHUNK = 200
createChunks({ scene, material, tier, seed }) → {
  update(camX, camZ, budgetMs) → stats,   // builds ≤ budgetMs per call
  stats() → { loaded, generated, queue },
  keys() → string[], count(), getGeometry(key) → BufferGeometry|null,
  totalGenerated(), forceCenter(x, z)
}
```
Levels by distance: <260 m seg40 · <540 m seg20 · else seg10.
Radius: high 4 · mid/low 3. Geometry depends only on (cx, cz).

## src/world/roads.js
```js
buildRoads(seed) → {
  geometries: [road, edgeL, edgeR, dash, kerbR, kerbL],  // BufferGeometry[]
  length: number, curve: CatmullRomCurve3, centreline: Vector3[]
}
```
Side effect: rasterises the terrain road field (calls setRoadField).
Layers are world-space, one draw call each; markings use polygonOffset.

## src/world/props.js
```js
createProps({ scene, tier }) → { counts:{trees,rocks}, meshes:[] }
```

## src/main.js (entry)
Boots the scene, exposes `window.__game`:
```js
{ BUILD, tier, scene, camera, renderer, loop, chunks, roads, props,
  sky, input, diag, camState,
  step(n),            // n × (update + render) — selftest
  tick(n),            // n × update only — selftest
  teleport(x, z) }    // move camera + force chunk rebuild — selftest
```
Persists camera mode at `localStorage["valemoor.cam"]`.
If `window.__SELFTEST__` is set (selftest.html), runs the suite and writes
JSON into `#out`, sets `document.title` to PASS/FAIL.
