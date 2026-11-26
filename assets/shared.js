(() => {
  'use strict';

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function getNavOffset() {
    const nav = document.querySelector('.yc-nav');
    return nav ? nav.offsetHeight + 8 : 80;
  }

  function focusTarget(target) {
    if (!target || target.id === 'top') return;
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    try { target.focus({ preventScroll: true }); } catch (e) {}
  }

  function scrollToHash(hash, instant) {
    if (!hash || hash === '#') return false;
    const id = hash.replace(/^#/, '');
    const target = document.getElementById(id);
    if (!target) return false;
    const top = Math.max(0, target.getBoundingClientRect().top + window.scrollY - (id === 'top' ? 0 : getNavOffset()));
    const behavior = (instant || reducedMotion.matches) ? 'auto' : 'smooth';
    window.scrollTo({ top, behavior });
    focusTarget(target);
    return true;
  }

  // Handle initial hash arrival (e.g. navigating from services.html to index.html#story or #faq or #connect)
  if (window.location.hash) {
    try { sessionStorage.setItem('yc_loader_seen', '1'); } catch (e) {}
    const h = window.location.hash;
    window.addEventListener('DOMContentLoaded', () => {
      requestAnimationFrame(() => scrollToHash(h, true));
    });
    window.addEventListener('load', () => {
      setTimeout(() => scrollToHash(h, true), 40);
    });
  }

  // Smooth same-page anchor links
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const href = a.getAttribute('href');
    if (href && href.length > 1 && scrollToHash(href, false)) {
      e.preventDefault();
      if (history.pushState) history.pushState(null, '', href);
    }
  });

  // Hide floating "Let's connect" when the #connect form is visible on screen
  window.addEventListener('DOMContentLoaded', () => {
    const floatBtn = document.querySelector('.yc-float-connect');
    const connectEl = document.getElementById('connect');
    if (floatBtn && connectEl && 'IntersectionObserver' in window) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((en) => {
          floatBtn.classList.toggle('is-hidden', en.isIntersecting);
          floatBtn.inert = en.isIntersecting;
        });
      }, { threshold: 0.12 });
      io.observe(connectEl);
    }

    // Wire priority prefetch when hovering/touching service links
    document.querySelectorAll('[data-prefetch-service]').forEach((el) => {
      const trigger = () => {
        if (typeof window.ycPrefetchService === 'function') {
          window.ycPrefetchService(el.getAttribute('data-prefetch-service'));
        }
      };
      el.addEventListener('pointerenter', trigger, { once: true, passive: true });
      el.addEventListener('touchstart', trigger, { once: true, passive: true });
    });
  });
})();
