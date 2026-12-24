// Procedural sky → PMREM image-based lighting (P.4 passes 1 + 2).
// Two materials share one uniform set:
//   matDisplay — includes tonemapping/colorspace chunks for the visible dome
//   matEnv     — raw linear radiance, used only when baking the environment
// The env variant stays correct whether or not PMREM disables tone mapping
// during capture (belt and braces — see UNVERIFIED.md).
import * as THREE from "three";

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_Position.z = gl_Position.w; // pin to far plane
}`;

const FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uSunCol;
uniform float uSunIntensity;
varying vec3 vDir;
void main() {
  vec3 dir = normalize(vDir);
  float elev = dir.y;
  // base gradient, biased so the horizon band stays wide
  float t = smoothstep(-0.02, 0.55, elev);
  vec3 col = mix(uHorizon, uTop, t);
  // horizon haze band (slightly warm, brighter than the gradient)
  float haze = exp(-abs(elev) * 14.0);
  col += uSunCol * haze * 0.16;
  // sun disc + glow
  float d = max(dot(dir, uSunDir), 0.0);
  float glow = pow(d, 220.0) * 0.9 + pow(d, 24.0) * 0.18;
  float disc = smoothstep(0.99935, 0.99975, d);
  col += uSunCol * (glow + disc * uSunIntensity);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSky(renderer, scene) {
  const uniforms = {
    uSunDir: { value: new THREE.Vector3(0.4, 0.35, -0.85).normalize() },
    uTop: { value: new THREE.Color("#2f5f9e") },
    uHorizon: { value: new THREE.Color("#d8c9a8") },
    uSunCol: { value: new THREE.Color("#ffd9a0") },
    uSunIntensity: { value: 14.0 },
  };

  const geo = new THREE.SphereGeometry(2600, 40, 20);

  const matDisplay = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG,
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: true,
  });
  const matEnv = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG,
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
  });

  const dome = new THREE.Mesh(geo, matDisplay);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  scene.add(dome);

  const envScene = new THREE.Scene();
  const envDome = new THREE.Mesh(geo, matEnv);
  envDome.frustumCulled = false;
  envScene.add(envDome);

  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null;
  let dirty = true;

  function bake() {
    const prev = envRT;
    envRT = pmrem.fromScene(envScene, 0.0, 1, 5000);
    scene.environment = envRT.texture;
    if (prev) prev.dispose();
    dirty = false;
    return envRT;
  }

  // Golden-hour default to match the art direction reference (P.4).
  let elevation = 0.24; // radians above horizon
  let azimuth = 3.7; // radians

  function setSun(el, az) {
    elevation = el;
    azimuth = az;
    const ce = Math.cos(elevation);
    uniforms.uSunDir.value.set(
      ce * Math.cos(azimuth),
      Math.sin(elevation),
      ce * Math.sin(azimuth)
    ).normalize();
    // warm the light as it approaches the horizon
    const low = 1 - Math.min(1, elevation / 0.6);
    uniforms.uSunCol.value.setRGB(
      1.0,
      0.86 - low * 0.22,
      0.66 - low * 0.34
    );
    dirty = true;
  }

  function update() {
    if (dirty) bake();
  }

  setSun(elevation, azimuth);
  bake();

  return {
    update,
    setSun,
    get sunDir() {
      return uniforms.uSunDir.value;
    },
    get sunColor() {
      return uniforms.uSunCol.value;
    },
    get envTexture() {
      return envRT ? envRT.texture : null;
    },
    dispose() {
      geo.dispose();
      matDisplay.dispose();
      matEnv.dispose();
      envRT?.dispose();
      pmrem.dispose();
    },
  };
}
