// Geometry Lab · pure geometry kernel for the browser UI (dependency
// evaluation, intersections, measurements, lesson checks) and the interactive
// SVG canvas. No external libraries.

export const EPS = 1e-9
export const TOL = 1e-4

// ------------------------------------------------------------------ numbers & vectors

export function clean(n) {
  if (!Number.isFinite(n)) return 0
  const r = Math.round(n * 1e10) / 1e10
  return Object.is(r, -0) ? 0 : r
}

export function fmt(n, digits = 3) {
  const value = Number(n)
  if (!Number.isFinite(value)) return '—'
  const fixed = Number(value.toFixed(digits))
  return String(Object.is(fixed, -0) ? 0 : fixed)
}

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y })
const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y })
const mul = (a, k) => ({ x: a.x * k, y: a.y * k })
const dot = (a, b) => a.x * b.x + a.y * b.y
const cross = (a, b) => a.x * b.y - a.y * b.x
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const length = a => Math.hypot(a.x, a.y)
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const nearlyEqual = (a, b, tol = TOL) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b))
const pointsEqual = (a, b, tol = TOL) => !!a && !!b && nearlyEqual(a.x, b.x, tol) && nearlyEqual(a.y, b.y, tol)

function unit(a) {
  const l = length(a)
  return l > EPS ? { x: a.x / l, y: a.y / l } : null
}

// ------------------------------------------------------------------ dependencies

function describeRefKind(dep) {
  if (!dep) return ''
  if (dep.type === 'midpoint') return `midpoint of ${dep.a} and ${dep.b}`
  if (dep.type === 'intersection') return `intersection of ${(dep.of || []).join(' and ')} (#${(dep.branch || 0) + 1})`
  if (dep.type === 'reflect') {
    const axis = dep.axis || {}
    const over = axis.kind === 'x' ? 'x-axis' : axis.kind === 'y' ? 'y-axis' : axis.kind === 'points' ? `line ${axis.a}${axis.b}` : `line ${axis.id}`
    return `reflection of ${dep.src} over the ${over}`
  }
  if (dep.type === 'rotate') {
    const around = dep.center == null ? 'the origin' : `point ${dep.center}`
    return `rotation of ${dep.src} about ${around} by ${fmt(dep.angle)}°`
  }
  if (dep.type === 'translate') return `translation of ${dep.src} by (${fmt(dep.dx)}, ${fmt(dep.dy)})`
  return dep.type || ''
}

export function describeDep(dep) {
  return describeRefKind(dep)
}

export function computeGeometry(model = {}) {
  const scene = model.scene || {}
  const deps = model.deps || {}
  const depPoints = deps.points || {}
  const depLines = deps.lines || {}
  const depCircles = deps.circles || {}

  const errors = []
  const fail = message => { if (!errors.includes(message)) errors.push(message) }

  const freePoints = new Map()
  for (const p of Array.isArray(scene.points) ? scene.points : []) {
    if (!p || typeof p.id !== 'string') continue
    const x = Number(p.x), y = Number(p.y)
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue
    if (freePoints.has(p.id)) continue
    const point = { id: p.id, x: clean(x), y: clean(y), fixed: !!p.fixed, free: true, dependent: false }
    freePoints.set(p.id, point)
  }

  const segmentDefs = new Map()
  for (const s of Array.isArray(scene.segments) ? scene.segments : []) {
    if (s && typeof s.id === 'string' && !segmentDefs.has(s.id)) segmentDefs.set(s.id, s)
  }
  const regularLineDefs = new Map()
  for (const l of Array.isArray(scene.lines) ? scene.lines : []) {
    if (l && typeof l.id === 'string' && !regularLineDefs.has(l.id)) regularLineDefs.set(l.id, l)
  }
  const circleDefs = new Map()
  for (const c of Array.isArray(scene.circles) ? scene.circles : []) {
    if (c && typeof c.id === 'string' && !circleDefs.has(c.id)) circleDefs.set(c.id, c)
  }
  const polygonDefs = new Map()
  for (const g of Array.isArray(scene.polygons) ? scene.polygons : []) {
    if (g && typeof g.id === 'string' && !polygonDefs.has(g.id)) polygonDefs.set(g.id, g)
  }

  const pointCache = new Map()
  const objectCache = new Map()

  function resolvePoint(id, stack = new Set()) {
    if (freePoints.has(id)) return freePoints.get(id)
    if (pointCache.has(id)) return pointCache.get(id)
    const dep = depPoints[id]
    if (!dep || typeof dep !== 'object' || typeof dep.type !== 'string') return null
    if (freePoints.has(id)) return freePoints.get(id)
    const key = 'p:' + id
    if (stack.has(key)) { fail(`Cyclic construction at point ${id}.`); return null }
    stack.add(key)
    let out = null
    if (dep.type === 'midpoint') {
      const a = resolvePoint(dep.a, stack), b = resolvePoint(dep.b, stack)
      if (a && b) out = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    } else if (dep.type === 'intersection') {
      const ids = Array.isArray(dep.of) ? dep.of : []
      if (ids.length === 2) {
        const first = resolveAnyObject(ids[0], stack)
        const second = resolveAnyObject(ids[1], stack)
        if (first && second) {
          const hits = intersectObjects(first, second)
          const branch = Number.isFinite(Number(dep.branch)) ? Math.max(0, Math.floor(Number(dep.branch))) : 0
          if (hits[branch]) out = hits[branch]
          else fail(`Intersection ${id} is not available in this position.`)
        } else fail(`Missing object for intersection ${id}.`)
      } else fail(`Intersection ${id} needs two objects.`)
    } else if (dep.type === 'reflect') {
      const src = resolvePoint(dep.src, stack)
      const axis = dep.axis || {}
      let p1 = null, p2 = null
      if (axis.kind === 'points') {
        p1 = resolvePoint(axis.a, stack)
        p2 = resolvePoint(axis.b, stack)
      } else if (axis.kind === 'line') {
        const ref = resolveAnyObject(axis.id, stack)
        if (ref && (ref.kind === 'line' || ref.kind === 'segment')) { p1 = ref.a; p2 = ref.b }
      }
      if (src) {
        if (axis.kind === 'x') out = { x: src.x, y: -src.y }
        else if (axis.kind === 'y') out = { x: -src.x, y: src.y }
        else if (p1 && p2) {
          const d = sub(p2, p1)
          const dd = dot(d, d)
          if (dd > EPS) {
            const t = dot(sub(src, p1), d) / dd
            const foot = add(p1, mul(d, t))
            out = { x: 2 * foot.x - src.x, y: 2 * foot.y - src.y }
          } else fail(`Reflection ${id} has a degenerate mirror line.`)
        } else fail(`Missing mirror line for reflection ${id}.`)
      }
    } else if (dep.type === 'rotate') {
      const src = resolvePoint(dep.src, stack)
      const center = dep.center == null ? { x: 0, y: 0 } : resolvePoint(dep.center, stack)
      const angle = Number(dep.angle)
      if (src && center && Number.isFinite(angle)) {
        const rad = angle * Math.PI / 180
        const cos = Math.cos(rad), sin = Math.sin(rad)
        const dx = src.x - center.x, dy = src.y - center.y
        out = { x: center.x + dx * cos - dy * sin, y: center.y + dx * sin + dy * cos }
      }
    } else if (dep.type === 'translate') {
      const src = resolvePoint(dep.src, stack)
      const dx = Number(dep.dx), dy = Number(dep.dy)
      if (src && Number.isFinite(dx) && Number.isFinite(dy)) out = { x: src.x + dx, y: src.y + dy }
    }
    let result = null
    if (out && Number.isFinite(out.x) && Number.isFinite(out.y)) {
      result = { id, x: clean(out.x), y: clean(out.y), fixed: true, free: false, dependent: true, depType: dep.type, depDef: dep }
    }
    pointCache.set(id, result)
    stack.delete(key)
    return result
  }

  function resolveAnyObject(id, stack) {
    if (typeof id !== 'string') return null
    if (segmentDefs.has(id)) return resolveObject('segment', id, stack)
    if (regularLineDefs.has(id) || depLines[id]) return resolveObject('line', id, stack)
    if (circleDefs.has(id)) return resolveObject('circle', id, stack)
    return null
  }

  function resolveObject(kind, id, stack = new Set()) {
    const cacheKey = kind + ':' + id
    if (objectCache.has(cacheKey)) return objectCache.get(cacheKey)
    if (stack.has(cacheKey)) { fail(`Cyclic construction at ${kind} ${id}.`); return null }
    stack.add(cacheKey)
    let out = null
    if (kind === 'segment') {
      const def = segmentDefs.get(id)
      if (def) {
        const a = resolvePoint(def.a, stack), b = resolvePoint(def.b, stack)
        if (a && b && dist(a, b) > EPS) out = { kind, id, a, b, aId: def.a, bId: def.b }
        else if (a && b) fail(`Segment ${id} has zero length.`)
      }
    } else if (kind === 'line') {
      if (regularLineDefs.has(id)) {
        const def = regularLineDefs.get(id)
        const a = resolvePoint(def.a, stack), b = resolvePoint(def.b, stack)
        if (a && b && dist(a, b) > EPS) out = { kind, id, a, b, aId: def.a, bId: def.b, dep: false }
        else if (a && b) fail(`Line ${id} needs two distinct points.`)
      } else if (depLines[id]) {
        const dep = depLines[id]
        const ref = resolveAnyObject(dep.ref, stack)
        const through = resolvePoint(dep.through, stack)
        if (ref && (ref.kind === 'line' || ref.kind === 'segment') && through) {
          const dir = unit(sub(ref.b, ref.a))
          if (dir) {
            const d = dep.type === 'perpendicular' ? { x: -dir.y, y: dir.x } : dir
            const half = 6
            out = {
              kind: 'line', id, dep: true,
              a: { x: clean(through.x - d.x * half), y: clean(through.y - d.y * half) },
              b: { x: clean(through.x + d.x * half), y: clean(through.y + d.y * half) },
              throughId: dep.through, refId: dep.ref, depType: dep.type
            }
          }
        } else fail(`Missing reference for line ${id}.`)
      }
    } else if (kind === 'circle') {
      const def = circleDefs.get(id)
      if (def) {
        const dep = depCircles[id]
        const centerId = dep && dep.type === 'circle' ? (dep.center || def.center) : def.center
        const center = resolvePoint(centerId, stack)
        if (center && dep && dep.type === 'circle') {
          const through = resolvePoint(dep.through, stack)
          if (through) {
            const r = dist(center, through)
            if (r > EPS) out = { kind, id, center, centerId, r: clean(r), throughId: dep.through, dep: true }
            else fail(`Circle ${id} has zero radius.`)
          } else fail(`Missing radius point for circle ${id}.`)
        } else if (center) {
          const r = Number(def.r)
          if (Number.isFinite(r) && r > EPS) out = { kind, id, center, centerId, r, dep: false }
          else fail(`Circle ${id} needs a positive radius.`)
        }
      }
    } else if (kind === 'polygon') {
      const def = polygonDefs.get(id)
      if (def && Array.isArray(def.points) && def.points.length >= 3) {
        const pts = def.points.map(pid => resolvePoint(pid, stack))
        if (pts.every(Boolean)) out = { kind, id, points: pts, pointIds: def.points.slice() }
        else fail(`Polygon ${id} is missing a vertex.`)
      }
    }
    stack.delete(cacheKey)
    objectCache.set(cacheKey, out)
    return out
  }

  const points = []
  for (const point of freePoints.values()) points.push(point)
  for (const id of Object.keys(depPoints)) {
    if (freePoints.has(id)) continue
    const resolved = resolvePoint(id)
    if (resolved) points.push(resolved)
  }
  const pointMap = new Map(points.map(p => [p.id, p]))

  const segments = []
  for (const id of segmentDefs.keys()) {
    const resolved = resolveObject('segment', id)
    if (resolved) segments.push(resolved)
  }
  const lines = []
  for (const id of regularLineDefs.keys()) {
    const resolved = resolveObject('line', id)
    if (resolved) lines.push(resolved)
  }
  for (const id of Object.keys(depLines)) {
    if (regularLineDefs.has(id)) continue
    const resolved = resolveObject('line', id)
    if (resolved) lines.push(resolved)
  }
  const circles = []
  for (const id of circleDefs.keys()) {
    const resolved = resolveObject('circle', id)
    if (resolved) circles.push(resolved)
  }
  const polygons = []
  for (const id of polygonDefs.keys()) {
    const resolved = resolveObject('polygon', id)
    if (resolved) polygons.push(resolved)
  }
  const annotations = []
  for (const annotation of Array.isArray(model.annotations) ? model.annotations : []) {
    if (!annotation || annotation.type !== 'angle' || typeof annotation.id !== 'string') continue
    const a = resolvePoint(annotation.a), b = resolvePoint(annotation.b), c = resolvePoint(annotation.c)
    if (a && b && c) {
      annotations.push({ id: annotation.id, type: 'angle', a, b, c, aId: annotation.a, bId: annotation.b, cId: annotation.c })
    }
  }

  return {
    points, pointMap, segments, lines, circles, polygons, annotations, errors,
    segmentMap: new Map(segments.map(s => [s.id, s])),
    lineMap: new Map(lines.map(l => [l.id, l])),
    circleMap: new Map(circles.map(c => [c.id, c])),
    polygonMap: new Map(polygons.map(g => [g.id, g])),
    annotationMap: new Map(annotations.map(a => [a.id, a]))
  }
}

