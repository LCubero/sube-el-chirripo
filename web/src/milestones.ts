import { camps } from './i18n.ts';
import { campAtStep } from './route.ts';

type Copy = readonly [es: string, en: string];
const sources = {
  sinac: {
    label: ['SINAC · Senderos del parque', 'SINAC · Park trails'],
    href: 'https://sinac.go.cr/ES/ac/aclap/pnch/Paginas/default.aspx',
  },
  ict: {
    label: ['ICT · Mapa del parque', 'ICT · Park map'],
    href: 'https://www.visitcostarica.com/sites/default/files/legacy/pdf/5_PN%20Chirripo.pdf',
  },
  kaiser: {
    label: ['James Kaiser · Recorrido a la cumbre', 'James Kaiser · Hiking Chirripó'],
    href: 'https://jameskaiser.com/costa-rica-guide/hiking-chirripo/',
  },
} satisfies Record<string, { label: Copy; href: string }>;

// Adapted from gpt-09; verification and omitted claims are in .ld9/chirripo/README.md.
const places: ReadonlyArray<{ name?: string; fact: Copy; chip: Copy; refs: (keyof typeof sources)[] }> = [
  { name: 'San Gerardo de Rivas', chip: ['Salida', 'Trail start'], refs: ['sinac'], fact: [
    'Desde esta comunidad de Pérez Zeledón se accede al sendero principal. SINAC indica 14,5 km desde San Gerardo hasta Base Crestones.',
    'The main trail is reached from this community in Pérez Zeledón. SINAC lists 14.5 km from San Gerardo to Base Crestones.',
  ] },
  { name: 'Refugio Llano Bonito', chip: ['km 7,5', 'km 7.5'], refs: ['kaiser'], fact: [
    'El refugio se encuentra en el primer tramo de la subida, cerca del kilómetro 7,5. Más adelante vienen la Cuesta del Agua y Monte Sin Fe.',
    'The shelter is on the first stretch of the climb, near kilometer 7.5. Cuesta del Agua and Monte Sin Fe come later.',
  ] },
  { chip: ['3\u202f200 m', '3\u202f200 m'], refs: ['ict'], fact: [
    'El mapa del Instituto Costarricense de Turismo sitúa este punto a 3 200 m sobre el nivel del mar. Es uno de los sectores de subida antes del albergue.',
    'The Costa Rican Tourism Board map puts this point at 3,200 m above sea level. It is one of the uphill stretches before the lodge.',
  ] },
  { chip: ['Sendero principal', 'Main trail'], refs: ['ict'], fact: [
    'El mapa del parque señala Los Arrepentidos y El Último Paso en el sendero principal hacia Base Crestones.',
    'The park map marks Los Arrepentidos and El Último Paso on the main trail toward Base Crestones.',
  ] },
  { chip: ['3\u202f393 m', '3\u202f393 m'], refs: ['sinac'], fact: [
    'Aquí está el albergue. SINAC sitúa la base a 3 393 m sobre el nivel del mar y señala 5,1 km de sendero desde aquí hasta el cerro Chirripó.',
    'This is where the lodge stands. SINAC puts the base at 3,393 m above sea level and lists 5.1 km of trail from here to Cerro Chirripó.',
  ] },
  { chip: ['3\u202f500 m', '3\u202f500 m'], refs: ['ict'], fact: [
    'A 2,3 km del albergue se abre un circo glaciar: una cuenca rodeada por paredes rocosas en forma de herradura. El ICT lo sitúa a 3 500 m sobre el nivel del mar.',
    'A glacial cirque opens up 2.3 km from the lodge: a basin surrounded by horseshoe-shaped rock walls. The tourism board puts it at 3,500 m above sea level.',
  ] },
  { name: 'Cerro Chirripó', chip: ['3\u202f820 m', '3\u202f820 m'], refs: ['sinac'], fact: [
    'Es la cumbre más alta de Costa Rica. La ficha de SINAC indica 3 820 m sobre el nivel del mar.',
    'This is Costa Rica’s highest peak. SINAC lists it at 3,820 m above sea level.',
  ] },
];

export const routeMilestones = (step: number, language: 'es' | 'en') => camps.map(({ name, altitude }, i) => {
  const place = places[i];
  const lang = language === 'es' ? 0 : 1;
  return { name, title: place.name ?? name, altitude, step: i * 2, current: i === campAtStep(step),
    fact: place.fact[lang], chip: place.chip[lang], sources: place.refs.map(key => ({
      label: sources[key].label[lang], href: sources[key].href,
    })),
  };
});
