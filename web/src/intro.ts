const lastStep = 2;

export function moveIntroStep(step: number, key: string): number | undefined {
  switch (key) {
    case 'previous': case 'ArrowLeft': return Math.max(0, step - 1);
    case 'next': case 'ArrowRight': return Math.min(lastStep, step + 1);
    case 'Home': return 0;
    case 'End': return lastStep;
  }
}

export function setupIntroCarousel(carousel: HTMLElement) {
  const slides = [...document.querySelectorAll<HTMLElement>('#intro-carousel .intro-slide')];
  if (!slides.length) return;
  const previous = carousel.querySelector<HTMLButtonElement>('#intro-previous')!;
  const next = carousel.querySelector<HTMLButtonElement>('#intro-next')!;
  let step = 0;

  function show(index: number) {
    step = index;
    slides.forEach((slide, i) => slide.setAttribute('aria-hidden', String(i !== step)));
    // Keep boundary buttons focusable so reaching either end does not lose focus.
    previous.setAttribute('aria-disabled', String(step === 0));
    next.setAttribute('aria-disabled', String(step === lastStep));
  }

  function navigate(key: string) {
    const index = moveIntroStep(step, key);
    if (index === undefined) return false;
    if (index !== step) show(index);
    return true;
  }

  previous.addEventListener('click', () => navigate('previous'));
  next.addEventListener('click', () => navigate('next'));
  carousel.addEventListener('keydown', event => {
    if (!event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && navigate(event.key)) event.preventDefault();
  });
  show(0);
}
