export type Screen = 'home' | 'game';
export type Destination = Screen | 'cards' | 'ranking' | 'profile' | 'guide';

export const initialScreen: Screen = 'home';

export function navigate(screen: Screen, destination: Destination): Screen {
  return destination === 'home' || destination === 'game' ? destination : screen;
}
