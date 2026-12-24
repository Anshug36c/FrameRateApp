# CONTRACTS — module interfaces

Read this before writing any file; update it after changing one. Signatures are
authoritative — callers may depend on them without reading the implementation.

Flags (URL query): `?q=low|mid|high` tier override · `?cam=free|drive`
camera mode (`drive`|`free`; legacy `cinematic` = `drive`) · `?stats=1` HUD ·
`?auto=0` disables attract autopilot · `?audio=0` mutes engine audio ·
`?traffic=0` no traffic · `?touch=1|0` force touch controls on/off ·
`?fx=N` post FX bitmask (M6–M7): 1 bloom · 2 composer (HDR, MSAA, output) · 4 wet road · 8 colour grade (0–15).
Default 15 on mid/high, 0 on low. Bloom and grade imply the composer.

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
  update(),                            // gamepad poll + combine (once per fixed step)
  consumeLook() → { dx, dy },          // drains pointer/touch drag delta
  setVirtual(name, down),              // touch hold buttons: throttle|brake|steerLeft|steerRight|handbrake|nitro
  tap(name),                           // touch edge buttons: camera|pause|reset|hud
  simulate(code, down),                // selftest hook — emits real handlers
  dispose()
}
```
Sources (keyboard, gamepad, touch) are kept apart and combined on every change:
pedals take the max, steering is a clamped sum. A touch button never cancels a
held key. `onAction(name, isDown)` fires on press **and** release for edge
actions (camera, reset, pause, hud, map): handlers must act only when `isDown`.
(Before M5 the camera key toggled twice per press and H never fired.)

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

## src/core/economy.js
```js
createEconomy({ storage?, key? }) → {       // storage defaults to localStorage
  credits, stats:{km,bumps,nearMisses,driftSec,bestKmh}, selected, earnPerMetre,
  owns(id), adjust(amount) → credits,      // charge floors at 0
  addDistance(metres),                     // 1 cr per 20 m of human driving
  event(kind, value?) → credits,           // "nearMiss" +15 · "drift" +1/s · "bump" −20 · "speed"
  buy(profile) → {ok, reason},             // reason: "owned" | "need N cr" | "bought"
  select(id) → {ok, reason},               // reason: "locked" | "selected"
  save(force?) → boolean,                  // writes only when dirty
  reset(), snapshot()
}
sanitize(raw) → save        // coerces any JSON; never throws
priceOf(profile) → cr       // by class: super 2500 · gt 1200 · muscle 900 · truck/van 700 · suv 800
```
Save key `valemoor.save`, version 1. Unknown ids and bad numbers are dropped.

## src/game/driver.js
```js
createDriver({ scene, roads, heightAt, economy, autoOn?, profileId? }) → {
  car, profile, assembly, spawn:{x,z,h}, attract,
  autopilot: boolean,                 // true while the autopilot is driving
  autopilotEnabled: boolean,          // user toggle
  setAutopilot(on), setProfile(id) → profile,   // garage swap: keeps place, zero speed
  placeAt(x, z, h?), reset(onReset),
  step(dt, actions, human, camMode) → drive    // physics + mesh + economy tally
}
```
Owns the player car. Disposes geometry and materials of the previous model on swap.

## src/vehicle/traffic.js
```js
LANE_OFFSET = 2.1                       // m from centreline (road half-width 4.2)
buildLanes(centreline) → [lane0, lane1] // lane0 = loop direction, lane1 = reverse
createTraffic({ scene, centreline, count, seed, start }) → {
  cars[], count,
  update(dt, playerCar, humanDriving) → { bumps, nearMisses },
  stats() → { count, finite, minGap },  dispose()
}
```
Kinematic cars on the two lanes with car-following (slows within 25 m of a
leader). A bump shoves the player (`vLat ±2.5`, `vLong ×0.85`) and is reported;
near-misses count only when `humanDriving`. Cars farther than 450 m from the
player recycle to a free slot ≥220 m ahead of the player.

## src/game/events.js
```js
reportTraffic(result, humanDriving, economy, hud)   // bumps → penalty + toast, near-misses → reward + toast
TOAST = { bump, nearMiss }
```

## src/game/sound.js
```js
createSound({ enabled }) → { engine, on, set(v), setPaused(p) }
```
Engine sound is muted while the menu is open and starts on the first gesture.

## src/ui/hud.js
```js
createHud(doc?) → { el, update({kmh,gear,reverse,rpm,mode,credits}), toast(text, kind), setVisible(on) }
fmtKmh(v), fmtGear(g, reverse), fmtCredits(n), rpmFrac(rpm)     // pure, node-tested
```
Bottom-right panel (`#drive-hud`) and top-centre toasts (max 4, 2.2 s each).
DOM is written only when a value changes.

## src/ui/menu.js
```js
createMenu({ doc?, economy, driver, options }) → {
  el, isOpen, open(), close(), toggle(), escape(),   // escape(): garage → main, else toggle
}
// options() → { camMode, autopilot, audio, onCamera(), onAutopilot(), onAudio() }
```
Pause menu: Resume · Garage (12 cars, buy/select) · camera · autopilot · engine sound.
The simulation is paused while open.

## src/ui/touch.js
```js
touchWanted(search, coarse) → boolean   // ?touch=1 on, ?touch=0 off, else coarse pointer
createTouch({ doc?, input, search? }) → { el, setVisible(on), visible }
```
Hold buttons: ◀ ▶ BRAKE GAS HAND NITRO. Tap buttons: CAM MENU.

## src/world/roadmesh.js
```js
addRoadMeshes(scene, roads, { wet })   // seven layers, one draw call each; wet = darker, glossier carriageway (roughness 0.26); shoulder = gravel
```

