// Post-processing (M6): HDR composer → optional bloom → output pass (ACES + sRGB)
// → optional colour grade. Addons are loaded with dynamic import() after the
// first frame, so the boot path and the low tier never wait for them.
// Flags live in fx.js (re-exported here).
import * as THREE from "three";
import { GRADE_SHADER, gradeCompiles } from "./grade.js";
import { FX } from "./fx.js";

export { FX, NEEDS_COMPOSER, parseFx } from "./fx.js";

export async function createPost({ renderer, scene, camera, tier, bits }) {
  const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }, { ShaderPass }] = await Promise.all([
    import("three/addons/postprocessing/EffectComposer.js"),
    import("three/addons/postprocessing/RenderPass.js"),
    import("three/addons/postprocessing/UnrealBloomPass.js"),
    import("three/addons/postprocessing/OutputPass.js"),
    import("three/addons/postprocessing/ShaderPass.js"),
  ]);

  // HDR needs EXT_color_buffer_float; without it fall back to 8-bit (tone map is then clipped).
  const gl = renderer.getContext();
  const hdr = !!gl.getExtension("EXT_color_buffer_float");
  const samples = tier === "low" ? 0 : 4; // MSAA on the composer target (WebGL 2)
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, samples,
  });

  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = bits & FX.BLOOM ? new UnrealBloomPass(new THREE.Vector2(1, 1), 0.32, 0.45, 0.88) : null;
  if (bloom) composer.addPass(bloom); // threshold 0.88: only the sun glints and lamps bloom
  composer.addPass(new OutputPass()); // tone map + sRGB, so the composer path matches direct output
  const grade = (bits & FX.GRADE) && gradeCompiles(gl) ? new ShaderPass(GRADE_SHADER) : null;
  if (grade) composer.addPass(grade); // display-space grade, runs last

  // Per-frame draw counts must cover every pass, so reset once here, not per render() call.
  renderer.info.autoReset = false;

  function resize() {
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(window.innerWidth, window.innerHeight);
  }
  resize();
  window.addEventListener("resize", resize);

  return {
    render() {
      renderer.info.reset();
      composer.render();
    },
    resize,
    info: { hdr, samples, bloom: !!bloom, grade: !!grade },
    grade, // ShaderPass: tune at runtime via grade.uniforms.uWarm.value etc.
    dispose() {
      window.removeEventListener("resize", resize);
      composer.dispose();
      target.dispose();
    },
  };
}
