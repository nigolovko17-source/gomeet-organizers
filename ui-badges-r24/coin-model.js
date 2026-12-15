import * as THREE from '../ui-motion-r7/assets/vendor/three.module.min.js';
import { addBadgeRelief, extrudeRelief, finishExtrusion } from './badge-geometry.js?v=25';
import { useBrushedMetal, useInsetGradient } from './badge-material-shaders.js?v=23';

let grainImage;

async function loadGrainImage() {
  const image = new Image();
  image.src = new URL('./assets/textures/metal-grain-512.png', import.meta.url).href;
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

async function brushedMetalTextures(repeat) {
  grainImage ??= loadGrainImage();
  const tile = await grainImage;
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
  for (let offset = 0; offset < pixels.data.length; offset += 4) pixels.data[offset] = 255;
  context.putImageData(pixels, 0, 0);
  return { grain: metalTexture(canvas, repeat, 'Brushed metal · roughness'), normal };
}

function reliefMaterialPair(name, color, metalness, textures, { warmMetal = false, ...finish } = {}) {
  // glTF's standard normalTexture carries the microrelief through Draco/WebP export.
  const maps = textures ? {
    roughnessMap: textures.grain, metalnessMap: textures.grain, normalMap: textures.normal,
    normalMapType: THREE.TangentSpaceNormalMap,
  } : {};
  const face = new THREE.MeshPhysicalMaterial({
    name: `${name} · satin`, color, metalness, roughness: .32, envMapIntensity: 1.18,
    clearcoat: .43, clearcoatRoughness: .31, ...finish, ...maps, normalScale: new THREE.Vector2(.10, .10),
  });
  const side = new THREE.MeshPhysicalMaterial({
    name: `${name} · polished edge`, color: new THREE.Color(color).lerp(new THREE.Color(0xffeddb), .22),
    metalness: Math.max(.74, metalness), roughness: .12, envMapIntensity: 1.32,
    clearcoat: .46, clearcoatRoughness: .15, ...maps, normalScale: new THREE.Vector2(.08, .08),
  });
  if (!textures) {
    const brush = warmMetal ? { anisotropy: .33, normalStrength: .061, roughnessStrength: .12 }
      : { anisotropy: .26, normalStrength: .054, roughnessStrength: .10 };
    useBrushedMetal(face, brush);
    useBrushedMetal(side, { anisotropy: .13, normalStrength: .027, roughnessStrength: .06 });
    if (warmMetal) {
      face.envMapIntensity *= .91;
      side.envMapIntensity *= .91;
    }
  }
  return [face, side];
}

function bakeInsetTexture() {
  const face = document.createElement('canvas');
  face.width = face.height = 256;
  const surface = face.getContext('2d');
  surface.scale(.25, .25);
  const shade = surface.createRadialGradient(350, 240, 36, 525, 520, 685);
  shade.addColorStop(0, '#53413e');
  shade.addColorStop(.57, '#362a2a');
  shade.addColorStop(1, '#21191c');
  surface.fillStyle = shade;
  surface.fillRect(0, 0, 1024, 1024);
  const texture = new THREE.CanvasTexture(face);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const roundedTessellation = { curveSegments: 64, bevelSegments: 5 };
const compactIconTessellation = { curveSegments: 24, bevelSegments: 3 };

function caseProfile(graphite) {
  const shape = new THREE.Path();
  if (graphite) {
    shape.moveTo(0, -.151).lineTo(.867, -.151);
    shape.bezierCurveTo(.96, -.15, .992, -.095, 1, -.047);
    shape.lineTo(1, .033).quadraticCurveTo(1, .044, .988, .052);
    shape.lineTo(.893, .126).quadraticCurveTo(.87, .135, .856, .119);
    shape.lineTo(.842, .093).lineTo(.829, .085).lineTo(0, .085);
  } else {
    shape.moveTo(0, -.151).lineTo(.865, -.151);
    shape.bezierCurveTo(.957, -.15, .996, -.092, 1, -.047);
    shape.lineTo(1, .036).quadraticCurveTo(1, .058, .981, .077);
    shape.lineTo(.951, .116).quadraticCurveTo(.938, .127, .928, .116);
    shape.lineTo(.915, .098).lineTo(.9, .104).lineTo(.884, .087).lineTo(0, .087);
  }
  return shape.getPoints(20);
}

export async function createCoinModel({ group, closeup = false, assembly = false, compact = false } = {}) {
  const graphite = group === 'guest';
  const grainRepeat = 4;
  const textures = compact ? await brushedMetalTextures(grainRepeat) : null;
  const coin = new THREE.Group();
  const emblem = new THREE.Group();
  emblem.name = 'central-relief';
  coin.add(emblem);

  const rimMetal = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: .83, roughness: .24,
    clearcoat: .5, clearcoatRoughness: .25 });
  const polishedBronze = new THREE.MeshPhysicalMaterial({ color: 0xc0947a, metalness: .82, roughness: .26, envMapIntensity: 1.4,
    clearcoat: .48, clearcoatRoughness: .25 });
  const pair = (name, color, metalness, options) => reliefMaterialPair(name, color, metalness, textures, options);
  const materials = {
    enamel: pair('Champagne', 0xf3dfc2, .21, { envMapIntensity: 1.1 }),
    gold: pair('Gold', 0xefc08c, .77, { warmMetal: true }),
    check: pair('Rose gold', 0xefae79, .79, { warmMetal: true, envMapIntensity: 1.35, clearcoat: .62 }),
    silver: pair('Silver', 0xd7d3ce, .77),
    dark: pair('Dark bronze', 0x56382f, .45, { warmMetal: true }),
    engraved: pair('Engraved bronze', 0x5b352e, .48, { warmMetal: true }),
    glint: pair('Light bronze', 0xf0dac1, .55, { warmMetal: true }),
    wire: pair('Wire', 0xeadcc8, .51),
  };
  function mesh(geometry, material, name = '', parent = coin) {
    const object = new THREE.Mesh(geometry, material);
    object.name = name;
    object.castShadow = object.receiveShadow = true;
    parent.add(object);
    return object;
  }

  const previewSegments = closeup ? 448 : 320;
  const bodySegments = compact ? 96 : previewSegments;
  const iconTessellation = compact ? compactIconTessellation : roundedTessellation;
  const chamfer = !compact;
  const silhouette = caseProfile(graphite);
  // The split uses the same contour as the assembled shell.
  const seam = silhouette.findIndex(point => point.y >= -.047);
  const under = silhouette[seam];
  const collarProfile = [...silhouette.slice(seam, -1),
    new THREE.Vector2(graphite ? .823 : .88, under.y), under.clone()];
  const backingProfile = [...silhouette.slice(0, seam + 1), new THREE.Vector2(0, under.y)];
  const bodyColor = new THREE.Color(graphite ? 0x646a71 : 0x8e614d);
  const lipColor = new THREE.Color(graphite ? 0xb1b7bd : 0xd9a98e);
  const seamColor = new THREE.Color(graphite ? 0x4a4d50 : 0x68483c);
  const seamRadius = graphite ? .845 : .917;
  const tint = new THREE.Color();
  function turnedMetal(points, name) {
    const geometry = new THREE.LatheGeometry(points, bodySegments);
    geometry.deleteAttribute('uv');
    const positions = geometry.attributes.position;
    const colors = new Float32Array(positions.count * 3);
    for (let index = 0; index < positions.count; index++) {
      const radius = Math.hypot(positions.getX(index), positions.getZ(index));
      const height = positions.getY(index);
      const raised = THREE.MathUtils.smoothstep(height, .042, .12);
      const slot = .68 * Math.exp(-(((radius - seamRadius) / .009) ** 2)) * THREE.MathUtils.smoothstep(height, .07, .085);
      tint.copy(bodyColor).lerp(lipColor, raised).lerp(seamColor, slot).toArray(colors, index * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.rotateX(Math.PI / 2);
    const object = mesh(geometry, rimMetal, name);
    object.receiveShadow = false;
    return object;
  }
  const body = turnedMetal(silhouette, 'bevelled-body');
  const base = assembly ? turnedMetal(backingProfile, 'assembly-backing') : null;
  const rim = assembly ? turnedMetal(collarProfile, 'assembly-collar') : null;

  const faceTexture = compact ? bakeInsetTexture() : null;
  const faceMaterial = new THREE.MeshPhysicalMaterial({ map: faceTexture, metalness: .61, roughness: .28,
    envMapIntensity: .83, emissiveIntensity: 0, clearcoat: .64, clearcoatRoughness: .28 });
  if (!faceTexture) useInsetGradient(faceMaterial);
  const bowlRadius = graphite ? .837 : .894;
  const grooveRadius = graphite ? .807 : .854;
  const domeSections = compact ? 12 : 32;
  const radialSamples = Array.from({ length: domeSections + 1 }, (_, index) => bowlRadius * (1 - index / domeSections));
  for (let index = -7; index <= 7; index++) radialSamples.push(grooveRadius + index * .0012);
  radialSamples.push(grooveRadius - .012, grooveRadius + .012);
  radialSamples.sort((a, b) => b - a);
  const grooveFalloff = radius => Math.exp(-(((radius - grooveRadius) / .004) ** 2));
  const bowl = radialSamples.map(radius => {
    const fraction = radius / bowlRadius;
    const engravingDepth = .003 * grooveFalloff(radius);
    return new THREE.Vector2(radius, .084 + .034 * (1 - fraction ** 2) - engravingDepth);
  });
  const domedFace = new THREE.LatheGeometry(bowl, compact ? 224 : previewSegments);
  domedFace.rotateX(Math.PI / 2);
  const { position: facePosition, normal: faceNormal, uv: faceUv } = domedFace.attributes;
  const surfaceNormal = new THREE.Vector3();
  for (let index = 0; index < faceUv.count; index++) {
    const x = facePosition.getX(index), y = facePosition.getY(index);
    const radius = Math.hypot(x, y);
    faceUv.setXY(index, .5 + x / (2 * bowlRadius), .5 + y / (2 * bowlRadius));
    // Use the dome's exact slope so its highlight does not break at radial bands.
    const slope = -.068 * radius / bowlRadius ** 2
      + .006 * (radius - grooveRadius) * grooveFalloff(radius) / .004 ** 2;
    const radialSlope = radius > 1e-6 ? slope / radius : 0;
    surfaceNormal.set(-x * radialSlope, -y * radialSlope, 1).normalize();
    faceNormal.setXYZ(index, surfaceNormal.x, surfaceNormal.y, surfaceNormal.z);
  }
  const inset = mesh(domedFace, faceMaterial, 'polished-convex-inset');
  inset.castShadow = false;

  // Face outlines follow the verified-master.svg paths in its 192-unit viewBox.
  const point = (x, y) => [(x - 96) / 82.5, (92 - y) / 82.5];
  function shieldShape(inner = false) {
    const s = new THREE.Shape();
    const [top, left, right, shoulder, controlY, controlX, lowerY, bottom] = inner
      ? [54, 65, 127, 67, 108, 115, 121, 132] : [44, 55, 137, 61, 112, 121, 128, 141];
    const radius = inner ? .8 : 1;
    const edgeRise = radius * (shoulder - top) / (right - 96);
    s.moveTo(...point(96 - radius, top + edgeRise));
    s.quadraticCurveTo(...point(96, top), ...point(96 + radius, top + edgeRise));
    s.lineTo(...point(right - radius, shoulder - edgeRise));
    s.quadraticCurveTo(...point(right, shoulder), ...point(right, shoulder + radius));
    s.lineTo(...point(right, 92));
    s.bezierCurveTo(...point(right, controlY), ...point(controlX, lowerY), ...point(96 + radius, bottom - .54 * radius));
    s.quadraticCurveTo(...point(96, bottom), ...point(96 - radius, bottom - .54 * radius));
    s.bezierCurveTo(...point(192 - controlX, lowerY), ...point(left, controlY), ...point(left, 92));
    s.lineTo(...point(left, shoulder + radius));
    s.quadraticCurveTo(...point(left, shoulder), ...point(left + radius, shoulder - edgeRise));
    s.closePath();
    return s;
  }
  function relief(shape, depth, bevelSize, z, material, crown, name) {
    const geometry = extrudeRelief(shape, {
      depth, bevel: bevelSize, inset: .35, tessellation: iconTessellation, chamfer,
    });
    const object = mesh(finishExtrusion(geometry, { crown, uvScale: 4 / grainRepeat, chamfer }), material, name, emblem);
    object.position.z = z;
    return object;
  }
  const check = new THREE.Shape();
  check.moveTo(...point(76, 89));
  check.quadraticCurveTo(...point(79, 86), ...point(82, 89));
  check.lineTo(...point(90.3, 97.3));
  check.quadraticCurveTo(...point(91, 98), ...point(91.7, 97.3));
  check.lineTo(...point(111, 78));
  check.quadraticCurveTo(...point(114, 75), ...point(117, 78));
  check.lineTo(...point(120, 81));
  check.quadraticCurveTo(...point(123, 84), ...point(120, 87));
  check.lineTo(...point(96, 111));
  check.quadraticCurveTo(...point(91, 116), ...point(87, 111));
  check.lineTo(...point(74, 98));
  check.quadraticCurveTo(...point(71, 95), ...point(74, 92));
  check.closePath();
  function addVerifiedRelief({ gold, enamel, check: checkMaterial }) {
    relief(shieldShape(), .061, .029, .119, gold, .33, 'raised-gold-shield');
    relief(shieldShape(true), .022, .022, .193, enamel, .27, 'inset-shield-face');
    relief(check, .038, .024, .23, checkMaterial, .43, 'raised-check');
  }
  const faceParts = new THREE.Group();
  coin.add(faceParts);
  faceParts.add(inset);
  const studs = [-.72, .72].map(x => {
    const stud = mesh(new THREE.SphereGeometry(.018, 24, 16), polishedBronze, 'rim-stud', faceParts);
    stud.scale.z = .52;
    stud.position.set(x, 0, .109);
    return stud;
  });

  function setBadge(nextBadge, source) {
    const isVerified = nextBadge.id === 'reward_org_verified';
    for (const piece of [...emblem.children]) {
      emblem.remove(piece);
      piece.geometry.dispose();
    }
    faceMaterial.color.setRGB(...(graphite ? [.25, .39, .47] : [1, 1, 1]));
    faceMaterial.emissive.setHex(graphite ? 0x344953 : 0x52382e);
    for (const stud of studs) {
      stud.visible = !graphite;
      stud.castShadow = !graphite;
    }
    const [wireFace, wireSide] = materials.wire;
    wireFace.color.setHex(graphite ? 0xe6e0d5 : 0xe7bc8c);
    wireSide.color.copy(wireFace.color).lerp(new THREE.Color(0xffeddb), .22);
    if (isVerified) addVerifiedRelief(materials);
    else addBadgeRelief(source, nextBadge, materials,
      (geometry, material, name) => mesh(geometry, material, name, emblem), iconTessellation, grainRepeat, chamfer);
    if (!emblem.children.length) throw new Error(`Missing relief for ${nextBadge.id}`);

    coin.name = nextBadge.name;
    coin.userData.badge = nextBadge.id;
  }

  function dispose() {
    coin.traverse(object => object.geometry?.dispose());
    for (const material of [rimMetal, polishedBronze, faceMaterial, ...Object.values(materials).flat()]) {
      material.dispose();
    }
    faceTexture?.dispose();
    textures?.grain.dispose();
    textures?.normal.dispose();
  }
  return { coin, emblem, body, base, rim, faceParts, faceMaterial, setBadge, dispose };
}
