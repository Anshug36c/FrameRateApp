// Player-following, texel-snapped shadow camera (P.4 pass 3).
//
// Honest deviation from the spec: this is ONE tight cascade, not two.
// three.js applies each light's shadow to that light's own contribution only,
// so a second "shadow-only" directional light cannot darken the scene —
// a real 2-cascade CSM needs per-material onBeforeCompile injection (M6).
// The single 160 m extent covers everything inside the fog band anyway.
// See PROGRESS.md / UNVERIFIED.md.
import * as THREE from "three";

const UP = new THREE.Vector3(0, 1, 0);

export function createShadows(sunLight, sunDir, tier) {
  const mapSize = tier === "high" ? 2048 : tier === "mid" ? 1536 : 1024;
  const extent = tier === "high" ? 170 : tier === "mid" ? 140 : 110;
  const dist = 420;

  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(mapSize, mapSize);
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = dist * 2;
  sunLight.shadow.camera.left = -extent;
  sunLight.shadow.camera.right = extent;
  sunLight.shadow.camera.top = extent;
  sunLight.shadow.camera.bottom = -extent;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.035;
  sunLight.shadow.radius = 1.6; // PCF blur radius (texels)

  // Precompute the light's basis for texel snapping (sun direction is fixed).
  const zAxis = sunDir.clone().normalize(); // light-space +Z points at the sun
  let xAxis = new THREE.Vector3().crossVectors(UP, zAxis);
  if (xAxis.lengthSq() < 1e-6) xAxis.set(1, 0, 0);
  xAxis.normalize();
  const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
  const texel = (2 * extent) / mapSize;

  const snapped = new THREE.Vector3();
  const center = new THREE.Vector3();

  function follow(target) {
    center.copy(target);
    // project center into light space, quantise to whole texels, project back
    const lx = center.dot(xAxis);
    const ly = center.dot(yAxis);
    const lz = center.dot(zAxis);
    const sx = Math.round(lx / texel) * texel;
    const sy = Math.round(ly / texel) * texel;
    snapped
      .set(0, 0, 0)
      .addScaledVector(xAxis, sx)
      .addScaledVector(yAxis, sy)
      .addScaledVector(zAxis, lz);

    sunLight.position.copy(snapped).addScaledVector(zAxis, dist);
    sunLight.target.position.copy(snapped);
    sunLight.target.updateMatrixWorld();
  }

  return { follow, extent, mapSize };
}
