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

  it('makes Ranking, Perfil and Guía destinations from every existing screen', () => {
    for (const destination of ['ranking', 'profile', 'guide'] as const) {
      expect(navigate('game', destination)).toBe(destination);
      expect(navigate('home', destination)).toBe(destination);
      expect(navigate('cards', destination)).toBe(destination);
    }
  });
});
