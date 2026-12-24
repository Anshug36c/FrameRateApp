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

// Runtime guard: compile the grade shader on the live context before using it.
// A GLSL error would otherwise leave the post pass black. The prefixes mirror what
// three.js adds for GLSL 3 ShaderMaterials, so this checks the same source.
const VS_PREFIX = `#version 300 es
precision highp float;
#define attribute in
#define varying out
#define texture2D texture
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
in vec3 position;
in vec2 uv;
`;
const FS_PREFIX = `#version 300 es
precision highp float;
#define varying in
#define texture2D texture
out highp vec4 pc_fragColor;
#define gl_FragColor pc_fragColor
`;

export function gradeCompiles(gl) {
  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    const good = !!gl.getShaderParameter(sh, gl.COMPILE_STATUS);
    if (!good) console.warn("colour grade disabled:", gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return good;
  };
  return compile(gl.VERTEX_SHADER, VS_PREFIX + GRADE_SHADER.vertexShader)
    && compile(gl.FRAGMENT_SHADER, FS_PREFIX + GRADE_SHADER.fragmentShader);
}
