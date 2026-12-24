// Camera rig: cinematic spline follow (default) + free-fly, with mouse orbit.
// Owns camState; persists the mode to localStorage so a reload keeps it.
import * as THREE from "three";
import { heightAt } from "../world/terrain.js";

const UP = new THREE.Vector3(0, 1, 0);

export function createCameraRig({ roads, startMode = "cinematic" }) {
  const camState = {
    mode: startMode,
    t: 0.08, // spline position
    pos: new THREE.Vector3(0, 40, 200),
    look: new THREE.Vector3(),
    baseLook: new THREE.Vector3(), // cinematic target before mouse orbit
    orbitYaw: 0,
    orbitPitch: 0,
    yaw: 0.6, // free-fly orientation
    pitch: 0.18,
    dist: 14, // chase distance
    speed: 16, // m/s along the spline
    kmh: 0,
    freeVel: new THREE.Vector3(),
  };

  const _ahead = new THREE.Vector3();
  const _side = new THREE.Vector3();
  const _off = new THREE.Vector3();
  const _fwd = new THREE.Vector3();
  const _rgt = new THREE.Vector3();

  function cinematic(dt) {
    const curve = roads.curve;
    const len = roads.length;
    camState.t = (camState.t + (camState.speed * dt) / len) % 1;
    const p = curve.getPointAt(camState.t);
    const a = curve.getPointAt((camState.t + 0.012) % 1);
    _ahead.subVectors(a, p).normalize();
    _side.crossVectors(_ahead, UP).normalize();
    // chase view: behind and above, looking slightly ahead of the car slot
    camState.pos.copy(p)
      .addScaledVector(_ahead, -camState.dist)
      .addScaledVector(UP, 4.6 + Math.sin(performance.now() * 0.0011) * 0.15);
    camState.pos.y = Math.max(camState.pos.y, heightAt(camState.pos.x, camState.pos.z) + 2.2);
    camState.baseLook.copy(p).addScaledVector(_ahead, 9).addScaledVector(UP, 1.4);
    camState.kmh = camState.speed * 3.6;
  }

  /** Apply accumulated mouse orbit offsets to the cinematic base target. */
  function applyOrbit() {
    _off.subVectors(camState.baseLook, camState.pos);
    const len = _off.length();
    if (len < 1e-4) {
      camState.look.copy(camState.baseLook);
      return;
    }
    const yaw = Math.atan2(_off.z, _off.x) + camState.orbitYaw;
    let pitch = Math.asin(Math.max(-1, Math.min(1, _off.y / len))) + camState.orbitPitch;
    pitch = Math.max(-1.4, Math.min(1.4, pitch));
    _off.set(Math.cos(pitch) * Math.cos(yaw), Math.sin(pitch), Math.cos(pitch) * Math.sin(yaw))
      .multiplyScalar(len);
    camState.look.copy(camState.pos).add(_off);
  }

  function freeFly(dt, look, actions) {
    camState.yaw -= look.dx * 0.0032;
    camState.pitch = Math.max(-1.35, Math.min(1.35, camState.pitch - look.dy * 0.0032));
    _fwd.set(
      Math.cos(camState.pitch) * Math.cos(camState.yaw),
      Math.sin(camState.pitch),
      Math.cos(camState.pitch) * Math.sin(camState.yaw)
    );
    _rgt.crossVectors(_fwd, UP).normalize();
    const boost = actions.nitro ? 3 : 1;
    camState.freeVel
      .copy(_fwd).multiplyScalar((actions.throttle - actions.brake) * 90 * boost)
      .addScaledVector(_rgt, actions.steer * 70 * boost);
    camState.pos.addScaledVector(camState.freeVel, dt);
    camState.freeVel.multiplyScalar(1 - Math.min(1, dt * 2.4));
    camState.pos.x = Math.max(-2950, Math.min(2950, camState.pos.x));
    camState.pos.z = Math.max(-2950, Math.min(2950, camState.pos.z));
    const ground = heightAt(camState.pos.x, camState.pos.z);
    camState.pos.y = Math.max(ground + 1.6, Math.min(600, camState.pos.y));
    camState.look.copy(camState.pos).add(_fwd);
    camState.kmh = camState.freeVel.length() * 3.6;
  }

  function update(dt, look, actions) {
    if (camState.mode === "cinematic") {
      cinematic(dt);
      camState.orbitYaw -= look.dx * 0.0022;
      camState.orbitPitch = Math.max(-0.6, Math.min(0.8, camState.orbitPitch + look.dy * 0.0022));
      applyOrbit();
    } else {
      freeFly(dt, look, actions);
    }
  }

  function toggleMode() {
    camState.mode = camState.mode === "free" ? "cinematic" : "free";
    localStorage.setItem("valemoor.cam", camState.mode);
    if (camState.mode === "free") {
      camState.freeVel.set(0, 0, 0);
      camState.yaw = Math.atan2(
        camState.look.z - camState.pos.z,
        camState.look.x - camState.pos.x
      );
    } else {
      camState.orbitYaw = 0;
      camState.orbitPitch = 0;
    }
    return camState.mode;
  }

  return { camState, update, toggleMode };
}
