import { createToken3D } from './token3d.js?v=26';
import { archiveBadges, badges, badgeById, defaultBadge } from './catalog.js?v=26';
import { startReveal } from './reveal.js?v=11';
import { prepareShowcase, startShowcase } from './showcase.js?v=16';

const previewParams = new URLSearchParams(location.search);
const closeup = previewParams.get('view') === 'closeup';
const referenceFinish = previewParams.get('finish') !== 'base';
if (closeup) document.documentElement.dataset.view = 'closeup';

const token = document.querySelector('#token');
const rotor = document.querySelector('#rotor');
const entry = document.querySelector('#entry');
const light = document.querySelector('#rim-light');
const faceSweep = document.querySelector('#face-sweep');
const aura = document.querySelector('#reveal-aura');
const trace = document.querySelector('#reveal-trace');
const cover = document.querySelector('#reveal-cover');
const detail = document.querySelector('#detail');
const detailCopy = document.querySelector('#detail-copy');
const collection = document.querySelector('#collection');
const controls = document.querySelector('#controls');
const back = document.querySelector('#back');
const received = document.querySelector('#received');
const app = document.querySelector('.app');
const emblem = document.querySelector('#emblem');
const title = document.querySelector('#achievement-title');
const description = document.querySelector('#achievement-description');
const closeupToggle = document.querySelector('#closeup-toggle');
const collectionTitle = document.querySelector('#collection-title');
const collectionSections = document.querySelector('#collection-sections');
const exportStatus = document.querySelector('#export-status');
const downloadBadge = document.querySelector('#download-badge');
const downloadCollection = document.querySelector('#download-collection');
const groups = [...document.querySelectorAll('.collection-switch button')];
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const shimmerToggle = document.querySelector('#shimmer-toggle');
const restAngle = -8;
const maxAngle = 24;
let angle = restAngle;
let drag = null;
let reveal = null;
let showcase = null;
let volume = null;
let volumePromise;
let shimmerEnabled = true;
let activeBadge;
let activeGroup = 'guest';
let renderedGroup;
let request = 0;
let openedFromCollection = false;
let galleryScroll = 0;
let exporting = false;

async function downloadExport(badge) {
  if (exporting) return;
  exporting = downloadBadge.disabled = downloadCollection.disabled = true;
  exportStatus.textContent = badge ? 'Загружаем GLB…' : 'Загружаем архив…';
  try {
    const { makeBadgeFile, makeCollectionFile } = await import('./export-glb.js?v=26');
    const blob = badge ? await makeBadgeFile(badge) : await makeCollectionFile();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = badge ? `gomeet-${badge.id}.glb` : 'gomeet-achievements-glb.zip';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    exportStatus.textContent = badge ? 'GLB готов' : 'Архив с 31 GLB готов';
  } catch (error) {
    console.error('Achievement export failed', error);
    exportStatus.textContent = 'Не удалось скачать. Попробуйте ещё раз.';
  } finally {
    exporting = downloadBadge.disabled = downloadCollection.disabled = false;
  }
}

downloadBadge.addEventListener('click', () => {
  if (activeBadge) downloadExport(activeBadge);
});
downloadCollection.addEventListener('click', () => downloadExport());

function routeUrl({ badge, group, enlarge = closeup }) {
  const url = new URL(location.href);
  url.search = '';
  url.searchParams.set('v', 'showcase-r26');
  if (badge) url.searchParams.set('badge', badge.id);
  if (group) url.searchParams.set('group', group);
  if (enlarge) url.searchParams.set('view', 'closeup');
  url.searchParams.set('finish', referenceFinish ? 'syntx' : 'base');
  return url;
}

function previewImage(badge) {
  return `assets/badges/previews/${badge.id}.webp?v=26`;
}

