export const artNames = [
  'hero', 'cover', 'atlas', 'avatar', 'card-back', 'hiker', 'flag-scene',
  'card-0', 'card-1', 'card-2', 'card-3', 'card-4', 'card-5', 'card-6',
  'scene-0', 'scene-1', 'scene-2', 'scene-3', 'scene-4', 'scene-5', 'scene-6',
  'banner-0', 'banner-1', 'banner-2', 'banner-3', 'banner-4', 'banner-5',
  'dice', 'rocks', 'feathers', 'crest-cyan', 'crest-blue', 'crest-silver', 'laurel',
] as const;

export type ArtName = typeof artNames[number];

export function artUrl(name: ArtName): string {
  return `${import.meta.env.BASE_URL}img/${name}.webp`;
}
