import { describe, expect, it } from 'vitest';
import { shouldReduceMotion } from './preferences.ts';

describe('reduced motion', () => {
  it('follows the OS unless the player forces reduced motion', () => {
    expect(shouldReduceMotion(false, false)).toBe(false);
    expect(shouldReduceMotion(false, true)).toBe(true);
    expect(shouldReduceMotion(true, false)).toBe(true);
    expect(shouldReduceMotion(true, true)).toBe(true);
  });
});