export function materializeScene(geom) {
  const points = []
  const used = new Set()
  if (geom && Array.isArray(geom.points)) {
    for (const p of geom.points) {
      used.add(p.id)
      const out = { id: p.id, x: p.x, y: p.y }
      if (p.fixed || p.dependent) out.fixed = true
      points.push(out)
    }
  }
  const segments = geom ? geom.segments.map(s => ({ id: s.id, a: s.aId, b: s.bId })) : []
  const lines = []
  if (geom) {
    for (const l of geom.lines) {
      if (!l.dep) {
        lines.push({ id: l.id, a: l.aId, b: l.bId })
      } else {
        let aId = `__geom_${l.id}_a`
        let bId = `__geom_${l.id}_b`
        while (used.has(aId) || used.has(bId)) { aId = '_' + aId; bId = '_' + bId }
        used.add(aId); used.add(bId)
        points.push({ id: aId, x: l.a.x, y: l.a.y, fixed: true }, { id: bId, x: l.b.x, y: l.b.y, fixed: true })
        lines.push({ id: l.id, a: aId, b: bId })
      }
    }
  }
  const circles = geom ? geom.circles.map(c => ({ id: c.id, center: c.centerId, r: c.r })) : []
  const polygons = geom ? geom.polygons.map(g => ({ id: g.id, points: g.pointIds.slice() })) : []
  return { points, segments, lines, circles, polygons }
}

// ------------------------------------------------------------------ intersections

function dedupeSort(points) {
  const sorted = points.map(p => ({ x: clean(p.x), y: clean(p.y) }))
    .sort((a, b) => (Math.abs(a.x - b.x) > 1e-7 ? a.x - b.x : a.y - b.y))
  const out = []
  for (const p of sorted) {
    if (!out.some(q => Math.abs(q.x - p.x) < 1e-7 && Math.abs(q.y - p.y) < 1e-7)) out.push(p)
  }
  return out
}

function asParam(obj) {
  if (!obj) return null
  if (obj.kind === 'segment') return { p: obj.a, d: sub(obj.b, obj.a), lo: 0, hi: 1 }
  if (obj.kind === 'line') return { p: obj.a, d: sub(obj.b, obj.a), lo: -Infinity, hi: Infinity }
  return null
}

function inRange(t, line) {
  return t >= line.lo - 1e-9 && t <= line.hi + 1e-9
}

export function intersectObjects(first, second) {
  if (!first || !second) return []
  const f = asParam(first), s = asParam(second)
  if (f && s) {
    const den = cross(f.d, s.d)
    if (Math.abs(den) < EPS) return []
    const diff = sub(s.p, f.p)
    const t = cross(diff, s.d) / den
    const u = cross(diff, f.d) / den
    if (!inRange(t, f) || !inRange(u, s)) return []
    return dedupeSort([add(f.p, mul(f.d, t))])
  }
  if ((f && second.kind === 'circle') || (s && first.kind === 'circle')) {
    const line = f || s
    const circle = f ? second : first
    const fx = sub(line.p, circle.center)
    const a = dot(line.d, line.d)
    const b = 2 * dot(fx, line.d)
    const c = dot(fx, fx) - circle.r * circle.r
    const disc = b * b - 4 * a * c
    if (disc < -1e-8 || a < EPS) return []
    const root = Math.sqrt(Math.max(0, disc))
    const ts = root < 1e-9 ? [-b / (2 * a)] : [(-b - root) / (2 * a), (-b + root) / (2 * a)]
    const hits = []
    for (const t of ts) if (inRange(t, line)) hits.push(add(line.p, mul(line.d, t)))
    return dedupeSort(hits)
  }
  if (first.kind === 'circle' && second.kind === 'circle') {
    const c1 = first.center, c2 = second.center
    const d = dist(c1, c2)
    if (d < EPS || d > first.r + second.r + 1e-9 || d < Math.abs(first.r - second.r) - 1e-9) return []
    const a = (first.r * first.r - second.r * second.r + d * d) / (2 * d)
    const h2 = first.r * first.r - a * a
    const ux = (c2.x - c1.x) / d, uy = (c2.y - c1.y) / d
    const base = { x: c1.x + a * ux, y: c1.y + a * uy }
    if (h2 <= 1e-10) return dedupeSort([base])
    const h = Math.sqrt(h2)
    return dedupeSort([
      { x: base.x - uy * h, y: base.y + ux * h },
      { x: base.x + uy * h, y: base.y - ux * h }
    ])
  }
  return []
}

// ------------------------------------------------------------------ transforms

export function transformXY(point, spec, geom) {
  if (!point || !spec) return null
  if (spec.type === 'reflect') {
    const axis = spec.axis || {}
    if (axis.kind === 'x') return { x: clean(point.x), y: clean(-point.y) }
    if (axis.kind === 'y') return { x: clean(-point.x), y: clean(point.y) }
    let p1 = null, p2 = null
    if (axis.kind === 'points') {
      p1 = geom && geom.pointMap.get(axis.a)
      p2 = geom && geom.pointMap.get(axis.b)
    } else if (axis.kind === 'line') {
      const obj = (geom && geom.segmentMap.get(axis.id)) || (geom && geom.lineMap.get(axis.id))
      if (obj) { p1 = obj.a; p2 = obj.b }
    }
    if (!p1 || !p2) return null
    const d = sub(p2, p1), dd = dot(d, d)
    if (dd < EPS) return null
    const t = dot(sub(point, p1), d) / dd
    const foot = add(p1, mul(d, t))
    return { x: clean(2 * foot.x - point.x), y: clean(2 * foot.y - point.y) }
  }
  if (spec.type === 'rotate') {
    const center = spec.center == null ? { x: 0, y: 0 } : (geom && geom.pointMap.get(spec.center))
    const angle = Number(spec.angle)
    if (!center || !Number.isFinite(angle)) return null
    const rad = angle * Math.PI / 180
    const cos = Math.cos(rad), sin = Math.sin(rad)
    const dx = point.x - center.x, dy = point.y - center.y
    return { x: clean(center.x + dx * cos - dy * sin), y: clean(center.y + dx * sin + dy * cos) }
  }
  if (spec.type === 'translate') {
    const dx = Number(spec.dx), dy = Number(spec.dy)
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null
    return { x: clean(point.x + dx), y: clean(point.y + dy) }
  }
  return null
}

// ------------------------------------------------------------------ measurements

export function lineEquation(a, b) {
  if (!a || !b) return '—'
  const dx = b.x - a.x, dy = b.y - a.y
  if (Math.abs(dx) <= 1e-12) return `x = ${fmt(a.x)}`
  const m = dy / dx
  const c = a.y - m * a.x
  if (Math.abs(m) <= 1e-12) return `y = ${fmt(c)}`
  const mText = Math.abs(Math.abs(m) - 1) < 1e-12 ? (m < 0 ? '-' : '') + 'x' : `${fmt(m)}x`
  if (Math.abs(c) <= 1e-12) return `y = ${mText}`
  return `y = ${mText} ${c > 0 ? '+' : '-'} ${fmt(Math.abs(c))}`
}

export function segmentInfo(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y
  const len = Math.hypot(dx, dy)
  const vertical = Math.abs(dx) <= 1e-12
  return {
    length: len, dx, dy, vertical,
    slope: vertical ? null : dy / dx,
    midpoint: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    equation: lineEquation(a, b)
  }
}

export function circleEquation(center, r) {
  const h = center.x, k = center.y
  const xTerm = Math.abs(h) <= 1e-12 ? 'x^2' : `(x ${h > 0 ? '-' : '+'} ${fmt(Math.abs(h))})^2`
  const yTerm = Math.abs(k) <= 1e-12 ? 'y^2' : `(y ${k > 0 ? '-' : '+'} ${fmt(Math.abs(k))})^2`
  return `${xTerm} + ${yTerm} = ${fmt(r * r)}`
}

export function circleInfo(circle) {
  const r = circle.r
  return {
    radius: r, diameter: r * 2, circumference: 2 * Math.PI * r, area: Math.PI * r * r,
    equation: circleEquation(circle.center, r)
  }
}

export function polygonInfo(points) {
  if (!Array.isArray(points) || !points.length) return { area: 0, perimeter: 0, centroid: { x: 0, y: 0 } }
  let twice = 0, cx = 0, cy = 0, perimeter = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length]
    const factor = a.x * b.y - b.x * a.y
    twice += factor
    cx += (a.x + b.x) * factor
    cy += (a.y + b.y) * factor
    perimeter += dist(a, b)
  }
  const area = Math.abs(twice) / 2
  const centroid = Math.abs(twice) > EPS
    ? { x: cx / (3 * twice), y: cy / (3 * twice) }
    : { x: points.reduce((s, p) => s + p.x, 0) / points.length, y: points.reduce((s, p) => s + p.y, 0) / points.length }
  return { area, perimeter, centroid }
}

export function measureAngleDeg(a, b, c) {
  if (!a || !b || !c) return null
  const u = sub(a, b), v = sub(c, b)
  const lu = length(u), lv = length(v)
  if (lu < EPS || lv < EPS) return null
  const cos = clamp(dot(u, v) / (lu * lv), -1, 1)
  return Math.acos(cos) * 180 / Math.PI
}

function polygonKind(n) {
  if (n === 3) return 'triangle'
  if (n === 4) return 'quadrilateral'
  if (n === 5) return 'pentagon'
  if (n === 6) return 'hexagon'
  return `${n}-gon`
}

