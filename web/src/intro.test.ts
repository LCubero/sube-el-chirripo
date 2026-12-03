import { describe, expect, it } from 'vitest';
import { moveIntroStep } from './intro.ts';

describe('ascent guide navigation', () => {
  it('allows button and arrow navigation without wrapping', () => {
    expect(moveIntroStep(0, 'next')).toBe(1);
    expect(moveIntroStep(1, 'ArrowRight')).toBe(2);
    expect(moveIntroStep(2, 'ArrowRight')).toBe(2);
    expect(moveIntroStep(2, 'previous')).toBe(1);
    expect(moveIntroStep(1, 'ArrowLeft')).toBe(0);
    expect(moveIntroStep(0, 'ArrowLeft')).toBe(0);
  });

  it('supports Home and End but leaves unrelated keystrokes alone', () => {
    expect(moveIntroStep(2, 'Home')).toBe(0);
    expect(moveIntroStep(0, 'End')).toBe(2);
    expect(moveIntroStep(1, 'Tab')).toBeUndefined();
  });
});
