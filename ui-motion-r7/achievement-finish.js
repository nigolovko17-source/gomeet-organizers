// The r17 turned profile uses the same studio and polish as the published r26 badges.
import * as THREE from './assets/vendor/three.module.min.js';
import { mergeVertices } from './assets/vendor/BufferGeometryUtils.js';
import { useBrushedMetal } from '../ui-badges-r26/badge-material-shaders.js?v=23';


async function loadGrainImage(file) {
  const image = new Image();
  image.src = new URL(`./assets/textures/${file}`, import.meta.url).href;
  await image.decode();
  return image;
}

function metalTexture(canvas, repeat, name) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.name = name;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  return texture;
}

function bakedNormalTexture(heights, size, repeat) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  const pixels = context.createImageData(size, size);
  const height = (x, y) => heights[((y + size) % size * size + (x + size) % size) * 4];
  // Encode the slope before the material applies its low normal strength.
  const strength = .0011 * size * repeat / 510;
  // The relief uses a small normalScale, so coarse slope steps stay subtle in light
  // and compress better than full-range pixel noise at 512 px.
  const slope = delta => Math.round(delta * strength * 5) / 5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = slope(height(x - 1, y) - height(x + 1, y));
      const ny = slope(height(x, y + 1) - height(x, y - 1));
      const length = Math.hypot(nx, ny, 1);
      const index = (y * size + x) * 4;
      pixels.data[index] = Math.round(127.5 * (1 + nx / length));
      pixels.data[index + 1] = Math.round(127.5 * (1 + ny / length));
      pixels.data[index + 2] = Math.round(127.5 * (1 + 1 / length));
      pixels.data[index + 3] = 255;
    }
  }
  context.putImageData(pixels, 0, 0);
  return metalTexture(canvas, repeat, 'Brushed metal · normal');
}

async function brushedMetalTextures(file, repeat, name) {
  const tile = await loadGrainImage(file);
  const size = tile.naturalWidth;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  context.drawImage(tile, 0, 0, size, size);
  const pixels = context.getImageData(0, 0, size, size);
  for (let index = 0; index < pixels.data.length; index += 4) {
    const mark = (pixels.data[index] - 128) / 64;
    // R supplies height for the normal bake. G sets roughness and B keeps metalness constant.
    pixels.data[index] = Math.round(128 + 82 * mark);
    pixels.data[index + 1] = 244 + 4 * Math.round(3 * mark);
    pixels.data[index + 2] = 255;
  }
  const normal = bakedNormalTexture(pixels.data, size, repeat);
  normal.name = `${name} · normal`;
  for (let offset = 0; offset < pixels.data.length; offset += 4) pixels.data[offset] = 255;
  context.putImageData(pixels, 0, 0);
  return { grain: metalTexture(canvas, repeat, `${name} · roughness`), normal };
}

export async function loadMetalFinishes() {
  const [graphite, bronze] = await Promise.all([
    brushedMetalTextures('graphite-brush-512.png', 4, 'Graphite brush'),
    brushedMetalTextures('bronze-grain-512.png', 4, 'Bronze grain'),
  ]);
  return { graphite, bronze };
}

export function reliefMaterialPair(name, color, metalness, { grain, normal }, { roughness, anisotropy, angle = 0 }) {
  const maps = { roughnessMap: grain, metalnessMap: grain, normalMap: normal,
    normalMapType: THREE.TangentSpaceNormalMap };
  const face = new THREE.MeshPhysicalMaterial({
    name: `${name} · polished face`, color, metalness, roughness, envMapIntensity: 1,
    clearcoat: .12, clearcoatRoughness: .31,
    ...maps, normalScale: new THREE.Vector2(.06, .06),
  });
  const side = new THREE.MeshPhysicalMaterial({
    name: `${name} · polished edge`, color: new THREE.Color(color).lerp(new THREE.Color(0xf5f0e6), .10),
    metalness: .96, roughness: .13, envMapIntensity: 1,
    clearcoat: .09, clearcoatRoughness: .15,
    ...maps, normalScale: new THREE.Vector2(.03, .03),
  });
  useBrushedMetal(face, { anisotropy, normalStrength: .046, roughnessStrength: .12, angle });
  useBrushedMetal(side, { anisotropy: .16, normalStrength: .021, roughnessStrength: .05, angle });
  return [face, side];
}

const roundedTessellation = { curveSegments: 64, bevelSegments: 5 };

