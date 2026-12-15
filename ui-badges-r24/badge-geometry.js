import * as THREE from '../ui-motion-r7/assets/vendor/three.module.min.js';
import { SVGLoader } from '../ui-motion-r7/assets/vendor/SVGLoader.js';
import { mergeVertices } from './assets/vendor/BufferGeometryUtils.js';

const SVG = 'http://www.w3.org/2000/svg';
const loader = new SVGLoader();
const sources = new Map();

export function readBadgeSource(badge) {
  if (!sources.has(badge.source)) {
    const source = fetch(new URL(`assets/${badge.source}`, import.meta.url)).then(response => {
      if (!response.ok) throw new Error(`Badge source: ${response.status}`);
      return response.text();
    }).catch(error => {
      sources.delete(badge.source);
      throw error;
    });
    sources.set(badge.source, source);
  }
  return sources.get(badge.source);
}

// Dimensions are in coin radii. Stacked details sink slightly into the piece
// below them, as on a struck or inlaid token.
const organizerLayers = {
  created: [[.107, .058], [.124, .068], [.216, .022], [.18, .037], [.109, .034]],
  'first-admission': [[.107, .062], [.11, .042], [.14, .06], [.109, .033]],
  '100': [[.107, .071], [.203, .008], [.199, .008], [.199, .008], [.199, .008], [.109, .036]],
  '500': [[.106, .044], [.139, .065], [.229, .008], [.225, .008], [.225, .008], [.225, .008]],
  '1000': [[.105, .043], [.114, .048], [.157, .067], [.249, .008], [.245, .008], [.245, .008], [.245, .008], [.245, .008], [.109, .035]],
  'three-months': [[.106, .065], [.167, .025], [.135, .078], [.164, .026]],
  sellout: [[.106, .043], [.11, .043], [.107, .059], [.139, .055], [.219, .008], [.107, .059], [.139, .055], [.219, .008], [.114, .078], [.158, .06], [.243, .008]],
};

const guestLayers = {
  pognali: [[.106, .085]],
  debut: [[.107, .095], [.109, .055], [.12, .038]],
  explorer: [[.107, .09]],
  regular: [[.106, .047], [.108, .05], [.148, .071]],
  opened: [[.106, .051], [.108, .079], [.127, .071], [.126, .075]],
  ambassador: [[.105, .061], [.111, .081], [.109, .045]],
};

// Tighter tooling leaves room between layered tickets, the calendar, seats,
// and the small raised digits. Depth and spacing still follow their masters.
const detailBevel = {
  '100': .56, '500': .56, '1000': .56, 'three-months': .59, sellout: .55, regular: .60,
};

// The small guest vectors omit these edges and cutouts. Restore the details
// visible in the full-size artwork before machining the relief.
const guestTicket = 'M37 24H45Q45 29 50 29Q55 29 55 24H63Q66 24 66 27V43Q59 43 59 50Q59 57 66 57V73Q66 76 63 76H55Q55 71 50 71Q45 71 45 76H37Q34 76 34 73V57Q41 57 41 50Q41 43 34 43V27Q34 24 37 24Z';
const guestDetails = {
  regular: [
    [guestTicket, 'silver', 'translate(-12 2) rotate(-18 50 50) scale(.94) translate(3 3)'],
    [guestTicket, 'silver', 'translate(12 2) rotate(18 50 50) scale(.94) translate(3 3)'],
    [guestTicket, 'enamel'],
  ],
  opened: [
    ['M25 74Q26 67 32 67H39Q46 67 47 74V77H25Z', 'silver'],
    ['M33 29H38V70H33Z', 'enamel'],
    ['M38 32Q47 28 58 33Q68 35 76 30L66 43L76 55Q65 57 55 52Q46 48 38 55Z', 'enamel'],
    ['M35.5 21A5 5 0 1 1 35.5 31A5 5 0 1 1 35.5 21Z', 'silver'],
  ],
  ambassador: [
    ['M35 55L50 57L45 73Q44 77 39 75L36 74Q33 73 34 69Z', 'silver'],
    ['M25 41Q44 40 69 27Q79 23 79 49Q79 74 68 69Q44 57 25 56Q19 55 19 49Q19 43 25 41Z', 'enamel'],
    ['M71 32C78 32 78 65 71 65C64 65 64 32 71 32Z', 'dark'],
  ],
};

function tag(node) {
  return node.localName;
}

