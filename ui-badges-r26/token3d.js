import * as THREE from './assets/vendor/three.module.min.js';
import { readBadgeSource } from './badge-geometry.js?v=26';
import { createCoinModel } from './coin-model.js?v=26';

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
    dispose() {
      target.dispose();
      material.dispose();
      quad.geometry.dispose();
    },
    render(model, view) {
      renderer.setRenderTarget(target);
      renderer.render(model, view);
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    },
  };
}

// A tall, narrow source produces a legible travelling reflection on the
// metal relief while the broad studio emitters light the rest of the coin.
const reflectionStrip = { x: 772, y: 252, halfWidth: 11, halfHeight: 108, power: 4.2 };

function stripWeight(x, y) {
  const { x: centerX, y: centerY, halfWidth, halfHeight } = reflectionStrip;
  const across = 1 - THREE.MathUtils.smoothstep(Math.abs(x - centerX), halfWidth - 4, halfWidth);
  const along = 1 - THREE.MathUtils.smoothstep(Math.abs(y - centerY), halfHeight - 28, halfHeight);
  return across * along;
}

function studioReflectionMap(studio, supportsHDR, addStrip = false) {
  const { width, height } = studio;
  if (!supportsHDR) {
    const image = addStrip ? studio.cloneNode() : studio;
    if (addStrip) {
      const context = image.getContext('2d');
      context.drawImage(studio, 0, 0);
      const { x, y, halfWidth, halfHeight } = reflectionStrip;
      const panel = context.createLinearGradient(x - halfWidth, 0, x + halfWidth, 0);
      panel.addColorStop(0, '#fff8ef00');
      panel.addColorStop(.15, '#fff8ef');
      panel.addColorStop(.85, '#fff8ef');
      panel.addColorStop(1, '#fff8ef00');
      context.fillStyle = panel;
      context.fillRect(x - halfWidth, y - halfHeight, 2 * halfWidth, 2 * halfHeight);
    }
    const texture = new THREE.CanvasTexture(image);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  // Give the studio panels more radiance than the ambient surround before
  // filtering the environment. The renderer compresses highlights at output.
  const pixels = studio.getContext('2d').getImageData(0, 0, width, height).data;
  const linear = Array.from({ length: 256 }, (_, index) => {
    const channel = index / 255;
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  });
  const radiance = new Uint16Array(pixels.length);
  const toHalf = THREE.DataUtils.toHalfFloat;
  for (let index = 0; index < pixels.length; index += 4) {
    const r = linear[pixels[index]], g = linear[pixels[index + 1]], b = linear[pixels[index + 2]];
    const luminance = .2126 * r + .7152 * g + .0722 * b;
    const gain = 1 + 2.15 * THREE.MathUtils.smoothstep(luminance, .37, .9);
    const pixelIndex = index / 4;
    const strip = addStrip ? stripWeight(pixelIndex % width, Math.floor(pixelIndex / width)) * reflectionStrip.power : 0;
    radiance[index] = toHalf(r * gain + strip);
    radiance[index + 1] = toHalf(g * gain + strip * .96);
    radiance[index + 2] = toHalf(b * gain + strip * .90);
    radiance[index + 3] = 0x3c00;
  }
  const texture = new THREE.DataTexture(radiance, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.colorSpace = THREE.LinearSRGBColorSpace;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.flipY = true;
  texture.needsUpdate = true;
  return texture;
}

// Model dimensions are relative to the coin radius. The vector master covers
// the collection thumbnail and the fallback when WebGL 2 is unavailable.
export async function createToken3D({ canvas, token, rotor, detail, reducedMotion, revealTimeline, manualTilt, closeup, badge, referenceFinish, flightTurn = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  const antialias = flightTurn ? null : createAntialiasPass(renderer);
  const supportsHDR = renderer.extensions.has('EXT_color_buffer_float');
  renderer.shadowMap.type = antialias ? THREE.VSMShadowMap : THREE.PCFShadowMap;
  canvas.dataset.antialias = antialias ? '4-sample-resolve' : 'native';

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, .1, 20);
  camera.position.set(0, 0, 4.35);
  const model = await createCoinModel({ closeup, assembly: true, referenceFinish, flightTurn });
  const { coin, emblem, body, base, rim, faceParts, faceMaterial, sampleFinishMaterials } = model;
  coin.position.y = -.015;
  scene.add(coin);

  // Local studio illumination; no remote textures, HDR files or network calls.
  const studio = document.createElement('canvas');
  studio.width = 1024; studio.height = 512;
  const context = studio.getContext('2d');
  const glow = context.createLinearGradient(0, 0, 0, 512);
  glow.addColorStop(0, '#b6aba0');
  glow.addColorStop(.44, '#83756a');
  glow.addColorStop(1, '#50453f');
  context.fillStyle = glow; context.fillRect(0, 0, 1024, 512);
  const softboxes = [
    [151, 154, 124, 156, '#fff1dd'],
    [620, 189, 78, 155, '#f7e9d8'],
    [821, 111, 126, 106, '#fff4e5'],
    [928, 198, 39, 116, '#fff8ef'], // A narrow vertical source brings out the curved rim.
  ];
  for (const [x, y, w, h, color] of softboxes) {
    context.save();
    context.translate(x, y);
    context.scale(w, h);
    const panel = context.createRadialGradient(0, 0, .28, 0, 0, 1);
    panel.addColorStop(0, color);
    panel.addColorStop(.65, `${color}cc`);
    panel.addColorStop(1, `${color}00`);
    context.fillStyle = panel;
    context.fillRect(-1, -1, 2, 2);
    context.restore();
  }
  const studioTexture = studioReflectionMap(studio, supportsHDR);
  studioTexture.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromEquirectangular(studioTexture);
  scene.environment = environment.texture;
  studioTexture.dispose();
  let sampleEnvironment;
  if (sampleFinishMaterials.length) {
    const sampleTexture = studioReflectionMap(studio, supportsHDR, true);
    sampleTexture.mapping = THREE.EquirectangularReflectionMapping;
    sampleEnvironment = pmrem.fromEquirectangular(sampleTexture);
    sampleTexture.dispose();
    for (const material of sampleFinishMaterials) {
      material.envMap = sampleEnvironment.texture;
      material.envMapIntensity = 1;
    }
  }
  pmrem.dispose();

  const key = new THREE.DirectionalLight(0xffeddb, 1.42);
  key.position.set(-2.6, 3.7, 5.1);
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
  const fill = new THREE.DirectionalLight(0xffe0be, .82);
  fill.position.set(2.5, 1, 5);
  scene.add(fill, new THREE.HemisphereLight(0xfff3e6, 0x8b7e76, .94));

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
  token.dataset.modelDepth = '.24';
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
    if (document.hidden || detail.hidden || !detail.isConnected) {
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
      camera.position.z = 4.35 + (reveal?.pullback ?? 0);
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
    const shadowRate = idle || flightTurn ? 15 : 30;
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
    fill.intensity = .82 + accent * 1.15;
    const insertFill = parts ? 1 - parts.inset.scale : 0;
    faceMaterial.envMapIntensity = .83 + insertFill * .85;
    faceMaterial.emissiveIntensity = .10 + insertFill * .65;
    scene.environmentRotation.y = -.24 + idleAngle * .66 + (travel - .5) * accent * 2.2;
    for (const material of sampleFinishMaterials) material.envMapRotation.copy(scene.environmentRotation);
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
    disposed = true;
    cancelAnimationFrame(frame);
    observer.disconnect();
    window.removeEventListener('resize', onViewportResize);
    window.visualViewport?.removeEventListener('resize', onViewportResize);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    token.dataset.renderer = 'css';
    model.dispose();
    environment.dispose();
    sampleEnvironment?.dispose();
    antialias?.dispose();
    key.shadow.dispose();
    renderer.dispose();
  }
  function onContextLost(event) {
    event.preventDefault();
    dispose();
  }
  canvas.addEventListener('webglcontextlost', onContextLost, { once: true });
  refresh();
  return { refresh, setBadge, dispose };
}
