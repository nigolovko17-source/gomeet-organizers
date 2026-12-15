import * as THREE from './assets/vendor/three.module.min.js';
import { loadMetalFinishes, installStudio } from './achievement-finish.js?v=8';
import { createSwitchCoin } from './coin-model.js?v=8';

async function finishWarmup(context) {
  const sync = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!sync) return;
  context.flush();
  try {
    let status = context.clientWaitSync(sync, 0, 0);
    while (status === context.TIMEOUT_EXPIRED) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      status = context.clientWaitSync(sync, 0, 0);
    }
    if (status === context.WAIT_FAILED) throw new Error('WebGL warmup failed');
  } finally {
    context.deleteSync(sync);
  }
}

export async function createCoinRenderer(canvas, { captureSize } = {}) {
  const contextOptions = { alpha: true, antialias: true, powerPreference: 'low-power' };
  const context = canvas.getContext('webgl2', contextOptions);
  if (!context) throw new Error('WebGL 2 unavailable');
  const debug = context.getExtension('WEBGL_debug_renderer_info');
  const backend = debug ? context.getParameter(debug.UNMASKED_RENDERER_WEBGL) : '';
  const software = /swiftshader|llvmpipe|software/i.test(backend);
  const textures = await loadMetalFinishes();
  const renderer = new THREE.WebGLRenderer({ canvas, context, ...contextOptions });
  // Keep the full turned profile. Software WebGL can resolve the silhouette
  // at the preview's native size with fewer circumferential segments.
  renderer.setPixelRatio(captureSize || software ? 1 : 2);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = !software;
  renderer.shadowMap.type = renderer.extensions.has('EXT_color_buffer_float')
    ? THREE.VSMShadowMap : THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.environmentRotation.y = -.24;
  const camera = new THREE.PerspectiveCamera(30, 1, .1, 20);
  camera.position.z = 4.35;
  const { key, environment, reliefEnvironment } = installStudio(renderer, scene);
  const model = createSwitchCoin(textures, captureSize ? 448 : software ? 128 : 320);
  scene.add(model.coin);
  for (const face of model.reliefMaterials) face.envMap = reliefEnvironment.texture;

  const radians = THREE.MathUtils.degToRad;
  const shadowIntensity = key.shadow.intensity;
  let material = 'mixed';
  let frame = 0;
  let lost = false;

  function draw({ yaw, pitch, scale }, settle) {
    if (lost) return;
    model.coin.rotation.set(-radians(pitch), radians(yaw), 0, 'XYZ');
    model.coin.scale.setScalar(scale);
    // The environment still produces moving highlights. Keep the extra
    // contact-shadow pass for the settled pose.
    key.shadow.intensity = settle ? shadowIntensity : 0;
    key.shadow.needsUpdate = settle;
    renderer.render(scene, camera);
  }

  function stop() {
    cancelAnimationFrame(frame);
  }

  function start(nextMaterial, toOrganizer, poseAt) {
    if (lost) return false;
    stop();
    if (nextMaterial !== material) {
      material = nextMaterial;
      model.setMaterial(material);
    }
    // Aim at the incoming face just after it clears the edge. Reverse the
    // studio angle for the return turn so the highlight travels with that face.
    const reflectionAngle = radians(toOrganizer ? -110 : 113);
    for (const face of model.reliefMaterials) face.envMapRotation.y = reflectionAngle;

    function advance(now) {
      draw(poseAt(now), false);
      if (!lost) frame = requestAnimationFrame(advance);
    }
    frame = requestAnimationFrame(advance);
    return true;
  }

  canvas.addEventListener('webglcontextlost', () => {
    lost = true;
    stop();
    canvas.dataset.ready = 'false';
    const wrapper = canvas.closest('.coin');
    if (wrapper) wrapper.dataset.visual = 'css';
  });

  // Compile with the initial orientation before the first tap.
  renderer.setSize(captureSize ?? 184, captureSize ?? 184, false);
  draw({ yaw: 0, pitch: 0, scale: 1 }, true);
  if (software) await finishWarmup(context);
  canvas.dataset.ready = 'true';
  return {
    start,
    freeze(pose) {
      stop();
      frame = requestAnimationFrame(() => draw(pose, true));
    },
    stop,
    dispose() {
      stop();
      model.dispose();
      key.shadow.dispose();
      environment.dispose();
      reliefEnvironment.dispose();
      for (const { grain, normal } of Object.values(textures)) {
        grain.dispose();
        normal.dispose();
      }
      renderer.dispose();
    },
  };
}
