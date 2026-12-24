// Runtime shader guard (M7, generalised in M8). Compiles a GLSL-3 ShaderMaterial
// pair on the live context before the game uses it, so a GLSL error degrades to a
// fallback instead of a black frame. Strips `#include` lines, which three.js resolves
// itself and which a raw compile cannot see.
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

const stripIncludes = (src) => src.split("\n").filter((l) => !/^\s*#include/.test(l)).join("\n");

export function shaderCompiles(gl, vertexBody, fragmentBody) {
  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    const good = !!gl.getShaderParameter(sh, gl.COMPILE_STATUS);
    if (!good) console.warn("shader disabled:", gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return good;
  };
  return compile(gl.VERTEX_SHADER, VS_PREFIX + stripIncludes(vertexBody))
    && compile(gl.FRAGMENT_SHADER, FS_PREFIX + stripIncludes(fragmentBody));
}
