// M4 vehicle section of the node suite (fleet, physics, body, attract, audio,
// camera). Invoked from node-test.mjs with its ok() counter and shared worlds.
export async function runVehicleSection({ ok, THREE, terrain, road }) {
console.log("\n[5] vehicle (M4)");
const phys = await import("../src/vehicle/physics.js");
const fleetMod = await import("../src/vehicle/fleet.js");
const bodyMod = await import("../src/vehicle/body.js");
const attractMod = await import("../src/vehicle/attract.js");
const engineMod = await import("../src/audio/engine.js");
const camMod = await import("../src/core/camera.js");
const IN = (o) => ({ throttle: 0, brake: 0, steer: 0, handbrake: 0, nitro: 0, ...o });
{
  const ids = new Set(fleetMod.FLEET.map((p) => p.id));
  ok(fleetMod.FLEET.length === 12 && ids.size === 12, "fleet: 12 unique profiles");
  ok(fleetMod.FLEET.every((p) => [p.mass, p.power, p.vmax, p.len, p.wid, p.hgt].every(Number.isFinite)), "fleet: all numeric");
  ok(phys.SUBSTEP_HZ === 240, "physics: 240 Hz substeps");

  // 600 s no-NaN soak across every car, mixed random inputs
  let nanCar = null, maxKmh = 0;
  let seed = 99;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (const p of fleetMod.FLEET) {
    const c = phys.createCar(p, 0, 0, 0);
    let inp = IN({});
    for (let i = 0; i < 600 * 60 && nanCar === null; i++) {
      if (i % 90 === 0) inp = IN({ throttle: rnd() < 0.8 ? 1 : 0, brake: rnd() < 0.1 ? 1 : 0, steer: rnd() * 2 - 1, handbrake: rnd() < 0.05 ? 1 : 0, nitro: rnd() < 0.2 ? 1 : 0 });
      phys.stepCar(c, inp, 1 / 60);
      phys.alignCar(c, () => 0);
      if (!Number.isFinite(c.x + c.z + c.y + c.pitch + c.roll + c.heading + c.vLong + c.vLat + c.yawRate + c.rpm)) nanCar = p.id;
      maxKmh = Math.max(maxKmh, c.kmh);
    }
  }
  ok(nanCar === null, `physics: 600 s soak finite for all 12 cars${nanCar ? " (NaN in " + nanCar + ")" : ""}`);

  // 0 → 200 km/h reachable by the spawn car
  const k = phys.createCar(fleetMod.DEFAULT_CAR, 0, 0, 0);
  let t200 = null;
  for (let i = 0; i < 60 * 40 && t200 === null; i++) {
    phys.stepCar(k, IN({ throttle: 1 }), 1 / 60);
    if (k.kmh >= 200) t200 = (i + 1) / 60;
  }
  ok(t200 !== null && t200 < 30, `physics: 0→200 km/h in ${t200 === null ? "never" : t200.toFixed(1) + " s"}`);

  // steering: right (+1) at speed increases heading (clockwise from above)
  const s = phys.createCar(fleetMod.DEFAULT_CAR, 0, 0, 0);
  s.vLong = 15; s.speed = 15;
  for (let i = 0; i < 120; i++) phys.stepCar(s, IN({ throttle: 0.3, steer: 1 }), 1 / 60);
  ok(s.heading > 0.3 && s.yawRate > 0, `physics: steer right turns right (heading ${s.heading.toFixed(2)})`);

  // determinism: identical inputs → bit-identical state
  const runDet = () => {
    const c = phys.createCar(fleetMod.FLEET[5], 10, 10, 0.3);
    for (let i = 0; i < 3000; i++) phys.stepCar(c, IN({ throttle: i % 300 < 200 ? 1 : 0, steer: Math.sin(i / 200) }), 1 / 60);
    return [c.x, c.z, c.heading, c.vLong].join(",");
  };
  ok(runDet() === runDet(), "physics: deterministic replay");
}
{
  // body: LOD triangle caps and outward-facing normals
  const caps = [12000, 4000, 1200];
  let capsOk = true, normOk = true, glassOk = true;
  for (const p of fleetMod.FLEET) {
    for (let lod = 0; lod < 3; lod++) {
      const geo = bodyMod.buildBodyGeometry(p, lod);
      const tris = geo.index.count / 3;
      if (tris > caps[lod]) capsOk = false;
      if (lod === 0) {
        if (geo.groups.length !== 2) glassOk = false;
        const pos = geo.getAttribute("position");
        const nrm = geo.getAttribute("normal");
        const radial = 20, stations = 28, mid = 14;
        let cy = 0;
        for (let j = 0; j < radial; j++) cy += pos.getY(mid * radial + j);
        cy /= radial;
        let outward = 0;
        for (let j = 0; j < radial; j++) {
          const v = mid * radial + j;
          const dot = nrm.getX(v) * pos.getX(v) + nrm.getY(v) * (pos.getY(v) - cy) + nrm.getZ(v) * 0;
          if (dot > 0) outward++;
        }
        if (outward < radial * 0.9) normOk = false;
        void stations;
      }
    }
  }
  ok(capsOk, "body: LOD tri caps 12k/4k/1.2k for all 12 cars");
  ok(normOk, "body: mid-section normals face outward");
  ok(glassOk, "body: paint + glass material groups");
}
{
  // mesh orientation matches the physics frame (forward, right, roll, steer)
  const asm = bodyMod.buildCar(fleetMod.DEFAULT_CAR);
  const c = phys.createCar(fleetMod.DEFAULT_CAR, 100, 50, 0.7);
  c.roll = 0.05; c.pitch = 0.03; c.steerAngle = 0.2;
  bodyMod.syncCarMesh(c, asm);
  asm.group.updateMatrixWorld(true);
  const M = asm.group.matrixWorld;
  const fwd = new THREE.Vector3(0, 0, 1).transformDirection(M);
  const right = new THREE.Vector3(-1, 0, 0).transformDirection(M);
  ok(Math.abs(fwd.x - Math.cos(0.7)) < 0.02 && Math.abs(fwd.z - Math.sin(0.7)) < 0.02, "mesh: forward = (cos θ, sin θ)");
  const wy = (i) => { const v = new THREE.Vector3(); asm.wheels[i].getWorldPosition(v); return v.y; };
  ok(wy(0) > wy(1), "mesh: roll>0 raises the physics-right side");
  const steerDir = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(0, asm.wheels[0].rotation.y, 0)).transformDirection(M);
  ok(steerDir.dot(right) > 0, "mesh: steer>0 points the front wheel right");
}
{
  // attract autopilot keeps every fleet car on the road for 10 minutes
  const pts = road.centreline;
  let worstAll = 0, lostAny = false, finite = true;
  for (const prof of fleetMod.FLEET) {
    const sp = road.curve.getPointAt(0.08);
    const sp2 = road.curve.getPointAt(0.09);
    const c = phys.createCar(prof, sp.x, sp.z, Math.atan2(sp2.z - sp.z, sp2.x - sp.x));
    phys.alignCar(c, terrain.heightAt);
    const ap = attractMod.createAttract(road.centreline);
    let worst = 0;
    for (let i = 0; i < 600 * 60; i++) {
      const cmd = ap.compute(c);
      if (cmd.lost) lostAny = true;
      phys.stepCar(c, cmd, 1 / 60);
      phys.alignCar(c, terrain.heightAt);
      if (i % 30 === 0) {
        if (!Number.isFinite(c.x + c.z)) finite = false;
        let best = Infinity;
        for (let q = 0; q < pts.length; q++) {
          const dx = pts[q].x - c.x, dz = pts[q].z - c.z;
          const d = dx * dx + dz * dz;
          if (d < best) best = d;
        }
        worst = Math.max(worst, Math.sqrt(best));
      }
    }
    worstAll = Math.max(worstAll, worst);
  }
  ok(finite, "attract: finite over 600 s (12 cars)");
  ok(!lostAny, "attract: never reports lost (12 cars × 600 s)");
  ok(worstAll < 12, `attract: worst off-centreline ${worstAll.toFixed(1)} m across fleet (< 12 m)`);
}
{
  // audio curve: pure mapping, monotonic in rpm
  ok(engineMod.rpmToFreq(6000, 8) === 400, "audio: 6000 rpm, V8 → 400 Hz");
  let mono = true, prev = -1;
  for (let r = 800; r <= 11000; r += 100) {
    const f = engineMod.rpmToFreq(r, 6);
    if (f <= prev) mono = false;
    prev = f;
  }
  ok(mono, "audio: firing frequency monotonic in rpm");
  ok(engineMod.harmonics().every(([m, g]) => m > 0 && g > 0), "audio: harmonics positive");
}
{
  // chase camera: never below terrain + 1.5 m, sits behind the car
  const cam = new THREE.PerspectiveCamera(62, 1.6, 0.3, 5200);
  const rig = camMod.createCameraRig({ camera: cam, startMode: "cinematic" });
  ok(rig.camState.mode === "drive", "camera: legacy 'cinematic' maps to 'drive'");
  const sp = road.curve.getPointAt(0.3);
  const sp2 = road.curve.getPointAt(0.31);
  const c = phys.createCar(fleetMod.DEFAULT_CAR, sp.x, sp.z, Math.atan2(sp2.z - sp.z, sp2.x - sp.x));
  phys.alignCar(c, terrain.heightAt);
  const ap = attractMod.createAttract(road.centreline);
  let minClear = Infinity, finite = true, behind = 0, n = 0;
  for (let i = 0; i < 20 * 60; i++) {
    phys.stepCar(c, ap.compute(c), 1 / 60);
    phys.alignCar(c, terrain.heightAt);
    rig.update(1 / 60, { dx: 0, dy: 0 }, IN({}), c);
    const p = rig.camState.pos;
    if (!Number.isFinite(p.x + p.y + p.z)) finite = false;
    minClear = Math.min(minClear, p.y - terrain.heightAt(p.x, p.z));
    if (i > 120) {
      n++;
      const fx = Math.cos(c.heading), fz = Math.sin(c.heading);
      if ((c.x - p.x) * fx + (c.z - p.z) * fz > 0) behind++;
    }
  }
  ok(finite, "camera: finite over 20 s");
  ok(minClear >= 1.5, `camera: min clearance ${minClear.toFixed(2)} m (≥ 1.5)`);
  ok(behind / n > 0.97, `camera: behind car ${((behind / n) * 100).toFixed(0)}% of frames`);
}

}
