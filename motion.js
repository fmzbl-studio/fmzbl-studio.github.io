(() => {
  const figure = document.querySelector('.mark-stage');
  const svg = figure?.querySelector('svg');
  if (!figure || !svg) return;
  const arc = svg.querySelector('.motion-arc');
  const satellite = svg.querySelector('.motion-satellite');
  const halo = svg.querySelector('.motion-halo');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  figure.classList.add('motion-ready');
  if (reduced || !arc || !satellite || !halo || !svg.animate) return;

  // One shared clock for idle, hover and click so the parts stay together.
  const REST = { orbit: 0, halo: 0.58 };
  const CYCLE = 16;            // seconds of a full idle loop
  const SWEEP_DEG = 78;        // a quarter-turn of the orbit
  const HOVER_DEG = 16;        // small pointer acknowledgement
  const CLICK_SECONDS = 1.5;   // one full lap on click

  const ease = t => t < .5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3) / 2;
  const sweep = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));

  let last = performance.now();
  let clock = 0;
  let hover = 0;
  let hovering = false;
  let clickAt = null;

  figure.addEventListener('pointerenter', event => {
    if (!event.target.closest('button')) hovering = true;
  });
  figure.addEventListener('pointerleave', () => { hovering = false; });

  const markLink = svg.closest('a');
  let navTimer;
  svg.addEventListener('click', event => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey ||
        event.shiftKey || event.altKey) return;
    if (figure.classList.contains('paused')) return;
    event.preventDefault();
    clickAt = clock;
    if (markLink) {
      clearTimeout(navTimer);
      navTimer = setTimeout(() => location.assign(markLink.href), 560);
    }
  });

  function idleAngle(now) {
    const t = ((now % CYCLE) + CYCLE) % CYCLE;
    if (t < 9) return 0;                              // 9s completely at rest
    if (t < 11.5) return SWEEP_DEG * ease(sweep(t, 9, 11.5));
    if (t < 12.2) return SWEEP_DEG;                   // short hold
    if (t < 14.7) return SWEEP_DEG * (1 - ease(sweep(t, 12.2, 14.7)));
    return 0;                                         // return to exact rest
  }

  function idleGlow(now) {
    const t = ((now % CYCLE) + CYCLE) % CYCLE;
    if (t <= 9 || t >= 14.7) return 0;
    if (t < 11.5) return ease(sweep(t, 9, 11.5));
    if (t < 12.2) return 1;
    return 1 - ease(sweep(t, 12.2, 14.7));
  }

  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    // Pause freezes the idle clock, while direct hover/click feedback stays live.
    if (!figure.classList.contains('paused')) clock += dt;

    hover += ((hovering ? 1 : 0) - hover) * (1 - Math.exp(-dt * 11));

    let clickAngle = 0;
    let clickGlow = 0;
    if (clickAt !== null) {
      const p = (clock - clickAt) / CLICK_SECONDS;
      if (p >= 1) { clickAt = null; }
      else {
        const eased = ease(p);
        clickAngle = 360 * eased;
        clickGlow = Math.sin(Math.PI * p);
      }
    }

    const angle = idleAngle(clock) + HOVER_DEG * hover + clickAngle;
    const transform = `rotate(${angle.toFixed(3)}deg)`;
    arc.style.transform = transform;
    satellite.style.transform = transform;

    const glow = REST.halo + idleGlow(clock) * 0.34 + hover * 0.18 + clickGlow * 0.32;
    halo.style.opacity = Math.min(1, glow).toFixed(3);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();