function makeGroup(title, items) {
  const section = document.createElement('section');
  section.className = 'collection-group';
  const heading = document.createElement('h2');
  heading.textContent = title;
  const grid = document.createElement('div');
  grid.className = 'achievement-grid';
  for (const badge of items) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'achievement-card';
    card.dataset.badge = badge.id;
    if (badge.legacy) card.setAttribute('aria-label', `${badge.name}, прежняя серия`);
    const image = new Image(105, 105);
    image.alt = '';
    image.loading = 'lazy';
    image.addEventListener('error', () => {
      if (badge.legacy && !badge.relief) image.classList.add('legacy-symbol');
      image.src = `assets/${badge.image}`;
    }, { once: true });
    image.src = previewImage(badge);
    const label = document.createElement('strong');
    label.textContent = badge.name;
    card.append(image, label);
    grid.append(card);
  }
  section.append(heading, grid);
  return section;
}

function renderCollection(group) {
  if (renderedGroup === group) return;
  renderedGroup = group;
  const localBadges = badges.filter(badge => badge.group === group);
  collectionSections.replaceChildren(
    makeGroup('Основная серия', localBadges.filter(badge => !badge.legacy)),
    makeGroup('Прежняя серия', localBadges.filter(badge => badge.legacy)),
  );
  if (group === 'guest') collectionSections.append(makeGroup('Архив рисунков', archiveBadges));
  for (const button of groups) button.setAttribute('aria-pressed', String(button.dataset.group === group));
  collection.scrollTop = 0;
}

function refreshMaterial() {
  token.dataset.idle = String(shimmerEnabled && !showcase && !drag && !reduce.matches &&
    !detail.hidden && !document.hidden && token.dataset.state === 'ready');
  shimmerToggle.disabled = reduce.matches;
  shimmerToggle.setAttribute('aria-pressed', String(shimmerEnabled && !reduce.matches));
  shimmerToggle.textContent = reduce.matches ? 'Блик отключён' : shimmerEnabled ? 'Остановить блик' : 'Включить блик';
  volume?.refresh();
}

const edge = document.querySelector('#coin-edge');
const segments = document.createDocumentFragment();
for (let index = 0; index < 64; index += 1) {
  const radians = index / 64 * Math.PI * 2;
  const segment = document.createElement('span');
  segment.className = 'edge-segment';
  segment.style.left = `${50 + Math.sin(radians) * 43.35}%`;
  segment.style.top = `${47.92 - Math.cos(radians) * 43.35}%`;
  segment.style.transform = `translate(-50%, -50%) rotateZ(${index / 64 * 360}deg) rotateX(90deg)`;
  segment.style.filter = `brightness(${.78 + .22 * Math.cos(radians - .4)})`;
  segments.append(segment);
}
edge.append(segments);

function setAngle(value) {
  angle = Math.max(-maxAngle, Math.min(maxAngle, value));
  rotor.style.setProperty('--yaw', `${angle}deg`);
  rotor.style.setProperty('--idle-yaw', `${Math.min(4.5, maxAngle - Math.abs(angle))}deg`);
  token.style.setProperty('--reflection-x', `${50 + angle / maxAngle * 28}%`);
  token.style.setProperty('--reflection-alpha', String(.14 + Math.abs(angle) / maxAngle * .1));
  token.style.setProperty('--rim-angle', `${-30 - angle * 2.1}deg`);
  token.style.setProperty('--rim-strength', String(.36 + Math.abs(angle) / maxAngle * .2));
  token.style.setProperty('--edge-specular', String(.08 + Math.abs(angle) / maxAngle * .18));
  const degrees = Math.round(angle);
  token.setAttribute('aria-valuenow', String(degrees));
  token.setAttribute('aria-valuetext', `Наклон ${degrees}°`);
  refreshMaterial();
}

function finishEntrance() {
  const previous = reveal;
  reveal = null;
  previous?.animations.forEach(animation => animation.cancel());
  token.querySelector('.showcase-preview')?.remove();
  entry.style.opacity = '1';
  token.dataset.state = 'ready';
  setAngle(angle);
}

function finishShowcase() {
  if (!showcase) return;
  const opening = showcase;
  showcase = null;
  opening.cancel();
  delete app.dataset.showcase;
  refreshMaterial();
}

function finishDrag() {
  const pointer = drag;
  drag = null;
  token.dataset.dragging = 'false';
  if (!pointer) return;
  if (token.hasPointerCapture(pointer.id)) token.releasePointerCapture(pointer.id);
  refreshMaterial();
}

