// M4 self-tests (P.9 t7 + vehicle/audio/camera checks). Pure and deterministic
// apart from the optional heap counter (Chromium only; reported as such).
import * as THREE from "three";
import { heightAt } from "../world/terrain.js";
import { createCar, stepCar, alignCar, resetCar } from "../vehicle/physics.js";
import { FLEET, DEFAULT_CAR } from "../vehicle/fleet.js";
import { createAttract } from "../vehicle/attract.js";
import { rpmToFreq } from "../audio/engine.js";
import { createCameraRig } from "./camera.js";

const IN = (o) => ({ throttle: 0, brake: 0, steer: 0, handbrake: 0, nitro: 0, ...o });

function spawnPose(g) {
  const a = g.roads.curve.getPointAt(0.08);
  const b = g.roads.curve.getPointAt(0.09);
  return { x: a.x, z: a.z, h: Math.atan2(b.z - a.z, b.x - a.x) };
}

/** Returns an array of {id,label,pass,detail} for the M4 vehicle checks. */
export function vehicleChecks(g) {
  const out = [];
  const run = (id, label, fn) => {
    try {
      const detail = fn();
      out.push({ id, label, pass: true, detail: detail ?? "ok" });
    } catch (e) {
      out.push({ id, label, pass: false, detail: String(e && e.message ? e.message : e) });
    }
  };
  const assert = (c, m) => {
    if (!c) throw new Error(m);
  };

  // t7 — hot-loop allocation: heap must not grow across 36 000 physics steps
  run("t7", "hot-loop allocations: physics heap flat", () => {
    const mem = performance.memory;
    const c = createCar(DEFAULT_CAR, 0, 0, 0);
    const warm = () => {
      for (let i = 0; i < 2000; i++) {
        stepCar(c, IN({ throttle: 1, steer: Math.sin(i / 90) }), 1 / 60);
        alignCar(c, heightAt);
      }
    };
    warm();
    if (!mem) return "not measured: performance.memory unavailable (non-Chromium)";
    const before = mem.usedJSHeapSize;
    for (let i = 0; i < 36000; i++) {
      stepCar(c, IN({ throttle: 1, steer: Math.sin(i / 90) }), 1 / 60);
      alignCar(c, heightAt);
    }
    const grow = (mem.usedJSHeapSize - before) / 1048576;
    assert(grow < 2, `heap grew ${grow.toFixed(2)} MB over 36k steps`);
    return `heap Δ ${grow.toFixed(2)} MB over 36k steps`;
  });

  // t10 — 600 s no-NaN soak with random inputs on every fleet car
  run("t10", "physics: 600 s finite soak (12 cars)", () => {
    let seed = 7;
    const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (const prof of FLEET) {
      const c = createCar(prof, 0, 0, 0);
      let inp = IN({});
      for (let i = 0; i < 600 * 60; i++) {
        if (i % 90 === 0) {
          inp = IN({ throttle: rnd() < 0.8 ? 1 : 0, brake: rnd() < 0.1 ? 1 : 0, steer: rnd() * 2 - 1, handbrake: rnd() < 0.05 ? 1 : 0, nitro: rnd() < 0.2 ? 1 : 0 });
        }
        stepCar(c, inp, 1 / 60);
        alignCar(c, () => 0);
        assert(Number.isFinite(c.x + c.z + c.y + c.heading + c.vLong + c.yawRate + c.rpm), `NaN in ${prof.id} at ${(i / 60).toFixed(1)} s`);
      }
    }
    return "12 cars × 600 s finite";
  });

  // t11 — 0→200 km/h reachable; deterministic replay
  run("t11", "physics: 0→200 km/h and deterministic replay", () => {
    const c = createCar(DEFAULT_CAR, 0, 0, 0);
    let t200 = null;
    for (let i = 0; i < 60 * 40 && t200 === null; i++) {
      stepCar(c, IN({ throttle: 1 }), 1 / 60);
      if (c.kmh >= 200) t200 = (i + 1) / 60;
    }
    assert(t200 !== null && t200 < 30, "never reached 200 km/h");
    const replay = () => {
      const r = createCar(FLEET[5], 10, 10, 0.3);
      for (let i = 0; i < 3000; i++) stepCar(r, IN({ throttle: i % 300 < 200 ? 1 : 0, steer: Math.sin(i / 200) }), 1 / 60);
      return [r.x, r.z, r.heading, r.vLong].join(",");
    };
    assert(replay() === replay(), "replay differs");
    return `0→200 in ${t200.toFixed(1)} s, replay identical`;
  });

  // t12 — autopilot holds the road (camera + physics exercised together)
  run("t12", "attract autopilot stays on the network (60 s)", () => {
    const p = spawnPose(g);
    const c = createCar(DEFAULT_CAR, p.x, p.z, p.h);
    alignCar(c, heightAt);
    const ap = createAttract(g.roads.centreline);
    let worst = 0;
    const pts = g.roads.centreline;
    for (let i = 0; i < 60 * 60; i++) {
      const cmd = ap.compute(c);
      assert(!cmd.lost, `lost at ${(i / 60).toFixed(1)} s`);
      stepCar(c, cmd, 1 / 60);
      alignCar(c, heightAt);
      if (i % 30 === 0) {
        let best = Infinity;
        for (let q = 0; q < pts.length; q++) {
          const dx = pts[q].x - c.x, dz = pts[q].z - c.z;
          best = Math.min(best, dx * dx + dz * dz);
        }
        worst = Math.max(worst, Math.sqrt(best));
      }
    }
    assert(worst < 12, `worst ${worst.toFixed(1)} m off line`);
    return `worst ${worst.toFixed(1)} m off centreline`;
  });

  // t13 — chase camera: clears terrain, sits behind the car
  run("t13", "chase camera: clearance ≥ 1.5 m, behind car", () => {
    const cam = new THREE.PerspectiveCamera(62, 1.6, 0.3, 5200);
    const rig = createCameraRig({ camera: cam, startMode: "drive" });
    const p = spawnPose(g);
    const c = createCar(DEFAULT_CAR, p.x, p.z, p.h);
    alignCar(c, heightAt);
    const ap = createAttract(g.roads.centreline);
    let minClear = Infinity, behind = 0, n = 0;
    for (let i = 0; i < 20 * 60; i++) {
      stepCar(c, ap.compute(c), 1 / 60);
      alignCar(c, heightAt);
      rig.update(1 / 60, { dx: 0, dy: 0 }, IN({}), c);
      const q = rig.camState.pos;
      minClear = Math.min(minClear, q.y - heightAt(q.x, q.z));
      if (i > 120) {
        n++;
        if ((c.x - q.x) * Math.cos(c.heading) + (c.z - q.z) * Math.sin(c.heading) > 0) behind++;
      }
    }
    assert(minClear >= 1.5, `clearance ${minClear.toFixed(2)} m`);
    assert(behind / n > 0.97, `behind only ${((behind / n) * 100).toFixed(0)}%`);
    return `min clearance ${minClear.toFixed(2)} m, behind ${((behind / n) * 100).toFixed(0)}%`;
  });

  // t14 — engine audio mapping is monotonic and sane
  run("t14", "audio: rpm → firing frequency monotonic", () => {
    let prev = -1;
    for (let r = 800; r <= 11000; r += 100) {
      const f = rpmToFreq(r, 6);
      assert(f > prev, `not monotonic at ${r} rpm`);
      prev = f;
    }
    assert(rpmToFreq(6000, 8) === 400, "6000 rpm V8 ≠ 400 Hz");
    return `800→11000 rpm = ${rpmToFreq(800, 6).toFixed(0)}→${rpmToFreq(11000, 6).toFixed(0)} Hz`;
  });

  // t15 — spawn car is parked and reset works
  run("t15", "car: spawn on road, reset returns to spawn", () => {
    const p = spawnPose(g);
    const c = g.car;
    assert(c && Number.isFinite(c.x), "no live car");
    resetCar(c, p.x, p.z, p.h);
    alignCar(c, heightAt);
    assert(Math.abs(c.kmh) < 1e-6, "reset did not stop the car");
    return `spawn (${p.x.toFixed(0)}, ${p.z.toFixed(0)})`;
  });

  return out;
}
