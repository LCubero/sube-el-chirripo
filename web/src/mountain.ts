import { artUrl } from './assets.ts';
import { campAtStep, distanceAtStep, setRouteDistances, SUMMIT_STEP } from './route.ts';
import { flagUrl } from './flags.ts';

const NS = 'http://www.w3.org/2000/svg';
function add<K extends keyof SVGElementTagNameMap>(parent: Element, tag: K, attrs: Record<string, string | number>, text?: string) {
  const element = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, String(value));
  if (text !== undefined) element.textContent = text;
  parent.append(element);
  return element;
}

// The atlas and the gpt-07 trail trace use the same 1000 × 563 frame.
// The even trace anchors are milestones; odd steps bisect the intervening arc lengths.
const start = 'M128 512';
const legs = [
  'C152 503 175 505 202 514 Q215 519 221 504 T253 486',
  'C282 478 263 464 297 458 S364 458 384 444',
  'C418 423 389 413 409 399 S458 377 482 370',
  'Q503 362 471 348 C449 338 513 332 514 316',
  'Q499 305 536 302 C560 301 547 290 583 285',
  'C602 284 623 285 628 275 S656 263 663 252',
  'C674 239 630 245 610 251 S578 248 556 258',
  'C534 269 511 256 528 250 Q546 242 515 237 T481 230',
  'C504 225 528 232 543 215 S579 200 568 194 Q561 189 586 185',
  'C609 175 635 184 657 175 S708 170 718 158',
  'C743 148 768 150 782 136 Q799 128 776 126 C761 119 800 116 790 105 S799 94 798 83',
  'Q807 70 790 69 C777 68 790 59 776 54 T753 41',
];
const svg = document.querySelector<SVGSVGElement>('#landscape')!;
const route = svg.querySelector('#route')!;
svg.querySelector('image')!.setAttribute('href', artUrl('atlas'));
const d = [start, ...legs].join(' ');
const path = add(route, 'path', { d, 'data-trail-path': '', class: 'route-underlay' });
setRouteDistances(path, start, legs);
add(route, 'path', { d, class: 'route-line' });
const walkedEdge = add(route, 'path', { d, class: 'route-walked-edge' });
const progress = add(route, 'path', { d, class: 'route-progress' });
const stops = add(route, 'g', {});
let previous = '';
let step = 0;
let names: readonly string[] = [];
let openStop: (index: number) => void;
let flagStyle: number | undefined;

export function renderMountain(nextStep: number, style: number | undefined, description: string, milestoneNames: readonly string[], activate: (index: number) => void) {
  names = milestoneNames;
  openStop = activate;
  step = nextStep;
  flagStyle = style;
  svg.querySelector('#map-desc')!.textContent = description;
  draw();
}

function draw() {
  const width = svg.clientWidth;
  if (!width) return;
  const key = `${width}/${step}/${flagStyle}/${names.join()}`;
  if (key === previous) return;
  previous = key;
  const unit = 1000 / width;
  const distance = distanceAtStep(path, step);
  // Keep dash lengths in atlas units; convert only the stroke widths to screen pixels.
  for (const [stroke, pixels] of [[walkedEdge, 6], [progress, 4]] as const) {
    stroke.setAttribute('stroke-dasharray', `${distance} ${path.getTotalLength()}`);
    stroke.setAttribute('stroke-width', String(pixels * unit));
    stroke.setAttribute('visibility', step > 0 ? 'visible' : 'hidden');
  }
  const focusedStop = document.activeElement?.getAttribute('data-stop');
  stops.replaceChildren();

  function stop(index: number, current: boolean) {
    const { x, y } = path.getPointAtLength(distanceAtStep(path, index));
    const showNumber = current || index % 2 === 0;
    const marker = current ? add(stops, 'g', { 'data-marker': '', 'data-step': step, 'data-camp': campAtStep(step) }) : stops;
    const group = add(marker, 'g', { transform: `translate(${x} ${y}) scale(${unit})` });
    if (index % 2 === 0) {
      group.setAttribute('data-stop', String(index));
      group.setAttribute('role', 'button');
      group.setAttribute('tabindex', '0');
      group.setAttribute('aria-haspopup', 'dialog');
      group.setAttribute('aria-label', names[index / 2]);
      add(group, 'circle', { r: 14, class: 'route-stop-target' });
      const activate = () => { group.focus(); openStop(index / 2); };
      group.addEventListener('click', activate);
      group.addEventListener('keydown', event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        activate();
      });
    } else group.setAttribute('aria-hidden', 'true');
    add(group, 'circle', { r: showNumber ? 9 : 3, class: 'route-step', 'data-route-step': index,
      'data-current': String(current), 'data-passed': String(index < step) });
    if (showNumber) add(group, 'text', { class: 'route-number', 'text-anchor': 'middle', y: 4 }, String(index));
    if (current) add(group, 'path', { class: 'route-pointer', d: index === SUMMIT_STEP ? 'M-5 14H5L0 9Z' : 'M-5 -14H5L0 -9Z' });
  }

  for (let i = 0; i <= SUMMIT_STEP; i++) stop(i, i === step);
  if (focusedStop !== null && focusedStop !== undefined) {
    stops.querySelector<SVGGElement>(`[data-stop="${focusedStop}"]`)?.focus();
  }
  const peak = path.getPointAtLength(distanceAtStep(path, SUMMIT_STEP));
  add(stops, 'image', {
    class: 'flag-icon', 'data-summit-flag': '', 'aria-hidden': 'true',
    href: flagUrl(flagStyle ?? 0), preserveAspectRatio: 'xMidYMid meet',
    // Keep the banner next to the summit dot with clearance from the atlas edge.
    x: peak.x + 13 * unit, y: Math.max(6 * unit, peak.y - 28 * unit),
    width: 24 * unit, height: 34 * unit,
  });
}

new ResizeObserver(draw).observe(svg);