export function localFacts(geom) {
  if (!geom) return []
  const out = []
  for (const p of geom.points) {
    const kind = p.dependent ? ` [${describeDep(p.depDef || { type: p.depType || 'dependent' })}]` : p.fixed ? ' [fixed]' : ''
    out.push(`${p.id} = (${fmt(p.x)}, ${fmt(p.y)})${kind}`)
  }
  for (const s of geom.segments) {
    const info = segmentInfo(s.a, s.b)
    const slope = info.vertical ? 'vertical' : `slope ${fmt(info.slope)}`
    out.push(`segment ${s.id}: ${s.aId}–${s.bId}, length ${fmt(info.length)}, ${slope}, ${info.equation}`)
  }
  for (const l of geom.lines) {
    const info = segmentInfo(l.a, l.b)
    const def = l.dep ? ` (${l.depType === 'perpendicular' ? 'perpendicular to' : 'parallel to'} ${l.refId} through ${l.throughId})` : ''
    const slope = info.vertical ? 'vertical' : `slope ${fmt(info.slope)}`
    out.push(`line ${l.id}: ${info.equation}, ${slope}${def}`)
  }
  for (const c of geom.circles) {
    const info = circleInfo(c)
    const def = c.dep ? ` through ${c.throughId}` : ''
    out.push(`circle ${c.id}: center ${c.centerId} (${fmt(c.center.x)}, ${fmt(c.center.y)}), radius ${fmt(info.radius)}${def}, ${info.equation}`)
  }
  for (const g of geom.polygons) {
    const info = polygonInfo(g.points)
    out.push(`polygon ${g.id} (${polygonKind(g.points.length)}): area ${fmt(info.area)}, perimeter ${fmt(info.perimeter)}`)
  }
  for (const a of geom.annotations) {
    const deg = measureAngleDeg(a.a, a.b, a.c)
    if (deg != null) out.push(`angle ${a.id}: ${fmt(deg, 2)}° at ${a.bId} (${a.aId}–${a.bId}–${a.cId})`)
  }
  return out
}

// ------------------------------------------------------------------ lesson checks & progress

function findPoint(geom, name) {
  if (!geom || name === null || name === undefined) return null
  const key = String(name)
  if (geom.pointMap.has(key)) return geom.pointMap.get(key)
  const lower = key.toLowerCase()
  for (const [id, point] of geom.pointMap) if (id.toLowerCase() === lower) return point
  return null
}

function missingNames(geom, names) {
  return names.filter(name => !findPoint(geom, name))
}

function segmentNames(segment) {
  if (Array.isArray(segment) && segment.length === 2) return [String(segment[0]), String(segment[1])]
  if (typeof segment === 'string') {
    if (segment.length === 2) return [segment[0], segment[1]]
    const parts = segment.split(/[-_]/).filter(Boolean)
    if (parts.length === 2) return parts
  }
  return null
}

function segmentLengthFor(geom, segment) {
  const names = segmentNames(segment)
  if (!names) return { ok: false, missing: String(segment), label: String(segment) }
  const label = typeof segment === 'string' ? segment : names.join('')
  const missing = missingNames(geom, names)
  if (missing.length) return { ok: false, missing, label }
  const a = findPoint(geom, names[0]), b = findPoint(geom, names[1])
  return { ok: true, length: dist(a, b), a, b, label }
}

function pointOnSegment(p, a, b, tol = TOL) {
  const ab = sub(b, a), ap = sub(p, a)
  const len = length(ab)
  if (len < EPS) return false
  if (Math.abs(cross(ab, ap)) > tol * Math.max(1, len)) return false
  const t = dot(ab, ap) / dot(ab, ab)
  return t >= -tol && t <= 1 + tol
}

function pointLineDistance(p, a, b) {
  const ab = sub(b, a)
  const len = length(ab)
  if (len < EPS) return null
  return Math.abs(cross(ab, sub(p, a))) / len
}

function angleFromNames(geom, name) {
  if (typeof name !== 'string' || name.length < 3) return null
  const [a, b, c] = [name[0], name[1], name[2]]
  const pa = findPoint(geom, a), pb = findPoint(geom, b), pc = findPoint(geom, c)
  if (!pa || !pb || !pc) return null
  return measureAngleDeg(pa, pb, pc)
}

function areaOfPolygon(geom, id) {
  const poly = geom.polygonMap.get(String(id))
  return poly ? polygonInfo(poly.points).area : null
}

