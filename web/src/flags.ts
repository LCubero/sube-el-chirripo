export const flagNames = ['ochre', 'lagoon', 'frailejon', 'paramo', 'mist', 'costaRica'] as const;
const colors = ['#e0b42a', '#81abe8', '#a7b58a', '#695941', '#e1ebf4', '#164288'];
export function flagColors(style: number) {
  const primary = colors[style] ?? colors[0];
  return style === 5 ? [primary, '#fafbfb', '#c32837'] : [primary, '#fafbfb'];
}
const svg = 'http://www.w3.org/2000/svg';

export function flagIcon(style: number) {
  const flag = document.createElementNS(svg, 'svg');
  flag.setAttribute('viewBox', '0 0 26 23');
  flag.setAttribute('aria-hidden', 'true');
  flag.classList.add('flag-icon');
  const path = (d: string, fill: string, stroke?: string) => {
    const node = document.createElementNS(svg, 'path');
    node.setAttribute('d', d);
    node.setAttribute('fill', fill);
    if (stroke) node.setAttribute('stroke', stroke);
    flag.append(node);
  };
  path('M3 21V2h21v13H3', flagColors(style)[0], '#13181a');
  if (style === 5) {
    path('M4 5h19v7H4z', '#fafbfb');
    path('M4 7h19v3H4z', '#c32837');
  }
  return flag;
}
