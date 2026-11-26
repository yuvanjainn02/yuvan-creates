(() => {
  'use strict';

  const root = document.getElementById('funnel');
  if (!root?.querySelector('.funnel-sheet')) return;

  const tiers = [...root.querySelectorAll('.fn-tier')];
  const meter = root.querySelector('#fnMeter');
  function inspectTier(tier, index) {
    tiers.forEach(item => item.setAttribute('aria-pressed', String(item === tier)));
    meter.style.setProperty('--tone', tier.style.getPropertyValue('--tone'));
    const number = meter.querySelector('b');
    number.textContent = String(index + 1).padStart(2, '0');
    number.setAttribute('aria-label', 'Stage ' + (index + 1) + ' of ' + tiers.length);
    meter.querySelector('strong').textContent = tier.dataset.rate;
    meter.querySelector('p span').textContent = tier.dataset.tactic;
  }

  tiers.forEach((tier, index) => {
    const select = () => inspectTier(tier, index);
    tier.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') select(); });
    tier.addEventListener('focus', select);
    tier.addEventListener('click', select);
  });

  const card = root.querySelector('#fnFormCard');
  const steps = [...card.querySelectorAll('#fqSteps .fq-step')];
  const back = card.querySelector('#fqBack');
  const phone = card.querySelector('#fqPhone');
  const error = card.querySelector('#fqError');
  const contact = card.querySelector('form');
  const answers = { scope: '', size: '', investment: '' };
  let currentStep = 0;

  // Illustrative lakhs for a standard 3 BHK. Scope and size set the base
  // range. Investment selects a finish tier within the same demo model.
  const priceRanges = {
    'Full Home': [18, 30],
    'Modular Kitchen': [12, 20],
    Wardrobes: [5, 8],
    Renovation: [15, 24]
  };
  const sizeFactors = { '1 BHK': 0.65, '2 BHK': 0.85, '3 BHK': 1, '4+ BHK': 1.3, 'Villa / Penthouse': 1.7 };
  const finishFactors = { '₹10L to ₹25L': 1, '₹25L to ₹50L': 1.35, '₹50L+': 1.8, 'Open budget': 1 };

  function updateEstimates() {
    const factor = sizeFactors[answers.size] * finishFactors[answers.investment];
    const [low, high] = priceRanges[answers.scope].map(price => Math.round(price * factor));
    card.querySelectorAll('[data-brief]').forEach(el => { el.textContent = answers.size + ' · ' + answers.scope; });
    card.querySelectorAll('[data-estimate]').forEach(el => { el.textContent = 'Est. ₹' + low + 'L to ₹' + high + 'L'; });
    card.querySelectorAll('[data-budget]').forEach(el => { el.textContent = 'Investment: ' + answers.investment; });
  }

  function show(index, focus = true) {
    currentStep = index;
    steps.forEach((step, i) => { step.hidden = i !== index; });
    const step = steps[index];
    step.querySelectorAll('[data-value]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.value === answers[step.dataset.field]));
    });
    back.hidden = index === 0 || index === 4;
    card.querySelector('#fqProg').style.width = Math.min(100, (index + 1) * 25) + '%';
    card.querySelector('#fqStepNo').textContent = index === 4 ? 'Receipt ✓' : '0' + (index + 1) + ' / 04';
    if (index >= 3) updateEstimates();
    if (focus) step.querySelector('h3').focus({ preventScroll: true });
  }

  function clearError() {
    phone.removeAttribute('aria-invalid');
    phone.classList.remove('nudge');
    error.hidden = true;
    error.textContent = '';
  }

  card.querySelector('#fqSteps').addEventListener('click', event => {
    const choice = event.target.closest('button[data-value]');
    if (!choice || !steps[currentStep].contains(choice)) return;
    answers[steps[currentStep].dataset.field] = choice.dataset.value;
    show(currentStep + 1);
  });
  back.addEventListener('click', () => { clearError(); show(currentStep - 1); });
  phone.addEventListener('input', clearError);
  phone.addEventListener('animationend', () => phone.classList.remove('nudge'));
  contact.addEventListener('submit', event => {
    event.preventDefault();
    if (currentStep !== 3) return;
    const number = phone.value.replace(/[\s()-]/g, '');
    if (!/^(?:(?:\+?91)|0)?[6-9]\d{9}$/.test(number)) {
      phone.setAttribute('aria-invalid', 'true');
      error.textContent = 'Enter a 10-digit Indian mobile number, optionally starting with +91.';
      error.hidden = false;
      phone.focus();
      phone.classList.add('nudge');
      return;
    }
    clearError();
    show(4);
  });
  card.querySelector('#fqRestart').addEventListener('click', () => {
    Object.keys(answers).forEach(key => { answers[key] = ''; });
    contact.reset();
    clearError();
    show(0);
  });
  show(0, false);

  const labButtons = [...root.querySelectorAll('.lab button')];
  const readout = root.querySelector('#labReadout');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  labButtons.forEach(button => {
    button.setAttribute('aria-controls', 'labReadout');
    button.addEventListener('click', () => {
      labButtons.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
      readout.querySelector('#labLift').textContent = button.dataset.lift;
      readout.querySelector('#labNote').textContent = button.dataset.note;
      readout.querySelector('#labEvent').textContent = button.dataset.event;
      if (!motion.matches) button.animate?.([{ transform: 'scale(.96)' }, { transform: 'scale(1)' }], { duration: 180 });
    });
  });

  // Content and controls are already usable when the animation CDN is offline.
  if (!window.gsap || !window.ScrollTrigger) return;
  gsap.registerPlugin(ScrollTrigger);
  const media = gsap.matchMedia();
  media.add('(min-width: 821px) and (min-height: 670px) and (prefers-reduced-motion: no-preference)', () => {
    gsap.from(tiers, {
      xPercent: i => (i % 2 ? 3 : -3), scaleX: 0.94, stagger: 0.12, ease: 'none',
      scrollTrigger: { trigger: '#fnS1', start: 'top 55%', end: 'bottom bottom', scrub: 0.35 }
    });
  });
  media.add('(prefers-reduced-motion: no-preference)', () => {
    for (const el of root.querySelectorAll('#fnFormCard, .play, .lab, #fnNote')) {
      gsap.from(el, {
        y: 14, duration: 0.45, ease: 'power2.out',
        scrollTrigger: { trigger: el, start: 'top 93%', once: true }
      });
    }
  });
  // Changes in the form's height move the scenes beneath it.
  if ('ResizeObserver' in window) new ResizeObserver(() => ScrollTrigger.refresh()).observe(card);
})();
