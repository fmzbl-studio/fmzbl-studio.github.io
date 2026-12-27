// A bundle of parallel paths follows a trefoil, opening and closing as it turns.
export function mount(canvas, {colors = ['#8353ff', '#90bcff', '#fff4f9']} = {}) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return () => {}
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  canvas.style.cssText += ';display:block;width:100%;height:100%;'
  const tau = Math.PI * 2
  const {cos, sin} = Math
  let seed = 79
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const dust = Array.from({length: 600}, () =>
    [random() - .5, random() - .5, random() ** 5, random() * tau])
  const sparks = Array.from({length: 130}, () =>
    [random(), random(), random() ** 4])
  let size, width, height, last = 0, time = 0, raf = 0, visible = false
  let x = 0, y = 0, targetX = 0, targetY = 0
  function draw() {
    if (!size) return
    ctx.resetTransform()
    ctx.clearRect(0, 0, width, height)
    ctx.translate(width / 2, height / 2)
    ctx.scale(size, size)
    ctx.globalCompositeOperation = 'lighter'
    ctx.fillStyle = colors[2]
    for (const [a,b,r,phase] of dust) {
      ctx.globalAlpha = (.38 + .25 * sin(phase + time)) * (.35 + r)
      ctx.fillRect(a * width / size, b * height / size, .001 + r * .002, .001 + r * .002)
    }
    // Each sample stores the centerline and two projected cross-section vectors.
    const count = 384
    const points = []
    const tilt = .23 + y * .4 + .1 * sin(time * .2)
    const turn = -.28 + x * .4 + .12 * cos(time * .15)
    for (let i = 0; i <= count; i++) {
      const t = i / count * tau
      const a = 2*t + .6 + .16 * sin(time * .21)
      const b = 3*t + .5
      const angle = 5*t + time * .29
      const radius = .234 + .105 * cos(b)
      const spread = .094 + .038 * cos(b - time * .34)
      const project = (r,z) => {
        const u = r*cos(a)*cos(turn) - z*sin(turn)
        const v = z*cos(turn) + r*cos(a)*sin(turn)
        return [u, r*sin(a)*cos(tilt) - v*sin(tilt), v*cos(tilt) + r*sin(a)*sin(tilt)]
      }
      points.push([project(radius, .138*sin(b)), project(spread*cos(angle), spread*sin(angle)),
        project(-.037*sin(angle), .037*cos(angle))])
    }
    const strands = size < 600 ? 88 : 144
    ctx.lineWidth = .001
    for (let j = 0; j < strands; j++) {
      const f = j / strands
      const u = cos(f*tau), v = sin(f*tau)
      ctx.beginPath()
      for (const [p,q,r] of points) {
        ctx.lineTo(p[0]+q[0]*u+r[0]*v, p[1]+q[1]*u+r[1]*v)
      }
      ctx.strokeStyle = colors[j % 9 === 0 ? 2 : f < .6 ? 0 : 1]
      ctx.globalAlpha = (j % 9 === 0 ? .67 : .30) * 110 / strands
      ctx.stroke()
    }
    for (const [phase,f,r] of sparks) {
      const u = cos(f*tau), v = sin(f*tau)
      const [p,q,s] = points[Math.floor(((phase + time*.04) % 1) * count)]
      const a = p[0]+q[0]*u+s[0]*v, b = p[1]+q[1]*u+s[1]*v
      ctx.globalAlpha = .35 + .65*r
      ctx.beginPath()
      ctx.arc(a,b,.0015 + .0035*r,0,tau)
      ctx.fill()
    }
  }
  function tick(now) {
    raf = 0
    if (now - last >= 32) {
      time += Math.min(.08, (now-last)/1000)
      last = now
      x += (targetX-x)*.1
      y += (targetY-y)*.1
      draw()
    }
    schedule()
  }
  function schedule() {
    if (!visible || motion.matches || document.hidden) {
      cancelAnimationFrame(raf)
      raf = 0
    } else if (!raf) raf = requestAnimationFrame(tick)
  }
  function move(e) {
    const bounds = canvas.getBoundingClientRect()
    targetX = (e.clientX-bounds.left)/bounds.width - .5
    targetY = (e.clientY-bounds.top)/bounds.height - .5
  }
  function leave() { targetX = targetY = 0 }
  const observer = new ResizeObserver(([{contentRect: rect}]) => {
    const ratio = Math.min(devicePixelRatio, 2, 1600 / Math.max(rect.width,rect.height))
    width = canvas.width = Math.round(rect.width * ratio)
    height = canvas.height = Math.round(rect.height * ratio)
    size = Math.min(width,height)
    draw()
  })
  const view = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    schedule()
  })
  observer.observe(canvas)
  view.observe(canvas)
  motion.addEventListener('change', schedule)
  document.addEventListener('visibilitychange', schedule)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerleave', leave)
  return () => {
    observer.disconnect()
    view.disconnect()
    motion.removeEventListener('change', schedule)
    document.removeEventListener('visibilitychange', schedule)
    canvas.removeEventListener('pointermove', move)
    canvas.removeEventListener('pointerleave', leave)
    cancelAnimationFrame(raf)
  }
}
