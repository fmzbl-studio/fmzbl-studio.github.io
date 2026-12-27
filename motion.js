(() => {
  const figure = document.querySelector('.mark-stage');
  const control = figure?.querySelector('#pause');
  if (control) control.addEventListener('click', () => {
    const paused = figure.classList.toggle('paused');
    control.textContent = paused ? '▶' : 'Ⅱ';
    control.setAttribute('aria-pressed', String(paused));
    control.setAttribute('aria-label', paused ? 'Play animation' : 'Pause animation');
  });
  const svg = figure?.querySelector('svg');
  if (!figure || !svg) return;
  const discs = [...svg.querySelectorAll('.logo-disc')];
  const dot = svg.querySelector('.logo-dot');
  figure.classList.add('motion-ready');
  if (!discs.length || !dot) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // All motion is rigid translation of the mark's own disc and dot.
  const CYCLE = 16;          // seconds per idle loop
  const REST_UNTIL = 9.5;    // logo is the normal mark for this long
  const SWEEP = 2.2;         // outbound eclipse
  const HOLD = 0.9;
  const RETURN = 2.4;
  const DISC_X = -42;        // disc slides into the crown, never scales
  const DISC_Y = -2;
  const DOT_X = -14;
  const DOT_Y = 24;
  const HOVER_X = -16;
  const HOVER_DOT_X = -6;
  const HOVER_DOT_Y = 10;
  const CLICK_SECONDS = 1.1;
  const ease = t => t < .5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3) / 2;
  const span = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));

  let last = performance.now();
  let clock = 0;
  let hover = 0;
  let hovering = false;
  let clickAt = null;

  const markLink = svg.closest('a');
  let navTimer;
  figure.addEventListener('pointerenter', event => {
    if (!event.target.closest('button')) hovering = true;
  });
  figure.addEventListener('pointerleave', () => { hovering = false; });
  svg.addEventListener('click', event => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey ||
        event.shiftKey || event.altKey) return;
    if (figure.classList.contains('paused')) return;
    event.preventDefault();
    clickAt = clock;
    if (markLink) {
      clearTimeout(navTimer);
      navTimer = setTimeout(() => location.assign(markLink.href), 1050);
    }
  });

  function idleAmount(now) {
    const t = ((now % CYCLE) + CYCLE) % CYCLE;
    if (t < REST_UNTIL) return 0;
    if (t < REST_UNTIL + SWEEP) return ease(span(t, REST_UNTIL, REST_UNTIL + SWEEP));
    if (t < REST_UNTIL + SWEEP + HOLD) return 1;
    const end = REST_UNTIL + SWEEP + HOLD + RETURN;
    if (t < end) return 1 - ease(span(t, REST_UNTIL + SWEEP + HOLD, end));
    return 0;
  }

  function apply(dx, dy, ddx, ddy) {
    const discT = `translate(${dx.toFixed(3)}px, ${dy.toFixed(3)}px)`;
    for (const d of discs) d.style.transform = discT;
    dot.style.transform = `translate(${ddx.toFixed(3)}px, ${ddy.toFixed(3)}px)`;
  }

  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!figure.classList.contains('paused')) {
      clock += dt;
      hover += ((hovering ? 1 : 0) - hover) * (1 - Math.exp(-dt * 13));
    }
    let click = 0;
    if (clickAt !== null) {
      const p = (clock - clickAt) / CLICK_SECONDS;
      if (p >= 1) clickAt = null;
      else click = Math.sin(Math.PI * p);
    }
    const idle = idleAmount(clock);
    // Idle eclipse moves the disc left and the dot down; click adds one pulse.
    const dx = DISC_X * idle + HOVER_X * hover + DISC_X * 1.15 * click;
    const dy = DISC_Y * idle + DISC_Y * 0.55 * click;
    const ddx = DOT_X * idle + HOVER_DOT_X * hover + (DOT_X - 8) * 1.1 * click;
    const ddy = DOT_Y * idle + HOVER_DOT_Y * hover + (DOT_Y + 10) * click;
    apply(dx, dy, ddx, ddy);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
})();
