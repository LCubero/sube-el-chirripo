export const SUMMIT_STEP = 12;
export const campAtStep = (step: number) => Math.floor(step / 2);

export const routeSteps = (current: number) => Array.from({ length: SUMMIT_STEP }, (_, index) => ({
  step: index + 1, current: current === index + 1,
}));

const routeDistances = new WeakMap<SVGPathElement, number[]>();

export function setRouteDistances(path: SVGPathElement, start: string, legs: string[]) {
  const part = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const distances = [0];
  for (let end = 2; end <= legs.length; end += 2) {
    part.setAttribute('d', [start, ...legs.slice(0, end)].join(' '));
    distances.push(part.getTotalLength());
  }
  routeDistances.set(path, distances);
}

// Same arc-length midpoint for the marker, progress line and animations.
export function distanceAtStep(path: SVGPathElement, step: number) {
  const distances = routeDistances.get(path)!;
  const camp = campAtStep(step);
  return step % 2 ? (distances[camp] + distances[camp + 1]) / 2 : distances[camp];
}

export function validateNick(input: string) {
  const nick = input.replace(/^ +| +$/g, '');
  return nick.length >= 3 && nick.length <= 16 && !/[^A-Za-z0-9 _-]/.test(nick) ? nick : null;
}
