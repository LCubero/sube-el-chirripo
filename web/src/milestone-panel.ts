import { locale, t } from './i18n.ts';
import { routeMilestones } from './milestones.ts';
import { SUMMIT_STEP } from './route.ts';

export function setupMilestonePanel(formatAltitude: (value: number) => string) {
  const list = document.querySelectorAll<HTMLOListElement>('#milestone-list')[0];
  if (!list) return { render: (_step: number) => {}, show: (_index: number) => {} };
  const details = list.closest('details')!;
  const desktop = matchMedia('(min-width: 1024px)');
  const sync = () => { details.open = desktop.matches; };
  desktop.addEventListener('change', sync);
  sync();

  let step = 0;
  const show = (index: number) => {
    const place = routeMilestones(step, locale)[index];
    document.getElementById('title-milestone')!.textContent = place.title;
    const altitude = formatAltitude(place.altitude).replace(' m', '\u00a0m');
    document.getElementById('milestone-position')!.textContent = `${t('stepCount', place.step, SUMMIT_STEP)} · ${t('boardAltitude', altitude)}`;
    document.getElementById('milestone-fact')!.textContent = place.fact;
    document.getElementById('milestone-chip')!.textContent = place.chip;
    document.getElementById('milestone-sources')!.replaceChildren(...place.sources.map(source => {
      const link = document.createElement('a');
      link.href = source.href;
      link.textContent = source.label;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      return link;
    }));
  };
  const rows = routeMilestones(step, locale).map((_, index) => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.open = 'milestone';
    button.setAttribute('aria-haspopup', 'dialog');
    const number = document.createElement('span');
    number.className = 'milestone-number';
    number.setAttribute('aria-hidden', 'true');
    const name = document.createElement('strong');
    const height = document.createElement('small');
    button.append(number, name, height);
    li.append(button);
    list.append(li);
    button.addEventListener('click', () => show(index));
    return { button, number, name, height };
  });

  const render = (nextStep: number) => {
    step = nextStep;
    routeMilestones(step, locale).forEach((place, i) => {
      const { button, number, name, height } = rows[i];
      number.textContent = String(place.step);
      name.textContent = place.name;
      height.textContent = formatAltitude(place.altitude);
      if (place.current) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    });
  };
  return { show, render };
}
