import * as THREE from '../ui-motion-r7/assets/vendor/three.module.min.js';
import { readBadgeSource } from './badge-geometry.js?v=25';
import { createCoinModel } from './coin-model.js?v=25';

// Resolve four subpixels in linear, premultiplied color before presenting the
// canvas. Transparent samples at the silhouette contribute coverage, not black.
function createAntialiasPass(renderer) {
  if (!renderer.extensions.has('EXT_color_buffer_float')) return null;

  const target = new THREE.WebGLRenderTarget(2, 2, {
    type: THREE.HalfFloatType,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
  });
  const pixel = new THREE.Vector2();
  const size = new THREE.Vector2();
  const material = new THREE.ShaderMaterial({
    uniforms: { source: { value: target.texture }, pixel: { value: pixel } },
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    premultipliedAlpha: true,
    vertexShader: `
      varying vec2 screenUv;
      void main() {
        screenUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D source;
      uniform vec2 pixel;
      varying vec2 screenUv;
      void main() {
        vec4 color = (
          texture2D(source, screenUv + pixel * vec2(-1.0, -1.0)) +
          texture2D(source, screenUv + pixel * vec2( 1.0, -1.0)) +
          texture2D(source, screenUv + pixel * vec2(-1.0,  1.0)) +
          texture2D(source, screenUv + pixel * vec2( 1.0,  1.0))
        ) * 0.25;
        gl_FragColor = vec4(color.rgb / max(color.a, 0.0001), color.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <premultiplied_alpha_fragment>
      }
    `,
  });
  const scene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  scene.add(quad);
  const camera = new THREE.Camera();

  return {
    resize() {
      renderer.getDrawingBufferSize(size);
      target.setSize(2 * size.x, 2 * size.y);
      pixel.set(.5 / target.width, .5 / target.height);
    },
    render(model, view) {
      renderer.setRenderTarget(target);
      renderer.render(model, view);
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    },
  };
}

const studioWidth = 512;
const studioHeight = 256;
let radiance;

function panel(direction, width, height, energy, tint) {
  const normal = new THREE.Vector3(...direction).normalize();
  const along = new THREE.Vector3(0, 0, 1).cross(normal).normalize();
  const across = normal.clone().cross(along);
  return { normal, along, across, width, height, rgb: tint.map(value => value * energy) };
}

