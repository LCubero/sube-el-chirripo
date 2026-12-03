import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSound } from './sound.ts';
import { animateMarker, animateLandslide, animateSummit, animateQuetzal, showDie } from './effects.ts';

afterEach(() => vi.unstubAllGlobals());

function storage() {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
}

describe('sound preference', () => {
  it('starts off and never constructs audio while off', () => {
    storage();
    const context = vi.fn();
    vi.stubGlobal('AudioContext', context);
    const sound = createSound();
    expect(sound.enabled).toBe(false);
    sound.unlock();
    for (const cue of ['click', 'dice', 'slide', 'summit', 'bird'] as const) sound.play(cue);
    expect(context).not.toHaveBeenCalled();
  });

  it('unlocks audio once on a subsequent gesture when enabled', () => {
    storage();
    const context = vi.fn(function () {
      return { state: 'running', createGain: () => ({ gain: { value: 0 }, connect() {} }) };
    });
    vi.stubGlobal('AudioContext', context);
    const sound = createSound();
    sound.toggle();
    sound.play('click');
    expect(context).not.toHaveBeenCalled();
    sound.unlock();
    sound.unlock();
    expect(context).toHaveBeenCalledTimes(1);
  });

  it('persists both toggle states without creating audio', () => {
    storage();
    const context = vi.fn();
    vi.stubGlobal('AudioContext', context);
    const sound = createSound();
    sound.toggle();
    expect(createSound().enabled).toBe(true);
    sound.toggle();
    expect(createSound().enabled).toBe(false);
    expect(context).not.toHaveBeenCalled();
  });
});

it('skips all motion effects and applies the die face instantly under reduced motion', () => {
  vi.stubGlobal('document', { documentElement: { dataset: { motion: 'reduce' } } });
  const animate = vi.fn();
  const append = vi.fn();
  const die = { dataset: {}, animate } as unknown as SVGElement;
  const scene = { animate, append } as unknown as SVGSVGElement;
  animateMarker(scene, 1, 3);
  animateLandslide(scene);
  animateSummit(scene, 5, { animate } as unknown as HTMLElement);
  animateQuetzal(scene, false);
  showDie(die, 'rolling');
  showDie(die, 6);
  expect(die.dataset.face).toBe('6');
  expect(animate).not.toHaveBeenCalled();
  expect(append).not.toHaveBeenCalled();
});
