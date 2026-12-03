import { artUrl } from './assets.ts';

// Array positions are the stored contract ids, not a presentation sort order.
export const flagNames = ['costaRica', 'flagSummits', 'flagForest', 'flagGoldenTree', 'flagFootprint', 'flagStar'] as const;
const banners = ['banner-0', 'banner-1', 'banner-2', 'banner-3', 'banner-4', 'banner-5'] as const;
const colors = ['#164288', '#81abe8', '#a7b58a', '#e0b42a', '#695941', '#e1ebf4'];

export function flagUrl(style: number) {
  return artUrl(banners[style] ?? banners[0]);
}

export function flagColors(style: number) {
  const primary = colors[style] ?? colors[0];
  return (banners[style] ?? banners[0]) === 'banner-0' ? [primary, '#fafbfb', '#c32837'] : [primary, '#fafbfb'];
}

export function flagIcon(style: number) {
  const flag = document.createElement('img');
  flag.className = 'flag-icon';
  flag.alt = '';
  flag.src = flagUrl(style);
  return flag;
}
