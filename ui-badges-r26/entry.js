import { badgeById } from './catalog.js?v=26';
import { startReveal } from './reveal.js';

const rotation = value => `rotateY(${value}deg) rotateX(-3deg)`;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const lockedFinish = 'grayscale(.55) opacity(.72)';
const turnEasing = 'cubic-bezier(.42,0,.56,1)';

function createPart(parent, styles) {
  const element = document.createElement('div');
  Object.assign(element.style, styles);
  parent.append(element);
  return element;
}

function mount(host, badgeId, appearance, flight) {
  const badge = badgeById.get(badgeId);
  if (!badge) return () => {};
  const token = document.createElement('div');
  Object.assign(token.style, { width: '100%', aspectRatio: '1', position: 'relative', perspective: '900px' });
  const assembling = appearance === 'assembly';
  const departure = !assembling ? flight?.departure : undefined;
  const supportsMotion = () => !reduce.matches && !!Element.prototype.animate;
  if (assembling && supportsMotion()) token.style.visibility = 'hidden';
  if (flight) flight.place(token);
  else host.append(token);
  token.dataset.renderer = 'css';
  token.dataset.group = badge.group;
  token.dataset.sourceCard = flight ? 'true' : 'false';
  const aura = createPart(token, { position: 'absolute', inset: '11%', borderRadius: '50%', opacity: '0', boxShadow: '0 0 50px #e8ae6e45' });
  const trace = createPart(token, { position: 'absolute', inset: '12%', borderRadius: '50%', opacity: '0', border: '1px solid #d3ac87' });
  const entry = createPart(token, { position: 'absolute', inset: '0' });
  const rotor = createPart(entry, { position: 'absolute', inset: '0', transform: assembling ? rotation(8) : 'none' });
  const cover = createPart(entry, { position: 'absolute', inset: '0', opacity: '0' });
  const light = createPart(entry, { position: 'absolute', inset: '0', opacity: '0' });
  const faceSweep = createPart(entry, { position: 'absolute', inset: '0', opacity: '0' });
  const preview = !assembling && flight?.preview;
  const img = preview || document.createElement('img');
  if (!preview) {
    img.alt = '';
    img.src = `/ui-badges-r26/assets/badges/previews/${badgeId}.webp`;
    Object.assign(img.style, { position: 'absolute', inset: '0', height: '100%', width: '100%', objectFit: 'contain',
      filter: assembling ? undefined : lockedFinish });
  }
  rotor.append(img);
  const canvas = document.createElement('canvas');
  Object.assign(canvas.style, { position: 'absolute', inset: '0', height: '100%', width: '100%', visibility: 'hidden' });
  if (!assembling) canvas.style.filter = lockedFinish;
  token.append(canvas);
  let timeline, model, idleMotion, idleTravel, angle = assembling ? 8 : 0, disposed = false;
  let started = false, loadingTimer = 0, fallbackFrame = 0;
  let entranceReady = !flight;
  let modelFailed = false;
  let fallbackParts;
  const animations = new Set();
  const stop = () => {
    for (const animation of animations) animation.cancel();
    animations.clear();
    idleMotion?.cancel();
    idleMotion = undefined;
    idleTravel?.cancel();
    idleTravel = undefined;
    timeline = undefined;
    token.dataset.idle = 'false';
    delete token.dataset.assembly;
    delete token.dataset.turn;
    cancelAnimationFrame(fallbackFrame);
    if (fallbackParts) Object.values(fallbackParts).forEach(part => part.remove());
    fallbackParts = undefined;
    img.style.visibility = model ? 'hidden' : 'visible';
  };
  const idle = () => {
    rotor.style.transform = rotation(angle);
    if (disposed || reduce.matches || !Element.prototype.animate) { model?.refresh(); return; }
    token.dataset.idle = 'true';
    const timing = { duration: 6400, iterations: Infinity, easing: 'ease-in-out' };
    idleMotion = rotor.animate([
      { transform: rotation(angle) }, { transform: rotation(Math.min(24, angle + 4.5)) },
      { transform: rotation(Math.max(-24, angle - 4.5)) }, { transform: rotation(angle) },
    ], timing);
    const travel = Math.min(6, Math.max(3, token.clientWidth * .0165));
    idleTravel = token.animate([0, travel, -travel, 0].map(x => ({ translate: `${x}px 0` })), timing);
    model?.refresh();
  };
  const finish = () => { stop(); token.dataset.phase = 'ready'; idle(); };

  function turnModel() {
    if (disposed || !model) return;
    token.dataset.turn = 'rotating';
    img.style.visibility = 'hidden';
    const duration = 720;
    const yaw = rotor.animate([
      { transform: rotation(angle) },
      { transform: rotation(360 + angle) },
    ], { duration, easing: departure ? 'cubic-bezier(.26,.12,.52,1)' : turnEasing, fill: 'both' });
    timeline = { frame() {
      const progress = Math.min(1, (yaw.currentTime ?? 0) / duration);
      const accent = Math.sin(progress * Math.PI);
      return { progress, engraving: 1, pitch: 5 + accent * 5, light: .22 * accent, sweep: progress };
    } };
    animations.add(yaw);
    yaw.onfinish = finish;
    model.refresh();
  }

  function present() {
    if (!model) {
      token.dataset.turn = 'tilting';
      const tilt = rotor.animate([
        { transform: rotation(angle) },
        { transform: rotation(angle - 15), offset: .44, easing: 'ease-in-out' },
        { transform: rotation(angle) },
      ], { duration: 500, easing: 'ease-in-out' });
      animations.add(tilt);
      tilt.onfinish = finish;
      return;
    }
    // Blend the stationary front faces before starting the WebGL turn.
    token.dataset.turn = 'aligning';
    token.dataset.renderer = 'webgl';
    canvas.style.visibility = 'visible';
    img.style.visibility = 'visible';
    const blendTiming = { duration: departure ? 72 : 120, fill: 'both' };
    const blend = canvas.animate([{ opacity: 0 }, { opacity: 1 }], blendTiming);
    const opacity = Number(getComputedStyle(img).opacity);
    const fade = img.animate([{ opacity }, { opacity: 0 }], blendTiming);
    animations.add(blend).add(fade);
    blend.onfinish = turnModel;
    model.refresh();
  }

  function drawFallbackAssembly() {
    if (!timeline || model || disposed || reduce.matches) return;
    if (!fallbackParts) {
      const masks = {
        base: 'radial-gradient(circle closest-side,transparent 82%,black 83% 100%)',
        rim: 'radial-gradient(circle closest-side,transparent 73%,black 74% 84%,transparent 85%)',
        inset: 'radial-gradient(circle closest-side,transparent 43%,black 44% 74%,transparent 75%)',
        emblem: 'radial-gradient(circle closest-side,black 44%,transparent 45%)',
      };
      fallbackParts = Object.fromEntries(Object.entries(masks).map(([name, mask]) => {
        const part = img.cloneNode();
        part.style.maskImage = mask;
        rotor.append(part);
        return [name, part];
      }));
      img.style.visibility = 'hidden';
    }
    const parts = timeline.frame().assembly;
    if (!parts) {
      delete token.dataset.assembly;
      Object.values(fallbackParts).forEach(part => part.remove());
      fallbackParts = undefined;
      img.style.visibility = 'visible';
      return;
    }
    token.dataset.assembly = 'separate';
    for (const [name, element] of Object.entries(fallbackParts)) {
      const pose = parts[name];
      if (!pose) continue;
      element.style.visibility = pose.visible === false ? 'hidden' : 'visible';
      element.style.transform = `translate(${(pose.x ?? 0) * 73}px,${-(pose.y ?? 0) * 73}px) rotate(${-(pose.roll ?? 0)}rad) scale(${pose.scale ?? 1})`;
    }
    fallbackFrame = requestAnimationFrame(drawFallbackAssembly);
  }

  function begin() {
    if (disposed || started || (!entranceReady && supportsMotion())) return;
    started = true;
    clearTimeout(loadingTimer);
    token.dataset.appearance = supportsMotion() ? appearance : 'still';
    token.dataset.phase = token.dataset.appearance === 'still' ? 'ready' : 'opening';
    token.style.visibility = '';
    if (token.dataset.appearance === 'still') { idle(); return; }
    if (assembling) {
      const descend = token.animate([
        { transform: 'translateY(-54px)', opacity: 0 },
        { transform: 'translateY(-24px)', opacity: 1, offset: .43 },
        { transform: 'translateY(0)' },
      ], { duration: 520, easing: 'cubic-bezier(.22,.65,.34,1)', fill: 'both' });
      animations.add(descend);
      timeline = startReveal('combined', { entry, rotor, aura, trace, cover, light, faceSweep });
      for (const item of timeline.animations) animations.add(item);
      timeline.primary.onfinish = finish;
      if (!model) drawFallbackAssembly();
      model?.refresh();
    } else present();
  }

  const onMotion = () => {
    if (reduce.matches) {
      if (!started) begin();
      stop();
      token.dataset.appearance = 'still';
      token.dataset.phase = 'ready';
      rotor.style.transform = rotation(angle);
    } else if (started && !timeline) idle();
    model?.refresh();
  };
  let originX = null;
  reduce.addEventListener('change', onMotion);
  token.style.touchAction = 'pan-y';
  token.addEventListener('pointerdown', event => { if (!reduce.matches && token.dataset.phase === 'ready') originX = event.clientX; });
  token.addEventListener('pointermove', event => {
    if (originX === null || timeline || reduce.matches) return;
    const dx = event.clientX - originX;
    if (Math.abs(dx) < 4) return;
    stop();
    angle = Math.max(-24, Math.min(24, dx / 3));
    rotor.style.transform = rotation(angle);
    model?.refresh();
  });
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  function release() { if (originX !== null) { originX = null; idle(); } }

  const pageOpened = flight?.pageOpened ?? Promise.resolve();
  const entrance = departure?.started ?? pageOpened;
  if (!supportsMotion()) begin();
  else {
    token.dataset.phase = 'loading';
    void entrance.then(() => {
      if (disposed || started) return;
      entranceReady = true;
      if (departure || model || modelFailed) begin();
      else loadingTimer = setTimeout(begin, assembling ? (flight ? 300 : 1500) : 420);
    });
  }

  const setup = departure ? undefined : pageOpened;
  if (assembling || supportsMotion()) void Promise.all([import('./token3d.js?v=26'), setup]).then(([{ createToken3D }]) => {
    if (disposed) return;
    return createToken3D({
      canvas, token, rotor, detail: host, reducedMotion: reduce, revealTimeline: () => timeline,
      manualTilt: () => angle, closeup: false, badge, referenceFinish: true, flightTurn: !!departure,
    });
  }).then(value => {
    if (!value) return;
    if (disposed || !host.isConnected) { value.dispose(); return; }
    model = value;
    if (assembling) {
      token.dataset.renderer = 'webgl';
      delete token.dataset.assembly;
      canvas.style.visibility = 'visible';
      img.style.visibility = 'hidden';
      if (fallbackParts) Object.values(fallbackParts).forEach(part => part.remove());
      fallbackParts = undefined;
    }
    canvas.addEventListener('webglcontextlost', () => {
      model = undefined;
      canvas.style.visibility = 'hidden';
      img.style.visibility = 'visible';
      if (assembling && token.dataset.appearance === 'assembly') drawFallbackAssembly();
      else if (started) finish();
    }, { once: true });
    model.refresh();
    departure?.start();
    if (!assembling && started && supportsMotion()) {
      // The preview may already be moving on a cold load. Promote it once
      // the model is ready instead of keeping the flat preview for this visit.
      stop();
      token.dataset.phase = 'opening';
      present();
    } else begin();
  }).catch(() => {
    modelFailed = true;
    token.dataset.renderer = 'css';
    departure?.start();
    begin();
  });

  return () => {
    disposed = true;
    stop();
    model?.dispose();
    clearTimeout(loadingTimer);
    reduce.removeEventListener('change', onMotion);
    window.removeEventListener('pointerup', release);
    window.removeEventListener('pointercancel', release);
    token.remove();
  };
}

window.dispatchEvent(new CustomEvent('gomeet:badge-renderer', { detail: mount }));
