import { expect, test } from 'vitest';
import { artUrl, artNames } from './assets.ts';

const files = import.meta.glob('/public/img/*.webp');

test('the painted art catalog matches the public WebPs and uses the app base', () => {
  expect(artNames.map(name => `/public/img/${name}.webp`).sort()).toEqual(Object.keys(files).sort());
  expect(artUrl('hero')).toBe(`${import.meta.env.BASE_URL}img/hero.webp`);
});