function studioPanorama(supportsHDR) {
  if (!radiance) {
    // Long studio strips reflect in short, asymmetric arcs as the bevel turns.
    const lights = [
      panel([-.58, .77, .28], .47, .20, 9.0, [1, .96, .91]),
      panel([.69, -.63, .31], .34, .16, 5.9, [.89, .94, 1]),
      panel([.94, .30, -.20], .22, .16, 2.2, [.97, .96, .93]),
      panel([-.35, .27, .90], .55, .35, .72, [1, .93, .83]),
    ];
    radiance = new Uint16Array(studioWidth * studioHeight * 4);
    const ray = new THREE.Vector3();
    const toHalf = THREE.DataUtils.toHalfFloat;
    for (let y = 0; y < studioHeight; y++) {
      const latitude = ((y + .5) / studioHeight - .5) * Math.PI;
      const horizontal = Math.cos(latitude);
      for (let x = 0; x < studioWidth; x++) {
        const longitude = ((x + .5) / studioWidth - .5) * Math.PI * 2;
        ray.set(horizontal * Math.cos(longitude), Math.sin(latitude), horizontal * Math.sin(longitude));
        const ambient = .020 + Math.max(0, ray.y) * .016;
        let r = ambient, g = ambient, b = ambient;
        for (const light of lights) {
          const forward = ray.dot(light.normal);
          if (forward <= .3) continue;
          const u = ray.dot(light.along) / (forward * light.width);
          const v = ray.dot(light.across) / (forward * light.height);
          const falloff = 1 - THREE.MathUtils.smoothstep(u * u + v * v, .16, 1);
          r += light.rgb[0] * falloff;
          g += light.rgb[1] * falloff;
          b += light.rgb[2] * falloff;
        }
        const offset = (y * studioWidth + x) * 4;
        radiance.set([toHalf(r), toHalf(g), toHalf(b), 0x3c00], offset);
      }
    }
  }
  let texture;
  if (supportsHDR) {
    texture = new THREE.DataTexture(radiance, studioWidth, studioHeight, THREE.RGBAFormat, THREE.HalfFloatType);
  } else {
    const pixels = Uint8Array.from(radiance, sample => Math.round(255 * Math.min(1, THREE.DataUtils.fromHalfFloat(sample))));
    texture = new THREE.DataTexture(pixels, studioWidth, studioHeight, THREE.RGBAFormat, THREE.UnsignedByteType);
  }
  texture.colorSpace = THREE.LinearSRGBColorSpace;
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export async function createToken3D({ canvas, token, rotor, detail, reducedMotion, revealTimeline, manualTilt, closeup, badge, flightTurn = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.10;
  renderer.shadowMap.enabled = true;
  // The flying token needs a leaner drawing pass to keep up with page motion.
  const antialias = flightTurn ? null : createAntialiasPass(renderer);
  const hdrReflections = renderer.extensions.has('EXT_color_buffer_float');
  renderer.shadowMap.type = antialias ? THREE.VSMShadowMap : THREE.PCFShadowMap;
  canvas.dataset.antialias = antialias ? '4-sample-resolve' : 'native';

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, .1, 20);
  const distance = badge.group === 'guest' ? 5.1 : 4.35;
  camera.position.z = distance;
  const model = await createCoinModel({ group: badge.group, closeup, assembly: true, compact: true });
  const { coin, emblem, body, base, rim, faceParts, faceMaterial } = model;
  coin.position.y = -.015;
  scene.add(coin);

  const studioTexture = studioPanorama(hdrReflections);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromEquirectangular(studioTexture);
  scene.environment = environment.texture;
  studioTexture.dispose();
  pmrem.dispose();

  const key = new THREE.DirectionalLight(0xfff3e5, 2.2);
  key.position.set(-3.3, 4, 4.3);
  key.castShadow = true;
  const shadowSize = flightTurn ? 512 : !antialias && closeup ? 2048 : 1024;
  key.shadow.mapSize.set(shadowSize, shadowSize);
  key.shadow.camera.left = key.shadow.camera.bottom = -1.4;
  key.shadow.camera.right = key.shadow.camera.top = 1.4;
  key.shadow.camera.near = .5; key.shadow.camera.far = 12;
  key.shadow.bias = -.00016;
  key.shadow.normalBias = .008;
  key.shadow.radius = 4.5 * shadowSize / 1024;
  key.shadow.blurSamples = 16;
  key.shadow.intensity = .7;
  key.shadow.autoUpdate = false;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xe0e7f1, .42);
  fill.position.set(2.5, 1, 5);
  scene.add(fill, new THREE.HemisphereLight(0xf7eee6, 0x817873, .68));

  let frame = 0, lastDraw = -Infinity, elapsed = 0, lastTick = null, disposed = false;
  let previousTilt, previousTimeline, shadowDraw = -Infinity;
  let currentBadge;
  let selection = 0;
  async function setBadge(nextBadge) {
    const update = ++selection;
    if (disposed) return false;
    if (currentBadge === nextBadge.id) return true;
    const isVerified = nextBadge.id === 'reward_org_verified';
    const source = isVerified ? null : await readBadgeSource(nextBadge);
    if (disposed || update !== selection) return false;

    currentBadge = null;
    model.setBadge(nextBadge, source);
    currentBadge = nextBadge.id;
    previousTilt = undefined;
    refresh();
    return true;
  }
  let lastSize = 0, lastScale = 0;
  const qualityLevels = ['studio', 'native', 'reduced'];
  const fullQuality = antialias ? 0 : 1;
  let motionQuality = fullQuality;
  let missedFrames = 0;
  let lastMotionDraw = null;
  const bufferLimit = Math.min(1080, Math.floor(renderer.capabilities.maxTextureSize / (antialias ? 2 : 1)));
  function resize() {
    const size = Math.max(1, Math.round(token.clientWidth));
    const scale = Math.min(window.devicePixelRatio, flightTurn ? 1.75 : 3, bufferLimit / size);
    if (size === lastSize && scale === lastScale) return;
    lastSize = size;
    lastScale = scale;
    motionQuality = fullQuality;
    missedFrames = 0;
    lastMotionDraw = null;
    renderer.setPixelRatio(scale);
    renderer.setSize(size, size, false);
    antialias?.resize();
  }
  const observer = new ResizeObserver(() => { resize(); refresh(); });
  resize();
  await setBadge(badge);
  await renderer.compileAsync(scene, camera);
  token.dataset.modelDepth = '.28';
  token.dataset.reliefDepth = '.198';

  function placePart(object, pose, visible = true) {
    object.visible = pose?.visible ?? visible;
    object.position.set(pose?.x ?? 0, pose?.y ?? 0, pose?.z ?? 0);
    object.rotation.set(pose?.pitch ?? 0, pose?.yaw ?? 0, pose?.roll ?? 0);
    object.scale.setScalar(pose?.scale ?? 1);
  }

  function draw(now) {
    frame = 0;
    if (disposed) return;
    if (document.hidden || detail.hidden) {
      lastTick = null; canvas.dataset.motion = 'paused'; return;
    }
    const reduce = reducedMotion.matches;
    const idle = !reduce && token.dataset.idle === 'true';
    const timeline = reduce ? null : revealTimeline();
    const animate = idle || Boolean(timeline);
    const framesPerSecond = timeline ? 60 : 30;
    if (animate && now - lastDraw < 1000 / framesPerSecond - 1) { frame = requestAnimationFrame(draw); return; }
    if (lastTick !== null && idle) elapsed += Math.min(now - lastTick, 100);
    lastTick = now; lastDraw = now;
    const reveal = timeline?.frame();
    if (timeline !== previousTimeline) {
      lastMotionDraw = null;
      missedFrames = 0;
    }
    if (reveal && reveal.progress < .70) {
      // Switch only during visible motion, after consecutive missed deadlines.
      // Keep the working level for replays of the same viewport.
      const interval = lastMotionDraw === null ? 0 : now - lastMotionDraw;
      if (interval <= 26) missedFrames = 0;
      else missedFrames += interval > 55 ? 2 : 1;
      if (missedFrames >= 4 && motionQuality < 2) {
        motionQuality++;
        missedFrames = 0;
      }
      lastMotionDraw = now;
    }
    const quality = timeline ? motionQuality : fullQuality;
    const pixelRatio = quality === 2 ? Math.min(lastScale, Math.max(1, lastScale * .72)) : lastScale;
    if (renderer.getPixelRatio() !== pixelRatio) renderer.setPixelRatio(pixelRatio);
    if (token.dataset.revealDetail !== qualityLevels[quality]) token.dataset.revealDetail = qualityLevels[quality];

    const toRadians = THREE.MathUtils.degToRad;
    let tilt = toRadians(manualTilt());
    if (timeline || idle) {
      const matrix = new DOMMatrix(getComputedStyle(rotor).transform);
      tilt = Math.atan2(-matrix.m13, matrix.m11);
    }
    const parts = reveal?.assembly;
    const geometryMoved = timeline || previousTimeline || tilt !== previousTilt;
    if (geometryMoved) {
      coin.rotation.set(toRadians(reveal?.pitch ?? 5), tilt, toRadians(reveal?.roll ?? 0), 'YXZ');
      coin.scale.z = reveal?.thickness ?? 1;
      camera.position.z = distance + (reveal?.pullback ?? 0);
      body.visible = !parts;
      placePart(base, parts?.base, false);
      placePart(rim, parts?.rim, false);
      placePart(faceParts, parts?.inset);
      placePart(emblem, parts?.emblem);
      if (reveal && !parts) {
        emblem.visible = reveal.engraving > .02;
        emblem.position.z = -.16 * (1 - reveal.engraving);
        emblem.scale.z = .25 + .75 * reveal.engraving;
      }
    }

    // Skip shadow maps for separated pieces. Under heavy load, bring the
    // shadows back only at the end, when the model is nearly still.
    let shadowWeight = reveal?.shadow ?? 1;
    if (reveal && quality === 2) {
      const ending = THREE.MathUtils.smoothstep(reveal.progress, .95, 1);
      shadowWeight *= ending;
    }
    key.shadow.intensity = .7 * shadowWeight;
    const shadowRate = idle ? 15 : 30;
    if (geometryMoved && shadowWeight > 0 && (!animate || now - shadowDraw >= 1000 / shadowRate - 1)) {
      key.shadow.needsUpdate = true;
      shadowDraw = now;
    }
    previousTilt = tilt;
    previousTimeline = timeline;
    const phase = reduce ? .35 : elapsed / 10000 * Math.PI * 2;
    const accent = reveal?.light ?? 0;
    const travel = reveal?.sweep ?? 0;
    const idleAngle = Math.sin(phase);
    fill.position.set(THREE.MathUtils.lerp(idleAngle * 3.5, 4.8 - travel * 9.6, accent), 2 + Math.cos(phase) * .7, 5);
    fill.intensity = .42 + accent * 1.15;
    const insertFill = parts ? 1 - parts.inset.scale : 0;
    faceMaterial.envMapIntensity = 1 + insertFill * .68;
    faceMaterial.emissiveIntensity = insertFill * .65;
    scene.environmentRotation.y = idleAngle * .52 + (travel - .5) * accent * 2.2;
    if (quality === 0) antialias.render(scene, camera);
    else renderer.render(scene, camera);
    canvas.dataset.badge = currentBadge;
    canvas.dataset.parts = String(emblem.children.length);
    canvas.dataset.motion = idle ? 'shimmer' : 'still';
    canvas.dataset.lightPhase = phase.toFixed(3);
    canvas.dataset.tilt = THREE.MathUtils.radToDeg(tilt).toFixed(2);
    canvas.dataset.assembly = parts ? 'separate' : 'joined';
    if (animate) frame = requestAnimationFrame(draw);
    else lastTick = null;
  }
  function refresh() {
    if (!disposed && !frame) frame = requestAnimationFrame(draw);
  }
  observer.observe(token);
  const onViewportResize = () => { resize(); refresh(); };
  window.addEventListener('resize', onViewportResize);
  window.visualViewport?.addEventListener('resize', onViewportResize);
  function dispose() {
    if (disposed) return;
    disposed = true; cancelAnimationFrame(frame); observer.disconnect();
    window.removeEventListener('resize', onViewportResize);
    window.visualViewport?.removeEventListener('resize', onViewportResize);
    token.dataset.renderer = 'css';
    model.dispose();
    environment.dispose();
    antialias?.dispose?.();
    key.shadow.dispose();
    renderer.dispose();
  }
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    dispose();
  }, { once: true });
  refresh();
  return { refresh, setBadge, dispose };
}
