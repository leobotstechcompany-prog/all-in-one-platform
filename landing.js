const slideshow = document.getElementById('platform-slideshow');

if (slideshow) {
  const slides = Array.from(slideshow.querySelectorAll('[data-platform-slide]'));
  const indicators = Array.from(slideshow.querySelectorAll('[data-slide-to]'));
  const previousButton = slideshow.querySelector('[data-slide-previous]');
  const nextButton = slideshow.querySelector('[data-slide-next]');
  const toggleButton = slideshow.querySelector('[data-slide-toggle]');
  const announcement = slideshow.querySelector('[data-slide-announcement]');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let currentSlide = 0;
  let isPaused = reducedMotion;
  let pointerInside = false;
  let focusInside = false;
  let timer;

  function showSlide(index, announce = false) {
    currentSlide = (index + slides.length) % slides.length;
    slides.forEach((slide, position) => {
      const isCurrent = position === currentSlide;
      slide.hidden = !isCurrent;
      slide.setAttribute('aria-hidden', String(!isCurrent));
      indicators[position].setAttribute('aria-pressed', String(isCurrent));
    });

    if (announce) {
      announcement.textContent = slides[currentSlide].getAttribute('aria-label');
    }
  }

  function updateToggleButton() {
    const label = isPaused ? 'Play' : 'Pause';
    toggleButton.setAttribute('aria-pressed', String(isPaused));
    toggleButton.setAttribute('aria-label', `${label} the platform slideshow`);
    toggleButton.querySelector('[data-pause-label]').textContent = label;
  }

  function updateTimer() {
    window.clearInterval(timer);
    if (!isPaused && !pointerInside && !focusInside && !document.hidden) {
      timer = window.setInterval(() => showSlide(currentSlide + 1), 6500);
    }
  }

  previousButton.addEventListener('click', () => {
    showSlide(currentSlide - 1, true);
    updateTimer();
  });
  nextButton.addEventListener('click', () => {
    showSlide(currentSlide + 1, true);
    updateTimer();
  });
  indicators.forEach((indicator) => {
    indicator.addEventListener('click', () => {
      showSlide(Number(indicator.dataset.slideTo), true);
      updateTimer();
    });
  });
  toggleButton.addEventListener('click', () => {
    isPaused = !isPaused;
    updateToggleButton();
    updateTimer();
  });

  slideshow.addEventListener('mouseenter', () => {
    pointerInside = true;
    updateTimer();
  });
  slideshow.addEventListener('mouseleave', () => {
    pointerInside = false;
    updateTimer();
  });
  slideshow.addEventListener('focusin', () => {
    focusInside = true;
    updateTimer();
  });
  slideshow.addEventListener('focusout', (event) => {
    if (!slideshow.contains(event.relatedTarget)) {
      focusInside = false;
      updateTimer();
    }
  });
  document.addEventListener('visibilitychange', updateTimer);

  updateToggleButton();
  showSlide(0);
  updateTimer();
}
