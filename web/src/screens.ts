export type Screen = 'home' | 'game' | 'cards';
export type Destination = Screen | 'ranking' | 'profile' | 'guide';

export const initialScreen: Screen = 'home';

export function navigate(screen: Screen, destination: Destination): Screen {
  return destination === 'home' || destination === 'game' || destination === 'cards' ? destination : screen;
}
