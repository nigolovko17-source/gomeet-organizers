import * as THREE from './assets/vendor/three.module.min.js';
import { SVGLoader } from './assets/vendor/SVGLoader.js';
import { caseProfile, finishExtrusion, reliefMaterialPair } from './achievement-finish.js?v=8';

const seam = -.012;
const bowlRadius = .907;
const grooveRadius = .833;
const grooveFalloff = (radius) => Math.exp(-(((radius - grooveRadius) / .004) ** 2));
const reliefTessellation = { curveSegments: 24, bevelSegments: 4 };

// The crowns, shoulders and handle follow the original 24-unit interface icons.
const emblems = {
  person: [
    'M16.8 7a4.8 4.8 0 1 1-9.6 0 4.8 4.8 0 0 1 9.6 0Z M15.2 7a3.2 3.2 0 1 1-6.4 0 3.2 3.2 0 0 1 6.4 0Z',
    'M3.2 21v-2A4.8 4.8 0 0 1 8 14.2h8a4.8 4.8 0 0 1 4.8 4.8v2a.8.8 0 0 1-1.6 0v-2a3.2 3.2 0 0 0-3.2-3.2H8A3.2 3.2 0 0 0 4.8 19v2a.8.8 0 0 1-1.6 0Z',
  ],
  briefcase: [
    'M5 6.2h2.2V5A2.8 2.8 0 0 1 10 2.2h4A2.8 2.8 0 0 1 16.8 5v1.2H19A2.8 2.8 0 0 1 21.8 9v10a2.8 2.8 0 0 1-2.8 2.8H5A2.8 2.8 0 0 1 2.2 19V9A2.8 2.8 0 0 1 5 6.2Z M8.8 6.2h6.4V5A1.2 1.2 0 0 0 14 3.8h-4A1.2 1.2 0 0 0 8.8 5Z M5 7.8A1.2 1.2 0 0 0 3.8 9v3.45q8.2 3.55 16.4 0V9A1.2 1.2 0 0 0 19 7.8Z M3.8 14.15V19A1.2 1.2 0 0 0 5 20.2h14A1.2 1.2 0 0 0 20.2 19v-4.85a23 23 0 0 1-7.4 1.55V16a.8.8 0 0 1-1.6 0v-.3a23 23 0 0 1-7.4-1.55Z',
  ],
};

function domeHeight(radius) {
  return .084 + .034 * (1 - (radius / bowlRadius) ** 2) - .003 * grooveFalloff(radius);
}

function doubleSidedProfile() {
  const samples = Array.from({ length: 33 }, (_, index) => bowlRadius * (1 - index / 32));
  for (let index = -7; index <= 7; index++) samples.push(grooveRadius + index * .0012);
  samples.push(grooveRadius - .012, grooveRadius + .012);
  samples.sort((a, b) => b - a);

  // Use the r17 front cut on both faces, joined at the center of its existing groove.
  const rim = caseProfile().filter((point) => point.y > seam && point.x > bowlRadius);
  const front = [
    new THREE.Vector2(.9915, 0),
    ...rim.map((point) => new THREE.Vector2(point.x, point.y - seam)),
    ...samples.map((radius) => new THREE.Vector2(radius, domeHeight(radius) - seam)),
  ];
  const rear = front.slice(1).reverse().map(({ x, y }) => new THREE.Vector2(x, -y));
  return { points: [...rear, ...front], bowlBands: samples.length - 1 };
}

function rimColors(geometry, seamHeight) {
  const position = geometry.attributes.position;
  const palettes = {
    mixed: new Float32Array(position.count * 3),
    graphite: new Float32Array(position.count * 3),
    warm: new Float32Array(position.count * 3),
  };
  const copper = new THREE.Color(0x8f6550);
  const lip = new THREE.Color(0xc79878);
  const groove = new THREE.Color(0x533b36);
  const graphite = new THREE.Color(0x787774);
  const steel = new THREE.Color(0xc2beb8);
  const darkSteel = new THREE.Color(0x3b3a3a);
  const warmTint = new THREE.Color();
  const graphiteTint = new THREE.Color();
  const mixedTint = new THREE.Color();
  for (let index = 0; index < position.count; index++) {
    const radius = Math.hypot(position.getX(index), position.getY(index));
    const z = position.getZ(index);
    const height = Math.abs(z) + seamHeight;
    const raised = THREE.MathUtils.smoothstep(height, .085, .111);
    const slot = .68 * Math.exp(-(((radius - .947) / .009) ** 2)) * THREE.MathUtils.smoothstep(height, .07, .085);
    warmTint.copy(copper).lerp(lip, raised).lerp(groove, slot).toArray(palettes.warm, index * 3);
    graphiteTint.copy(graphite).lerp(steel, raised).lerp(darkSteel, slot).toArray(palettes.graphite, index * 3);
    const amount = 1 - THREE.MathUtils.smoothstep(z, -.015, .015);
    mixedTint.copy(graphiteTint).lerp(warmTint, amount).toArray(palettes.mixed, index * 3);
  }
  return palettes;
}