export function evaluateLessonCheck(check, geom, _model) {
  if (!check) return { ok: false, reason: 'This lesson has no executable check.' }
  const type = String(check.type || '')
  const params = check.params && typeof check.params === 'object' ? check.params : {}
  const fail = reason => ({ ok: false, reason })
  const pass = reason => ({ ok: true, reason })
  const list = value => Array.isArray(value) ? value : (value === undefined || value === null ? [] : [value])
  const geomReady = geom && geom.pointMap && geom.pointMap.size

  const missingFor = names => {
    const missing = missingNames(geom, names.filter(n => n !== undefined && n !== null).map(String))
    return missing.length ? fail(`Name point${missing.length > 1 ? 's' : ''} ${missing.join(', ')} to run this check.`) : null
  }

  switch (type) {
    case 'equal-length': {
      const segs = list(params.segments)
      if (segs.length < 2) return fail('The check needs at least two segments.')
      const resolved = segs.map(seg => segmentLengthFor(geom, seg))
      const bad = resolved.filter(r => !r.ok)
      if (bad.length) return fail(`Name point${bad[0].missing.length > 1 ? 's' : ''} ${bad[0].missing.join(', ')} to run this check.`)
      const lengths = resolved.map(r => r.length)
      const allEqual = lengths.every(len => nearlyEqual(len, lengths[0]))
      const summary = resolved.map(r => `${r.label} = ${fmt(r.length)}`).join(', ')
      return allEqual ? pass(`${summary}. All equal.`) : fail(`${summary}. Lengths differ.`)
    }
    case 'equal-distance': {
      const centerName = String(params.center ?? 'O')
      const names = list(params.points).map(String)
      const miss = missingFor([centerName, ...names])
      if (miss) return miss
      if (names.length < 2) return fail('The check needs at least two points.')
      const center = findPoint(geom, centerName)
      const ds = names.map(name => dist(center, findPoint(geom, name)))
      const allEqual = ds.every(d => nearlyEqual(d, ds[0]))
      const summary = names.map((name, i) => `${centerName}${name} = ${fmt(ds[i])}`).join(', ')
      return allEqual ? pass(`${summary}. All equal.`) : fail(`${summary}. Distances differ.`)
    }
    case 'perpendicular':
    case 'parallel': {
      const segs = list(params.segments)
      if (segs.length < 2) return fail('The check needs two segments.')
      const r1 = segmentLengthFor(geom, segs[0]), r2 = segmentLengthFor(geom, segs[1])
      for (const r of [r1, r2]) if (!r.ok) return fail(`Name point${r.missing.length > 1 ? 's' : ''} ${r.missing.join(', ')} to run this check.`)
      const u = sub(r1.b, r1.a), v = sub(r2.b, r2.a)
      if (length(u) < EPS || length(v) < EPS) return fail('Both segments need distinct endpoints.')
      if (type === 'perpendicular') {
        const d = dot(u, v)
        const scale = Math.max(1, length(u) * length(v))
        return Math.abs(d) <= TOL * scale
          ? pass(`${r1.label} and ${r2.label} meet at a right angle (dot product 0).`)
          : fail(`${r1.label} and ${r2.label} are not perpendicular (dot product ${fmt(d)}).`)
      }
      const c = cross(u, v)
      const scale = Math.max(1, length(u) * length(v))
      return Math.abs(c) <= TOL * scale
        ? pass(`${r1.label} and ${r2.label} are parallel (cross product 0).`)
        : fail(`${r1.label} and ${r2.label} are not parallel (cross product ${fmt(c)}).`)
    }
    case 'perpendicular-bisector': {
      const seg = params.segment ?? ['A', 'B']
      const line = params.line ?? ['C', 'D']
      const segNamesList = segmentNames(seg), lineNamesList = segmentNames(line)
      if (!segNamesList || !lineNamesList) return fail('The check needs two named segments.')
      const miss = missingFor([...segNamesList, ...lineNamesList])
      if (miss) return miss
      const a = findPoint(geom, segNamesList[0]), b = findPoint(geom, segNamesList[1])
      const c = findPoint(geom, lineNamesList[0]), d = findPoint(geom, lineNamesList[1])
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      const onLine = pointOnSegment(mid, c, d)
      const dotValue = dot(sub(b, a), sub(d, c))
      const scale = Math.max(1, length(sub(b, a)) * length(sub(d, c)))
      if (onLine && Math.abs(dotValue) <= TOL * scale) return pass(`Midpoint of ${segNamesList.join('')} lies on ${lineNamesList.join('')} at a right angle.`)
      if (!onLine) return fail(`Line ${lineNamesList.join('')} does not pass through the midpoint of ${segNamesList.join('')}.`)
      return fail(`Line ${lineNamesList.join('')} is not perpendicular to ${segNamesList.join('')} (dot product ${fmt(dotValue)}).`)
    }
    case 'midpoint': {
      const seg = params.segment ?? ['A', 'B']
      let pointName = String(params.point ?? 'M')
      const names = segmentNames(seg)
      if (!names) return fail('The check needs a named segment.')
      const segMiss = missingFor(names)
      if (segMiss) return segMiss
      const a = findPoint(geom, names[0]), b = findPoint(geom, names[1])
      let m = findPoint(geom, pointName)
      if (!m) {
        // Accept an unnamed constructed midpoint (Midpoint tool) as well as the expected name.
        for (const p of geom.points) {
          if (!p.dependent || !p.depDef || p.depDef.type !== 'midpoint') continue
          const dep = p.depDef
          if ((dep.a === names[0] && dep.b === names[1]) || (dep.a === names[1] && dep.b === names[0])) {
            m = p
            pointName = p.id
            break
          }
        }
      }
      if (!m) return fail(`Name point ${pointName} to run this check.`)
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      return pointsEqual(m, mid)
        ? pass(`${pointName} is the midpoint of ${names.join('')} at (${fmt(mid.x)}, ${fmt(mid.y)}).`)
        : fail(`${pointName} is at (${fmt(m.x)}, ${fmt(m.y)}); the midpoint should be (${fmt(mid.x)}, ${fmt(mid.y)}).`)
    }
    case 'centroid': {
      const tri = list(params.triangle ?? ['A', 'B', 'C']).map(String)
      const pointName = String(params.point ?? 'G')
      const miss = missingFor([...tri, pointName])
      if (miss) return miss
      const pts = tri.map(name => findPoint(geom, name))
      const g = findPoint(geom, pointName)
      const avg = { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length }
      return pointsEqual(g, avg)
        ? pass(`${pointName} is the centroid of ${tri.join('')} at (${fmt(avg.x)}, ${fmt(avg.y)}).`)
        : fail(`${pointName} is at (${fmt(g.x)}, ${fmt(g.y)}); the centroid should be (${fmt(avg.x)}, ${fmt(avg.y)}).`)
    }
    case 'orthocenter': {
      const tri = list(params.triangle ?? ['A', 'B', 'C']).map(String)
      const pointName = String(params.point ?? 'H')
      const miss = missingFor([...tri, pointName])
      if (miss) return miss
      if (tri.length < 3) return fail('The check needs three vertices.')
      const [a, b, c] = tri.map(name => findPoint(geom, name))
      const h = findPoint(geom, pointName)
      const checks = [
        Math.abs(dot(sub(a, h), sub(b, c))),
        Math.abs(dot(sub(b, h), sub(c, a))),
        Math.abs(dot(sub(c, h), sub(a, b)))
      ]
      const scale = Math.max(1, dist(a, b) * dist(a, c))
      return checks.every(v => v <= TOL * scale)
        ? pass(`${pointName} lies on all three altitudes of ${tri.join('')}.`)
        : fail(`${pointName} is not on every altitude of ${tri.join('')}.`)
    }
    case 'thales': {
      const diam = list(params.diameter ?? ['A', 'B'])
      const pointName = String(params.point ?? 'C')
      const names = segmentNames(diam)
      if (!names) return fail('The check needs a diameter segment.')
      const miss = missingFor([...names, pointName])
      if (miss) return miss
      const a = findPoint(geom, names[0]), b = findPoint(geom, names[1]), c = findPoint(geom, pointName)
      const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      const r = dist(a, b) / 2
      if (r < EPS) return fail('The diameter needs two distinct endpoints.')
      const onCircle = nearlyEqual(dist(center, c), r)
      const right = Math.abs(dot(sub(c, a), sub(c, b))) <= TOL * Math.max(1, dist(a, c) * dist(b, c))
      if (onCircle && right) return pass(`${pointName} lies on the circle with diameter ${names.join('')} and angle ${names[0]}${pointName}${names[1]} = 90°.`)
      if (!onCircle) return fail(`${pointName} is ${fmt(dist(center, c))} from the center; the radius is ${fmt(r)}.`)
      return fail(`Angle ${names[0]}${pointName}${names[1]} is not 90° yet (${fmt(measureAngleDeg(a, c, b), 1)}°).`)
    }
    case 'midsegment': {
      const base = params.base ?? ['A', 'B']
      const baseNames = segmentNames(base)
      const third = String(params.third ?? 'C')
      const mid1 = String(params.mid1 ?? 'D'), mid2 = String(params.mid2 ?? 'E')
      if (!baseNames) return fail('The check needs a base segment.')
      const miss = missingFor([...baseNames, third, mid1, mid2])
      if (miss) return miss
      const a = findPoint(geom, baseNames[0]), b = findPoint(geom, baseNames[1])
      const c = findPoint(geom, third), d = findPoint(geom, mid1), e = findPoint(geom, mid2)
      const dMid = { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }
      const eMid = { x: (b.x + c.x) / 2, y: (b.y + c.y) / 2 }
      if (!pointsEqual(d, dMid)) return fail(`${mid1} should be the midpoint of ${baseNames[0]}${third}.`)
      if (!pointsEqual(e, eMid)) return fail(`${mid2} should be the midpoint of ${baseNames[1]}${third}.`)
      const parallel = Math.abs(cross(sub(b, a), sub(e, d))) <= TOL * Math.max(1, dist(a, b) * dist(d, e))
      const half = nearlyEqual(dist(a, b), 2 * dist(d, e))
      if (parallel && half) return pass(`${mid1}${mid2} joins the midpoints; it is parallel to ${baseNames.join('')} and half as long.`)
      if (!parallel) return fail(`${mid1}${mid2} is not parallel to ${baseNames.join('')}.`)
      return fail(`${mid1}${mid2} should be half of ${baseNames.join('')} (currently ${fmt(dist(d, e))} vs ${fmt(dist(a, b) / 2)}).`)
    }
    case 'angle-sum': {
      const names = list(params.angles).map(String)
      const expected = Number.isFinite(Number(params.expected)) ? Number(params.expected) : 180
      if (names.length < 2) return fail('The check needs at least two angle names.')
      const miss = missingFor(names.filter(n => n.length === 1))
      if (miss) return miss
      const values = []
      if (names.every(n => n.length === 1)) {
        // Angle names are triangle vertices: compute the interior angles of that triangle.
        if (names.length < 3) return fail('Name three vertices for the angle sum check.')
        const pts = names.map(n => findPoint(geom, n))
        for (let i = 0; i < 3; i++) {
          const v = measureAngleDeg(pts[(i + 1) % 3], pts[i], pts[(i + 2) % 3])
          if (v == null) return fail('The triangle vertices must be distinct.')
          values.push(v)
        }
      } else {
        for (const name of names) {
          const gap = missingFor([...new Set(name.split(''))])
          if (gap) return gap
          const value = angleFromNames(geom, name)
          if (value == null) return fail(`Could not measure angle ${name}.`)
          values.push(value)
        }
      }
      const sum = values.reduce((s, v) => s + v, 0)
      return nearlyEqual(sum, expected)
        ? pass(`Angles add to ${fmt(sum, 2)}° (expected ${fmt(expected)}°).`)
        : fail(`Angles add to ${fmt(sum, 2)}°; expected ${fmt(expected)}°.`)
    }
    case 'equal-angle': {
      const names = list(params.angles).map(String)
      if (names.length < 2) return fail('The check needs two angles.')
      const values = []
      for (const name of names.slice(0, 2)) {
        const miss = missingFor([...new Set(name.split(''))])
        if (miss) return miss
        const value = angleFromNames(geom, name)
        if (value == null) return fail(`Could not measure angle ${name}.`)
        values.push(value)
      }
      return nearlyEqual(values[0], values[1], 1e-3)
        ? pass(`${names[0]} = ${names[1]} = ${fmt(values[0], 2)}°.`)
        : fail(`${names[0]} = ${fmt(values[0], 2)}°, ${names[1]} = ${fmt(values[1], 2)}°; they are not equal yet.`)
    }
    case 'pythagoras': {
      const legs = list(params.legs).map(String)
      const hyp = String(params.hypotenuse ?? 'c')
      const areas = [...legs, hyp].map(id => areaOfPolygon(geom, id))
      if (areas.some(a => a === null)) return fail(`Draw polygons named ${[...legs, hyp].filter(id => !geom.polygonMap.has(id)).join(', ')} for the squares.`)
      const sum = areas[0] + areas[1]
      return nearlyEqual(sum, areas[2])
        ? pass(`Area(${legs[0]}) + Area(${legs[1]}) = ${fmt(sum)} = Area(${hyp}).`)
        : fail(`Area(${legs[0]}) + Area(${legs[1]}) = ${fmt(sum)}, but Area(${hyp}) = ${fmt(areas[2])}.`)
    }
    case 'similar': {
      const pairs = list(params.pairs)
      if (pairs.length < 2) return fail('The check needs at least two side pairs.')
      const ratios = []
      for (const pair of pairs) {
        if (!Array.isArray(pair) || pair.length < 2) return fail('Each similarity pair needs two segments.')
        const r1 = segmentLengthFor(geom, pair[0]), r2 = segmentLengthFor(geom, pair[1])
        for (const r of [r1, r2]) if (!r.ok) return fail(`Name point${r.missing.length > 1 ? 's' : ''} ${r.missing.join(', ')} to run this check.`)
        if (r2.length < EPS) return fail(`Segment ${r2.label} has zero length.`)
        ratios.push(r1.length / r2.length)
      }
      const same = ratios.every(r => nearlyEqual(r, ratios[0], 1e-3))
      const summary = ratios.map((r, i) => `${segmentLengthFor(geom, pairs[i][0]).label}/${segmentLengthFor(geom, pairs[i][1]).label} = ${fmt(r)}`).join(', ')
      return same ? pass(`${summary}. Corresponding ratios match.`) : fail(`${summary}. Ratios differ.`)
    }
    case 'coordinate-distance': {
      const pair = params.pair ?? ['A', 'B']
      const names = segmentNames(pair)
      if (!names) return fail('The check needs a point pair.')
      const miss = missingFor(names)
      if (miss) return miss
      const a = findPoint(geom, names[0]), b = findPoint(geom, names[1])
      const expected = Number(params.expected)
      const actual = dist(a, b)
      if (!Number.isFinite(expected)) return fail('This check needs an expected distance.')
      return nearlyEqual(actual, expected)
        ? pass(`${names.join('')} = ${fmt(actual)} (expected ${fmt(expected)}).`)
        : fail(`${names.join('')} = ${fmt(actual)}; expected ${fmt(expected)}.`)
    }
    case 'coordinate-slope': {
      const pair = params.pair ?? ['A', 'B']
      const names = segmentNames(pair)
      if (!names) return fail('The check needs a point pair.')
      const miss = missingFor(names)
      if (miss) return miss
      const a = findPoint(geom, names[0]), b = findPoint(geom, names[1])
      const expected = Number(params.expected)
      const dx = b.x - a.x, dy = b.y - a.y
      if (!Number.isFinite(expected)) return fail('This check needs an expected slope.')
      if (Math.abs(dx) < EPS) return fail(`${names.join('')} is vertical; expected slope ${fmt(expected)}.`)
      const slope = dy / dx
      return nearlyEqual(slope, expected)
        ? pass(`Slope of ${names.join('')} = ${fmt(slope)} (expected ${fmt(expected)}).`)
        : fail(`Slope of ${names.join('')} = ${fmt(slope)}; expected ${fmt(expected)}.`)
    }
    case 'angle-bisector': {
      const vertex = String(params.vertex ?? 'A'), point = String(params.point ?? 'P')
      const ray1 = String(params.ray1 ?? 'B'), ray2 = String(params.ray2 ?? 'C')
      const miss = missingFor([vertex, point, ray1, ray2])
      if (miss) return miss
      const v = findPoint(geom, vertex), p = findPoint(geom, point)
      const a = findPoint(geom, ray1), b = findPoint(geom, ray2)
      const d1 = pointLineDistance(p, v, a), d2 = pointLineDistance(p, v, b)
      if (d1 == null || d2 == null) return fail('The rays need distinct points.')
      if (d1 < EPS) return fail(`Point ${point} lies on ray ${vertex}${ray1}; move it inside the angle.`)
      return nearlyEqual(d1, d2)
        ? pass(`${point} is equidistant from both rays (${fmt(d1)}).`)
        : fail(`Distances from ${point} to the rays differ: ${fmt(d1)} vs ${fmt(d2)}.`)
    }
    case 'reflection': {
      const axis = params.axis ?? ['P', 'Q']
      const axisNames = segmentNames(axis)
      if (!axisNames) return fail('The check needs a mirror line.')
      const pairs = list(params.pairs)
      const pairNames = []
      for (const pair of pairs) {
        if (Array.isArray(pair) && pair.length >= 2) pairNames.push(String(pair[0]), String(pair[1]))
        else if (typeof pair === 'string' && pair.length >= 2) pairNames.push(pair[0], pair.slice(1))
      }
      const miss = missingFor([...axisNames, ...pairNames])
      if (miss) return miss
      const p0 = findPoint(geom, axisNames[0]), p1 = findPoint(geom, axisNames[1])
      if (dist(p0, p1) < EPS) return fail('The mirror line needs two distinct points.')
      for (const pair of pairs) {
        const names = Array.isArray(pair) ? [String(pair[0]), String(pair[1])] : [pair[0], String(pair).slice(1)]
        const x = findPoint(geom, names[0]), y = findPoint(geom, names[1])
        if (dist(x, y) < EPS) return fail(`${names[0]} and ${names[1]} coincide; each image must be distinct from its source.`)
        const mid = { x: (x.x + y.x) / 2, y: (x.y + y.y) / 2 }
        if (!pointOnSegment(mid, p0, p1)) return fail(`The midpoint of ${names[0]}${names[1]} is not on the mirror line ${axisNames.join('')}.`)
        const d = sub(y, x), axisDir = sub(p1, p0)
        if (Math.abs(dot(d, axisDir)) > TOL * Math.max(1, length(d) * length(axisDir))) {
          return fail(`${names[0]}${names[1]} is not perpendicular to the mirror line ${axisNames.join('')}.`)
        }
      }
      return pass(`Every image pair is perpendicular to ${axisNames.join('')} and bisected by it.`)
    }
    case 'isometry': {
      const fromNames = list(params.from).map(String), toNames = list(params.to).map(String)
      if (fromNames.length < 2 || fromNames.length !== toNames.length) return fail('The check needs matching lists of at least two points.')
      const miss = missingFor([...fromNames, ...toNames])
      if (miss) return miss
      const fromPts = fromNames.map(n => findPoint(geom, n)), toPts = toNames.map(n => findPoint(geom, n))
      for (let i = 0; i < fromPts.length; i++) {
        for (let j = i + 1; j < fromPts.length; j++) {
          const d1 = dist(fromPts[i], fromPts[j]), d2 = dist(toPts[i], toPts[j])
          if (!nearlyEqual(d1, d2)) {
            return fail(`${fromNames[i]}${fromNames[j]} = ${fmt(d1)} but ${toNames[i]}${toNames[j]} = ${fmt(d2)}.`)
          }
        }
      }
      return pass(`All pairwise distances match between ${fromNames.join('')} and ${toNames.join('')}.`)
    }
    case 'parallel-perpendicular': {
      const base = params.base ?? ['A', 'B']
      const baseNames = segmentNames(base)
      const pointName = String(params.point ?? 'P')
      if (!baseNames) return fail('The check needs a base segment.')
      const miss = missingFor([...baseNames, pointName])
      if (miss) return miss
      const a = findPoint(geom, baseNames[0]), b = findPoint(geom, baseNames[1]), p = findPoint(geom, pointName)
      if (dist(a, b) < EPS) return fail('The base segment needs two distinct endpoints.')
      const baseDir = sub(b, a)
      const throughPoint = obj => {
        const len = dist(obj.a, obj.b)
        if (len < EPS) return false
        return pointLineDistance(p, obj.a, obj.b) <= TOL * Math.max(1, len)
      }
      const directionOk = (obj, wantParallel) => {
        if (!obj || !obj.a || !obj.b) return false
        const d = sub(obj.b, obj.a)
        if (length(d) < EPS) return false
        const scale = Math.max(1, length(baseDir) * length(d))
        return wantParallel
          ? Math.abs(cross(baseDir, d)) <= TOL * scale
          : Math.abs(dot(baseDir, d)) <= TOL * scale
      }
      const candidates = [...geom.lines, ...geom.segments]
      const pick = (named, wantParallel) => {
        if (named) {
          const obj = geom.lineMap.get(String(named)) || geom.segmentMap.get(String(named))
          return obj && directionOk(obj, wantParallel) && throughPoint(obj) ? obj : null
        }
        return candidates.find(obj => directionOk(obj, wantParallel) && throughPoint(obj)) || null
      }
      const par = pick(params.parallel, true)
      const perp = pick(params.perpendicular, false)
      if (par && perp) return pass(`Line ${par.id} is parallel to ${baseNames.join('')} through ${pointName}; line ${perp.id} is perpendicular through ${pointName}.`)
      if (!par && !perp) return fail(`Draw a line through ${pointName} parallel to ${baseNames.join('')} and one perpendicular to it.`)
      if (!par) return fail(`Line ${perp.id} is perpendicular, but no line through ${pointName} is parallel to ${baseNames.join('')} yet.`)
      return fail(`Line ${par.id} is parallel, but no line through ${pointName} is perpendicular to ${baseNames.join('')} yet.`)
    }
    case 'triangle-centers': {
      const tri = list(params.triangle ?? ['A', 'B', 'C']).map(String)
      const gName = String(params.centroid ?? 'G'), oName = String(params.circumcenter ?? 'O')
      const iName = String(params.incenter ?? 'I'), hName = String(params.orthocenter ?? 'H')
      const miss = missingFor([...tri, gName, oName, iName, hName])
      if (miss) return miss
      if (tri.length < 3) return fail('The check needs three triangle vertices.')
      const [a, b, c] = tri.map(name => findPoint(geom, name))
      const g = findPoint(geom, gName), o = findPoint(geom, oName), i = findPoint(geom, iName), h = findPoint(geom, hName)
      const problems = []
      const avg = { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3 }
      if (!pointsEqual(g, avg)) problems.push(`${gName} is not the centroid`)
      const da = dist(o, a), db = dist(o, b), dc = dist(o, c)
      if (!(nearlyEqual(da, db) && nearlyEqual(da, dc))) problems.push(`${oName} is not equidistant from the vertices`)
      const sideAB = pointLineDistance(i, a, b), sideBC = pointLineDistance(i, b, c), sideCA = pointLineDistance(i, c, a)
      if (sideAB == null || sideBC == null || sideCA == null || sideAB < EPS ||
          !(nearlyEqual(sideAB, sideBC) && nearlyEqual(sideAB, sideCA))) {
        problems.push(`${iName} is not equidistant from the three sides`)
      }
      const altScale = Math.max(1, dist(a, b) * dist(a, c))
      const alt = [
        Math.abs(dot(sub(a, h), sub(b, c))),
        Math.abs(dot(sub(b, h), sub(c, a))),
        Math.abs(dot(sub(c, h), sub(a, b)))
      ]
      if (!alt.every(v => v <= TOL * altScale)) problems.push(`${hName} is not the orthocenter`)
      return problems.length ? fail(problems.join('; ') + '.') : pass(`Centroid ${gName}, circumcenter ${oName}, incenter ${iName} and orthocenter ${hName} all verify for ${tri.join('')}.`)
    }
    case 'isometry-sets': {
      const sets = list(params.sets).map(set => list(set).map(String))
      if (sets.length < 2 || sets.some(set => set.length < 2)) return fail('The check needs at least two sets of two or more points.')
      const sizes = new Set(sets.map(set => set.length))
      if (sizes.size > 1) return fail('Every image set needs the same number of points as the source.')
      const miss = missingFor(sets.flat())
      if (miss) return miss
      const resolved = sets.map(set => set.map(name => findPoint(geom, name)))
      for (let s = 1; s < resolved.length; s++) {
        for (let i = 0; i < resolved[0].length; i++) {
          for (let j = i + 1; j < resolved[0].length; j++) {
            const d0 = dist(resolved[0][i], resolved[0][j])
            const ds = dist(resolved[s][i], resolved[s][j])
            if (!nearlyEqual(d0, ds)) {
              return fail(`${sets[s][i]}${sets[s][j]} = ${fmt(ds)} but ${sets[0][i]}${sets[0][j]} = ${fmt(d0)}; the image is not congruent.`)
            }
          }
        }
      }
      return pass(`All ${resolved.length} figures preserve pairwise distances (${sets.map(set => set.join('')).join(', ')}).`)
    }
    case 'area-sum': {
      const parts = list(params.parts).map(String)
      const whole = String(params.whole ?? 'R')
      const area = id => areaOfPolygon(geom, id)
      const areas = parts.map(area)
      const wholeArea = area(whole)
      const missingPolys = [...parts, whole].filter(id => !geom.polygonMap.has(id))
      if (missingPolys.length) return fail(`Draw polygons named ${missingPolys.join(', ')} for the area check.`)
      if (areas.some(a => a === null) || wholeArea === null) return fail('The polygons for this check could not be measured.')
      const sum = areas.reduce((s, a) => s + a, 0)
      return nearlyEqual(sum, wholeArea)
        ? pass(`Piece areas add to ${fmt(sum)} = area of ${whole}.`)
        : fail(`Piece areas add to ${fmt(sum)}, but area of ${whole} is ${fmt(wholeArea)}.`)
    }
    default:
      return fail(type ? `The check type "${type}" is not supported by local checking.` : 'This lesson has no executable check.')
  }
}

