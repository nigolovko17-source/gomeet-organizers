const glide = 'cubic-bezier(.24, .62, .36, 1)';
const press = 'cubic-bezier(.5, 0, .77, .5)';
const settle = 'cubic-bezier(.18, .8, .38, 1)';

// Times are normalized to one reveal so light, relief and the DOM layers can
// follow the same clock even when a device skips a frame.
const profiles = {
  stamp: {
    duration: 1400,
    contact: .43,
    engraving: [.402, .65],
    drop: .24,
    poses: [
      [0, -5, .075, .075, 0], [.11, -11, .20, .24, 1],
      [.28, -14, .64, .69, 1], [.43, 3, 1.045, .938, 1],
      [.55, -3, .994, 1.025, 1], [.74, 0, 1, 1, 1], [1, 0, 1, 1, 1],
    ],
    yaw: [[0, -8], [1, -8]],
    pitch: 5,
    roll: 0,
  },
  turn: {
    duration: 1600,
    contact: .56,
    engraving: [.385, .61],
    drop: 0,
    poses: [
      [0, 24, .53, .53, 0], [.19, 3, .82, .82, 1],
      [.38, -9, .91, .91, 1], [.56, -3, 1.039, 1.039, 1],
      [.73, 1, .99, .99, 1], [.88, 0, 1, 1, 1], [1, 0, 1, 1, 1],
    ],
    yaw: [[0, -12], [.26, 9], [.38, 24], [.56, -17], [.72, -5], [.88, -8], [1, -8]],
    pitch: 15,
    roll: -12,
  },
  combined: {
    duration: 2160,
    contact: .64,
    engraving: [.48, .647],
    drop: .10,
    poses: [
      [0, 10, .85, .85, 0], [.09, 4, .89, .89, 1],
      [.41, -9, .95, .95, 1], [.60, -4, 1, 1, 1],
      [.64, 3, 1.026, .976, 1], [.695, -2, .997, 1.009, 1],
      [.82, 0, 1, 1, 1], [1, 0, 1, 1, 1],
    ],
    yaw: [[0, -11], [.35, 12], [.59, -14], [.664, -11], [.77, -6], [.87, -8], [1, -8]],
    pitch: 8,
    roll: -3,
  },
};

const range = (p, begin, end) => Math.min(1, Math.max(0, (p - begin) / (end - begin)));
const smooth = t => t * t * (3 - 2 * t);
const pulse = (p, center, rise, fall) => smooth(range(p, center - rise, center)) * (1 - smooth(range(p, center, center + fall)));

// Each piece takes its own arc. Position and angle reach the same rest pose
// in order, so swapping the lathed shell back to its continuous mesh is seamless.
const pieces = [
  { name: 'base', arrive: [0, .12], join: [.30, .53], offset: [-.43, -.31, -.38], turn: [-.49, -.53, -.37], scale: .67, arc: -.18 },
  { name: 'rim', arrive: [.08, .25], join: [.37, .585], offset: [.49, .38, -.05], turn: [-.74, .56, .61], scale: .73, arc: .18 },
  { name: 'inset', arrive: [.145, .305], join: [.40, .615], offset: [.51, -.45, .36], turn: [.64, -.48, -.54], scale: .62, arc: -.12 },
  { name: 'emblem', arrive: [.20, .33], join: [.425, .64], offset: [-.22, .70, .59], turn: [.35, -.66, -.52], scale: .76, arc: .14 },
];

function assemblyPose(progress) {
  const pose = {};
  for (const { name, arrive, join, offset, turn, scale, arc } of pieces) {
    const entry = smooth(range(progress, ...arrive));
    const alignment = smooth(range(progress, ...join));
    const separation = 1 - alignment;
    const curve = Math.sin(Math.PI * alignment) * arc;
    pose[name] = {
      visible: progress > arrive[0],
      x: offset[0] * separation + curve,
      y: offset[1] * separation,
      z: offset[2] * separation + curve * .35,
      pitch: turn[0] * separation,
      yaw: turn[1] * separation,
      roll: turn[2] * separation + curve,
      scale: (scale + (1 - scale) * alignment) * (.16 + .84 * entry),
    };
  }
  return pose;
}