function bodyGeometry(radialSegments) {
  const { points, bowlBands } = doubleSidedProfile();
  const geometry = new THREE.LatheGeometry(points, radialSegments);
  geometry.rotateX(Math.PI / 2);
  const bandCount = points.length - 1;
  const { position, normal, uv } = geometry.attributes;
  const indexes = geometry.index.array;
  const materialIndexes = [[], [], []];

  // Keep the hull as one indexed surface, grouped into the rim and two faces.
  for (let wedge = 0; wedge < radialSegments; wedge++) {
    for (let band = 0; band < bandCount; band++) {
      const material = band < bowlBands ? 2 : band >= bandCount - bowlBands ? 1 : 0;
      const offset = (wedge * bandCount + band) * 6;
      materialIndexes[material].push(...indexes.subarray(offset, offset + 6));
    }
  }

  let offset = 0;
  for (const [material, group] of materialIndexes.entries()) {
    indexes.set(group, offset);
    geometry.addGroup(offset, group.length, material);
    offset += group.length;
  }
  geometry.index.needsUpdate = true;

  const surfaceNormal = new THREE.Vector3();
  for (let index = 0; index < position.count; index++) {
    const ring = index % points.length;
    if (ring > bowlBands && ring < bandCount - bowlBands) continue;
    const x = position.getX(index);
    const y = position.getY(index);
    const radius = Math.hypot(x, y);
    const side = ring <= bowlBands ? -1 : 1;
    uv.setXY(index, .5 + side * x / (2 * bowlRadius), .5 + y / (2 * bowlRadius));
    // Match the analytical dome normal from r17 across both insets.
    const slope = -.068 * radius / bowlRadius ** 2
      + .006 * (radius - grooveRadius) * grooveFalloff(radius) / .004 ** 2;
    const radialSlope = radius > 1e-6 ? slope / radius : 0;
    surfaceNormal.set(-x * radialSlope, -y * radialSlope, side).normalize();
    normal.setXYZ(index, surfaceNormal.x, surfaceNormal.y, surfaceNormal.z);
  }
  return geometry;
}

function surfaceTexture() {
  const face = document.createElement('canvas');
  face.width = face.height = 1024;
  const surface = face.getContext('2d');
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

function relief(paths, materials, side) {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg">'
    + paths.map((path) => `<path fill-rule="evenodd" d="${path}"/>`).join('') + '</svg>';
  const outlines = new SVGLoader().parse(svg).paths.flatMap((path) => SVGLoader.createShapes(path));
  const scale = .048;
  const bevel = .012;
  const depth = .036;
  const geometry = new THREE.ExtrudeGeometry(outlines, {
    depth,
    bevelEnabled: true,
    bevelSize: bevel / scale,
    bevelThickness: bevel,
    bevelOffset: -.42 * bevel / scale,
    ...reliefTessellation,
  });
  geometry.translate(-12, -12, -depth);
  geometry.scale(scale, scale, 1);
  geometry.rotateX(Math.PI);
  const mesh = new THREE.Mesh(finishExtrusion(geometry, .16, false, scale, 1), materials);
  mesh.name = side === 1 ? 'personal-person' : 'organizer-briefcase';
  mesh.position.z = side * (domeHeight(0) - seam - .004);
  if (side === -1) mesh.rotation.y = Math.PI;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

export function createSwitchCoin(textures, radialSegments = 320) {
  const map = surfaceTexture();
  const inset = new THREE.MeshPhysicalMaterial({
    map, metalness: .61, roughness: .28, envMapIntensity: .83, emissiveIntensity: 0,
    clearcoat: .64, clearcoatRoughness: .28,
    roughnessMap: textures.graphite.grain, normalMap: textures.graphite.normal,
    normalMapType: THREE.TangentSpaceNormalMap, normalScale: new THREE.Vector2(.08, .08),
  });
  const warmInset = inset.clone();
  inset.name = 'Graphite · Debut inset';
  inset.color.setRGB(.25, .39, .47);
  inset.emissive.setHex(0x344953);
  warmInset.name = 'Bronze · Verified inset';
  warmInset.roughnessMap = textures.bronze.grain;
  warmInset.normalMap = textures.bronze.normal;
  warmInset.emissive.setHex(0x52382e);
  const rim = new THREE.MeshPhysicalMaterial({
    name: 'Turned rim', vertexColors: true, metalness: .83, roughness: .22,
    envMapIntensity: 1.37, clearcoat: .5, clearcoatRoughness: .17,
  });
  const silver = reliefMaterialPair('Silver · Debut', 0xe4e7e9, .94, textures.graphite,
    { roughness: .18, anisotropy: .42, angle: -Math.PI / 4 });
  const bronze = reliefMaterialPair('Warm metal · Verified shield', 0xe6b178, .89, textures.bronze,
    { roughness: .22, anisotropy: .26 });
  const reliefMaterials = [...silver, ...bronze];
  const geometry = bodyGeometry(radialSegments);
  const palettes = rimColors(geometry, seam);
  const colors = new THREE.BufferAttribute(palettes.mixed.slice(), 3);
  geometry.setAttribute('color', colors);
  const body = new THREE.Mesh(geometry, [rim, inset, warmInset]);
  body.name = 'double-sided-turned-body';
  body.receiveShadow = true;

  const person = relief(emblems.person, silver, 1);
  const briefcase = relief(emblems.briefcase, bronze, -1);
  const coin = new THREE.Group();
  coin.add(body, person, briefcase);

  function setMaterial(material) {
    const graphiteFront = material !== 'warm';
    const graphiteBack = material === 'graphite';
    body.material[1] = graphiteFront ? inset : warmInset;
    body.material[2] = graphiteBack ? inset : warmInset;
    person.material = graphiteFront ? silver : bronze;
    briefcase.material = graphiteBack ? silver : bronze;
    colors.array.set(palettes[material]);
    colors.needsUpdate = true;
  }

  function dispose() {
    coin.traverse((object) => object.geometry?.dispose());
    for (const material of [rim, inset, warmInset, ...reliefMaterials]) material.dispose();
    map.dispose();
  }
  return { coin, reliefMaterials, setMaterial, dispose };
}
