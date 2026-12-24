// Post-processing (M6): HDR composer → optional bloom → output pass (ACES + sRGB).
// The addon modules are loaded with dynamic import() after the first frame, so
// the boot path and the low tier never wait for them.
//
// ?fx= is a bitmask: 1 bloom (implies the composer) · 2 composer path (HDR + MSAA + output pass) · 4 wet road.
// Default: 7 on mid/high, 0 on low. Non-numeric or out-of-range values fall back.
import * as THREE from "three";

export const FX = { BLOOM: 1, POST: 2, WET: 4 };

export function parseFx(search, tier) {
  const raw = new URLSearchParams(search).get("fx");
  if (raw !== null && /^[0-7]$/.test(raw)) return Number(raw);
  return tier === "low" ? 0 : 7;
}

export async function createPost({ renderer, scene, camera, tier, bits }) {
  const [{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }] = await Promise.all([
    import("three/addons/postprocessing/EffectComposer.js"),
    import("three/addons/postprocessing/RenderPass.js"),
    import("three/addons/postprocessing/UnrealBloomPass.js"),
    import("three/addons/postprocessing/OutputPass.js"),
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
    info: { hdr, samples, bloom: !!bloom },
    dispose() {
      window.removeEventListener("resize", resize);
      composer.dispose();
      target.dispose();
    },
  };
}
