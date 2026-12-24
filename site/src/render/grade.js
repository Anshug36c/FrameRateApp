import { shaderCompiles } from "./glcheck.js";
// Colour grade (M7, fx bit 8): a display-space pass after the output stage.
// Warm highlights and cool shadows (golden-hour split tone), a soft S-curve for
// contrast, and a gentle vignette. Uniforms are tunable from the console:
//   __game.post.grade.uniforms.uWarm.value = 0.2
export const GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uWarm: { value: 0.1 },      // highlight warmth, 0..1
    uCool: { value: 0.07 },     // shadow coolness, 0..1
    uContrast: { value: 0.1 },  // S-curve blend, 0..1
    uVignette: { value: 0.3 },  // edge darkening, 0..1
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uWarm;
    uniform float uCool;
    uniform float uContrast;
    uniform float uVignette;
    varying vec2 vUv;
    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 c = clamp(tex.rgb, 0.0, 1.0);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      vec3 warm = vec3(1.0, 0.93, 0.8);
      vec3 cool = vec3(0.84, 0.93, 1.0);
      c = mix(c, c * warm, uWarm * smoothstep(0.4, 0.95, l));
      c = mix(c, c * cool, uCool * (1.0 - smoothstep(0.08, 0.5, l)));
      c = mix(c, c * c * (3.0 - 2.0 * c), uContrast);
      vec2 d = vUv - 0.5;
      float v = 1.0 - uVignette * dot(d, d) * 2.2;
      c *= clamp(v, 0.0, 1.0);
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), tex.a);
    }`,
};

// Runtime guard for this shader (see glcheck.js).
export function gradeCompiles(gl) {
  return shaderCompiles(gl, GRADE_SHADER.vertexShader, GRADE_SHADER.fragmentShader);
}
