(() => {
  'use strict';

  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (conn && (conn.saveData || conn.effectiveType === '2g' || conn.effectiveType === 'slow-2g')) {
    return;
  }

  const seen = new Set();
  const idle = window.requestIdleCallback
    ? (fn) => window.requestIdleCallback(fn, { timeout: 1500 })
    : (fn) => setTimeout(fn, 120);

  function prefetchDoc(url) {
    if (seen.has(url)) return;
    seen.add(url);
    const link = document.createElement('link');
    link.rel = 'prefetch';
    link.href = url;
    document.head.appendChild(link);
  }

  function warmUrl(url, priority) {
    if (seen.has(url)) return Promise.resolve();
    seen.add(url);
    return fetch(url, { priority: priority || 'low', credentials: 'same-origin' }).catch(() => {});
  }

  const REEL_POSTERS = [
    'uploads/posters/01-e-sharp-band.webp',
    'uploads/posters/02-savevid-net-aqn2znhdee6l81isdgj1owvqr05h.webp',
    'uploads/posters/03-savevid-net-aqnustvezypiepzyenoy9bo330ig.webp',
    'uploads/posters/04-savevid-net-aqp-le3bm3dysb1ovyr1etoekxkw.webp',
    'uploads/posters/05-broke-meal-video-1.webp',
    'uploads/posters/06-making-hackathons-cool-again.webp',
    'uploads/posters/07-sipp-video.webp',
    'uploads/posters/08-turns-out-the-best-jazz-clubs-have-couch.webp'
  ];

  const padFrame = (i) => 'frames/frame_' + String(i).padStart(4, '0') + '.webp';

  async function warmBatches(urls, concurrency) {
    let idx = 0;
    async function worker() {
      while (idx < urls.length) {
        if (document.hidden) {
          await new Promise((r) => setTimeout(r, 400));
          continue;
        }
        const url = urls[idx++];
        await warmUrl(url, 'low');
      }
    }
    const runners = [];
    for (let i = 0; i < concurrency; i++) runners.push(worker());
    await Promise.all(runners);
  }

  let framesStarted = false;
  function warmWebDesignFrames(immediateCount) {
    if (framesStarted) return;
    framesStarted = true;
    const priorityFrames = [];
    for (let i = 1; i <= immediateCount; i++) priorityFrames.push(padFrame(i));
    warmBatches(priorityFrames, 4);
  }

  window.ycPrefetchService = (key) => {
    if (key === 'all' || key === 'services') {
      prefetchDoc('services.html');
      prefetchDoc('web-design.html');
      prefetchDoc('video-editing.html');
      prefetchDoc('content-strategy.html');
      prefetchDoc('seo-geo.html');
    }
    if (key === 'web') {
      prefetchDoc('web-design.html');
      warmUrl('build/three.min.js', 'high');
      warmUrl('sofa-section.js', 'high');
      warmUrl('funnel-section.js', 'high');
      warmWebDesignFrames(24);
    }
    if (key === 'vid') {
      prefetchDoc('video-editing.html');
      warmBatches(REEL_POSTERS, 4);
    }
    if (key === 'con') prefetchDoc('content-strategy.html');
    if (key === 'seo') prefetchDoc('seo-geo.html');
  };

  window.addEventListener('load', () => {
    setTimeout(() => {
      idle(() => {
        ['services.html', 'web-design.html', 'video-editing.html', 'content-strategy.html', 'seo-geo.html'].forEach(prefetchDoc);
        warmUrl('sofa-section.js');
        warmUrl('funnel-section.js');
        warmBatches(REEL_POSTERS, 4);
      });
    }, 350);
  });
})();
