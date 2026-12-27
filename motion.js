(() => {
  const figure = document.querySelector('.stage')
  if (!figure) return
  const svg = figure.querySelector('svg')
  const tiles = [...figure.querySelectorAll('.turn')]
  const center = document.getElementById('eclipse')
  const control = document.getElementById('pause')
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const discs = [document.getElementById('black'), document.getElementById('cut')].filter(Boolean)
  let clock = 0, old = 0, frame, paused = false, visible = true
  let shift = 0, target = 0
  let cursorX = 0, cursorY = 0, goalX = 0, goalY = 0, active = 0, goalActive = 0
  let pulseAt = null, pulse = 0
  const ease = x => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, x)))) / 2

  function paint() {
    const phase = clock / 16, beat = phase % 1
    const eclipse = Math.sin(Math.PI * beat) ** 2
    const twist = 360 * ease((beat - .23) / .58)
    const delta = 36 * Math.sin(2 * Math.PI * beat)
    const interactive = active * (1 - (paused ? 0 : 0))
    for (const disc of discs) disc.setAttribute('cx', 133 + delta + cursorX * 14 * interactive)
    if (center) {
      center.setAttribute('transform',
        'translate(' + (120 + cursorX * 10 * interactive).toFixed(2) + ' ' + (120 + cursorY * 8 * interactive).toFixed(2) + ') ' +
        'rotate(' + (twist + cursorX * 16 * interactive + pulse * 24).toFixed(2) + ' 120 120) ' +
        'scale(' + (1 - .17 * eclipse - .04 * interactive - .035 * pulse).toFixed(4) + ') translate(-120 -120)')
    }
    tiles.forEach((tile, i) => {
      const tick = Math.max(0, phase * 4 - (i % 4) * .1)
      const t = Math.floor(tick) + ease((tick - Math.floor(tick) - .27) / .7)
      const angle = (i % 2 ? -90 : 90) * (t + shift * (1 + i % 3)) + cursorX * (i % 2 ? -1 : 1) * (7 + active * 8) + pulse * 14
      const scale = Math.max(.7, 1 - .29 * Math.abs(Math.sin(angle * Math.PI / 90)) - .04 * interactive)
      const dx = cursorX * (5 + (i % 4) * 3.2) * interactive + pulse * cursorX * 12
      const dy = cursorY * (4 + (i % 3) * 3.2) * interactive + pulse * cursorY * 9
      tile.setAttribute('transform',
        'translate(' + dx.toFixed(2) + ' ' + dy.toFixed(2) + ') ' +
        'translate(60 60) rotate(' + angle.toFixed(2) + ') scale(' + scale.toFixed(4) + ') translate(-60 -60)')
    })
  }

  function animate(now) {
    const dt = old ? Math.min(70, now - old) / 1000 : 0
    old = now
    if (!paused) clock += dt
    const k = 1 - Math.exp(-dt * 10)
    shift += (target - shift) * (1 - Math.exp(-dt * 5))
    cursorX += (goalX - cursorX) * k
    cursorY += (goalY - cursorY) * k
    active += (goalActive - active) * k
    if (pulseAt !== null) {
      const p = (now - pulseAt) / 520
      if (p >= 1) { pulseAt = null; pulse = 0 }
      else pulse = Math.sin(Math.PI * p)
    }
    paint()
    frame = requestAnimationFrame(animate)
  }

  function sync() {
    cancelAnimationFrame(frame)
    old = 0
    if (!paused && visible && !document.hidden && !reduce.matches) frame = requestAnimationFrame(animate)
    else paint()
  }

  if (control) {
    control.onclick = event => {
      event.stopPropagation()
      paused = !paused
      figure.classList.toggle('paused', paused)
      control.textContent = paused ? '▶︎' : 'Ⅱ'
      control.setAttribute('aria-pressed', String(paused))
      control.setAttribute('aria-label', paused ? 'Play animation' : 'Pause animation')
      sync()
    }
  }

  if (svg) {
    figure.addEventListener('pointermove', event => {
      if (event.target.closest('button')) return
      const rect = figure.getBoundingClientRect()
      goalX = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - .5) * 2))
      goalY = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - .5) * 2))
      goalActive = 1
      if (reduce.matches || paused) { cursorX = goalX; cursorY = goalY; active = 1; paint() }
    })
    figure.addEventListener('pointerleave', () => {
      goalX = 0; goalY = 0; goalActive = 0
      if (reduce.matches || paused) { cursorX = 0; cursorY = 0; active = 0; paint() }
    })
    const rearrange = event => {
      if (event.target.closest('button')) return
      target += 1
      pulseAt = performance.now()
      if (paused || reduce.matches) {
        shift = target
        pulse = 0
        cursorX = goalX; cursorY = goalY
        paint()
      }
    }
    svg.addEventListener('click', rearrange)
    figure.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); rearrange(event) }
    })
    svg.setAttribute('tabindex', '0')
    svg.setAttribute('role', 'button')
    svg.setAttribute('aria-label', 'Interactive FMZBL Lab mosaic. Move the pointer to animate it; click or press Enter to rearrange.')
  }

  reduce.addEventListener('change', sync)
  document.addEventListener('visibilitychange', sync)
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync() }).observe(figure)
  sync()
})()
