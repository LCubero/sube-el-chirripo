export type Screen = 'home' | 'game' | 'cards' | 'ranking' | 'profile' | 'guide';
export type Destination = Screen;

export const initialScreen: Screen = 'home';

export function navigate(screen: Screen, destination: Destination): Screen {
  return destination ?? screen;
}
