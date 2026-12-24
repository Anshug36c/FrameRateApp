// Traffic (M5): kinematic AI cars on two lanes either side of the loop
// centreline. Kinematic on purpose — cheap, deterministic, and it avoids the
// lane-keeping problems the tyre-model autopilot had. Each car follows its lane
// polyline at a cruise speed, with a simple car-following rule (slows behind a
// leader within 25 m). Bumps and near-misses are reported against the player.
import * as THREE from "three";
import { FLEET } from "./fleet.js";
import { buildBodyGeometry } from "./body.js";

export const LANE_OFFSET = 2.1; // metres from centreline (lane centre, road half-width 4.2)
const SAMPLE_M = 2.9; // centreline spacing (roads.js SAMPLE_STEP)
const FOLLOW_M = 25; // car-following horizon
const HALF_LEN = 2.2; // collision box half-length (metres)
const BUMP_LAT = 1.9; // lateral overlap threshold for a bump
const NEAR_LAT = 2.9; // lateral band for a near-miss
const COOLDOWN = 2.0; // seconds between events per car
const RESPAWN_M = 450; // recycle cars farther than this from the player
const SPAWN_MIN_M = 220; // respawn at least this far from the player

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/** Build the two lanes as {x,y,z,h} arrays. Lane 0 follows the loop; lane 1 is
 *  the reverse direction offset to its own right (= the other side of the road). */
export function buildLanes(centreline) {
  const n = centreline.length;
  const make = (dir) => {
    const x = new Float32Array(n), y = new Float32Array(n), z = new Float32Array(n), h = new Float32Array(n);
    for (let j = 0; j < n; j++) {
      const i = dir > 0 ? j : n - 1 - j;
      const a = centreline[(i - 1 + n) % n], b = centreline[(i + 1) % n];
      let tx = b.x - a.x, tz = b.z - a.z;
      const L = Math.hypot(tx, tz) || 1;
      tx *= dir / L;
      tz *= dir / L;
      // travel direction tangent (tx,tz); its right-hand normal is (-tz, tx)
      x[j] = centreline[i].x - tz * LANE_OFFSET;
      z[j] = centreline[i].z + tx * LANE_OFFSET;
      y[j] = centreline[i].y;
      h[j] = Math.atan2(tz, tx);
    }
    return { x, y, z, h, n };
  };
  return [make(1), make(-1)];
}