## src/core/selftest-m5.js
```js
m5Checks(game) → [{id,label,pass,detail}]     // t16 traffic, t17 economy, t18 menu, t19 touch channel, t20 garage swap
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
M8: value-noise clouds on the upper dome, lit toward the sun, plus a wider sun glow.
The cloud shader is checked with `shaderCompiles` (glcheck.js); on failure it falls back to
the plain gradient (FRAG_PLAIN) and logs `shader disabled:`.
Golden-hour default: el 0.24 rad, az 3.7 rad.

## src/render/post.js
```js
FX = { BLOOM: 1, POST: 2, WET: 4 }
parseFx(search, tier) → bits                 // ?fx=0..7, else 7 (mid/high) or 0 (low)
createPost({ renderer, scene, camera, tier, bits }) → Promise<{
  render(),                                  // resets renderer.info once, then composer.render()
  resize(),                                  // also bound to window resize
  info: { hdr, samples, bloom },
  dispose()
}>
```
Loads `three/addons/postprocessing/*` by dynamic import (10 files, ~15 KB gz) after
the first frame. Composer target is HalfFloat HDR with 4× MSAA on mid/high (8-bit
fallback when EXT_color_buffer_float is missing). Bloom: strength 0.32, radius 0.45,
threshold 0.88. `renderer.info.autoReset` is set to false while the composer runs,
so `diag` draw counts cover every pass.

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
colorAt(h, ny, x, z, out) → Color   // M8 ground cover: forest floor, meadow, dry patches, valley soil, rock, snow
roadInfluenceAt(x, z) → 0..1         // raw road field, used by props for verge clearance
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
  geometries: [road, edgeL, edgeR, dash, kerbR, kerbL, shoulder],  // BufferGeometry[] (M8: shoulder added)
  length: number, curve: CatmullRomCurve3, centreline: Vector3[]
}
```
Side effect: rasterises the terrain road field (calls setRoadField).
Layers are world-space, one draw call each; markings use polygonOffset.

## src/world/props.js
```js
createProps({ scene, tier }) → { counts:{trees,rocks,broad,conifer,shrub,rock}, meshes:[] }
M8: broadleaf (trunk + canopy), conifer (trunk + 3 cone tiers) and shrubs, placed by
altitude, slope and a clumped forest mask. Nothing is placed where road influence > 0.2.
Caps per tier: broad 300/450/600, conifer 250/380/520, shrub 500/800/1100, rock 140/260 (low/mid/high).
```

## src/main.js (entry)
Boots the scene, exposes `window.__game`:
```js
{ BUILD, tier, scene, camera, renderer, loop, chunks, roads, props, sky, input,
  diag, camState, sound, economy, traffic, hud, menu, touch,
  driver, car, assembly, profile, attract, spawn,      // getters follow the live driver
  fxBits, post,                                        // ?fx bitmask · post = composer or null until attached
  step(n), tick(n), teleport(x, z) }
```
Fixed step 1/60 s; the car integrates at 240 Hz inside each step. The attract
autopilot drives until the first human input and resumes after 4 s idle. While
the menu is open the simulation, traffic and engine sound are paused.
Persists camera mode at `localStorage["valemoor.cam"]`. If `window.__SELFTEST__`
is set (selftest.html), runs the suite and writes JSON into `#out`.

## M7 — rotation, portrait/landscape, colour grade

### src/core/screen.js (pure)
```js
orientationOf(w, h) → "portrait" | "landscape"            // square = landscape
fitVfov(vfovDeg, aspect, { minHfovDeg=65, maxVfovDeg=110 }) → deg
  // landscape (aspect ≥ 1): unchanged. Portrait: widens vertical FOV so the
  // horizontal view is ≥ 65°, capped at 110° vertically.
shouldShowRotate({ portrait, coarse, dismissed }) → boolean
```

### src/ui/orient.js
```js
createOrient({ doc?, win?, onChange(w, h) }) → { sync(), dismiss() }
```
Listens to `resize`, `orientationchange` (re-syncs 150 ms later for iOS) and
`screen.orientation`. Sets `<html data-orient="portrait|landscape">`, shows `#rotate`
on touch devices held upright, and calls `onChange` on every change. `main.js` wires
`onChange` to `rig.setAspect(w / h)`.

### src/core/camera.js (changed)
- `setAspect(a)`: sets `camera.aspect`, re-fits FOV on the next frame. Before M7
  the aspect was never updated after boot, so rotating stretched the image.
- Every FOV write goes through `applyFov(base)` → `fitVfov(base, aspect)`.
- Speed FOV (58→70) and free-fly FOV (62) are unchanged in landscape.

### src/render/fx.js (pure)
`FX = { BLOOM:1, POST:2, WET:4, GRADE:8 }`, `NEEDS_COMPOSER`, `parseFx(search, tier)`.
`post.js` re-exports these.

### src/render/grade.js
- `GRADE_SHADER`: ShaderPass material. Uniforms `uWarm 0.1`, `uCool 0.07`,
  `uContrast 0.1`, `uVignette 0.3`. Runs after the output pass, in display space.
- `gradeCompiles(gl)`: compiles the vertex and fragment stages on the live context
  with GLSL-3 prefixes. The grade pass is added only if both compile. A failure logs
  `colour grade disabled` and leaves the scene un-graded instead of black.

### post.js (changed)
`createPost` returns `grade` (the ShaderPass, for runtime tuning) and
`info.grade`. Tune with `__game.post.grade.uniforms.uWarm.value = 0.2`.

### Test hooks
`window.__game.fxBits`, `window.__game.post`, `document.documentElement.dataset.orient`.