export function caseProfile() {
  // The body is a lathe. Give its two wide rolls 64 profile
  // segments in total and each small bevel five before revolving the profile.
  const { curveSegments, bevelSegments } = roundedTessellation;
  const profile = new THREE.Path();
  profile.moveTo(0, -.123).lineTo(.918, -.123);
  const wideRear = profile.bezierCurveTo(.967, -.123, 1, -.093, 1, -.055).curves.at(-1);
  profile.lineTo(1, -.028).quadraticCurveTo(1, -.021, .994, -.018);
  profile.quadraticCurveTo(.989, -.012, .994, -.006).quadraticCurveTo(1, -.003, 1, .004);
  profile.lineTo(1, .049);
  const wideFront = profile.bezierCurveTo(1, .078, .986, .106, .971, .106).curves.at(-1);
  profile.bezierCurveTo(.958, .106, .955, .088, .947, .088);
  profile.bezierCurveTo(.938, .088, .937, .111, .926, .111);
  profile.bezierCurveTo(.911, .111, .911, .080, .897, .080).lineTo(0, .080);

  return profile.curves.flatMap((curve, index) => {
    const wide = curve === wideFront || curve === wideRear;
    const count = curve.type === 'LineCurve' ? 1 : wide ? curveSegments / 2 : bevelSegments;
    return curve.getPoints(count).slice(index === 0 ? 0 : 1);
  });
}

export function finishExtrusion(geometry, crown, planarCaps, sideScale = 1, uvScale = 4) {
  const { position, normal, uv } = geometry.attributes;
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const center = geometry.boundingBox.getCenter(new THREE.Vector3());
  const vertexNormals = new Map();
  const shared = [];
  const sample = new THREE.Vector3();
  for (let index = 0; index < position.count; index++) {
    const x = Math.round(position.getX(index) * 100000);
    const y = Math.round(position.getY(index) * 100000);
    const z = Math.round(position.getZ(index) * 100000);
    const key = `${x},${y},${z}`;
    let sum = vertexNormals.get(key);
    if (!sum) {
      sum = new THREE.Vector3();
      vertexNormals.set(key, sum);
    }
    sum.add(sample.fromBufferAttribute(normal, index));
    shared.push(sum);
  }
  for (const sum of vertexNormals.values()) sum.normalize();

  for (const { start, count, materialIndex } of geometry.groups) {
    const cap = materialIndex === 0;
    for (let index = start; index < start + count; index++) {
      sample.copy(shared[index]);
      const z = position.getZ(index);
      if (planarCaps && (max.z - z < 1e-5 || z - min.z < 1e-5)) {
        sample.set(0, 0, max.z - z < 1e-5 ? 1 : -1);
      }
      const faceWeight = Math.max(0, sample.z) ** 2;
      const x = position.getX(index), y = position.getY(index);
      sample.x += 2 * (x - center.x) / (max.x - min.x) * crown * faceWeight;
      sample.y += 2 * (y - center.y) / (max.y - min.y) * crown * faceWeight;
      sample.normalize();
      normal.setXYZ(index, sample.x, sample.y, sample.z);
      // Size the grain in coin units on every source, including the sidewall.
      uv.setXY(index, (cap ? x : uv.getX(index) * sideScale) * uvScale, (cap ? y : z) * uvScale);
    }
  }
  const indexed = mergeVertices(geometry, .00001);
  geometry.dispose();
  return indexed;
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

export function installStudio(renderer, scene) {
  // Local studio illumination; no remote textures, HDR files or network calls.
  const studio = document.createElement('canvas');
  studio.width = 1024; studio.height = 512;
  const context = studio.getContext('2d');
  const glow = context.createLinearGradient(0, 0, 0, 512);
  glow.addColorStop(0, '#b6aba0'); glow.addColorStop(.44, '#83756a'); glow.addColorStop(1, '#50453f');
  context.fillStyle = glow; context.fillRect(0, 0, 1024, 512);
  const softboxes = [
    [151, 154, 124, 156, '#fff1dd'],
    [620, 189, 78, 155, '#f7e9d8'],
    [821, 111, 126, 106, '#fff4e5'],
    [928, 198, 39, 116, '#fff8ef'],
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
  const supportsHDR = renderer.extensions.has('EXT_color_buffer_float');
  const studioTexture = studioReflectionMap(studio, supportsHDR);
  studioTexture.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromEquirectangular(studioTexture);
  scene.environment = environment.texture;
  studioTexture.dispose();
  const reliefTexture = studioReflectionMap(studio, supportsHDR, true);
  reliefTexture.mapping = THREE.EquirectangularReflectionMapping;
  const reliefEnvironment = pmrem.fromEquirectangular(reliefTexture);
  reliefTexture.dispose();
  pmrem.dispose();

  const key = new THREE.DirectionalLight(0xffeddb, 1.42);
  key.position.set(-2.6, 3.7, 5.1);
  key.castShadow = true;
  const shadowSize = 512;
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
  return { environment, reliefEnvironment, key };
}