export function startReveal(mode, { entry, rotor, aura, trace, cover, light, faceSweep }) {
  const profile = profiles[mode];
  const { duration, contact, engraving, drop } = profile;
  const animate = (element, frames) => element.animate(frames, { duration, easing: 'linear', fill: 'both' });
  const primary = animate(entry, profile.poses.map(([offset, y, xScale, yScale, opacity], index, poses) => ({
    offset,
    opacity,
    transform: `translateY(${y}px) scale(${xScale}, ${yScale})`,
    easing: poses[index + 1]?.[0] === contact ? press : offset >= contact ? settle : glide,
  })));
  const yaw = animate(rotor, profile.yaw.map(([offset, degrees]) => ({
    offset, transform: `rotateY(${degrees}deg) rotateX(-3deg)`, easing: offset < contact - .1 ? glide : settle,
  })));
  const illumination = animate(aura, [
    { offset: 0, opacity: 0, transform: 'scale(.58)' },
    { offset: contact - .15, opacity: .36, transform: 'scale(.84)' },
    { offset: contact, opacity: .86, transform: 'scale(1)' },
    { offset: Math.max(.76, contact + .15), opacity: .30, transform: 'scale(1.15)' },
    { offset: 1, opacity: 0, transform: 'scale(1.16)' },
  ]);
  const impression = animate(trace, [
    { offset: 0, opacity: 0, transform: 'scale(.67)' },
    { offset: contact - .018, opacity: 0, transform: 'scale(.84)' },
    { offset: contact + .035, opacity: mode === 'stamp' ? .74 : .49, transform: 'scale(1)' },
    { offset: contact + .225, opacity: 0, transform: 'scale(1.19)', easing: glide },
    { offset: 1, opacity: 0, transform: 'scale(1.21)' },
  ]);
  const blank = animate(cover, [
    { offset: 0, opacity: 1 }, { offset: engraving[0], opacity: 1 },
    { offset: engraving[1], opacity: 0 }, { offset: 1, opacity: 0 },
  ]);
  const rim = animate(light, [
    { offset: 0, opacity: 0, transform: 'rotateZ(-105deg)' },
    { offset: contact - .07, opacity: 0, transform: 'rotateZ(-105deg)' },
    { offset: contact + .055, opacity: .8, transform: 'rotateZ(-44deg)' },
    { offset: .86, opacity: 0, transform: 'rotateZ(135deg)' },
    { offset: 1, opacity: 0, transform: 'rotateZ(135deg)' },
  ]);
  const sweep = animate(faceSweep, [
    { offset: 0, opacity: 0, backgroundPosition: '100% 50%' },
    { offset: engraving[0], opacity: 0, backgroundPosition: '100% 50%' },
    { offset: contact + .092, opacity: .5, backgroundPosition: '56% 50%' },
    { offset: .89, opacity: 0, backgroundPosition: '6% 50%' },
    { offset: 1, opacity: 0, backgroundPosition: '6% 50%' },
  ]);

  return {
    primary,
    duration,
    animations: [primary, yaw, illumination, impression, blank, rim, sweep],
    frame() {
      const p = Math.min(1, Math.max(0, (primary.currentTime ?? 0) / duration));
      const emerging = smooth(range(p, ...engraving));
      const accent = pulse(p, contact + .045, .17, .245);
      const lean = pulse(p, contact - .10, .34, .32);
      const compression = pulse(p, contact, .105, .13) * drop;
      const assembling = mode === 'combined';
      return {
        progress: p,
        engraving: assembling ? 1 : emerging,
        assembly: assembling && p < contact ? assemblyPose(p) : null,
        pullback: assembling ? 1.44 * (1 - smooth(range(p, .30, contact))) : 0,
        thickness: 1 - compression,
        pitch: 5 + profile.pitch * lean - 5 * accent,
        roll: profile.roll * lean + 3 * accent,
        shadow: assembling ? smooth(range(p, contact, contact + .065)) : 1,
        light: accent,
        sweep: smooth(range(p, contact - .122, contact + .27)),
      };
    },
  };
}