const STEP_STOPWORDS = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'onto', 'then', 'than',
  'are', 'was', 'were', 'will', 'can', 'you', 'your', 'use', 'using', 'draw', 'mark', 'label', 'measure', 'check',
  'confirm', 'record', 'repeat', 'compare', 'find', 'make', 'create', 'add', 'one', 'two', 'all', 'each', 'its',
  'their', 'them', 'not', 'but', 'has', 'have', 'also', 'like', 'just', 'after', 'before', 'where', 'when', 'what',
  'which', 'how', 'why', 'does', 'let', 'get', 'set', 'new', 'now', 'out', 'off', 'over', 'under', 'about', 'between',
  'through', 'across', 'inside', 'outside', 'first', 'second', 'third', 'optionally', 'optional', 'again', 'other',
  'another', 'same', 'different', 'keep', 'move', 'watch', 'observe', 'try', 'place', 'on', 'in', 'of', 'to', 'a', 'an',
  'is', 'it', 'or', 'as', 'by', 'at', 'be', 'so', 'if', 'up', 'we'])

export function stepTokens(text) {
  return [...new Set(String(text || '').toLowerCase().split(/[^a-z0-9]+/)
    .filter(token => token.length >= 3 && !STEP_STOPWORDS.has(token)))]
}

export function geometryCorpus(geom, extraText = '') {
  const parts = Array.isArray(extraText) ? extraText.slice() : [String(extraText || '')]
  parts.push(...localFacts(geom))
  return parts.join('\n').toLowerCase()
}

function stemToken(token) {
  return token.replace(/(ing|ed|es|s)$/, '')
}

function tokenMatches(token, corpusWords) {
  if (corpusWords.has(token)) return true
  const stem = stemToken(token)
  return stem.length >= 3 && stem !== token && corpusWords.has(stem)
}

export function evaluateLessonSteps(lesson, corpus) {
  if (!lesson || !Array.isArray(lesson.steps)) return []
  const words = new Set()
  for (const word of String(corpus || '').toLowerCase().split(/[^a-z0-9]+/)) {
    if (!word) continue
    words.add(word)
    const stem = stemToken(word)
    if (stem.length >= 3) words.add(stem)
  }
  return lesson.steps.map(step => {
    const tokens = stepTokens(step)
    if (!tokens.length) return false
    const matched = tokens.filter(token => tokenMatches(token, words)).length
    const needed = Math.max(1, Math.floor(tokens.length * 0.5))
    return matched >= needed
  })
}

// ------------------------------------------------------------------ view helpers

export function niceStepCeil(raw) {
  const value = Math.max(raw, 1e-9)
  const power = Math.pow(10, Math.floor(Math.log10(value)))
  const f = value / power
  if (f <= 1) return 1 * power
  if (f <= 2) return 2 * power
  if (f <= 5) return 5 * power
  return 10 * power
}

export function gridSpec(scale) {
  const minor = niceStepCeil(30 / scale)
  const major = niceStepCeil(90 / scale)
  return { minor, major }
}

function clipInfiniteLine(x1, y1, x2, y2, w, h) {
  const dx = x2 - x1, dy = y2 - y1
  let t0 = -Infinity, t1 = Infinity
  const checks = [[-dx, x1], [dx, w - x1], [-dy, y1], [dy, h - y1]]
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-12) {
      if (q < 0) return null
    } else {
      const r = q / p
      if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r }
      else { if (r < t0) return null; if (r < t1) t1 = r }
    }
  }
  if (t0 > t1) return null
  if (!Number.isFinite(t0)) t0 = -1e4
  if (!Number.isFinite(t1)) t1 = 1e4
  return [x1 + t0 * dx, y1 + t0 * dy, x1 + t1 * dx, y1 + t1 * dy]
}

