// M5 section of the node suite: traffic lanes, bumps/near-misses, driver
// garage swap and economy hooks. Pure logic only (no DOM, no WebGL).
export async function runM5Section({ ok, THREE, road }) {
  console.log("\n[6] M5 traffic / driver / economy");
  const traffic = await import("../src/vehicle/traffic.js");
  const phys = await import("../src/vehicle/physics.js");
  const fleetMod = await import("../src/vehicle/fleet.js");
  const { createDriver } = await import("../src/game/driver.js");
  const { createEconomy, priceOf } = await import("../src/core/economy.js");
  const { fmtCredits, fmtKmh, fmtGear, rpmFrac } = await import("../src/ui/hud.js");
  const terrain = await import("../src/world/terrain.js");
  const IN = (o) => ({ throttle: 0, brake: 0, steer: 0, handbrake: 0, nitro: 0, ...o });
  const memStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

  // ---- lanes ----
  const lanes = traffic.buildLanes(road.centreline);
  const cl = road.centreline;
  const n = cl.length;
  let offOk = true, sideOk = true, hOk = true;
  for (let j = 0; j < n; j += 37) {
    const d0 = Math.hypot(lanes[0].x[j] - cl[j].x, lanes[0].z[j] - cl[j].z);
    if (Math.abs(d0 - traffic.LANE_OFFSET) > 0.05) offOk = false;
    const d1 = Math.hypot(lanes[1].x[j] - cl[n - 1 - j].x, lanes[1].z[j] - cl[n - 1 - j].z);
    if (Math.abs(d1 - traffic.LANE_OFFSET) > 0.05) offOk = false;
    if (!Number.isFinite(lanes[0].h[j]) || !Number.isFinite(lanes[1].h[j])) hOk = false;
  }
  ok(offOk, `traffic: both lanes sit ${traffic.LANE_OFFSET} m from the centreline`);
  ok(hOk, "traffic: lane headings finite");
  // lane 1 travels the reverse direction: headings differ by ~π
  const dh = Math.abs(Math.atan2(Math.sin(lanes[0].h[100] - lanes[1].h[n - 1 - 100]), Math.cos(lanes[0].h[100] - lanes[1].h[n - 1 - 100])));
  ok(dh > Math.PI - 0.2, `traffic: lane 1 runs the opposite way at the same point (Δh ${dh.toFixed(3)} rad ≈ π)`);
  void sideOk;

  // ---- traffic simulation: 10 min, nobody to hit ----
  const scene = new THREE.Scene();
  const sp = road.curve.getPointAt(0.5);
  const tr = traffic.createTraffic({ scene, centreline: cl, count: 10, seed: 3, start: { x: sp.x, z: sp.z } });
  const ghost = phys.createCar(fleetMod.DEFAULT_CAR, sp.x, sp.z, 0); // parked on the loop: cars pass it and recycle
  let bumpsFar = 0, finite = true, minGap = Infinity;
  for (let i = 0; i < 600 * 60; i++) {
    const r = tr.update(1 / 60, ghost, false);
    bumpsFar += r.bumps + r.nearMisses;
    if (i % 60 === 0) {
      const s = tr.stats();
      if (!s.finite) finite = false;
      if (s.minGap !== null) minGap = Math.min(minGap, s.minGap);
    }
  }
  ok(finite, "traffic: 600 s finite for 10 cars");
  ok(tr.count === 10 && scene.children.length >= 10, "traffic: 10 cars in the scene");
  ok(minGap > 1.5, `traffic: same-lane cars never overlap (min gap ${minGap.toFixed(1)} m)`);
  ok(bumpsFar === 0, "traffic: no bump/near-miss events from a parked, non-human car");
  // cars are recycled when they stray far from the player
  tr.update(1 / 60, ghost, false);
  tr.dispose();

  // ---- bump + near-miss against a stationary player ----
  const scene2 = new THREE.Scene();
  const tr2 = traffic.createTraffic({ scene: scene2, centreline: cl, count: 1, seed: 9, start: { x: 0, z: 0 } });
  const c = tr2.cars[0];
  const player = phys.createCar(fleetMod.DEFAULT_CAR, c.x, c.z, c.h);
  player.vLong = 10;
  // directly alongside, inside the box → bump
  player.x = c.x - Math.sin(c.h) * 0.3 + Math.cos(c.h) * 0.2;
  player.z = c.z + Math.cos(c.h) * 0.3 + Math.sin(c.h) * 0.2;
  const v0 = player.vLat;
  const rb = tr2.update(1 / 600, player, true);
  ok(rb.bumps === 1 && player.vLat !== v0, `bump: overlap → 1 bump and a lateral shove (vLat ${v0} → ${player.vLat.toFixed(2)})`);
  const rb2 = tr2.update(1 / 600, player, true);
  ok(rb2.bumps === 0, "bump: cooldown stops repeat events on the same car");
  // near-miss: 2.4 m to the side, not overlapping
  c.cool = 0;
  player.x = c.x - Math.sin(c.h) * 2.4; player.z = c.z + Math.cos(c.h) * 2.4;
  player.vLong = 0;
  c.v = 0;
  const rn = tr2.update(1 / 600, player, true);
  ok(rn.nearMisses === 1 && rn.bumps === 0, "near-miss: 2.4 m abreast → 1 near-miss when human-driving");
  c.cool = 0;
  player.x = c.x - Math.sin(c.h) * 2.4; player.z = c.z + Math.cos(c.h) * 2.4;
  const rn2 = tr2.update(1 / 600, player, false);
  ok(rn2.nearMisses === 0, "near-miss: none when not human-driving (autopilot is not rewarded)");
  tr2.dispose();

  // ---- driver: garage swap keeps place, economy hooks ----
  const scene3 = new THREE.Scene();
  const roads = road;
  const mem = memStore();
  const eco = createEconomy({ storage: mem, key: "t" });
  const drv = createDriver({ scene: scene3, roads, heightAt: terrain.heightAt, economy: eco, autoOn: false, profileId: "kestrel" });
  const before = { x: drv.car.x, z: drv.car.z };
  const r = drv.setProfile("nimbus");
  ok(r.id === "nimbus" && drv.profile.id === "nimbus", "garage: setProfile swaps the model");
  ok(Math.hypot(drv.car.x - before.x, drv.car.z - before.z) < 1e-6, "garage: swap keeps the car's position");
  ok(drv.car.speed === 0, "garage: swap resets speed to zero");
  const meshesNow = scene3.children.filter((o) => o.isGroup).length;
  drv.setProfile("kestrel"); drv.setProfile("nimbus");
  ok(scene3.children.filter((o) => o.isGroup).length === meshesNow, "garage: repeated swaps do not leak scene groups");
  drv.placeAt(sp.x, sp.z, 0.3);
  ok(Math.abs(drv.car.heading - 0.3) < 1e-9, "driver.placeAt sets position and heading");
  const d0 = eco.credits;
  for (let i = 0; i < 600; i++) drv.step(1 / 60, IN({ throttle: 1 }), true, "drive");
  const earned = eco.credits - d0;
  ok(earned > 0 && eco.stats.km > 0, `economy: human driving earns distance credits (+${earned.toFixed(1)} cr)`);
  const d1 = eco.credits;
  for (let i = 0; i < 600; i++) drv.step(1 / 60, IN({}), false, "drive");
  ok(Math.abs(eco.credits - d1) < 1e-9, "economy: no earnings while the car is not human-driven");
  const kmh = drv.car.kmh;
  ok(kmh > 0, "driver: throttle accelerates the car");

  ok(fmtKmh(kmh) === String(Math.round(kmh)) && fmtGear(drv.car.gear) === String(drv.car.gear), "hud formatters agree with the driver state");
  ok(fmtCredits(priceOf(fleetMod.FLEET.find((p) => p.cls === "super"))) === "2,500 cr", "fmtCredits on a garage price");
  ok(rpmFrac(drv.car.rpm) >= 0 && rpmFrac(drv.car.rpm) <= 1, "rpmFrac in [0,1] for live rpm");
}