// Extract the relief from the original, preserving every nested transform.
// The gradient-painted wall is replaced by the actual extruded side.
function reliefPaths(source, badge) {
  const document = new DOMParser().parseFromString(source, 'image/svg+xml');
  if (badge.legacy) return loader.parse(source).paths;

  const original = document.documentElement;
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', original.getAttribute('viewBox'));
  let items = [...original.children];
  if (badge.group === 'guest') {
    items = items.filter(node => tag(node) === 'g');
  } else {
    const secondStud = items.findIndex(node => tag(node) === 'circle' && node.getAttribute('cx') === '156');
    items = items.slice(secondStud + 1);
  }
  svg.append(...items);

  for (const node of svg.querySelectorAll('[filter], [fill]')) {
    node.removeAttribute('filter');
    const fill = node.getAttribute('fill') ?? '';
    if (/Side\)$/.test(fill) || fill === '#fff0cf') {
      node.remove();
      continue;
    }
    const tone = node.getAttribute('data-tone') ?? (fill.includes('brass') ? 'gold'
      : fill.includes('engraving') ? 'dark'
        : fill.includes('silver') ? 'silver' : fill === '#191919' ? 'dark' : 'enamel');
    node.setAttribute('data-tone', tone);
    if (fill.startsWith('url(')) node.setAttribute('fill', '#ffffff');
  }

  if (badge.art === 'debut' && badge.group === 'guest') {
    const star = document.createElementNS(SVG, 'path');
    star.setAttribute('d', 'M75 26Q76 31 81 32Q76 33 75 38Q74 33 69 32Q74 31 75 26Z');
    star.setAttribute('data-tone', 'silver');
    svg.append(star);
  }
  if (badge.group === 'guest' && guestDetails[badge.art]) {
    svg.replaceChildren(...guestDetails[badge.art].map(([outline, tone, transform]) => {
      const path = document.createElementNS(SVG, 'path');
      path.setAttribute('d', outline);
      path.setAttribute('data-tone', tone);
      if (transform) path.setAttribute('transform', transform);
      return path;
    }));
  }
  return loader.parse(new XMLSerializer().serializeToString(svg)).paths;
}

function coordinateSystem(badge) {
  if (badge.legacy) return { x: 12, y: 12, scale: .054 };
  if (badge.group === 'guest') return { x: 50, y: 50, scale: .0205 };
  return { x: 96, y: 92, scale: 1 / 82.5 };
}

export function extrudeRelief(shapes, { depth, bevel, tessellation, coords, inset = .42, chamfer = false }) {
  const scale = coords?.scale ?? 1;
  const lip = chamfer ? .48 * bevel : bevel;
  const axialInset = bevel - lip;
  const solidDepth = depth + 2 * axialInset;
  const geometry = new THREE.ExtrudeGeometry(shapes, {
    depth: solidDepth, bevelSize: lip / scale, bevelThickness: lip,
    bevelEnabled: true, bevelOffset: -inset * lip / scale, steps: 1, ...tessellation,
    bevelSegments: chamfer ? 1 : tessellation.bevelSegments,
  });
  if (coords) {
    // SVG paths use a downward y axis.
    geometry.translate(-coords.x, -coords.y, -solidDepth);
    geometry.scale(scale, scale, 1);
    geometry.rotateX(Math.PI);
  }
  // Narrow the chamfer while retaining the height and overlap of stacked layers.
  geometry.translate(0, 0, -axialInset);
  return geometry;
}