function clipSegmentToRect(x1, y1, x2, y2, w, h) {
  const dx = x2 - x1, dy = y2 - y1
  let t0 = 0, t1 = 1
  const checks = [[-dx, x1], [dx, w - x1], [-dy, y1], [dy, h - y1]]
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-12) { if (q < 0) return null }
    else {
      const r = q / p
      if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r }
      else { if (r < t0) return null; if (r < t1) t1 = r }
    }
  }
  return [x1 + t0 * dx, y1 + t0 * dy, x1 + t1 * dx, y1 + t1 * dy]
}

function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1
  const dd = dx * dx + dy * dy
  if (dd < 1e-12) return Math.hypot(px - x1, py - y1)
  let t = ((px - x1) * dx + (py - y1) * dy) / dd
  t = clamp(t, 0, 1)
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
}

function pointInPolygon(px, py, pts) {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1]
    const intersect = ((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / ((yj - yi) || 1e-12) + xi)
    if (intersect) inside = !inside
  }
  return inside
}

function escapeXml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]))
}

function angleArc(a, b, c) {
  if (!a || !b || !c) return null
  const u = sub(a, b), v = sub(c, b)
  const lu = length(u), lv = length(v)
  if (lu < EPS || lv < EPS) return null
  let a1 = Math.atan2(u.y, u.x), a2 = Math.atan2(v.y, v.x)
  let delta = a2 - a1
  while (delta > Math.PI) delta -= Math.PI * 2
  while (delta < -Math.PI) delta += Math.PI * 2
  const deg = Math.abs(delta) * 180 / Math.PI
  const mid = { x: Math.cos(a1 + delta / 2), y: Math.sin(a1 + delta / 2) }
  return { a1, delta, deg, mid }
}

// ------------------------------------------------------------------ canvas

export class GeometryCanvas {
  constructor(svg, options = {}) {
    this.svg = svg
    this.opts = options
    this.view = { cx: 0, cy: 0, scale: 70 }
    this.width = 800
    this.height = 600
    this.geom = null
    this.derived = []
    this.selection = null
    this.hover = null
    this.draft = []
    this.snapIndicator = null
    this.snapEnabled = true
    this.tool = 'select'
    this.spaceDown = false
    this.panning = null
    this.dragging = null
    this.pointerInfo = null
    this._drawQueued = false
    this._bound = false
    this.bind()
    this.syncSize()
    this.scheduleDraw()
  }

