const travelMs = 680;
const turnMs = 860;
const glide = 'cubic-bezier(.21, .65, .28, 1)';
const soften = 'cubic-bezier(.22, .65, .34, 1)';

export function prepareShowcase(collection, image) {
  if (!image?.naturalWidth) return null;
  const from = image.getBoundingClientRect();
  const gallery = collection.getBoundingClientRect();
  if (!from.width || !gallery.width) return null;

  const thumbnail = new Image();
  thumbnail.alt = '';
  thumbnail.src = image.currentSrc || image.src;
  thumbnail.className = 'showcase-preview';
  thumbnail.setAttribute('aria-hidden', 'true');

  const scroll = collection.scrollTop;
  for (const key of ['left', 'top', 'width', 'height']) {
    collection.style.setProperty(`--showcase-${key}`, `${gallery[key]}px`);
  }
  collection.dataset.showcaseLayer = '';
  collection.inert = true;
  collection.scrollTop = scroll;
  image.classList.add('showcase-source');

  let released = false;
  return {
    from, thumbnail, collection,
    releaseGallery() {
      if (released) return;
      released = true;
      collection.hidden = true;
      collection.inert = false;
      delete collection.dataset.showcaseLayer;
      for (const key of ['left', 'top', 'width', 'height']) collection.style.removeProperty(`--showcase-${key}`);
      image.classList.remove('showcase-source');
    },
  };
}

export function startShowcase({ stage, token, entry, rotor, copy, received, controls, restAngle }, onFinish) {
  const { from, thumbnail, collection, releaseGallery } = stage;
  const to = token.getBoundingClientRect();
  const animations = [];
  const animate = (element, frames, duration, delay = 0, easing = soften) => {
    const animation = element.animate(frames, { duration, delay, easing, fill: 'both' });
    animations.push(animation);
    return animation;
  };

  const flight = document.createElement('div');
  flight.className = 'token showcase-flight';
  flight.dataset.group = token.dataset.group;
  flight.setAttribute('aria-hidden', 'true');
  for (const key of ['left', 'top', 'width', 'height']) flight.style[key] = `${to[key]}px`;
  // Carry the same renderer through the transition and back into the detail view.
  rotor.querySelector('.coin-front').append(thumbnail);
  flight.append(entry);
  document.body.append(flight);
  const x = from.left + from.width / 2 - to.left - to.width / 2;
  const y = from.top + from.height / 2 - to.top - to.height / 2;
  animate(flight, [
    { transform: `translate(${x}px, ${y}px) scale(${from.width / to.width})`, easing: glide },
    { transform: 'translate(0px, 0px) scale(1)' },
  ], travelMs, 0, 'linear');
  const galleryFade = animate(collection, [{ opacity: 1 }, { opacity: 0 }], 340, 56);
  galleryFade.onfinish = releaseGallery;
  const copyFrames = [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'translateY(0px)' }];
  animate(copy, copyFrames, 280, 432);
  animate(received, [{ opacity: 0 }, { opacity: 1 }], 260, 432);
  animate(controls, [{ opacity: 0 }, { opacity: 1 }], 240, 550);

  const tilt = degrees => `rotateY(${degrees}deg) rotateX(-3deg)`;
  const rotation = animate(rotor, [
    { transform: tilt(restAngle) },
    { transform: tilt(restAngle), offset: .1, easing: 'cubic-bezier(.53, .04, .74, .73)' },
    { transform: tilt(90), offset: .34 },
    { transform: tilt(180), offset: .53 },
    { transform: tilt(270), offset: .71, easing: soften },
    { transform: tilt(restAngle + 363), offset: .95, easing: 'ease-in-out' },
    { transform: tilt(restAngle + 360) },
  ], turnMs, 0, 'linear');
  rotation.onfinish = onFinish;

  return {
    frame() {
      const progress = Math.min(1, (rotation.currentTime ?? 0) / turnMs);
      const accent = Math.sin(Math.PI * progress);
      return { progress, engraving: 1, pitch: 5 + accent * 6, roll: -2 * accent,
        light: .36 * accent, sweep: progress };
    },
    cancel() {
      animations.forEach(animation => animation.cancel());
      if (token.dataset.state !== 'loading') thumbnail.remove();
      token.append(entry);
      flight.remove();
      releaseGallery();
    },
  };
}
