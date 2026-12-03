import { flagColors } from './flags.ts';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const svg = 'http://www.w3.org/2000/svg';
function node<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>) {
  const element = document.createElementNS(svg, tag);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, String(value));
  return element;
}

const translate = (x: number, y: number) => `translate(${x}px, ${y}px)`;
function run(element: Element, frames: Keyframe[], duration: number, remove = false, easing = 'ease-out') {
  const animation = element.animate(frames, { duration, easing });
  if (remove) {
    const cleanup = () => element.remove();
    animation.onfinish = animation.oncancel = cleanup;
  }
  return animation;
}

// Each quadratic segment ends at the next camp. Measure its prefix on the same curve.
function lengthAt(path: SVGPathElement, camp: number) {
  const commands = path.getAttribute('d')!.split('Q');
  return camp === 0 ? 0 : node('path', { d: commands.slice(0, camp + 1).join('Q') }).getTotalLength();
}

export function animateMarker(scene: SVGSVGElement, from: number, to: number) {
  if (reduced() || from === to) return;
  const marker = scene.querySelector('[data-marker]');
  const path = scene.querySelector<SVGPathElement>('[data-trail-path]');
  if (!marker || !path) return;
  const start = lengthAt(path, from), end = lengthAt(path, to);
  const target = path.getPointAtLength(end);
  const frames = Array.from({ length: 25 }, (_, i) => {
    const point = path.getPointAtLength(start + (end - start) * i / 24);
    return { transform: translate(point.x - target.x, point.y - target.y) };
  });
  return run(marker, frames, to < from ? 300 : 480);
}

function effectsLayer(scene: SVGSVGElement) {
  const group = node('g', { 'data-effect': '', 'aria-hidden': 'true', 'pointer-events': 'none' });
  (scene.querySelector('#landscape-content') ?? scene).append(group);
  return group;
}

export function animateLandslide(scene: SVGSVGElement, from?: number) {
  if (reduced()) return;
  const marker = scene.querySelector<SVGGraphicsElement>('[data-marker]');
  if (!marker) return;
  const content = scene.querySelector('#landscape-content');
  if (content) run(content, [0, -4, 4, -3, 2, 0].map(x => ({ transform: translate(x, 0) })), 300);
  const { x, y, width, height } = marker.getBBox();
  const path = scene.querySelector<SVGPathElement>('[data-trail-path]');
  const origin = from !== undefined && path ? path.getPointAtLength(lengthAt(path, from)) : { x: x + width / 2, y: y + height / 2 };
  const group = effectsLayer(scene);
  for (let i = 0; i < 5; i++) {
    const stone = node('circle', { cx: origin.x, cy: origin.y, r: 2 + i % 3, fill: i % 2 ? '#cda686' : '#89715f' });
    group.append(stone);
    const fall = run(stone, [{ transform: translate(0, 0) }, { transform: translate((i - 2) * 12, 36 + i * 5), opacity: 0 }], 460, false, 'ease-in');
    if (i === 4) fall.onfinish = fall.oncancel = () => group.remove();
  }
}

export function animateSummit(scene: SVGSVGElement, style: number) {
  if (reduced()) return;
  const flag = scene.querySelector('[data-summit-flag]');
  if (flag) run(flag, [{ transform: translate(0, 16), opacity: 0 }, { transform: translate(0, 0), opacity: 1 }], 540);
  const group = effectsLayer(scene);
  const { width, height } = scene.viewBox.baseVal;
  const palette = flagColors(style);
  for (let i = 0; i < 24; i++) {
    const piece = node('rect', { x: width * (.08 + (i * 37 % 83) / 100), y: -16 - i % 6 * 7, width: 4, height: 7, rx: 1, fill: palette[i % palette.length] });
    group.append(piece);
    const fall = run(piece, [{ transform: translate(0, 0), opacity: .85 }, { transform: translate((i % 5 - 2) * 17, height * .74), opacity: 0 }], 850 + i * 15, false, 'linear');
    if (i === 23) fall.onfinish = fall.oncancel = () => group.remove();
  }
}

export function animateQuetzal(scene: SVGSVGElement) {
  if (reduced()) return;
  const group = effectsLayer(scene);
  const bird = node('svg', { x: -46, y: 22, width: 43, height: 26, viewBox: '0 0 43 26' });
  bird.append(
    node('path', { d: 'M28 12Q15 19 2 23Q15 23 28 15', fill: '#52bbaa' }),
    node('path', { d: 'M17 13Q26 6 33 9L37 12 42 13 36 15Q29 24 17 13', fill: '#24765f' }),
    node('path', { d: 'M28 17Q22 15 18 2Q29 5 32 13Z', fill: '#61c5a6' }),
    node('path', { d: 'M27 17Q33 18 36 14Q33 21 27 17', fill: '#cf4c53' }),
  );
  group.append(bird);
  const width = scene.viewBox.baseVal.width;
  run(group, [{ transform: translate(0, 7) }, { transform: translate(width * .5, -8) }, { transform: translate(width + 48, 0) }], 1500, true, 'linear');
}

export function showDie(die: SVGElement, face: number | 'rolling' | undefined) {
  const next = face === undefined ? '' : String(face);
  if (die.dataset.face === next) return;
  die.dataset.face = next;
  // The persistent icon occupies the same cell as the banner status icon.
  if (typeof face === 'number' && !reduced()) {
    run(die, [{ transform: 'rotate(-20deg) scale(.84)' }, { transform: 'rotate(0) scale(1)' }], 240);
  }
}