  bind() {
    if (this._bound) return
    this._bound = true
    const svg = this.svg
    svg.addEventListener('pointerdown', e => this.onPointerDown(e))
    svg.addEventListener('pointermove', e => this.onPointerMove(e))
    svg.addEventListener('pointerup', e => this.onPointerUp(e))
    svg.addEventListener('pointercancel', e => this.onPointerCancel(e))
    svg.addEventListener('pointerleave', () => {
      if (!this.dragging && !this.panning) {
        this.hover = null
        this.snapIndicator = null
        this.opts.onPointerMove?.(null, null, null)
        this.requestDraw()
      }
    })
    svg.addEventListener('wheel', e => this.onWheel(e), { passive: false })
    svg.addEventListener('contextmenu', e => e.preventDefault())
    svg.addEventListener('dblclick', e => {
      const pos = this.eventPos(e)
      const hit = this.hitTest(pos.sx, pos.sy)
      this.opts.onDoubleClick?.(this.screenToWorld(pos.sx, pos.sy), hit, e)
    })
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => {
        if (this.syncSize()) this.requestDraw()
      })
      this.observer.observe(svg)
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', () => { if (this.syncSize()) this.requestDraw() })
      window.addEventListener('keydown', e => this.onKey(e, true))
      window.addEventListener('keyup', e => this.onKey(e, false))
      window.addEventListener('blur', () => { this.spaceDown = false; this.updateCursor() })
    }
  }

  isTypingTarget(target) {
    if (!target || !target.tagName) return false
    const tag = target.tagName.toUpperCase()
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
  }

  onKey(e, down) {
    if (e.code !== 'Space') return
    if (this.isTypingTarget(e.target)) return
    if (e.target && e.target.tagName && ['BUTTON', 'SUMMARY', 'A'].includes(e.target.tagName.toUpperCase())) return
    if (down) {
      this.spaceDown = true
      e.preventDefault()
    } else this.spaceDown = false
    this.updateCursor(this.hover ? this.hoverObject() : null)
  }

  syncSize() {
    if (!this.svg || !this.svg.getBoundingClientRect) return false
    const rect = this.svg.getBoundingClientRect()
    const w = Math.max(1, Math.round(rect.width))
    const h = Math.max(1, Math.round(rect.height))
    if (w === this.width && h === this.height) return false
    this.width = w
    this.height = h
    this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`)
    return true
  }

  scheduleDraw() {
    if (this._drawQueued) return
    this._drawQueued = true
    const run = () => { this._drawQueued = false; this.draw() }
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run)
    else Promise.resolve().then(run)
  }

  requestDraw() { this.scheduleDraw() }

  setTool(tool) { this.tool = tool; this.updateCursor() }

  setSnap(enabled) { this.snapEnabled = !!enabled }

  setGeom(geom) { this.geom = geom; this.scheduleDraw() }

  setDerived(derived) { this.derived = Array.isArray(derived) ? derived : []; this.scheduleDraw() }

  setSelection(selection) { this.selection = selection || null; this.requestDraw() }

  setDraft(draft) { this.draft = Array.isArray(draft) ? draft : []; this.requestDraw() }

  setView(view) {
    if (!view || !Number.isFinite(view.cx) || !Number.isFinite(view.cy) || !Number.isFinite(view.scale)) return
    this.view = { cx: view.cx, cy: view.cy, scale: clamp(view.scale, 8, 800) }
    this.requestDraw()
  }

  getView() { return { ...this.view } }

  worldToScreen(x, y) {
    return [this.width / 2 + (x - this.view.cx) * this.view.scale,
      this.height / 2 - (y - this.view.cy) * this.view.scale]
  }

  screenToWorld(sx, sy) {
    return {
      x: this.view.cx + (sx - this.width / 2) / this.view.scale,
      y: this.view.cy - (sy - this.height / 2) / this.view.scale
    }
  }

  eventPos(e) {
    const rect = this.svg.getBoundingClientRect()
    return { sx: e.clientX - rect.left, sy: e.clientY - rect.top }
  }

  zoomAt(sx, sy, factor) {
    this.syncSize()
    const before = this.screenToWorld(sx, sy)
    const next = clamp(this.view.scale * factor, 8, 800)
    if (next === this.view.scale) return
    this.view.scale = next
    const after = this.screenToWorld(sx, sy)
    this.view.cx += before.x - after.x
    this.view.cy += before.y - after.y
    this.opts.onViewChange?.(this.getView())
    this.requestDraw()
  }

  zoomBy(factor) {
    this.zoomAt(this.width / 2, this.height / 2, factor)
  }

  fit(geom = this.geom, padding = 78) {
    this.syncSize()
    const g = geom || { points: [], circles: [] }
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
    const include = (x, y) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return
      minX = Math.min(minX, x); maxX = Math.max(maxX, x)
      minY = Math.min(minY, y); maxY = Math.max(maxY, y)
    }
    for (const p of g.points || []) include(p.x, p.y)
    for (const c of g.circles || []) {
      include(c.center.x - c.r, c.center.y - c.r)
      include(c.center.x + c.r, c.center.y + c.r)
    }
    if (!Number.isFinite(minX)) {
      this.view = { cx: 0, cy: 0, scale: 70 }
    } else {
      const dx = Math.max(1.2, maxX - minX), dy = Math.max(1.2, maxY - minY)
      const w = Math.max(80, this.width - padding * 2), h = Math.max(80, this.height - padding * 2)
      const scale = clamp(Math.min(w / dx, h / dy), 8, 220)
      this.view = { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, scale }
    }
    this.opts.onViewChange?.(this.getView())
    this.requestDraw()
  }

  hitTest(sx, sy) {
    const geom = this.geom
    if (!geom) return null
    let bestPoint = null, bestPointDist = 15
    for (const p of geom.points) {
      const [px, py] = this.worldToScreen(p.x, p.y)
      const d = Math.hypot(sx - px, sy - py)
      if (d <= bestPointDist) { bestPoint = p; bestPointDist = d }
    }
    if (bestPoint) return { kind: 'point', id: bestPoint.id, point: bestPoint }

    let best = null, bestDist = 10
    const consider = (kind, id, d) => { if (d <= bestDist) { best = { kind, id }; bestDist = d } }

    for (const a of geom.annotations) {
      const arc = angleArc(a.a, a.b, a.c)
      if (!arc) continue
      const radiusWorld = 30 / this.view.scale
      const mx = a.b.x + Math.cos(arc.a1 + arc.delta / 2) * radiusWorld * 1.25
      const my = a.b.y + Math.sin(arc.a1 + arc.delta / 2) * radiusWorld * 1.25
      const [mxp, myp] = this.worldToScreen(mx, my)
      consider('annotation', a.id, Math.hypot(sx - mxp, sy - myp))
      const [bxp, byp] = this.worldToScreen(a.b.x, a.b.y)
      const [axp, ayp] = this.worldToScreen(a.a.x, a.a.y)
      consider('annotation', a.id, Math.hypot(sx - bxp, sy - byp) < 9 || Math.hypot(sx - axp, sy - ayp) < 9 ? 0 : Infinity)
    }
    for (const s of geom.segments) {
      const [x1, y1] = this.worldToScreen(s.a.x, s.a.y)
      const [x2, y2] = this.worldToScreen(s.b.x, s.b.y)
      consider('segment', s.id, distanceToSegment(sx, sy, x1, y1, x2, y2))
    }
    for (const l of geom.lines) {
      const [x1, y1] = this.worldToScreen(l.a.x, l.a.y)
      const [x2, y2] = this.worldToScreen(l.b.x, l.b.y)
      const clipped = clipInfiniteLine(x1, y1, x2, y2, this.width, this.height)
      if (clipped) consider('line', l.id, distanceToSegment(sx, sy, clipped[0], clipped[1], clipped[2], clipped[3]))
    }
    for (const c of geom.circles) {
      const [cx, cy] = this.worldToScreen(c.center.x, c.center.y)
      const r = c.r * this.view.scale
      consider('circle', c.id, Math.abs(Math.hypot(sx - cx, sy - cy) - r))
    }
    let insidePolygon = null
    for (const g of geom.polygons) {
      const pts = g.points.map(p => this.worldToScreen(p.x, p.y))
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length]
        consider('polygon', g.id, distanceToSegment(sx, sy, a[0], a[1], b[0], b[1]))
      }
      if (!insidePolygon && pointInPolygon(sx, sy, pts)) insidePolygon = { kind: 'polygon', id: g.id }
    }
    if (best && bestDist <= 10) return best
    return insidePolygon
  }

  hoverObject() {
    if (!this.geom || !this.hover) return null
    return this.hover
  }

  snapWorld(wx, wy, bypass = false, excludeId = null) {
    if (bypass || !this.snapEnabled) return { x: clean(wx), y: clean(wy), type: 'free' }
    const [px, py] = this.worldToScreen(wx, wy)
    if (this.geom) {
      let best = null, bestDist = 15
      for (const p of this.geom.points) {
        if (excludeId && p.id === excludeId) continue
        const [sx, sy] = this.worldToScreen(p.x, p.y)
        const d = Math.hypot(px - sx, py - sy)
        if (d <= bestDist) { best = p; bestDist = d }
      }
      if (best) return { x: best.x, y: best.y, type: 'point', id: best.id }

      // Snap onto nearby segments, lines and circles so points can be placed on objects.
      let proj = null, projDist = 11
      const consider = (sx, sy, kind, id) => {
        const d = Math.hypot(px - sx, py - sy)
        if (d <= projDist) { proj = { sx, sy, kind, id }; projDist = d }
      }
      for (const s of this.geom.segments) {
        const [x1, y1] = this.worldToScreen(s.a.x, s.a.y)
        const [x2, y2] = this.worldToScreen(s.b.x, s.b.y)
        const dx = x2 - x1, dy = y2 - y1, dd = dx * dx + dy * dy
        if (dd < 1e-9) continue
        const t = clamp(((px - x1) * dx + (py - y1) * dy) / dd, 0, 1)
        consider(x1 + t * dx, y1 + t * dy, 'segment', s.id)
      }
      for (const l of this.geom.lines) {
        const [x1, y1] = this.worldToScreen(l.a.x, l.a.y)
        const [x2, y2] = this.worldToScreen(l.b.x, l.b.y)
        const dx = x2 - x1, dy = y2 - y1, dd = dx * dx + dy * dy
        if (dd < 1e-9) continue
        const t = ((px - x1) * dx + (py - y1) * dy) / dd
        consider(x1 + t * dx, y1 + t * dy, 'line', l.id)
      }
      for (const c of this.geom.circles) {
        const [cx, cy] = this.worldToScreen(c.center.x, c.center.y)
        const r = c.r * this.view.scale
        const dx = px - cx, dy = py - cy
        const len = Math.hypot(dx, dy)
        if (len < 1e-6 || r < 1e-6) continue
        if (Math.abs(len - r) > 11) continue
        consider(cx + dx / len * r, cy + dy / len * r, 'circle', c.id)
      }
      if (proj) {
        const world = this.screenToWorld(proj.sx, proj.sy)
        return { x: clean(world.x), y: clean(world.y), type: 'object', kind: proj.kind, id: proj.id }
      }
    }
    const { minor } = gridSpec(this.view.scale)
    return { x: clean(Math.round(wx / minor) * minor), y: clean(Math.round(wy / minor) * minor), type: 'grid' }
  }

  updateCursor(hit = null) {
    const svg = this.svg
    let cursor = 'default'
    if (this.panning) cursor = 'grabbing'
    else if (this.spaceDown) cursor = 'grab'
    else if (this.tool === 'select') {
      if (hit && hit.kind === 'point') {
        const p = this.geom && this.geom.pointMap.get(hit.id)
        cursor = p && p.free && !p.fixed ? 'grab' : hit ? 'pointer' : 'default'
      } else cursor = hit ? 'pointer' : 'default'
    } else if (['reflect', 'rotate', 'translate'].includes(this.tool)) cursor = hit ? 'pointer' : 'default'
    else if (this.tool === 'delete') cursor = 'pointer'
    else cursor = 'crosshair'
    svg.style.cursor = cursor
  }

  onWheel(e) {
    e.preventDefault()
    const pos = this.eventPos(e)
    const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015))
    this.zoomAt(pos.sx, pos.sy, clamp(factor, 0.4, 2.5))
  }

  onPointerDown(e) {
    if (e.button === 2) return
    this.syncSize()
    const { sx, sy } = this.eventPos(e)
    const raw = this.screenToWorld(sx, sy)
    this.pointerInfo = { sx, sy, pointerId: e.pointerId, panning: false, moved: false, dragPoint: false }
    try { this.svg.setPointerCapture?.(e.pointerId) } catch {}
    if (e.button === 1 || this.spaceDown) {
      this.startPan(sx, sy)
      this.pointerInfo.panning = true
      e.preventDefault()
      return
    }
    const hit = this.hitTest(sx, sy)
    if (this.tool === 'select' && hit && hit.kind === 'point') {
      const point = hit.point
      if (point.free && !point.fixed) {
        this.dragging = { id: hit.id, moved: false, lastX: point.x, lastY: point.y }
        this.pointerInfo.dragPoint = true
        this.opts.onPointDragStart?.(hit.id)
        e.preventDefault()
        return
      }
    }
    void raw
  }

  startPan(sx, sy) {
    this.panning = { cx: this.view.cx, cy: this.view.cy, sx, sy, scale: this.view.scale }
    this.updateCursor()
    this.svg.classList.add('panning')
  }

  onPointerMove(e) {
    this.syncSize()
    const { sx, sy } = this.eventPos(e)
    const raw = this.screenToWorld(sx, sy)
    if (this.dragging) {
      const snap = this.snapWorld(raw.x, raw.y, e.altKey, this.dragging.id)
      if (Math.abs(snap.x - this.dragging.lastX) > 1e-12 || Math.abs(snap.y - this.dragging.lastY) > 1e-12) {
        this.dragging.moved = true
        this.dragging.lastX = snap.x
        this.dragging.lastY = snap.y
      }
      this.snapIndicator = snap.type === 'free' ? null : snap
      this.opts.onPointDrag?.(this.dragging.id, { x: snap.x, y: snap.y }, snap)
      this.requestDraw()
      return
    }
    if (this.panning) {
      this.view.cx = this.panning.cx - (sx - this.panning.sx) / this.panning.scale
      this.view.cy = this.panning.cy + (sy - this.panning.sy) / this.panning.scale
      this.requestDraw()
      return
    }
    if (this.pointerInfo && !this.pointerInfo.panning && (e.buttons & 1) && !this.pointerInfo.dragPoint) {
      const dx = sx - this.pointerInfo.sx, dy = sy - this.pointerInfo.sy
      if (!this.pointerInfo.moved && Math.hypot(dx, dy) > 4) {
        this.pointerInfo.moved = true
        this.pointerInfo.panning = true
        this.startPan(this.pointerInfo.sx, this.pointerInfo.sy)
        this.opts.onPointerMove?.(null, null, null)
      }
      if (this.pointerInfo.panning) {
        this.view.cx = this.panning.cx - (sx - this.panning.sx) / this.panning.scale
        this.view.cy = this.panning.cy + (sy - this.panning.sy) / this.panning.scale
        this.requestDraw()
        return
      }
    }
    const hit = this.hitTest(sx, sy)
    this.hover = hit ? { kind: hit.kind, id: hit.id } : null
    const snap = this.snapWorld(raw.x, raw.y, e.altKey)
    this.snapIndicator = snap.type === 'free' ? null : snap
    this.opts.onPointerMove?.({ x: snap.x, y: snap.y }, hit, snap)
    this.updateCursor(hit)
    this.requestDraw()
  }

  onPointerUp(e) {
    try { this.svg.releasePointerCapture?.(e.pointerId) } catch {}
    if (this.dragging) {
      const info = this.pointerInfo
      const wasMoved = this.dragging.moved
      const id = this.dragging.id
      this.dragging = null
      this.pointerInfo = null
      this.snapIndicator = null
      if (wasMoved) {
        this.opts.onPointDragEnd?.(id)
      } else {
        const point = this.geom && this.geom.pointMap.get(id)
        if (point) this.opts.onClick?.({ x: point.x, y: point.y }, { kind: 'point', id, point }, e, null)
      }
      void info
      const pos = this.eventPos(e)
      this.updateCursor(this.hitTest(pos.sx, pos.sy))
      this.requestDraw()
      return
    }
    if (this.panning) {
      this.panning = null
      this.pointerInfo = null
      this.svg.classList.remove('panning')
      this.opts.onViewChange?.(this.getView())
      this.updateCursor(null)
      this.requestDraw()
      return
    }
    const info = this.pointerInfo
    this.pointerInfo = null
    if (info && !info.moved && !info.panning && !info.dragPoint) {
      const { sx, sy } = this.eventPos(e)
      const raw = this.screenToWorld(sx, sy)
      const hit = this.hitTest(sx, sy)
      const snap = this.snapWorld(raw.x, raw.y, e.altKey)
      this.opts.onClick?.({ x: snap.x, y: snap.y }, hit, e, snap)
    }
  }

  onPointerCancel() {
    if (this.dragging) {
      const id = this.dragging.id
      this.dragging = null
      this.opts.onPointDragEnd?.(id)
    }
    if (this.panning) { this.panning = null; this.svg.classList.remove('panning') }
    this.pointerInfo = null
    this.snapIndicator = null
    this.requestDraw()
  }

  selectionClass(kind, id) {
    return this.selection && this.selection.kind === kind && this.selection.id === id ? ' selected' : ''
  }

  hoverClass(kind, id) {
    return this.hover && this.hover.kind === kind && this.hover.id === id ? ' hover' : ''
  }

  draw() {
    if (!this.svg) return
    this.syncSize()
    const w = this.width, h = this.height, s = this.view.scale
    const geom = this.geom || { points: [], segments: [], lines: [], circles: [], polygons: [], annotations: [] }
    const parts = []
    const left = this.view.cx - w / (2 * s), right = this.view.cx + w / (2 * s)
    const bottom = this.view.cy - h / (2 * s), top = this.view.cy + h / (2 * s)
    const { minor, major } = gridSpec(s)

    // grid
    let minorPath = '', majorPath = ''
    const startX = Math.ceil(left / minor - 1e-9) * minor
    for (let x = startX; x <= right + minor * 0.5; x += minor) {
      const [px] = this.worldToScreen(x, 0)
      if (px < -1 || px > w + 1) continue
      const isMajor = Math.abs(x / major - Math.round(x / major)) < 1e-6
      const seg = `M${px.toFixed(1)} 0V${h}`
      if (isMajor) majorPath += seg; else minorPath += seg
    }
    const startY = Math.ceil(bottom / minor - 1e-9) * minor
    for (let y = startY; y <= top + minor * 0.5; y += minor) {
      const [, py] = this.worldToScreen(0, y)
      if (py < -1 || py > h + 1) continue
      const isMajor = Math.abs(y / major - Math.round(y / major)) < 1e-6
      const seg = `M0 ${py.toFixed(1)}H${w}`
      if (isMajor) majorPath += seg; else minorPath += seg
    }
    parts.push(`<g class="layer gridLayer" aria-hidden="true">`)
    if (minorPath) parts.push(`<path class="grid-minor" d="${minorPath}"/>`)
    if (majorPath) parts.push(`<path class="grid-major" d="${majorPath}"/>`)
    const [ox, oy] = this.worldToScreen(0, 0)
    const axisXVisible = oy >= 0 && oy <= h
    const axisYVisible = ox >= 0 && ox <= w
    if (axisXVisible) parts.push(`<line class="axis" x1="0" y1="${oy.toFixed(1)}" x2="${w}" y2="${oy.toFixed(1)}"/>`)
    if (axisYVisible) parts.push(`<line class="axis" x1="${ox.toFixed(1)}" y1="0" x2="${ox.toFixed(1)}" y2="${h}"/>`)
    // tick labels
    const labelY = axisXVisible ? clamp(oy + 15, 13, h - 5) : h - 7
    const startMajorX = Math.ceil(left / major - 1e-9) * major
    for (let x = startMajorX; x <= right + major * 0.25; x += major) {
      if (Math.abs(x) < major * 1e-6) continue
      const [px] = this.worldToScreen(x, 0)
      if (px < 16 || px > w - 16) continue
      parts.push(`<text class="axis-label" x="${px.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle">${escapeXml(fmt(x, 4))}</text>`)
    }
    const labelX = axisYVisible ? (ox > 34 && ox < w - 24 ? ox - 6 : ox + 6) : 8
    const labelAnchor = axisYVisible && ox > 34 && ox < w - 24 ? 'end' : 'start'
    const startMajorY = Math.ceil(bottom / major - 1e-9) * major
    for (let y = startMajorY; y <= top + major * 0.25; y += major) {
      if (Math.abs(y) < major * 1e-6) continue
      const [, py] = this.worldToScreen(0, y)
      if (py < 12 || py > h - 12) continue
      parts.push(`<text class="axis-label" x="${labelX.toFixed(1)}" y="${(py + 4).toFixed(1)}" text-anchor="${labelAnchor}">${escapeXml(fmt(y, 4))}</text>`)
    }
    if (axisXVisible && axisYVisible && ox > 8 && ox < w - 8 && oy > 8 && oy < h - 8) {
      parts.push(`<text class="axis-label" x="${(ox + 5).toFixed(1)}" y="${(oy + 14).toFixed(1)}">0</text>`)
    }
    parts.push('</g>')

    // polygons
    parts.push('<g class="layer polyLayer">')
    for (const g of geom.polygons) {
      const pts = g.points.map(p => this.worldToScreen(p.x, p.y))
      const attr = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
      const cls = `obj polygon${this.selectionClass('polygon', g.id)}${this.hoverClass('polygon', g.id)}`
      parts.push(`<polygon class="${cls}" points="${attr}"/>`)
      const centroid = polygonInfo(g.points).centroid
      const [lx, ly] = this.worldToScreen(centroid.x, centroid.y)
      parts.push(`<text class="obj-label${this.selectionClass('polygon', g.id)}" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle">${escapeXml(g.id)}</text>`)
    }
    parts.push('</g>')

    // circles
    parts.push('<g class="layer circleLayer">')
    for (const c of geom.circles) {
      const [cx, cy] = this.worldToScreen(c.center.x, c.center.y)
      const cls = `obj circle${this.selectionClass('circle', c.id)}${this.hoverClass('circle', c.id)}`
      parts.push(`<circle class="${cls}" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(c.r * s).toFixed(1)}"/>`)
      const [lx, ly] = this.worldToScreen(c.center.x + c.r * 0.7071, c.center.y + c.r * 0.7071)
      parts.push(`<text class="obj-label${this.selectionClass('circle', c.id)}" x="${(lx + 5).toFixed(1)}" y="${(ly - 4).toFixed(1)}">${escapeXml(c.id)}</text>`)
    }
    parts.push('</g>')

    // lines
    parts.push('<g class="layer lineLayer">')
    for (const l of geom.lines) {
      const [x1, y1] = this.worldToScreen(l.a.x, l.a.y)
      const [x2, y2] = this.worldToScreen(l.b.x, l.b.y)
      const clipped = clipInfiniteLine(x1, y1, x2, y2, w, h)
      if (!clipped) continue
      const cls = `obj line${this.selectionClass('line', l.id)}${this.hoverClass('line', l.id)}`
      parts.push(`<line class="${cls}" x1="${clipped[0].toFixed(1)}" y1="${clipped[1].toFixed(1)}" x2="${clipped[2].toFixed(1)}" y2="${clipped[3].toFixed(1)}"/>`)
      const mx = clipped[0] + (clipped[2] - clipped[0]) * 0.72, my = clipped[1] + (clipped[3] - clipped[1]) * 0.72
      parts.push(`<text class="obj-label${this.selectionClass('line', l.id)}" x="${(mx + 6).toFixed(1)}" y="${(my - 5).toFixed(1)}">${escapeXml(l.id)}</text>`)
    }
    parts.push('</g>')

    // segments
    parts.push('<g class="layer segmentLayer">')
    for (const seg of geom.segments) {
      const [x1, y1] = this.worldToScreen(seg.a.x, seg.a.y)
      const [x2, y2] = this.worldToScreen(seg.b.x, seg.b.y)
      const cls = `obj segment${this.selectionClass('segment', seg.id)}${this.hoverClass('segment', seg.id)}`
      parts.push(`<line class="${cls}" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`)
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2
      parts.push(`<text class="obj-label${this.selectionClass('segment', seg.id)}" x="${(mx + 6).toFixed(1)}" y="${(my - 5).toFixed(1)}">${escapeXml(seg.id)}</text>`)
    }
    parts.push('</g>')

    // angle annotations
    parts.push('<g class="layer annotationLayer">')
    for (const a of geom.annotations) {
      const arc = angleArc(a.a, a.b, a.c)
      if (!arc) continue
      const radius = 30 / s
      const pts = []
      const steps = 18
      for (let i = 0; i <= steps; i++) {
        const ang = arc.a1 + arc.delta * (i / steps)
        const wx = a.b.x + Math.cos(ang) * radius
        const wy = a.b.y + Math.sin(ang) * radius
        pts.push(this.worldToScreen(wx, wy))
      }
      const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
      const cls = `angle-arc${this.selectionClass('annotation', a.id)}${this.hoverClass('annotation', a.id)}`
      parts.push(`<path class="${cls}" d="${d}"/>`)
      const lx = a.b.x + Math.cos(arc.a1 + arc.delta / 2) * radius * 1.45
      const ly = a.b.y + Math.sin(arc.a1 + arc.delta / 2) * radius * 1.45
      const [sx, sy] = this.worldToScreen(lx, ly)
      parts.push(`<text class="angle-label${this.selectionClass('annotation', a.id)}" x="${sx.toFixed(1)}" y="${(sy + 4).toFixed(1)}" text-anchor="middle">${escapeXml(fmt(arc.deg, 1))}°</text>`)
    }
    parts.push('</g>')

    // engine derived shapes
    if (this.derived.length) {
      parts.push('<g class="layer derivedLayer">')
      for (const item of this.derived) {
        if (!item) continue
        if (item.kind === 'polygon') {
          const pts = item.points.map(p => this.worldToScreen(p.x, p.y))
          parts.push(`<polygon class="derived polygon" points="${pts.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')}"/>`)
        } else if (item.kind === 'circle') {
          const [cx, cy] = this.worldToScreen(item.center.x, item.center.y)
          parts.push(`<circle class="derived circle" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(item.r * s).toFixed(1)}"/>`)
        } else if (item.kind === 'line' || item.kind === 'segment') {
          const [x1, y1] = this.worldToScreen(item.a.x, item.a.y)
          const [x2, y2] = this.worldToScreen(item.b.x, item.b.y)
          let coords = [x1, y1, x2, y2]
          if (item.kind === 'line') coords = clipInfiniteLine(x1, y1, x2, y2, w, h)
          if (coords) parts.push(`<line class="derived ${item.kind}" x1="${coords[0].toFixed(1)}" y1="${coords[1].toFixed(1)}" x2="${coords[2].toFixed(1)}" y2="${coords[3].toFixed(1)}"/>`)
        } else if (item.kind === 'point') {
          const [px, py] = this.worldToScreen(item.x, item.y)
          parts.push(`<circle class="derived point" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4.5"/>`)
          if (item.label) parts.push(`<text class="derived-label" x="${(px + 8).toFixed(1)}" y="${(py - 8).toFixed(1)}">${escapeXml(item.label)}</text>`)
        }
      }
      parts.push('</g>')
    }

    // points
    parts.push('<g class="layer pointLayer">')
    for (const p of geom.points) {
      const [px, py] = this.worldToScreen(p.x, p.y)
      const cls = `pt ${p.dependent ? 'dep' : 'free'}${p.fixed ? ' fixed' : ''}${this.selectionClass('point', p.id)}${this.hoverClass('point', p.id)}`
      if (p.dependent) {
        const r = 5.5
        parts.push(`<path class="${cls}" d="M${px.toFixed(1)} ${(py - r).toFixed(1)} L${(px + r).toFixed(1)} ${py.toFixed(1)} L${px.toFixed(1)} ${(py + r).toFixed(1)} L${(px - r).toFixed(1)} ${py.toFixed(1)} Z"/>`)
      } else if (p.fixed) {
        parts.push(`<rect class="${cls}" x="${(px - 5).toFixed(1)}" y="${(py - 5).toFixed(1)}" width="10" height="10" rx="1.5"/>`)
      } else {
        parts.push(`<circle class="${cls}" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="5.5"/>`)
      }
      parts.push(`<text class="pt-label${this.selectionClass('point', p.id)}" x="${(px + 9).toFixed(1)}" y="${(py - 9).toFixed(1)}">${escapeXml(p.id)}</text>`)
    }
    parts.push('</g>')

    // draft preview
    if (this.draft.length) {
      parts.push('<g class="layer draftLayer">')
      for (const item of this.draft) {
        if (!item) continue
        if (item.kind === 'point') {
          const [px, py] = this.worldToScreen(item.x, item.y)
          parts.push(`<circle class="draft point" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="5"/>`)
        } else if (item.kind === 'circle') {
          const [cx, cy] = this.worldToScreen(item.center.x, item.center.y)
          parts.push(`<circle class="draft circle" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${Math.max(0, item.r * s).toFixed(1)}"/>`)
        } else if (item.kind === 'polygon') {
          const pts = item.points.map(p => this.worldToScreen(p.x, p.y))
          const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ') + (item.closed ? ' Z' : '')
          parts.push(`<path class="draft polygon" d="${d}"/>`)
        } else if (item.kind === 'segment' || item.kind === 'line') {
          const [x1, y1] = this.worldToScreen(item.a.x, item.a.y)
          const [x2, y2] = this.worldToScreen(item.b.x, item.b.y)
          let coords = [x1, y1, x2, y2]
          if (item.kind === 'line') coords = clipInfiniteLine(x1, y1, x2, y2, w, h) || clipSegmentToRect(x1, y1, x2, y2, w, h)
          if (coords) parts.push(`<line class="draft ${item.kind}" x1="${coords[0].toFixed(1)}" y1="${coords[1].toFixed(1)}" x2="${coords[2].toFixed(1)}" y2="${coords[3].toFixed(1)}"/>`)
        } else if (item.kind === 'angle') {
          const arc = angleArc(item.a, item.b, item.c)
          if (!arc) continue
          const radius = 30 / s
          const pts = []
          for (let i = 0; i <= 16; i++) {
            const ang = arc.a1 + arc.delta * (i / 16)
            pts.push(this.worldToScreen(item.b.x + Math.cos(ang) * radius, item.b.y + Math.sin(ang) * radius))
          }
          parts.push(`<path class="draft angle" d="${pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')}"/>`)
        }
      }
      parts.push('</g>')
    }

    // snap indicator
    if (this.snapIndicator && this.snapIndicator.type !== 'free') {
      const [px, py] = this.worldToScreen(this.snapIndicator.x, this.snapIndicator.y)
      if (this.snapIndicator.type === 'point') {
        parts.push(`<circle class="snap-ring" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="10"/>`)
      } else {
        parts.push(`<path class="snap-cross" d="M${(px - 5).toFixed(1)} ${py.toFixed(1)}h10M${px.toFixed(1)} ${(py - 5).toFixed(1)}v10"/>`)
      }
    }

    this.svg.innerHTML = parts.join('')
    const summary = `Geometry canvas: ${geom.points.length} points, ${geom.segments.length} segments, ${geom.lines.length} lines, ${geom.circles.length} circles, ${geom.polygons.length} polygons.`
    this.svg.setAttribute('aria-label', summary)
  }
}