function playEntrance() {
  if (detail.hidden || token.dataset.state === 'loading') return;
  finishDrag();
  finishShowcase();
  finishEntrance();
  setAngle(restAngle);
  received.textContent = activeBadge.archive ? 'Архив рисунков' : 'Достижение получено';
  const mode = document.querySelector('input[name="entrance"]:checked').value;
  token.dataset.entrance = mode;
  if (reduce.matches || typeof entry.animate !== 'function') return;

  token.dataset.state = 'appearing';
  const active = startReveal(mode, { entry, rotor, aura, trace, cover, light, faceSweep });
  reveal = active;
  token.dataset.duration = String(active.duration);
  active.primary.onfinish = () => {
    if (reveal === active) finishEntrance();
  };
  refreshMaterial();
}

token.addEventListener('pointerdown', event => {
  if (token.dataset.state === 'loading' || drag || (event.pointerType === 'mouse' && event.button !== 0)) return;
  const matrix = new DOMMatrix(getComputedStyle(rotor).transform);
  const currentAngle = Math.atan2(-matrix.m13, matrix.m11) * 180 / Math.PI;
  finishShowcase();
  finishEntrance();
  setAngle(currentAngle);
  token.dataset.pointerFocus = 'true';
  token.focus({ preventScroll: true });
  drag = { id: event.pointerId, x: event.clientX, initialAngle: angle };
  token.setPointerCapture(event.pointerId);
  token.dataset.dragging = 'true';
  refreshMaterial();
  event.preventDefault();
});

token.addEventListener('pointermove', event => {
  if (!drag || drag.id !== event.pointerId) return;
  setAngle(drag.initialAngle + (event.clientX - drag.x) / token.clientWidth * 60);
  event.preventDefault();
});

function endPointer(event) {
  if (drag?.id === event.pointerId) finishDrag();
}

token.addEventListener('pointerup', endPointer);
token.addEventListener('pointercancel', endPointer);
token.addEventListener('lostpointercapture', endPointer);
window.addEventListener('blur', finishDrag);

token.addEventListener('keydown', event => {
  if (token.dataset.state === 'loading') return;
  token.removeAttribute('data-pointer-focus');
  const steps = { ArrowRight: 3, ArrowUp: 3, ArrowLeft: -3, ArrowDown: -3 };
  if (!(event.key in steps) && event.key !== 'Home' && event.key !== 'End') return;
  event.preventDefault();
  finishShowcase();
  finishEntrance();
  if (event.key === 'Home') setAngle(restAngle);
  else if (event.key === 'End') setAngle(maxAngle);
  else setAngle(angle + steps[event.key]);
});

document.querySelector('#replay').addEventListener('click', playEntrance);
shimmerToggle.addEventListener('click', () => {
  shimmerEnabled = !shimmerEnabled;
  refreshMaterial();
});
document.querySelector('.variants').addEventListener('change', playEntrance);
function showCollection(group, focus = true) {
  request++;
  const returnTo = activeBadge;
  activeBadge = null;
  activeGroup = group;
  openedFromCollection = false;
  finishDrag();
  finishShowcase();
  finishEntrance();
  detail.hidden = true;
  controls.hidden = true;
  collection.hidden = false;
  back.disabled = true;
  app.dataset.screen = 'collection';
  renderCollection(group);
  refreshMaterial();
  if (focus) {
    const card = returnTo && collectionSections.querySelector(`[data-badge="${returnTo.id}"]`);
    if (card) collection.scrollTop = galleryScroll;
    (card || collectionTitle).focus({ preventScroll: true });
  }
}

function readyVolume(badge) {
  if (!volumePromise) {
    volumePromise = createToken3D({ canvas: document.querySelector('#token-volume'), token, rotor, detail,
      reducedMotion: reduce,
      revealTimeline: () => reveal ?? showcase, manualTilt: () => angle, closeup, badge, referenceFinish })
      .then(model => { volume = model; return model; })
      .catch(() => null);
  }
  return volumePromise;
}