export function finishExtrusion(geometry, { crown, planarCaps = false, sideScale = 1, uvScale = 4, chamfer = false }) {
  const { position, normal, uv } = geometry.attributes;
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const center = geometry.boundingBox.getCenter(new THREE.Vector3());
  const vertexNormals = new Map();
  const shared = new Array(position.count);
  const sample = new THREE.Vector3();
  const creaseDot = Math.cos(THREE.MathUtils.degToRad(36));
  for (const { start, count, materialIndex } of geometry.groups) {
    for (let index = start; index < start + count; index++) {
      const x = Math.round(position.getX(index) * 100000);
      const y = Math.round(position.getY(index) * 100000);
      const z = Math.round(position.getZ(index) * 100000);
      sample.fromBufferAttribute(normal, index);
      // Keep planar faces, the chamfer and the vertical wall in separate
      // normal groups. Curves still share normals along each surface.
      const wallOrBevel = Math.abs(sample.z) < 1e-5 ? 0 : Math.sign(sample.z);
      const surface = materialIndex === 0 ? 'cap' : wallOrBevel;
      const key = `${x},${y},${z},${chamfer ? surface : ''}`;
      let groups = vertexNormals.get(key);
      if (!groups) {
        groups = [];
        vertexNormals.set(key, groups);
      }
      let group = groups.find(({ direction }) => !chamfer || direction.dot(sample) >= creaseDot);
      if (!group) {
        group = { direction: sample.clone(), sum: new THREE.Vector3() };
        groups.push(group);
      }
      group.sum.add(sample);
      shared[index] = group.sum;
    }
  }
  for (const groups of vertexNormals.values()) {
    for (const { sum } of groups) sum.normalize();
  }

  for (const { start, count, materialIndex } of geometry.groups) {
    const cap = materialIndex === 0;
    for (let index = start; index < start + count; index++) {
      sample.copy(shared[index]);
      const z = position.getZ(index);
      if (!chamfer && planarCaps && (max.z - z < 1e-5 || z - min.z < 1e-5)) {
        sample.set(0, 0, max.z - z < 1e-5 ? 1 : -1);
      }
      const faceWeight = Math.max(0, sample.z) ** 2 * (chamfer ? Number(cap) * .28 : 1);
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

function finishRoundStroke(geometry, materials, addMesh, grainRepeat) {
  const { normal, uv } = geometry.attributes;
  const tops = [], sides = [];
  const indices = geometry.index.array;
  for (let index = 0; index < indices.length; index += 3) {
    const a = indices[index], b = indices[index + 1], c = indices[index + 2];
    const facing = (normal.getZ(a) + normal.getZ(b) + normal.getZ(c)) / 3;
    (Math.abs(facing) > .84 ? tops : sides).push(a, b, c);
  }
  for (let index = 0; index < uv.count; index++) {
    uv.setXY(index, uv.getX(index) * 3 / grainRepeat, uv.getY(index) / grainRepeat);
  }
  geometry.setIndex(tops.concat(sides));
  if (tops.length) geometry.addGroup(0, tops.length, 0);
  if (sides.length) geometry.addGroup(tops.length, sides.length, 1);
  return addMesh(geometry, materials, 'rounded-stroke');
}

function strokeMesh(path, coords, top, strokeWidth, materials, addMesh, grainRepeat) {
  const radius = strokeWidth * coords.scale * .5;
  for (const part of path.subPaths) {
    const points = [];
    for (const point of part.getPoints(12)) {
      const v = new THREE.Vector3((point.x - coords.x) * coords.scale, (coords.y - point.y) * coords.scale, 0);
      if (!points.length || v.distanceToSquared(points.at(-1)) > 1e-8) points.push(v);
    }
    if (points.length < 2) continue;
    const closed = points[0].distanceToSquared(points.at(-1)) < 1e-8;
    if (closed) points.pop();
    const curve = points.length > 2 ? new THREE.CatmullRomCurve3(points, closed, 'centripetal')
      : new THREE.LineCurve3(points[0], points[1]);
    const tube = new THREE.TubeGeometry(curve, Math.max(12, Math.min(144, points.length * 3)), radius, 16, closed);
    tube.scale(1, 1, .55);
    finishRoundStroke(tube, materials, addMesh, grainRepeat).position.z = top;
    if (closed) continue;
    for (const endpoint of [points[0], points.at(-1)]) {
      const cap = new THREE.SphereGeometry(radius, 16, 10);
      cap.scale(1, 1, .55);
      finishRoundStroke(cap, materials, addMesh, grainRepeat).position.set(endpoint.x, endpoint.y, top);
    }
  }
}

export function addBadgeRelief(source, badge, materials, addMesh, tessellation, grainRepeat, chamfer) {
  const coords = coordinateSystem(badge);
  const paths = reliefPaths(source, badge);
  if (badge.legacy) {
    for (const path of paths) strokeMesh(path, coords, .141, 1.87, materials.wire, addMesh, grainRepeat);
    return;
  }

  const layers = badge.group === 'guest' ? guestLayers[badge.art] : organizerLayers[badge.art];
  const cutout = badge.art === 'pognali';
  for (const [index, path] of paths.entries()) {
    if (cutout && index === 1) continue;
    const node = path.userData.node;
    const [z, depth] = layers?.[index] ?? [.111, .051];
    if (node.getAttribute('fill') === 'none') {
      const isClapperStripe = badge.art === 'created';
      strokeMesh(path, coords, z, Number(node.getAttribute('stroke-width')),
        isClapperStripe ? materials.engraved : materials.glint, addMesh, grainRepeat);
      continue;
    }
    const shapes = SVGLoader.createShapes(path);
    if (!shapes.length) continue;
    if (cutout && index === 0 && paths[1]) shapes[0].holes.push(...paths[1].subPaths);
    if (badge.art === 'ambassador' && index === 1) shapes[0].holes.push(...paths[2].subPaths);
    const tone = node.getAttribute('data-tone') ?? 'enamel';
    const bevel = Math.min(.023, depth * .45) * (detailBevel[badge.art] ?? 1);
    const outline = extrudeRelief(shapes, { depth, bevel, tessellation, coords, chamfer });
    const geometry = finishExtrusion(outline, {
      crown: tone === 'dark' ? .1 : .22, planarCaps: true, sideScale: coords.scale, uvScale: 4 / grainRepeat, chamfer,
    });
    addMesh(geometry, materials[tone], `relief-${index + 1}-${tone}`).position.z = z;
  }
}