export function createTraffic({ scene, centreline, count, seed = 1, start }) {
  const lanes = buildLanes(centreline);
  const n = lanes[0].n;
  const rand = rng(seed);
  const geoCache = new Map();
  const matCache = new Map();
  const glassMat = new THREE.MeshStandardMaterial({ color: "#0d1216", metalness: 0.9, roughness: 0.08 });
  const trimMat = new THREE.MeshStandardMaterial({ color: "#16181a", metalness: 0.4, roughness: 0.7 });

  function visualFor(profile) {
    if (!geoCache.has(profile.id)) {
      geoCache.set(profile.id, buildBodyGeometry(profile, 1));
      matCache.set(profile.id, new THREE.MeshStandardMaterial({
        color: profile.color, metalness: 0.85, roughness: 0.32, envMapIntensity: 1.3,
      }));
    }
    const mesh = new THREE.Mesh(geoCache.get(profile.id), [matCache.get(profile.id), glassMat, trimMat]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  const cars = [];
  for (let i = 0; i < count; i++) {
    const profile = FLEET[Math.floor(rand() * FLEET.length) % FLEET.length];
    const car = {
      profile, lane: i % 2, k: 0, v: 0, cruise: 12 + rand() * 7,
      x: 0, y: 0, z: 0, h: 0, cool: 0, recycleWait: 0, mesh: visualFor(profile),
    };
    scene.add(car.mesh);
    cars.push(car);
  }

  function place(car, k) {
    const L = lanes[car.lane];
    const j = ((Math.floor(k) % n) + n) % n;
    car.k = j;
    car.x = L.x[j]; car.y = L.y[j]; car.z = L.z[j]; car.h = L.h[j];
    car.mesh.position.set(car.x, car.y, car.z);
    car.mesh.rotation.set(0, Math.PI / 2 - car.h, 0);
  }

  // arc distance (metres) between two loop indices, either direction
  const arcM = (a, b) => Math.min(Math.abs(a - b), n - Math.abs(a - b)) * SAMPLE_M;

  /** Move a car to a free spot in its lane, ≥ SPAWN_MIN_M from the player and
   *  ≥ 40 m from any other car in that lane. Returns false if none was found. */
  function respawn(car, p) {
    const L = lanes[car.lane];
    for (let t = 0; t < 20; t++) {
      const k = Math.floor(rand() * n);
      if (Math.hypot(L.x[k] - p.x, L.z[k] - p.z) < SPAWN_MIN_M) continue;
      if (cars.some((o) => o !== car && o.lane === car.lane && arcM(o.k, k) < 40)) continue;
      place(car, k);
      return true;
    }
    return false;
  }

  // initial placement: spread along the loop, away from the start point
  const origin = start || { x: 0, z: 0 };
  cars.forEach((car, i) => {
    place(car, Math.floor(((i + 0.5) / Math.max(1, count)) * n));
    car.recycleWait = 0;
  });
  cars.forEach((car) => {
    if (Math.hypot(car.x - origin.x, car.z - origin.z) < SPAWN_MIN_M) respawn(car, origin);
  });

  const result = { bumps: 0, nearMisses: 0 };
  const sampleLen = SAMPLE_M;

  function leaderGap(car) {
    // nearest car ahead in the same lane (index-based, wraps the loop)
    let best = null, bestD = Infinity;
    for (const o of cars) {
      if (o === car || o.lane !== car.lane) continue;
      const d = ((o.k - car.k + n) % n) * sampleLen;
      if (d > 0 && d < FOLLOW_M && d < bestD) { bestD = d; best = o; }
    }
    return best ? { d: bestD, v: best.v } : null;
  }

  return {
    cars,
    count: cars.length,
    /** Advance all cars by dt. `car` = player physics car; `human` = player is driving. */
    update(dt, car, human) {
      result.bumps = 0;
      result.nearMisses = 0;
      for (const c of cars) { // gap lookups are O(N²) — N is ≤ 12
        const g = leaderGap(c);
        let target = c.cruise;
        if (g) target = Math.min(target, Math.max(0, g.v + (g.d - 10) * 0.8));
        const a = Math.max(-6, Math.min(2.5, (target - c.v) * 1.5));
        c.v = Math.max(0, c.v + a * dt);
        c.k += (c.v * dt) / sampleLen;
        c.k = ((c.k % n) + n) % n;
        c.cool = Math.max(0, c.cool - dt);
        place(c, c.k);
        if (car) checkPlayer(c, car, human);
        c.recycleWait = Math.max(0, c.recycleWait - dt);
        if (car && c.recycleWait === 0 && Math.hypot(c.x - car.x, c.z - car.z) > RESPAWN_M) {
          if (!respawn(c, car)) c.recycleWait = 2; // no free slot yet: retry in 2 s
        }
      }
      return result;
    },
    /** Summary for diagnostics and selftests. */
    stats() {
      let finite = true, minGap = Infinity;
      for (const c of cars) {
        if (!Number.isFinite(c.x + c.z + c.v)) finite = false;
      }
      for (let i = 0; i < cars.length; i++) {
        for (let j = i + 1; j < cars.length; j++) {
          if (cars[i].lane !== cars[j].lane) continue;
          const d = Math.hypot(cars[i].x - cars[j].x, cars[i].z - cars[j].z);
          if (d < minGap) minGap = d;
        }
      }
      return { count: cars.length, finite, minGap: minGap === Infinity ? null : minGap };
    },
    dispose() {
      for (const c of cars) scene.remove(c.mesh);
      for (const g of geoCache.values()) g.dispose();
      for (const m of matCache.values()) m.dispose();
      glassMat.dispose();
      trimMat.dispose();
    },
  };

  function checkPlayer(c, p, human) {
    // player position in the traffic car's frame: long = forward, lat = right
    const dx = p.x - c.x, dz = p.z - c.z;
    const cs = Math.cos(c.h), sn = Math.sin(c.h);
    const lng = dx * cs + dz * sn;
    const lat = -dx * sn + dz * cs;
    if (Math.abs(lng) > HALF_LEN * 2 || Math.abs(lat) > NEAR_LAT) return;
    if (c.cool > 0) return;
    if (Math.abs(lng) < HALF_LEN * 2 && Math.abs(lat) < BUMP_LAT) {
      // impact: shove the player sideways out of the box and scrub speed
      const push = lat >= 0 ? 1 : -1;
      p.vLat += push * 2.5;
      p.vLong *= 0.85;
      p.yawRate += push * 0.4;
      c.cool = COOLDOWN;
      result.bumps += 1;
    } else if (human) {
      c.cool = COOLDOWN;
      result.nearMisses += 1;
    }
  }
}
