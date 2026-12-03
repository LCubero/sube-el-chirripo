export const SUMMIT_STEP = 12;
export const campAtStep = (step: number) => Math.floor(step / 2);

export const routeSteps = (current: number) => Array.from({ length: SUMMIT_STEP }, (_, index) => ({
  step: index + 1, current: current === index + 1,
}));

// Same arc-length midpoint for the marker, progress line and animations.
export function distanceAtStep(path: SVGPathElement, step: number) {
  const segments = path.getAttribute('d')!.split('Q');
  const prefix = (camp: number) => {
    if (camp === 0) return 0;
    const part = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    part.setAttribute('d', segments.slice(0, camp + 1).join('Q'));
    return part.getTotalLength();
  };
  const camp = campAtStep(step);
  const distance = prefix(camp);
  return step % 2 ? (distance + prefix(camp + 1)) / 2 : distance;
}

export function validateNick(input: string) {
  const nick = input.replace(/^ +| +$/g, '');
  return nick.length >= 3 && nick.length <= 16 && !/[^A-Za-z0-9 _-]/.test(nick) ? nick : null;
}
