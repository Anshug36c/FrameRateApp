// Player driver (M5): owns the player car — physics, mesh, autopilot and the
// economy hooks. Main loop calls step(); the garage calls setProfile().
import { createCar, stepCar, alignCar, resetCar } from "../vehicle/physics.js";
import { buildCar, syncCarMesh } from "../vehicle/body.js";
import { getProfile, DEFAULT_CAR } from "../vehicle/fleet.js";
import { createAttract } from "../vehicle/attract.js";

const IDLE = { throttle: 0, brake: 0, steer: 0, handbrake: 0, nitro: 0 };
const DRIFT_SLIP = 0.45; // rear slip above this counts as a drift
const DRIFT_MIN_MS = 12; // …at speeds above this (m/s)

export function createDriver({ scene, roads, heightAt, economy, autoOn: autoStart = true, profileId }) {
  let autoOn = autoStart;
  const spawnT = 0.08;
  const a = roads.curve.getPointAt(spawnT);
  const b = roads.curve.getPointAt((spawnT + 0.01) % 1);
  const spawn = { x: a.x, z: a.z, h: Math.atan2(b.z - a.z, b.x - a.x) };
  const attract = createAttract(roads.centreline);

  let profile = getProfile(profileId || DEFAULT_CAR.id);
  let assembly = null;
  let car = null;
  let lastBest = 0;

  function build(p, keep) {
    if (assembly) {
      scene.remove(assembly.group);
      assembly.group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
      });
      Object.values(assembly.materials).forEach((m) => m.dispose());
    }
    profile = p;
    assembly = buildCar(p);
    scene.add(assembly.group);
    if (keep && car) {
      car = createCar(p, car.x, car.z, car.heading); // keep place, reset speed
    } else {
      car = createCar(p, spawn.x, spawn.z, spawn.h);
    }
    alignCar(car, heightAt);
    syncCarMesh(car, assembly);
  }
  build(profile, false);

  const api = {
    get car() { return car; },
    get profile() { return profile; },
    get assembly() { return assembly; },
    spawn,
    attract,
    /** Autopilot is currently in control (no human input for >4 s). */
    autopilot: false,

    /** Swap the car model in place. Position kept, speed reset to zero. */
    setProfile(id) {
      const p = getProfile(id);
      if (p.id === profile.id) return p;
      build(p, true);
      return p;
    },

    /** Whether the autopilot is allowed to take over (garage/menu toggle). */
    get autopilotEnabled() {
      return autoOn;
    },

    setAutopilot(on) {
      autoOn = !!on;
      if (!autoOn) api.autopilot = false;
    },

    /** Teleport the car to (x, z) keeping heading; used by the test hook. */
    placeAt(x, z, h = car.heading) {
      resetCar(car, x, z, h);
      alignCar(car, heightAt);
      syncCarMesh(car, assembly);
    },

    reset(onReset) {
      resetCar(car, spawn.x, spawn.z, spawn.h);
      alignCar(car, heightAt);
      syncCarMesh(car, assembly);
      if (onReset) onReset();
    },

    /**
     * One fixed step. `a` = action state, `camMode` = "drive"|"free".
     * Returns the control actually applied (for audio).
     */
    step(dt, a, human, camMode) {
      let drive = a;
      api.autopilot = false;
      if (camMode === "drive") {
        attract.noteInput(human, dt);
        if (autoOn && !human && attract.idle > 4) {
          drive = attract.compute(car);
          api.autopilot = true;
          if (drive.lost) { // wandered off the network: respawn on the centreline
            const p = attract.poseAt();
            resetCar(car, p.x, p.z, p.h);
            drive = IDLE;
          }
        }
        stepCar(car, drive, dt);
      } else {
        stepCar(car, IDLE, dt); // parked while free-flying
      }
      alignCar(car, heightAt);
      syncCarMesh(car, assembly);
      tally(dt, human && camMode === "drive");
      return drive;
    },
  };

  function tally(dt, humanDriving) {
    if (!economy) return;
    if (humanDriving) {
      economy.addDistance(Math.abs(car.speed) * dt);
      if (car.slip > DRIFT_SLIP && Math.abs(car.speed) > DRIFT_MIN_MS) economy.event("drift", dt);
    }
    if (car.kmh > lastBest + 1 && humanDriving) {
      lastBest = car.kmh;
      economy.event("speed", car.kmh);
    }
  }

  return api;
}
