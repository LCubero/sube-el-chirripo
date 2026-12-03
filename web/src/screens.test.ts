import { describe, expect, it } from 'vitest';
import { initialScreen, navigate } from './screens.ts';

describe('screen navigation', () => {
  it('starts at Inicio and switches between Inicio and Juego', () => {
    expect(initialScreen).toBe('home');
    expect(navigate('home', 'game')).toBe('game');
    expect(navigate('game', 'home')).toBe('home');
    expect(navigate('game', 'cards')).toBe('cards');
    expect(navigate('cards', 'home')).toBe('home');
  });

  it('keeps the current screen behind a temporary panel', () => {
    for (const panel of ['ranking', 'profile', 'guide'] as const) {
      expect(navigate('game', panel)).toBe('game');
      expect(navigate('home', panel)).toBe('home');
      expect(navigate('cards', panel)).toBe('cards');
    }
  });
});
