# CONTRACTS — module interfaces

Read this before writing any file; update it after changing one. Signatures are
authoritative — callers may depend on them without reading the implementation.

Flags (URL query): `?q=low|mid|high` tier override · `?cam=free|drive`
camera mode (`drive`|`free`; legacy `cinematic` = `drive`) · `?stats=1` HUD ·
`?auto=0` disables attract autopilot · `?audio=0` mutes engine audio ·
(`?fx=` reserved for M6).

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
createCameraRig({ camera, startMode }) → {   // camera: THREE.PerspectiveCamera
  camState: { mode: "drive"|"free", pos, look, orbitYaw, orbitPitch,
              yaw, pitch, dist, speed, kmh, freeVel },
  update(dt, look, actions, car),  // car = physics car (drive mode); free-fly otherwise
  toggleMode() → mode,             // persists localStorage["valemoor.cam"]
  reSnap()                         // next drive frame snaps instead of springing
}
```
Drive mode: spring-follow behind the car (7.2 m + speed term), look target
ahead of the car, FOV 58→70 with speed, camera clamped ≥1.6 m above terrain.
`startMode:"cinematic"` (legacy) maps to `"drive"`.

## src/vehicle/fleet.js
```js
FLEET: Profile[12]        // 3 super · 3 gt · 2 muscle · 4 utility
getProfile(id) → Profile  // unknown id → DEFAULT_CAR
DEFAULT_CAR               // "kestrel" (spawn car)
Profile = { id, name, cls, silhouette, len, wid, hgt, clearance, color, wing,
  mass, wheelbase, track, wheelRadius, power, vmax, brakeMax, mu, cornering, cylinders }
```
One table feeds both body lofting and physics. `vmax` here is the *target*
top speed (m/s); the physics derate ceiling is `vmax × 1.22`. `cornering` is
the per-axle stiffness (N/rad) after the ×4.5 scale applied in `fleet.js`.

## src/vehicle/physics.js
```js
SUBSTEP_HZ = 240
createCar(profile, x, z, heading) → Car
resetCar(car, x, z, heading)
stepCar(car, input, dt)     // ≤16 substeps of 1/240 s; zero allocations
alignCar(car, heightFn)     // sets y, pitch (nose-up +), roll (right-up +)
input = { throttle 0..1, brake 0..1, steer -1..1, handbrake, nitro }  // booleans/numbers
Car: x, y, z, heading θ, pitch, roll, vLong, vLat, yawRate, speed, kmh,
     gear 1..6, rpm 800..11000, steerAngle, wheelSpin, slip 0..1
```
Frame: forward = (cos θ, sin θ) on XZ; body right = (−sin θ, cos θ);
ω > 0 turns right. Bicycle model, linear tyres clamped to μ·Fz, weight transfer,
aero + rolling drag, steering authority ∝ 1/(1+0.01·v²).

## src/vehicle/body.js
```js
buildBodyGeometry(profile, lod)     // lod 0|1|2 → BufferGeometry, groups [paint, glass]
buildWheelGeometry(radius, lod)     // { tire, rim }
buildCar(profile) → { group, lod: THREE.LOD (3 levels), wheels: Group[4], wheelMeshes, materials }
syncCarMesh(car, assembly)          // transform + wheel spin/steer from physics state
```
Mesh convention: local +Z = forward, local +X = car's LEFT. Tri caps per LOD:
12k / 4k / 1.2k (node-tested for all 12 cars).

## src/vehicle/attract.js
```js
createAttract(centreline: Vector3[]) → {
  compute(car) → { throttle, brake, steer, handbrake, nitro, lost },
  noteInput(hasInput, dt) → idleSeconds, idle,
  poseAt(i?) → { x, z, h }          // nearest centreline pose (respawn target)
}
```
Pure pursuit on the direction of travel + braking-distance speed profile
(A_BRAKE 6 m/s², lateral 6 m/s², cap 22 m/s ≈ 80 km/h). `lost` when > 15 m off
the network; main respawns the car on the centreline.

## src/audio/engine.js
```js
rpmToFreq(rpm, cylinders) → Hz    // (rpm/60)·cylinders/2 (EV: 2 synthetic)
harmonics() → [[mult, gain]…]
createEngineAudio({ enabled }) → { start() (needs gesture), setEnabled(on),
  update(rpm, throttle, speed, slip, cylinders), dispose(), running }
```
All procedural: detuned oscillators + lowpass, filtered noise for skid/wind.

## src/core/selftest-vehicle.js
```js
vehicleChecks(game) → [{id,label,pass,detail}]   // t7, t10–t15
```

## src/core/selftest.js
(Vehicle checks are delegated to `selftest-vehicle.js`.)
```js
runSelfTests(game) → Promise<{ build, tier, pass, results:[{id,label,pass,detail}] }>
```
`game` is `window.__game`. No PENDING entries remain (M4 closed t7).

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
  sky, input, diag, camState, car, assembly, attract, audio, profile, spawn,
  phys: { createCar, stepCar, resetCar, alignCar },
  step(n), tick(n),   // n × (update + render) / n × update — selftest
  teleport(x, z) }    // respawn car at (x,z) + camera + chunk rebuild — selftest
```
Persists camera mode at `localStorage["valemoor.cam"]`. Fixed step 1/60 s;
the car integrates at 240 Hz inside each step. Attract autopilot drives until
the first human input and resumes after 4 s idle (`?auto=0` disables).
If `window.__SELFTEST__` is set (selftest.html), runs the suite and writes
JSON into `#out`, sets `document.title` to PASS/FAIL.
