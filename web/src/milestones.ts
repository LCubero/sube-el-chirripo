import { camps } from './i18n.ts';
import { campAtStep } from './route.ts';

// James Kaiser, Hiking Chirripó; see the sourced route notes in .ld9/chirripo/README.md.
const facts = [
  ['La entrada del sendero está a 2 km del centro de San Gerardo de Rivas.', 'The trail entrance is 2 km from the center of San Gerardo de Rivas.'],
  ['El primer refugio está en el km 7,5. Tiene agua y baños.', 'The first shelter is at km 7.5. It has water and restrooms.'],
  ['Este es uno de los tramos más duros del sendero.', 'This is one of the hardest stretches of the trail.'],
  ['El nombre de esta cuesta habla de arrepentirse de haber empezado la subida.', 'The name of this slope refers to regretting the start of the climb.'],
  ['Aquí empieza el páramo. El albergue está a 5,5 km de la cima.', 'The páramo starts here. The lodge is 5.5 km from the summit.'],
  ['Este valle de páramo está en el último tramo hacia la cima.', 'This high mountain valley is on the final stretch to the summit.'],
  ['En días despejados, desde la cima se ven el Caribe y el Pacífico.', 'On clear days, you can see the Caribbean and the Pacific from the summit.'],
] as const;

export const routeMilestones = (step: number, language: 'es' | 'en') => camps.map(({ name, altitude }, i) => ({
  name, altitude, step: i * 2, current: i === campAtStep(step), fact: facts[i]?.[language === 'es' ? 0 : 1],
}));