async function showBadge(badge, { animate = false, focus = true, fromCollection = false, origin } = {}) {
  const update = ++request;
  finishShowcase();
  if (origin) galleryScroll = collection.scrollTop;
  const stage = origin && !reduce.matches && typeof entry.animate === 'function'
    ? prepareShowcase(collection, origin.querySelector('img')) : null;
  activeBadge = badge;
  activeGroup = badge.group;
  openedFromCollection = fromCollection;
  finishDrag();
  collection.hidden = !stage;
  detail.hidden = false;
  controls.hidden = false;
  back.disabled = false;
  app.dataset.screen = 'detail';
  detail.scrollTop = 0;
  token.dataset.renderer = 'css';
  token.dataset.group = badge.group;
  token.dataset.legacy = String(Boolean(badge.legacy && !badge.relief));
  token.dataset.badge = badge.id;
  token.setAttribute('aria-label', `Наклонить жетон «${badge.name}»`);
  emblem.hidden = false;
  emblem.onerror = () => {
    emblem.onerror = () => { emblem.hidden = true; };
    emblem.src = previewImage(badge);
  };
  emblem.src = `assets/${badge.image}`;
  title.textContent = badge.name;
  description.textContent = badge.description;
  received.textContent = badge.archive ? 'Архив рисунков' : 'Предпросмотр достижения';
  closeupToggle.href = routeUrl({ badge, enlarge: !closeup });
  closeupToggle.textContent = closeup ? 'Обычный вид' : 'Крупный план';
  finishEntrance();
  setAngle(restAngle);
  token.dataset.state = 'loading';
  refreshMaterial();
  if (focus) title.focus({ preventScroll: true });

  if (stage) {
    app.dataset.showcase = 'opening';
    const opening = startShowcase({ stage, token, entry, rotor, copy: detailCopy, received, controls, restAngle }, () => {
      if (showcase === opening) finishShowcase();
    });
    showcase = opening;
    // Paint the start of the flight before the first model builds its WebGL scene.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (update !== request) return;
  }

  let rendered = false;
  try {
    const model = await readyVolume(badge);
    if (update !== request) return;
    rendered = Boolean(await model?.setBadge(badge));
  } catch (error) {
    if (update === request) console.warn('Badge relief fallback', error);
  }
  if (update !== request) return;
  token.dataset.renderer = rendered ? 'webgl' : 'css';
  finishEntrance();
  refreshMaterial();
  if (animate) playEntrance();
}

back.addEventListener('click', () => {
  if (openedFromCollection) {
    history.back();
    return;
  }
  history.replaceState(null, '', routeUrl({ group: activeGroup }));
  showCollection(activeGroup);
});

for (const button of groups) {
  button.addEventListener('click', () => {
    history.replaceState(null, '', routeUrl({ group: button.dataset.group }));
    showCollection(button.dataset.group, false);
  });
}
collectionSections.addEventListener('click', event => {
  const card = event.target.closest('button[data-badge]');
  if (!card) return;
  const badge = badgeById.get(card.dataset.badge);
  history.pushState({ fromCollection: true }, '', routeUrl({ badge }));
  showBadge(badge, { fromCollection: true, origin: card });
});

function readRoute(initial = false) {
  const params = new URLSearchParams(location.search);
  const group = params.get('group');
  if (group === 'guest' || group === 'organizer') {
    showCollection(group, !initial);
    return;
  }
  const badge = badgeById.get(params.get('badge')) ?? defaultBadge;
  const fromCollection = Boolean(history.state?.fromCollection);
  const origin = !initial && fromCollection && !collection.hidden
    ? collectionSections.querySelector(`button[data-badge="${badge.id}"]`) : null;
  showBadge(badge, { animate: initial && (!params.has('badge') || params.get('play') === '1'), focus: !initial,
    fromCollection, origin });
}

reduce.addEventListener('change', event => {
  if (event.matches) {
    angle = restAngle;
    finishShowcase();
    if (token.dataset.state === 'loading') setAngle(angle);
    else finishEntrance();
  }
  refreshMaterial();
});

document.addEventListener('visibilitychange', refreshMaterial);
window.addEventListener('resize', finishShowcase);
window.addEventListener('popstate', () => readRoute());
readRoute(true);

