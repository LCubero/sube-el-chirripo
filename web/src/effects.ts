import { distanceAtStep } from './route.ts';
import { flagColors } from './flags.ts';

const reduced = () => document.documentElement.dataset.motion === 'reduce';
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

export function animateMarker(scene: SVGSVGElement, from: number, to: number) {
  if (reduced() || from === to) return;
  const marker = scene.querySelector('[data-marker]');
  const path = scene.querySelector<SVGPathElement>('[data-trail-path]');
  if (!marker || !path) return;
  const start = distanceAtStep(path, from), end = distanceAtStep(path, to);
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
  const origin = from !== undefined && path ? path.getPointAtLength(distanceAtStep(path, from)) : { x: x + width / 2, y: y + height / 2 };
  const group = effectsLayer(scene);
  for (let i = 0; i < 5; i++) {
    const stone = node('circle', { cx: origin.x, cy: origin.y, r: 2 + i % 3, fill: i % 2 ? '#cda686' : '#89715f' });
    group.append(stone);
    const fall = run(stone, [{ transform: translate(0, 0) }, { transform: translate((i - 2) * 12, 36 + i * 5), opacity: 0 }], 460, false, 'ease-in');
    if (i === 4) fall.onfinish = fall.oncancel = () => group.remove();
  }
}

export function animateSummit(scene: SVGSVGElement, style: number, dialogFlag: HTMLElement) {
  if (reduced()) return;
  run(dialogFlag, [{ transform: 'translateY(18px) scale(.75)', opacity: .25 }, { transform: 'translateY(0) scale(1)', opacity: 1 }], 550);
  const flag = scene.querySelector('[data-summit-flag]');
  if (flag) run(flag, [{ transform: translate(0, 16), opacity: 0 }, { transform: translate(0, 0), opacity: 1 }], 540);
  void celebrate(dialogFlag, flagColors(style));
}

/** Confetti in the flag colours, drawn above the summit dialog (its own canvas lives in the top layer). */
async function celebrate(dialogFlag: HTMLElement, colors: string[]) {
  const dialog = dialogFlag.closest('dialog');
  if (!dialog?.open) return;
  let canvas: HTMLCanvasElement | undefined;
  try {
    const { default: confetti } = await import('canvas-confetti');
    // The player may have closed the summit dialog while the module loaded.
    if (!dialog.open || reduced()) return;
    canvas = document.createElement('canvas');
    canvas.className = 'summit-confetti';
    canvas.setAttribute('aria-hidden', 'true');
    dialog.append(canvas);
    const fire = confetti.create(canvas, { resize: true, disableForReducedMotion: true });
    dialog.addEventListener('close', () => fire.reset(), { once: true });
    const box = dialogFlag.getBoundingClientRect();
    const origin = { x: (box.left + box.width / 2) / innerWidth, y: (box.top + box.height / 2) / innerHeight };
    const burst = { colors, origin, ticks: 160, scalar: .9, disableForReducedMotion: true };
    await Promise.all([
      fire({ ...burst, particleCount: 70, spread: 75, startVelocity: 38 }),
      fire({ ...burst, particleCount: 40, spread: 120, startVelocity: 26, decay: .92 }),
    ]);
    fire.reset();
  } catch { /* Celebration is optional. */ }
  finally { canvas?.remove(); }
}

export function animateQuetzal(scene: SVGSVGElement, shiny: boolean) {
  if (reduced()) return;
  const group = effectsLayer(scene);
  const { width, height } = scene.viewBox.baseVal;
  const size = Math.min(126, width * .29);
  const bird = node('svg', { x: width * .59, y: height * .44, width: size, height: size * .61, viewBox: '0 0 43 26', class: shiny ? 'shiny-bird' : 'sighted-bird' });
  bird.append(
    node('path', { d: 'M28 12Q15 19 2 23Q15 23 28 15', fill: shiny ? 'currentColor' : '#52bbaa' }),
    node('path', { d: 'M17 13Q26 6 33 9L37 12 42 13 36 15Q29 24 17 13', fill: '#24765f' }),
    node('path', { d: 'M28 17Q22 15 18 2Q29 5 32 13Z', fill: shiny ? 'currentColor' : '#61c5a6' }),
    node('path', { d: 'M27 17Q33 18 36 14Q33 21 27 17', fill: '#cf4c53' }),
  );
  group.append(bird);
  if (shiny) for (const [x, y] of [[7, 5], [34, 3], [40, 20], [13, 16]]) {
    bird.append(node('path', { d: 'M' + x + ' ' + (y - 3) + 'l1 2 2 1-2 1-1 2-1-2-2-1 2-1Z', fill: 'currentColor' }));
  }
  run(group, [{ transform: translate(-size, 12), opacity: 0 }, { transform: translate(0, -12), opacity: 1, offset: .25 },
    { transform: translate(size * .2, -18), opacity: 1, offset: .8 }, { transform: translate(size * .55, -32), opacity: 0 }], 600, true);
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
