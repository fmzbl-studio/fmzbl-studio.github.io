// Geometry Lab · data model, workspace persistence, .geom.cedr datum and
// tolerant normalizers for engine, catalog, lesson and agent payloads.
// Pure module: no DOM access, safe to import from Node tests.

export const STORAGE_KEY = 'geomlab.workspace.v1'
export const SCHEMA_VERSION = 1

// ------------------------------------------------------------------ generic

export function parseEngineJson(raw) {
  if (typeof raw !== 'string') return raw
  const text = raw.trim()
  if (!text) return {}
  return JSON.parse(text)
}

export function toList(value) {
  if (Array.isArray(value)) return value
  if (value && typeof value === 'object') {
    return Object.entries(value).map(([key, item]) => {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        return item.id != null ? item : { id: key, ...item }
      }
      return item
    })
  }
  if (typeof value === 'string' && value.trim()) return [value]
  return []
}

function entriesOf(value) {
  if (Array.isArray(value)) return value
  if (value && typeof value === 'object') {
    return Object.entries(value).map(([key, item]) => {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        return item.id != null ? item : { id: key, ...item }
      }
      return item
    })
  }
  if (typeof value === 'string' && value.trim()) return [value]
  return []
}

function firstDefined(...values) {
  for (const value of values) if (value !== undefined && value !== null && value !== '') return value
  return values.length ? values[values.length - 1] : undefined
}

export function prettyBlock(value) {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  try { return JSON.stringify(value, null, 2) } catch { return String(value) }
}

const TEXT_KEYS = ['text', 'statement', 'fact', 'message', 'description', 'answer', 'content',
  'expression', 'expr', 'equation', 'formula', 'rule', 'receipt', 'tree', 'result']

export function entryText(value, key = '') {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return key ? `${key}: ${value}` : value
  if (typeof value === 'number' || typeof value === 'boolean') return key ? `${key}: ${value}` : String(value)
  if (Array.isArray(value)) {
    const parts = value.map(item => entryText(item)).filter(Boolean)
    if (!parts.length) return ''
    return key ? `${key}: ${parts.join('; ')}` : parts.join('; ')
  }
  if (typeof value !== 'object') return String(value)

  const label = firstDefined(value.label, value.name, value.id, value.key, value.title)
  let core = ''
  if (value.value !== undefined && value.value !== null &&
      (typeof value.value !== 'object' || Array.isArray(value.value))) {
    core = `${label || key || 'value'}: ${entryText(value.value)}${value.unit ? ' ' + value.unit : ''}`
  }
  if (!core) {
    for (const field of TEXT_KEYS) {
      if (value[field] !== undefined && value[field] !== null && value[field] !== '') {
        core = entryText(value[field])
        break
      }
    }
  }
  if (!core) {
    const parts = []
    for (const [k, v] of Object.entries(value)) {
      if (v === null || v === undefined || k === 'label' || k === 'name' || k === 'id') continue
      if (typeof v === 'object') {
        const part = entryText(v, k)
        if (part) parts.push(part)
      } else {
        parts.push(`${k}: ${v}`)
      }
    }
    core = parts.join(', ')
  }
  if (label && core && !String(core).toLowerCase().includes(String(label).toLowerCase())) {
    core = `${label}: ${core}`
  }
  if (!core && label) core = String(label)
  const extras = []
  if ((value.verified === true || value.status === 'verified') && !/verified/i.test(core)) extras.push('verified')
  if (value.unit && core && !core.includes(String(value.unit))) extras.push(String(value.unit))
  let out = core + (extras.length ? ` (${extras.join(', ')})` : '')
  if (key && out && !out.toLowerCase().includes(key.toLowerCase())) out = `${key}: ${out}`
  return out
}

function numFmt(n, digits = 4) {
  const value = Number(n)
  if (!Number.isFinite(value)) return String(n)
  const fixed = Number(value.toFixed(digits))
  return String(Object.is(fixed, -0) ? 0 : fixed)
}

function coordinateText(obj) {
  if (!obj || typeof obj !== 'object') return ''
  if (obj.xExact !== undefined && obj.yExact !== undefined) return `(${obj.xExact}, ${obj.yExact})`
  if (Number.isFinite(Number(obj.x)) && Number.isFinite(Number(obj.y))) return `(${numFmt(obj.x)}, ${numFmt(obj.y)})`
  return ''
}

function withReceipt(text, item) {
  if (!item || typeof item !== 'object') return text
  const receipt = item.receipt || item.orbit
  if (receipt && !String(text).includes(String(receipt))) return `${text} · ${receipt}`
  return text
}

export function formatMeasureItem(category, item) {
  if (item === null || item === undefined) return ''
  if (typeof item !== 'object') return String(item)
  const label = item.label || item.name || item.id || ''
  const exact = item.exact !== undefined && item.exact !== '' ? String(item.exact) : ''
  const value = item.value !== undefined && item.value !== null ? item.value : null
  if (category === 'distances') {
    const a = item.a, b = item.b
    let title = 'Distance'
    if (item.kind === 'segment') title = a && b ? `Distance ${label || 'segment'} (${a}–${b})` : `Distance ${label || 'segment'}`
    else if (a && b) title = `Distance ${a}${b}`
    else if (label) title = `Distance ${label}`
    const size = exact || (value !== null ? numFmt(value) : '')
    const squared = item.squaredExact !== undefined && item.squaredExact !== ''
      ? `squared ${item.squaredExact}`
      : (item.squared !== undefined ? `squared ${numFmt(item.squared)}` : '')
    const text = [title + (size ? `: ${size}` : ''), squared].filter(Boolean).join(' · ')
    return withReceipt(text, item)
  }
  if (category === 'angles') {
    const name = `${item.a || ''}${item.vertex || ''}${item.c || ''}`
    const deg = item.degrees !== undefined ? `${numFmt(item.degrees, 2)}°` : (exact || (value !== null ? `${numFmt(value, 2)}°` : ''))
    const kind = item.angleKind ? ` (${item.angleKind})` : ''
    return withReceipt(`Angle ${name || label}${deg ? `: ${deg}` : ''}${kind}`, item)
  }
  if (category === 'areas') {
    const size = exact || (value !== null ? numFmt(value) : '')
    return withReceipt(`Area ${label}${size ? `: ${size}` : ''}`, item)
  }
  if (category === 'slopes') {
    const name = label || (item.a && item.b ? `${item.a}${item.b}` : '')
    const slope = item.vertical ? 'undefined (vertical)' : numFmt(item.slope)
    return withReceipt(`Slope ${name}${name ? ': ' : ''}${slope}${item.equation ? ` · ${item.equation}` : ''}`, item)
  }
  if (category === 'centers') {
    const centers = item.centers && typeof item.centers === 'object' ? item.centers : {}
    const parts = Object.entries(centers).map(([name, center]) => `${name} ${coordinateText(center)}`.trim()).filter(Boolean)
    const points = Array.isArray(item.points) ? ` (${item.points.join(', ')})` : ''
    return withReceipt(`Triangle ${label}${points} centers · ${parts.join('; ')}`, item)
  }
  if (category === 'circles') {
    const parts = []
    if (item.center) parts.push(`center ${typeof item.center === 'string' ? item.center : coordinateText(item.center)}`)
    if (item.r !== undefined || item.radius !== undefined) parts.push(`radius ${item.exact || numFmt(item.r ?? item.radius)}`)
    if (item.equation) parts.push(item.equation)
    const base = parts.length ? `Circle ${label}${label ? ': ' : ''}${parts.join(' · ')}` : entryText(item)
    return withReceipt(base, item)
  }
  if (category === 'queries') {
    const bits = []
    if (item.theorem) bits.push(`theorem ${item.theorem}`)
    if (item.verified === true) bits.push('verified')
    else if (item.verified === false) bits.push('not verified')
    if (item.answer) bits.push(String(item.answer))
    else if (item.value !== undefined) bits.push(entryText(item))
    else if (!bits.length) bits.push(entryText(item))
    return withReceipt(`${label ? label + ': ' : ''}${bits.filter(Boolean).join(' · ')}`, item)
  }
  return withReceipt(entryText(item), item)
}

const MEASURE_CATEGORIES = new Set(['distances', 'angles', 'areas', 'slopes', 'circles', 'centers', 'vectors', 'vectorPairs', 'queries'])

export function normalizeDisplayList(value) {
  if (value === null || value === undefined || value === '') return []
  if (typeof value === 'string') return value.trim() ? [value.trim()] : []
  if (Array.isArray(value)) {
    const out = []
    for (const item of value) {
      if (item === null || item === undefined || item === '') continue
      if (typeof item === 'string') { if (item.trim()) out.push(item.trim()) }
      else if (typeof item === 'object' && !Array.isArray(item)) {
        const text = entryText(item)
        if (text) out.push(text)
      } else if (typeof item === 'number' || typeof item === 'boolean') out.push(String(item))
    }
    return out
  }
  if (typeof value === 'object') {
    const out = []
    for (const [k, v] of Object.entries(value)) {
      if (v === null || v === undefined || v === '') continue
      if (Array.isArray(v)) {
        for (const item of v) {
          const text = MEASURE_CATEGORIES.has(k) ? formatMeasureItem(k, item) : entryText(item, k)
          if (text) out.push(text)
        }
      } else if (typeof v === 'object') {
        const text = entryText(v, k)
        if (text) out.push(text)
      } else {
        out.push(`${k}: ${v}`)
      }
    }
    return out
  }
  return [String(value)]
}

// ------------------------------------------------------------------ geometry model shapes

export function emptyScene() {
  return { points: [], segments: [], lines: [], circles: [], polygons: [] }
}

function finiteNumber(...candidates) {
  for (const value of candidates) {
    if (value === null || value === undefined || value === '') continue
    const n = Number(value)
    if (Number.isFinite(n)) return n
  }
  return NaN
}

export function extractPoints(value) {
  const out = []
  const add = (item, fallbackId) => {
    if (item === null || item === undefined) return
    if (Array.isArray(item)) {
      if (item.length < 2) return
      const x = Number(item[0]), y = Number(item[1])
      if (Number.isFinite(x) && Number.isFinite(y) && fallbackId != null) out.push({ id: String(fallbackId), x, y })
      return
    }
    if (typeof item !== 'object') return
    let id = firstDefined(item.id, item.name, fallbackId)
    if (id === undefined) return
    const pos = Array.isArray(item.at) ? item.at : null
    const x = finiteNumber(item.x, pos && pos[0])
    const y = finiteNumber(item.y, pos && pos[1])
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    const point = { id: String(id), x, y }
    if (item.fixed === true) point.fixed = true
    out.push(point)
  }
  if (Array.isArray(value)) {
    for (const item of value) add(item, undefined)
  } else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) add(item, key)
  }
  return out
}

export function normalizeScene(input, extraPointIds = []) {
  let raw = input
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw) } catch { raw = null }
  }
  if (raw && typeof raw === 'object' && raw.scene && typeof raw.scene === 'object' &&
      !('points' in raw) && !('segments' in raw) && !('circles' in raw) && !('polygons' in raw)) {
    raw = raw.scene
  }
  const scene = emptyScene()
  if (!raw || typeof raw !== 'object') return scene

  const points = extractPoints(raw.points)
  const seen = new Set()
  for (const p of points) {
    if (!p.id || seen.has(p.id)) continue
    seen.add(p.id)
    scene.points.push(p)
  }
  const pointIds = new Set(scene.points.map(p => p.id))
  for (const id of extraPointIds || []) if (typeof id === 'string') pointIds.add(id)

  const readEdges = (value, keys, target) => {
    const list = []
    const add = (item, fallbackId) => {
      if (!item || typeof item !== 'object') return
      const id = String(firstDefined(item.id, fallbackId, '') || '')
      if (!id) return
      const a = String(firstDefined(item[keys[0]], item[keys[1]], '') || '')
      const b = String(firstDefined(item[keys[1]], item[keys[0]], '') || '')
      if (!pointIds.has(a) || !pointIds.has(b) || a === b) return
      if (list.some(entry => entry.id === id)) return
      list.push({ id, a, b })
    }
    if (Array.isArray(value)) value.forEach(item => add(item, undefined))
    else if (value && typeof value === 'object') Object.entries(value).forEach(([k, v]) => add(v, k))
    scene[target] = list
  }
  readEdges(raw.segments, ['a', 'b'], 'segments')
  readEdges(raw.lines, ['a', 'b'], 'lines')

  const circles = []
  const addCircle = (item, fallbackId) => {
    if (!item || typeof item !== 'object') return
    const id = String(firstDefined(item.id, fallbackId, '') || '')
    const center = String(firstDefined(item.center, item.centerId, '') || '')
    const r = finiteNumber(item.r, item.radius)
    if (!id || !pointIds.has(center) || !Number.isFinite(r) || r <= 0) return
    if (circles.some(c => c.id === id)) return
    circles.push({ id, center, r })
  }
  if (Array.isArray(raw.circles)) raw.circles.forEach(item => addCircle(item, undefined))
  else if (raw.circles && typeof raw.circles === 'object') Object.entries(raw.circles).forEach(([k, v]) => addCircle(v, k))
  scene.circles = circles

  const polygons = []
  const addPolygon = (item, fallbackId) => {
    if (!item || typeof item !== 'object') return
    const id = String(firstDefined(item.id, fallbackId, '') || '')
    const names = Array.isArray(item.points) ? item.points : Array.isArray(item.vertices) ? item.vertices : null
    if (!id || !names) return
    const pts = names.map(n => String(n))
    if (pts.length < 3 || !pts.every(n => pointIds.has(n))) return
    if (polygons.some(g => g.id === id)) return
    polygons.push({ id, points: pts })
  }
  if (Array.isArray(raw.polygons)) raw.polygons.forEach(item => addPolygon(item, undefined))
  else if (raw.polygons && typeof raw.polygons === 'object') Object.entries(raw.polygons).forEach(([k, v]) => addPolygon(v, k))
  scene.polygons = polygons
  return scene
}

export function normalizeDeps(value) {
  const src = value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  const map = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
  const pick = source => {
    const out = {}
    for (const [id, dep] of Object.entries(map(source))) {
      if (typeof id !== 'string' || !dep || typeof dep !== 'object' || Array.isArray(dep)) continue
      if (typeof dep.type !== 'string') continue
      out[id] = JSON.parse(JSON.stringify(dep))
    }
    return out
  }
  return { points: pick(src.points), lines: pick(src.lines), circles: pick(src.circles) }
}

export function normalizeAnnotations(value) {
  const list = Array.isArray(value) ? value : []
  const out = []
  for (const item of list) {
    if (!item || typeof item !== 'object' || item.type !== 'angle') continue
    if (typeof item.id !== 'string' || !item.id) continue
    if (typeof item.a !== 'string' || typeof item.b !== 'string' || typeof item.c !== 'string') continue
    if (out.some(a => a.id === item.id)) continue
    out.push({ id: item.id, type: 'angle', a: item.a, b: item.b, c: item.c })
  }
  return out
}

export function normalizeDerived(derived) {
  const out = []
  const xy = value => {
    if (!value) return null
    if (Array.isArray(value) && value.length >= 2) {
      const x = Number(value[0]), y = Number(value[1])
      return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null
    }
    if (typeof value === 'object') {
      const x = Number(value.x), y = Number(value.y)
      return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null
    }
    return null
  }
  const push = (item, forcedKind, fallbackId) => {
    if (item === null || item === undefined) return
    if (Array.isArray(item)) {
      if (item.length >= 2 && typeof item[0] === 'number' && typeof item[1] === 'number') {
        out.push({ kind: 'point', id: fallbackId != null ? String(fallbackId) : '', label: fallbackId != null ? String(fallbackId) : '', x: item[0], y: item[1] })
        return
      }
      for (const sub of item) push(sub, forcedKind, undefined)
      return
    }
    if (typeof item !== 'object') return
    const rawKind = String(item.kind || item.type || forcedKind || '').toLowerCase()
    const label = firstDefined(item.label, item.name, item.id, fallbackId)
    if (rawKind.includes('point') || (xy(item) && !item.a && !item.b && !item.center && !item.points)) {
      const p = xy(item) || xy(item.p)
      if (p) out.push({ kind: 'point', x: p.x, y: p.y, id: label != null ? String(label) : '', label: label != null ? String(label) : '' })
      return
    }
    if (rawKind.includes('poly') || (Array.isArray(item.points) && !item.center && !rawKind.includes('line') && !rawKind.includes('segment') && !rawKind.includes('circle'))) {
      if (!Array.isArray(item.points)) return
      const pts = item.points.map(xy).filter(Boolean)
      if (pts.length >= 2) out.push({ kind: 'polygon', points: pts })
      return
    }
    if (rawKind.includes('circle') || (item.center && (item.r !== undefined || item.radius !== undefined))) {
      const center = xy(item.center) || xy([item.cx, item.cy])
      const r = finiteNumber(item.r, item.radius, item.R)
      if (center && Number.isFinite(r) && r > 0) out.push({ kind: 'circle', center, r })
      return
    }
    if (rawKind.includes('line') || rawKind.includes('segment') || item.a || item.b) {
      const a = xy(item.a ?? item.from ?? item.start ?? item.p1)
      const b = xy(item.b ?? item.to ?? item.end ?? item.p2)
      if (a && b) out.push({ kind: rawKind.includes('line') && !rawKind.includes('segment') ? 'line' : 'segment', a, b })
    }
  }
  const walk = (value, forcedKind) => {
    if (value === null || value === undefined) return
    if (Array.isArray(value)) { value.forEach(item => push(item, forcedKind, undefined)); return }
    if (typeof value !== 'object') return
    const categories = ['points', 'lines', 'segments', 'circles', 'polygons']
    const keys = categories.filter(k => value[k] !== undefined && value[k] !== null)
    const explicitKind = 'kind' in value || 'type' in value
    const shapeFields = 'x' in value || 'y' in value || 'a' in value || 'b' in value || 'center' in value
    if (keys.length && !explicitKind && !shapeFields) {
      // A bare {points: [[x,y], ...]} with only coordinate pairs is a polygon;
      // point categories carry ids/labels or other category keys.
      const bareCoordinatePolygon = keys.length === 1 && keys[0] === 'points' &&
        Array.isArray(value.points) && value.points.length > 0 &&
        value.points.every(item => Array.isArray(item)) &&
        !value.points.some(item => item.length >= 3)
      if (!bareCoordinatePolygon) {
        for (const key of keys) {
          const singular = key === 'points' ? 'point' : key.slice(0, -1)
          const group = value[key]
          if (Array.isArray(group)) group.forEach(item => push(item, singular, undefined))
          else if (group && typeof group === 'object') {
            for (const [id, item] of Object.entries(group)) {
              if (Array.isArray(item) && item.length >= 2 && typeof item[0] === 'number') push(item, singular, id)
              else if (item && typeof item === 'object') push(item.id != null ? item : { ...item, id }, singular, id)
            }
          }
        }
        return
      }
    }
    const drawable = shapeFields || 'points' in value || explicitKind
    if (drawable) { push(value, forcedKind, undefined); return }
    for (const [id, item] of Object.entries(value)) {
      if (Array.isArray(item) && item.length >= 2 && typeof item[0] === 'number') push(item, forcedKind, id)
      else if (item && typeof item === 'object') push(item.id != null ? item : { ...item, id }, forcedKind, id)
    }
  }
  walk(derived, undefined)
  return out
}

export function normalizeSolveResult(raw) {
  const data = parseEngineJson(raw)
  if (!data || typeof data !== 'object') {
    return { ok: true, points: [], derived: [], measures: [], facts: [], issues: [], raw: data }
  }
  const issues = normalizeDisplayList(data.issues ?? data.errors ?? [])
  if (data.ok === false && !issues.length) issues.push(String(data.error || 'The geometry engine reported a problem.'))
  return {
    ok: data.ok !== false,
    points: extractPoints(data.points),
    derived: normalizeDerived(data.derived),
    measures: normalizeDisplayList(data.measures),
    facts: normalizeDisplayList(data.facts),
    issues,
    raw: data
  }
}

export function parseTranscriptText(text) {
  const source = String(text || '').trim()
  if (!source) return []
  const pattern = /(?:^|\n)\s*(User|Assistant|System|Tool)\s*:\s*/g
  const matches = [...source.matchAll(pattern)]
  if (!matches.length) return [{ role: 'agent', text: source }]
  const messages = []
  for (let i = 0; i < matches.length; i++) {
    const match = matches[i]
    const start = match.index + match[0].length
    const end = i + 1 < matches.length ? matches[i + 1].index : source.length
    const body = source.slice(start, end).trim()
    if (!body) continue
    const who = match[1].toLowerCase()
    const role = who === 'user' ? 'you' : who === 'system' || who === 'tool' ? 'system' : 'agent'
    messages.push({ role, text: body })
  }
  return messages
}

export function normalizeTranscript(value) {
  let list = []
  if (Array.isArray(value)) list = value
  else if (typeof value === 'string') {
    if (value.trim()) return parseTranscriptText(value)
  } else if (value && typeof value === 'object') {
    if (Array.isArray(value.messages)) list = value.messages
    else if (Array.isArray(value.transcript)) list = value.transcript
    else list = entriesOf(value)
  }
  const textOf = item => {
    if (typeof item === 'string') return item
    if (!item || typeof item !== 'object') return item == null ? '' : String(item)
    if (Array.isArray(item.content)) {
      const joined = item.content.map(part => typeof part === 'string' ? part : (part && typeof part.text === 'string' ? part.text : '')).join('').trim()
      if (joined) return joined
    }
    for (const key of ['text', 'content', 'message', 'answer', 'body']) {
      if (typeof item[key] === 'string' && item[key].trim()) return item[key]
    }
    return entryText(item)
  }
  return list.map(item => {
    if (typeof item === 'string') return { role: 'agent', text: item.trim() }
    if (!item || typeof item !== 'object') return { role: 'agent', text: String(item) }
    const rawRole = String(item.role || item.speaker || item.from || item.author || item.type || 'agent').toLowerCase()
    let role = rawRole
    if (['user', 'human', 'you', 'client'].includes(rawRole)) role = 'you'
    else if (['assistant', 'agent', 'bot', 'model', 'ai'].includes(rawRole)) role = 'agent'
    else if (rawRole === 'system') role = 'system'
    else if (!rawRole || typeof rawRole !== 'string') role = 'agent'
    return { role, text: String(textOf(item) || '').trim() }
  }).filter(message => message.text)
}

export function normalizeAgentResult(raw) {
  const data = parseEngineJson(raw)
  if (!data || typeof data !== 'object') {
    return { status: '', answer: '', transcript: [], pending: null, pendingText: '', preview: null,
      previewText: '', plan: null, planText: '', memory: null, scene: null, raw: data }
  }
  let scene = null
  if (data.scene !== undefined && data.scene !== null && data.scene !== '') {
    if (typeof data.scene === 'string') {
      try { scene = JSON.parse(data.scene) } catch { scene = null }
    } else scene = data.scene
  }
  const pending = data.pending === undefined || data.pending === null || data.pending === false || data.pending === '' ? null : data.pending
  const answer = data.answer === null || data.answer === undefined ? '' : (typeof data.answer === 'string' ? data.answer : entryText(data.answer))
  return {
    status: data.status ? String(data.status) : '',
    answer,
    transcript: normalizeTranscript(data.transcript),
    pending,
    pendingText: pending ? prettyBlock(pending) : '',
    preview: data.preview ?? null,
    previewText: data.preview === null || data.preview === undefined ? '' : prettyBlock(data.preview),
    plan: data.plan ?? null,
    planText: data.plan === null || data.plan === undefined ? '' : (typeof data.plan === 'string' ? data.plan : prettyBlock(data.plan)),
    memory: data.memory ?? null,
    scene,
    raw: data
  }
}

// ------------------------------------------------------------------ model operations

export function isValidId(id) {
  return typeof id === 'string' && /^[A-Za-z][A-Za-z0-9_'-]{0,15}$/.test(id)
}

export function modelIdSet(model) {
  const scene = (model && model.scene) || {}
  const deps = (model && model.deps) || {}
  const ids = new Set()
  for (const p of scene.points || []) if (p && p.id) ids.add(p.id)
  for (const id of Object.keys(deps.points || {})) ids.add(id)
  for (const s of scene.segments || []) if (s && s.id) ids.add(s.id)
  for (const l of scene.lines || []) if (l && l.id) ids.add(l.id)
  for (const id of Object.keys(deps.lines || {})) ids.add(id)
  for (const c of scene.circles || []) if (c && c.id) ids.add(c.id)
  for (const g of scene.polygons || []) if (g && g.id) ids.add(g.id)
  for (const a of (model && model.annotations) || []) if (a && a.id) ids.add(a.id)
  return ids
}

export function nextObjectId(model, prefix, start = 1) {
  const ids = modelIdSet(model)
  let n = Number.isFinite(start) && start > 0 ? Math.floor(start) : 1
  while (ids.has(`${prefix}${n}`)) n++
  return `${prefix}${n}`
}

export function nextPointId(model) {
  const ids = modelIdSet(model)
  for (let i = 0; i < 26; i++) {
    const letter = String.fromCharCode(65 + i)
    if (!ids.has(letter)) return letter
  }
  for (let n = 1; n < 10000; n++) {
    for (let i = 0; i < 26; i++) {
      const candidate = String.fromCharCode(65 + i) + n
      if (!ids.has(candidate)) return candidate
    }
  }
  return 'P' + Date.now().toString(36)
}

export function preferredPointId(model, sourceId) {
  const ids = modelIdSet(model)
  const candidate = `${sourceId}'`
  if (isValidId(candidate) && !ids.has(candidate)) return candidate
  return nextPointId(model)
}

export function pruneModel(model) {
  if (!model || typeof model !== 'object') return model
  if (!model.scene || typeof model.scene !== 'object') model.scene = emptyScene()
  const scene = model.scene
  for (const key of ['points', 'segments', 'lines', 'circles', 'polygons']) {
    if (!Array.isArray(scene[key])) scene[key] = []
  }
  if (!model.deps || typeof model.deps !== 'object') model.deps = { points: {}, lines: {}, circles: {} }
  for (const key of ['points', 'lines', 'circles']) {
    if (!model.deps[key] || typeof model.deps[key] !== 'object' || Array.isArray(model.deps[key])) model.deps[key] = {}
  }
  if (!Array.isArray(model.annotations)) model.annotations = []

  let changed = true
  let guard = 0
  while (changed && guard++ < 200) {
    changed = false

    const freeIds = new Set(scene.points.map(p => p && p.id).filter(Boolean))
    for (const id of Object.keys(model.deps.points)) {
      if (freeIds.has(id)) { delete model.deps.points[id]; changed = true }
    }
    const pointIds = new Set(freeIds)
    for (const id of Object.keys(model.deps.points)) pointIds.add(id)

    const segments = scene.segments.filter(s => s && typeof s.id === 'string' &&
      pointIds.has(s.a) && pointIds.has(s.b) && s.a !== s.b)
    if (segments.length !== scene.segments.length) { scene.segments = segments; changed = true }
    const segIds = new Set(segments.map(s => s.id))

    const lines = scene.lines.filter(l => l && typeof l.id === 'string' &&
      pointIds.has(l.a) && pointIds.has(l.b) && l.a !== l.b)
    if (lines.length !== scene.lines.length) { scene.lines = lines; changed = true }
    const lineIds = new Set(lines.map(l => l.id))
    for (const id of Object.keys(model.deps.lines)) {
      if (lineIds.has(id)) { delete model.deps.lines[id]; changed = true }
    }
    const refIds = new Set([...segIds, ...lineIds, ...Object.keys(model.deps.lines)])

    const circles = []
    for (const circle of scene.circles) {
      if (!circle || typeof circle.id !== 'string' || !pointIds.has(circle.center)) { changed = true; continue }
      const dep = model.deps.circles[circle.id]
      if (dep) {
        if (dep.type !== 'circle' || !pointIds.has(dep.center) || !pointIds.has(dep.through)) {
          delete model.deps.circles[circle.id]
          changed = true
          continue
        }
        circles.push({ ...circle, center: dep.center })
      } else {
        const r = Number(circle.r)
        if (!Number.isFinite(r) || r <= 0) { changed = true; continue }
        circles.push(circle)
      }
    }
    if (circles.length !== scene.circles.length) { scene.circles = circles; changed = true }
    const circleIds = new Set(circles.map(c => c.id))
    for (const id of Object.keys(model.deps.circles)) {
      if (!circleIds.has(id)) { delete model.deps.circles[id]; changed = true }
    }

    const polygons = scene.polygons.filter(g => g && typeof g.id === 'string' &&
      Array.isArray(g.points) && g.points.length >= 3 && g.points.every(id => pointIds.has(id)))
    if (polygons.length !== scene.polygons.length) { scene.polygons = polygons; changed = true }

    const annotations = model.annotations.filter(a => a && typeof a.id === 'string' && a.type === 'angle' &&
      pointIds.has(a.a) && pointIds.has(a.b) && pointIds.has(a.c))
    if (annotations.length !== model.annotations.length) { model.annotations = annotations; changed = true }

    const objectIds = new Set([...segIds, ...lineIds, ...Object.keys(model.deps.lines), ...circleIds])

    for (const [id, dep] of Object.entries(model.deps.points)) {
      let ok = false
      if (dep && typeof dep === 'object') {
        switch (dep.type) {
          case 'midpoint':
            ok = pointIds.has(dep.a) && pointIds.has(dep.b) && dep.a !== dep.b
            break
          case 'intersection':
            ok = Array.isArray(dep.of) && dep.of.length === 2 && dep.of.every(x => objectIds.has(x))
            break
          case 'reflect':
            ok = pointIds.has(dep.src) && !!dep.axis && (
              dep.axis.kind === 'x' || dep.axis.kind === 'y' ||
              (dep.axis.kind === 'line' && refIds.has(dep.axis.id)) ||
              (dep.axis.kind === 'points' && pointIds.has(dep.axis.a) && pointIds.has(dep.axis.b) && dep.axis.a !== dep.axis.b))
            break
          case 'rotate':
            ok = pointIds.has(dep.src) && (dep.center == null || pointIds.has(dep.center)) && Number.isFinite(Number(dep.angle))
            break
          case 'translate':
            ok = pointIds.has(dep.src) && Number.isFinite(Number(dep.dx)) && Number.isFinite(Number(dep.dy))
            break
        }
      }
      if (!ok) { delete model.deps.points[id]; changed = true }
    }

    for (const [id, dep] of Object.entries(model.deps.lines)) {
      const ok = dep && (dep.type === 'perpendicular' || dep.type === 'parallel') &&
        pointIds.has(dep.through) && refIds.has(dep.ref) && !lineIds.has(id)
      if (!ok) { delete model.deps.lines[id]; changed = true }
    }
  }
  return model
}

export function deleteFromModel(model, kind, id) {
  if (!model || !kind || !id) return model
  const scene = model.scene || (model.scene = emptyScene())
  const deps = model.deps || (model.deps = { points: {}, lines: {}, circles: {} })
  switch (kind) {
    case 'point':
      scene.points = (scene.points || []).filter(p => p.id !== id)
      if (deps.points) delete deps.points[id]
      break
    case 'segment':
      scene.segments = (scene.segments || []).filter(s => s.id !== id)
      break
    case 'line':
      scene.lines = (scene.lines || []).filter(l => l.id !== id)
      if (deps.lines) delete deps.lines[id]
      break
    case 'circle':
      scene.circles = (scene.circles || []).filter(c => c.id !== id)
      if (deps.circles) delete deps.circles[id]
      break
    case 'polygon':
      scene.polygons = (scene.polygons || []).filter(g => g.id !== id)
      break
    case 'annotation':
      model.annotations = (model.annotations || []).filter(a => a.id !== id)
      break
    default:
      return model
  }
  return pruneModel(model)
}

function renameKey(object, oldId, newId) {
  if (!object || !(oldId in object)) return
  const entries = Object.entries(object).map(([key, value]) => [key === oldId ? newId : key, value])
  for (const key of Object.keys(object)) delete object[key]
  for (const [key, value] of entries) object[key] = value
}

export function renameModel(model, kind, oldId, newId) {
  if (!model) throw Error('No project is open.')
  if (oldId === newId) return model
  if (!isValidId(newId)) throw Error('Use a letter first, then letters, digits, _ - or \' (max 16 characters).')
  if (modelIdSet(model).has(newId)) throw Error(`The name "${newId}" is already in use.`)
  const scene = model.scene || (model.scene = emptyScene())
  const deps = model.deps || (model.deps = { points: {}, lines: {}, circles: {} })
  const annotations = model.annotations || (model.annotations = [])

  if (kind === 'point') {
    const free = (scene.points || []).find(p => p.id === oldId)
    if (free) free.id = newId
    let foundDep = false
    if (deps.points && oldId in deps.points) {
      renameKey(deps.points, oldId, newId)
      foundDep = true
    }
    if (!free && !foundDep) throw Error(`Point "${oldId}" was not found.`)
    for (const dep of Object.values(deps.points || {})) {
      for (const field of ['a', 'b', 'src', 'center']) if (dep[field] === oldId) dep[field] = newId
      if (dep.type === 'reflect' && dep.axis && dep.axis.kind === 'points') {
        if (dep.axis.a === oldId) dep.axis.a = newId
        if (dep.axis.b === oldId) dep.axis.b = newId
      }
    }
    for (const dep of Object.values(deps.lines || {})) if (dep.through === oldId) dep.through = newId
    for (const dep of Object.values(deps.circles || {})) {
      if (dep.center === oldId) dep.center = newId
      if (dep.through === oldId) dep.through = newId
    }
    for (const s of scene.segments || []) {
      if (s.a === oldId) s.a = newId
      if (s.b === oldId) s.b = newId
    }
    for (const l of scene.lines || []) {
      if (l.a === oldId) l.a = newId
      if (l.b === oldId) l.b = newId
    }
    for (const c of scene.circles || []) if (c.center === oldId) c.center = newId
    for (const g of scene.polygons || []) g.points = (g.points || []).map(id => id === oldId ? newId : id)
    for (const a of annotations) {
      if (a.a === oldId) a.a = newId
      if (a.b === oldId) a.b = newId
      if (a.c === oldId) a.c = newId
    }
  } else if (kind === 'segment') {
    const seg = (scene.segments || []).find(s => s.id === oldId)
    if (!seg) throw Error(`Segment "${oldId}" was not found.`)
    seg.id = newId
    for (const dep of Object.values(deps.points || {})) {
      if (dep.type === 'intersection' && Array.isArray(dep.of)) dep.of = dep.of.map(id => id === oldId ? newId : id)
    }
    for (const dep of Object.values(deps.lines || {})) if (dep.ref === oldId) dep.ref = newId
  } else if (kind === 'line') {
    const line = (scene.lines || []).find(l => l.id === oldId)
    const isDep = deps.lines && oldId in deps.lines
    if (!line && !isDep) throw Error(`Line "${oldId}" was not found.`)
    if (line) line.id = newId
    if (isDep) renameKey(deps.lines, oldId, newId)
    for (const dep of Object.values(deps.points || {})) {
      if (dep.type === 'intersection' && Array.isArray(dep.of)) dep.of = dep.of.map(id => id === oldId ? newId : id)
      if (dep.type === 'reflect' && dep.axis && dep.axis.kind === 'line' && dep.axis.id === oldId) dep.axis.id = newId
    }
    for (const dep of Object.values(deps.lines || {})) if (dep.ref === oldId) dep.ref = newId
  } else if (kind === 'circle') {
    const circle = (scene.circles || []).find(c => c.id === oldId)
    if (!circle) throw Error(`Circle "${oldId}" was not found.`)
    circle.id = newId
    if (deps.circles && oldId in deps.circles) renameKey(deps.circles, oldId, newId)
    for (const dep of Object.values(deps.points || {})) {
      if (dep.type === 'intersection' && Array.isArray(dep.of)) dep.of = dep.of.map(id => id === oldId ? newId : id)
    }
  } else if (kind === 'polygon') {
    const poly = (scene.polygons || []).find(g => g.id === oldId)
    if (!poly) throw Error(`Polygon "${oldId}" was not found.`)
    poly.id = newId
  } else if (kind === 'annotation') {
    const ann = annotations.find(a => a.id === oldId)
    if (!ann) throw Error(`Angle "${oldId}" was not found.`)
    ann.id = newId
  } else {
    throw Error(`Cannot rename ${kind}.`)
  }
  return model
}

// ------------------------------------------------------------------ projects & workspace

function uid() {
  try { return crypto.randomUUID() } catch { return 'geom-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8) }
}

function freshDeps() { return { points: {}, lines: {}, circles: {} } }

export function createProject(name = 'Untitled construction') {
  return {
    id: uid(),
    name: String(name || '').trim() || 'Untitled construction',
    updated: Date.now(),
    scene: emptyScene(),
    deps: freshDeps(),
    annotations: [],
    context: '',
    lessonId: '',
    agentTranscript: [],
    agentSession: null,
    agentWorkspace: null,
    engineConstructions: [],
    view: null
  }
}

export function createStarterProject(name = 'Welcome construction') {
  const project = createProject(name)
  project.scene = {
    points: [{ id: 'A', x: -2, y: 0 }, { id: 'B', x: 2, y: 0 }, { id: 'C', x: 0, y: 2.6 }],
    segments: [],
    lines: [],
    circles: [],
    polygons: [{ id: 'g1', points: ['A', 'B', 'C'] }]
  }
  return project
}

function validView(view) {
  return !!(view && typeof view === 'object' &&
    Number.isFinite(Number(view.cx)) && Number.isFinite(Number(view.cy)) &&
    Number.isFinite(Number(view.scale)) && Number(view.scale) >= 8 && Number(view.scale) <= 800)
}

export function normalizeProject(raw) {
  if (!raw || typeof raw !== 'object') return null
  const project = createProject(typeof raw.name === 'string' ? raw.name : 'Untitled construction')
  if (typeof raw.id === 'string' && raw.id) project.id = raw.id
  project.updated = Number.isFinite(Number(raw.updated)) && Number(raw.updated) > 0 ? Number(raw.updated) : Date.now()
  const rawDeps = normalizeDeps(raw.deps)
  project.scene = normalizeScene(raw.scene || raw, Object.keys(rawDeps.points))
  project.deps = rawDeps
  project.annotations = normalizeAnnotations(raw.annotations)
  project.context = typeof raw.context === 'string' ? raw.context : ''
  project.lessonId = typeof raw.lessonId === 'string' ? raw.lessonId : (typeof raw.lesson === 'string' ? raw.lesson : '')
  project.agentTranscript = normalizeTranscript(raw.agentTranscript || raw.transcript)
  project.agentSession = raw.agentSession && typeof raw.agentSession === 'object' && !Array.isArray(raw.agentSession) ? JSON.parse(JSON.stringify(raw.agentSession)) : null
  project.agentWorkspace = raw.agentWorkspace && typeof raw.agentWorkspace === 'object' && !Array.isArray(raw.agentWorkspace) ? JSON.parse(JSON.stringify(raw.agentWorkspace)) : null
  project.engineConstructions = Array.isArray(raw.engineConstructions)
    ? raw.engineConstructions.filter(item => item && typeof item === 'object').map(item => JSON.parse(JSON.stringify(item))) : []
  project.view = validView(raw.view) ? { cx: Number(raw.view.cx), cy: Number(raw.view.cy), scale: Number(raw.view.scale) } : null
  pruneModel(project)
  return project
}

export function freshWorkspace() {
  const starter = createStarterProject()
  return { version: SCHEMA_VERSION, activeId: starter.id, theme: 'light', projects: [starter] }
}

export function loadWorkspace(storage = globalThis.localStorage) {
  try {
    const rawText = storage && storage.getItem ? storage.getItem(STORAGE_KEY) : null
    if (!rawText) return freshWorkspace()
    const parsed = JSON.parse(rawText)
    if (!parsed || typeof parsed !== 'object' || parsed.version !== SCHEMA_VERSION || !Array.isArray(parsed.projects)) {
      return freshWorkspace()
    }
    const projects = parsed.projects.map(normalizeProject).filter(Boolean)
    if (!projects.length) return freshWorkspace()
    const activeId = projects.some(p => p.id === parsed.activeId) ? parsed.activeId : projects[0].id
    return { version: SCHEMA_VERSION, activeId, theme: parsed.theme === 'dark' ? 'dark' : 'light', projects }
  } catch {
    return freshWorkspace()
  }
}

export function saveWorkspace(workspace, storage = globalThis.localStorage) {
  const payload = {
    version: SCHEMA_VERSION,
    activeId: workspace.activeId,
    theme: workspace.theme === 'dark' ? 'dark' : 'light',
    projects: workspace.projects
  }
  storage.setItem(STORAGE_KEY, JSON.stringify(payload))
  return true
}

// ------------------------------------------------------------------ .geom.cedr datum

export function tokenizeDatum(text) {
  const source = String(text ?? '')
  const tokens = []
  let i = 0
  while (i < source.length) {
    const c = source[i]
    if (/\s/.test(c)) { i++; continue }
    if (c === ';') { while (i < source.length && source[i] !== '\n') i++; continue }
    if (c === '(' || c === ')') { tokens.push({ type: 'paren', value: c }); i++; continue }
    if (c === '"') {
      i++
      let out = ''
      let closed = false
      while (i < source.length) {
        const ch = source[i++]
        if (ch === '"') { closed = true; break }
        if (ch === '\\') {
          if (i >= source.length) break
          const esc = source[i++]
          if (esc === 'n') out += '\n'
          else if (esc === 't') out += '\t'
          else if (esc === 'r') out += '\r'
          else out += esc
        } else out += ch
      }
      if (!closed) throw Error('Unterminated string in datum.')
      tokens.push({ type: 'string', value: out })
      continue
    }
    let start = i
    while (i < source.length && !/[\s()";]/.test(source[i])) i++
    if (i === start) throw Error(`Unexpected character "${c}" in datum.`)
    tokens.push({ type: 'atom', value: source.slice(start, i) })
  }
  return tokens
}

function atomValue(token) {
  if (token.type === 'string') return token.value
  const raw = token.value
  if (raw === '#t') return true
  if (raw === '#f') return false
  if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(raw)) return Number(raw)
  return raw
}

export function parseDatum(text) {
  const tokens = tokenizeDatum(text)
  let i = 0
  const read = () => {
    const token = tokens[i++]
    if (!token) throw Error('Unexpected end of datum.')
    if (token.type === 'paren') {
      if (token.value === ')') throw Error('Unexpected ")" in datum.')
      const list = []
      while (true) {
        const next = tokens[i]
        if (!next) throw Error('Unclosed list in datum.')
        if (next.type === 'paren' && next.value === ')') { i++; return list }
        list.push(read())
      }
    }
    return atomValue(token)
  }
  const value = read()
  if (i < tokens.length) throw Error('Unexpected trailing data after datum.')
  return value
}

function quoteString(value) {
  const text = String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t')
  return `"${text}"`
}

function atom(value) {
  const text = String(value ?? '')
  return /^[^\s()";]+$/.test(text) && text.length ? text : quoteString(text)
}

function numText(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return '0'
  const rounded = Math.round(n * 1e10) / 1e10
  return String(Object.is(rounded, -0) ? 0 : rounded)
}

function datumChild(node, tag) {
  if (!Array.isArray(node)) return null
  for (let i = 1; i < node.length; i++) {
    const item = node[i]
    if (Array.isArray(item) && item[0] === tag) return item
  }
  return null
}

function datumChildren(node, tag) {
  if (!Array.isArray(node)) return []
  return node.slice(1).filter(item => Array.isArray(item) && item[0] === tag)
}

function datumField(node, tag) {
  const child = datumChild(node, tag)
  return child ? child[1] : undefined
}

function datumString(node, tag, fallback = '') {
  const value = datumField(node, tag)
  return value === undefined || value === null ? fallback : String(value)
}

function datumNumber(node, tag, fallback = NaN) {
  const value = datumField(node, tag)
  if (value === undefined || value === null || value === '') return fallback
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

export function exportGeomCedr(project) {
  const clone = JSON.parse(JSON.stringify({
    scene: (project && project.scene) || emptyScene(),
    deps: (project && project.deps) || freshDeps(),
    annotations: (project && project.annotations) || []
  }))
  pruneModel(clone)
  const scene = clone.scene
  const deps = clone.deps
  const lines = []
  const name = (project && project.name) || 'Untitled construction'
  lines.push('(geom')
  lines.push('  (version 1)')
  lines.push(`  (name ${quoteString(name)})`)
  lines.push(`  (exported ${quoteString(new Date().toISOString())})`)
  lines.push('  (scene')

  const pointLines = []
  for (const p of scene.points) {
    if (!p || typeof p.id !== 'string') continue
    pointLines.push(`      (point (id ${atom(p.id)}) (x ${numText(p.x)}) (y ${numText(p.y)})${p.fixed ? ' (fixed #t)' : ''})`)
  }
  for (const [id, dep] of Object.entries(deps.points)) {
    if (!dep || typeof dep !== 'object') continue
    if (dep.type === 'midpoint') {
      pointLines.push(`      (point (id ${atom(id)}) (dep midpoint) (a ${atom(dep.a)}) (b ${atom(dep.b)}))`)
    } else if (dep.type === 'intersection') {
      const of = Array.isArray(dep.of) ? dep.of : []
      pointLines.push(`      (point (id ${atom(id)}) (dep intersection) (of ${atom(of[0])} ${atom(of[1])}) (branch ${numText(dep.branch || 0)}))`)
    } else if (dep.type === 'reflect' && dep.axis) {
      let extra = ''
      if (dep.axis.kind === 'line') extra = ` (axis-id ${atom(dep.axis.id)})`
      else if (dep.axis.kind === 'points') extra = ` (axis-a ${atom(dep.axis.a)}) (axis-b ${atom(dep.axis.b)})`
      pointLines.push(`      (point (id ${atom(id)}) (dep reflect) (src ${atom(dep.src)}) (axis ${atom(dep.axis.kind || 'x')})${extra})`)
    } else if (dep.type === 'rotate') {
      const center = dep.center == null ? 'origin' : atom(dep.center)
      pointLines.push(`      (point (id ${atom(id)}) (dep rotate) (src ${atom(dep.src)}) (center ${center}) (angle ${numText(dep.angle)}))`)
    } else if (dep.type === 'translate') {
      pointLines.push(`      (point (id ${atom(id)}) (dep translate) (src ${atom(dep.src)}) (dx ${numText(dep.dx)}) (dy ${numText(dep.dy)}))`)
    }
  }
  lines.push('    (points')
  lines.push(...pointLines)
  lines.push('    )')

  lines.push('    (segments')
  for (const s of scene.segments) {
    if (!s) continue
    lines.push(`      (segment (id ${atom(s.id)}) (a ${atom(s.a)}) (b ${atom(s.b)}))`)
  }
  lines.push('    )')

  const lineLines = []
  for (const l of scene.lines) {
    if (!l) continue
    lineLines.push(`      (line (id ${atom(l.id)}) (a ${atom(l.a)}) (b ${atom(l.b)}))`)
  }
  for (const [id, dep] of Object.entries(deps.lines)) {
    if (!dep || typeof dep !== 'object') continue
    lineLines.push(`      (line (id ${atom(id)}) (dep ${atom(dep.type)}) (ref ${atom(dep.ref)}) (through ${atom(dep.through)}))`)
  }
  lines.push('    (lines')
  lines.push(...lineLines)
  lines.push('    )')

  const circleLines = []
  for (const c of scene.circles) {
    if (!c) continue
    const dep = deps.circles[c.id]
    if (dep && dep.type === 'circle') {
      circleLines.push(`      (circle (id ${atom(c.id)}) (center ${atom(dep.center)}) (through ${atom(dep.through)}))`)
    } else {
      circleLines.push(`      (circle (id ${atom(c.id)}) (center ${atom(c.center)}) (r ${numText(c.r)}))`)
    }
  }
  lines.push('    (circles')
  lines.push(...circleLines)
  lines.push('    )')

  lines.push('    (polygons')
  for (const g of scene.polygons) {
    if (!g) continue
    lines.push(`      (polygon (id ${atom(g.id)}) (points ${(g.points || []).map(atom).join(' ')}))`)
  }
  lines.push('    )')
  lines.push('  )')

  lines.push('  (annotations')
  for (const a of clone.annotations) {
    if (!a || a.type !== 'angle') continue
    lines.push(`    (angle (id ${atom(a.id)}) (a ${atom(a.a)}) (b ${atom(a.b)}) (c ${atom(a.c)}))`)
  }
  lines.push('  )')
  if (project && typeof project.context === 'string' && project.context) {
    lines.push(`  (context ${quoteString(project.context)})`)
  }
  if (project && typeof project.lessonId === 'string' && project.lessonId) {
    lines.push(`  (lesson ${quoteString(project.lessonId)})`)
  }
  lines.push(')')
  return lines.join('\n') + '\n'
}

function parsePointDep(id, type, entry) {
  if (type === 'midpoint') {
    return { type: 'midpoint', a: datumString(entry, 'a'), b: datumString(entry, 'b') }
  }
  if (type === 'intersection') {
    const ofNode = datumChild(entry, 'of')
    const of = ofNode ? ofNode.slice(1).map(item => String(item)) : []
    return { type: 'intersection', of, branch: datumNumber(entry, 'branch', 0) }
  }
  if (type === 'reflect') {
    const kind = datumString(entry, 'axis', 'x')
    const axis = { kind }
    if (kind === 'line') axis.id = datumString(entry, 'axis-id')
    if (kind === 'points') {
      axis.a = datumString(entry, 'axis-a')
      axis.b = datumString(entry, 'axis-b')
    }
    return { type: 'reflect', src: datumString(entry, 'src'), axis }
  }
  if (type === 'rotate') {
    const centerText = datumField(entry, 'center')
    const center = centerText === undefined || centerText === null || centerText === '' || centerText === 'origin'
      ? null : String(centerText)
    return { type: 'rotate', src: datumString(entry, 'src'), center, angle: datumNumber(entry, 'angle', 0) }
  }
  if (type === 'translate') {
    return { type: 'translate', src: datumString(entry, 'src'), dx: datumNumber(entry, 'dx', 0), dy: datumNumber(entry, 'dy', 0) }
  }
  throw Error(`Unknown point dependency "${type}" for point ${id}.`)
}

export function importGeomCedr(text) {
  const root = parseDatum(text)
  if (!Array.isArray(root) || root[0] !== 'geom') {
    throw Error('Expected a Geometry Lab (geom ...) datum.')
  }
  const version = datumNumber(root, 'version', 1)
  if (version !== 1) throw Error(`Unsupported .geom.cedr version ${version}.`)
  const sceneNode = datumChild(root, 'scene')
  if (!sceneNode) throw Error('The .geom.cedr file is missing its scene.')
  const model = { scene: emptyScene(), deps: freshDeps(), annotations: [] }

  const pointsNode = datumChild(sceneNode, 'points')
  for (const entry of datumChildren(pointsNode, 'point')) {
    const id = datumString(entry, 'id')
    if (!id) throw Error('A point in the datum is missing its id.')
    if (modelIdSet(model).has(id)) throw Error(`Duplicate object id "${id}" in datum.`)
    const depType = datumField(entry, 'dep')
    if (depType !== undefined && depType !== null && depType !== '') {
      model.deps.points[id] = parsePointDep(id, String(depType), entry)
    } else {
      const x = datumNumber(entry, 'x')
      const y = datumNumber(entry, 'y')
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw Error(`Point "${id}" needs numeric x and y.`)
      const point = { id, x, y }
      if (datumField(entry, 'fixed') === true) point.fixed = true
      model.scene.points.push(point)
    }
  }
  const segmentsNode = datumChild(sceneNode, 'segments')
  for (const entry of datumChildren(segmentsNode, 'segment')) {
    const id = datumString(entry, 'id')
    if (!id) throw Error('A segment in the datum is missing its id.')
    model.scene.segments.push({ id, a: datumString(entry, 'a'), b: datumString(entry, 'b') })
  }
  const linesNode = datumChild(sceneNode, 'lines')
  for (const entry of datumChildren(linesNode, 'line')) {
    const id = datumString(entry, 'id')
    if (!id) throw Error('A line in the datum is missing its id.')
    const dep = datumField(entry, 'dep')
    if (dep !== undefined && dep !== null && dep !== '') {
      const type = String(dep)
      if (type !== 'perpendicular' && type !== 'parallel') throw Error(`Unknown line dependency "${type}" for line ${id}.`)
      model.deps.lines[id] = { type, ref: datumString(entry, 'ref'), through: datumString(entry, 'through') }
    } else {
      model.scene.lines.push({ id, a: datumString(entry, 'a'), b: datumString(entry, 'b') })
    }
  }
  const circlesNode = datumChild(sceneNode, 'circles')
  for (const entry of datumChildren(circlesNode, 'circle')) {
    const id = datumString(entry, 'id')
    if (!id) throw Error('A circle in the datum is missing its id.')
    const center = datumString(entry, 'center')
    const through = datumField(entry, 'through')
    if (through !== undefined && through !== null && through !== '') {
      model.scene.circles.push({ id, center, r: 1 })
      model.deps.circles[id] = { type: 'circle', center, through: String(through) }
    } else {
      const r = datumNumber(entry, 'r')
      if (!Number.isFinite(r)) throw Error(`Circle "${id}" needs a radius or a through point.`)
      model.scene.circles.push({ id, center, r })
    }
  }
  const polygonsNode = datumChild(sceneNode, 'polygons')
  for (const entry of datumChildren(polygonsNode, 'polygon')) {
    const id = datumString(entry, 'id')
    if (!id) throw Error('A polygon in the datum is missing its id.')
    const pointsNode = datumChild(entry, 'points')
    const points = pointsNode ? pointsNode.slice(1).map(item => String(item)) : []
    model.scene.polygons.push({ id, points })
  }
  const annotationsNode = datumChild(root, 'annotations')
  for (const entry of datumChildren(annotationsNode, 'angle')) {
    const id = datumString(entry, 'id')
    if (!id) continue
    model.annotations.push({ id, type: 'angle', a: datumString(entry, 'a'), b: datumString(entry, 'b'), c: datumString(entry, 'c') })
  }
  pruneModel(model)
  return {
    name: datumString(root, 'name', 'Imported construction') || 'Imported construction',
    scene: model.scene,
    deps: model.deps,
    annotations: model.annotations,
    context: datumString(root, 'context', ''),
    lessonId: datumString(root, 'lesson', '')
  }
}

// ------------------------------------------------------------------ catalog / lessons / theorems

function textValue(value) {
  if (typeof value === 'string') return value.trim()
  if (value && typeof value === 'object') {
    return String(firstDefined(value.text, value.instruction, value.title, value.description, value.name, entryText(value)) || '').trim()
  }
  return value === null || value === undefined ? '' : String(value).trim()
}

function stepText(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const title = value.title || value.name || value.label
    const text = firstDefined(value.text, value.instruction, value.description, '')
    if (title && text) return `${String(title).trim()}: ${String(text).trim()}`
    return textValue(value)
  }
  return textValue(value)
}

function stringList(value) {
  if (value === null || value === undefined) return []
  if (typeof value === 'string') return value.trim() ? [value.trim()] : []
  if (Array.isArray(value)) return value.map(textValue).filter(Boolean)
  if (typeof value === 'object') return Object.values(value).map(textValue).filter(Boolean)
  return []
}

function parseMaybeParams(value) {
  if (typeof value === 'string') {
    const text = value.trim()
    if (!text) return {}
    if (text.startsWith('{') || text.startsWith('[')) {
      try {
        const parsed = JSON.parse(text)
        return parsed && typeof parsed === 'object' ? parsed : {}
      } catch { return {} }
    }
    return {}
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

function normalizeCheck(rawCheck) {
  if (!rawCheck) return null
  let check = rawCheck
  if (typeof check === 'string') {
    const text = check.trim()
    if (text.startsWith('{')) {
      try { check = JSON.parse(text) } catch { return { description: text, type: '', params: {} } }
    } else return { description: text, type: '', params: {} }
  }
  if (!check || typeof check !== 'object') return null
  const type = String(check.type || check.kind || '').trim()
  const description = String(check.description || check.text || check.goal || '').trim()
  return { description, type, params: parseMaybeParams(check.params) }
}

function extractStarter(value) {
  let raw = value
  if (typeof raw === 'string') {
    const text = raw.trim()
    if (!text.startsWith('{')) return null
    try { raw = JSON.parse(text) } catch { return null }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const source = raw.scene && typeof raw.scene === 'object' && !Array.isArray(raw.scene) ? raw : raw
  const sceneSource = source.scene && typeof source.scene === 'object' && !Array.isArray(source.scene) ? source.scene : source
  if (!['points', 'segments', 'lines', 'circles', 'polygons'].some(key => key in sceneSource)) return null
  return {
    scene: normalizeScene(sceneSource),
    deps: normalizeDeps(source.deps || sceneSource.deps),
    annotations: normalizeAnnotations(source.annotations || sceneSource.annotations)
  }
}

export function normalizeLesson(raw, index = 0) {
  if (typeof raw === 'string') {
    return { id: `lesson-${index + 1}`, title: raw, goal: '', level: '', steps: [], hints: [], tools: [],
      check: null, starter: null, related: [], index }
  }
  if (!raw || typeof raw !== 'object') {
    return { id: `lesson-${index + 1}`, title: `Lesson ${index + 1}`, goal: '', level: '', steps: [], hints: [], tools: [],
      check: null, starter: null, related: [], index }
  }
  const id = String(firstDefined(raw.id, raw.slug, raw.key, `lesson-${index + 1}`))
  const title = String(firstDefined(raw.title, raw.name, id))
  let stepsRaw = raw.steps ?? raw.step ?? []
  if (typeof stepsRaw === 'string') stepsRaw = [stepsRaw]
  const steps = Array.isArray(stepsRaw) ? stepsRaw.map(stepText).filter(Boolean) : []
  const hints = stringList(raw.hints ?? raw.hint ?? [])
  const tools = stringList(raw.tools ?? raw.tool ?? []).map(tool => tool.replace(/\s+/g, ' '))
  let starter = null
  for (const key of ['starter', 'start', 'example', 'setup', 'scene']) {
    if (raw[key]) {
      starter = extractStarter(raw[key])
      if (starter) break
    }
  }
  const related = []
  for (const key of ['theorems', 'related', 'references']) {
    if (!raw[key]) continue
    for (const item of entriesOf(raw[key])) {
      const value = typeof item === 'string' ? item : firstDefined(item && item.id, item && item.title, item && item.name)
      if (value) related.push(String(value))
    }
  }
  return {
    id,
    title,
    goal: String(firstDefined(raw.goal, raw.objective, raw.summary, raw.description, '')).trim(),
    level: String(firstDefined(raw.level, raw.difficulty, '')).trim(),
    steps,
    hints,
    tools,
    check: normalizeCheck(raw.check),
    starter,
    related,
    index
  }
}

export function normalizeTheorem(raw, index = 0) {
  if (typeof raw === 'string') {
    return { id: `theorem-${index + 1}`, name: raw, statement: '', description: '', formula: '', orbit: '',
      conditions: [], conclusion: [], proof: [], why: '', check: '', lessons: [], category: '', level: '', index }
  }
  if (!raw || typeof raw !== 'object') {
    return { id: `theorem-${index + 1}`, name: `Theorem ${index + 1}`, statement: '', description: '', formula: '', orbit: '',
      conditions: [], conclusion: [], proof: [], why: '', check: '', lessons: [], category: '', level: '', index }
  }
  const id = String(firstDefined(raw.id, raw.slug, raw.key, `theorem-${index + 1}`))
  const name = String(firstDefined(raw.name, raw.title, id))
  const rawCheck = raw.check
  const check = typeof rawCheck === 'string' ? rawCheck : (rawCheck && typeof rawCheck === 'object'
    ? String(firstDefined(rawCheck.description, rawCheck.text, entryText(rawCheck), '')) : '')
  const lessons = []
  for (const item of entriesOf(raw.lessons || raw.related || [])) {
    const value = typeof item === 'string' ? item : firstDefined(item && item.id, item && item.title)
    if (value) lessons.push(String(value))
  }
  const proof = Array.isArray(raw.proof) || Array.isArray(raw.proofSteps) ? stringList(raw.proof ?? raw.proofSteps)
    : (typeof raw.proof === 'string' && raw.proof.trim() ? [raw.proof.trim()] : [])
  const orbit = typeof raw.orbit === 'string' ? raw.orbit.trim() : ''
  const formula = String(firstDefined(raw.formula, raw.expression, raw.equation, '')).trim()
  return {
    id,
    name,
    statement: String(firstDefined(raw.statement, raw.summary, raw.description, '')).trim(),
    description: String(firstDefined(raw.description, '')).trim(),
    formula,
    orbit,
    conditions: stringList(raw.conditions ?? raw.when ?? []),
    conclusion: stringList(raw.conclusion ?? raw.conclusions ?? raw.then ?? []),
    proof,
    why: String(firstDefined(raw.why, raw.intuition, raw.explanation, '')).trim(),
    check,
    lessons,
    category: String(firstDefined(raw.category, raw.topic, '')).trim(),
    level: String(firstDefined(raw.level, '')).trim(),
    index
  }
}

function simpleCatalogList(value) {
  return entriesOf(value).map(item => {
    if (typeof item === 'string') return { id: item, title: item, description: '' }
    if (!item || typeof item !== 'object') return null
    const id = String(firstDefined(item.id, item.name, item.tool, item.mode, ''))
    const title = String(firstDefined(item.title, item.name, item.label, id))
    const description = String(firstDefined(item.description, item.summary, item.detail, ''))
    if (!id && !title) return null
    return { id: id || title, title: title || id, description }
  }).filter(Boolean)
}

export function normalizeCatalog(raw) {
  const data = parseEngineJson(raw)
  if (!data || typeof data !== 'object') return { tools: [], modes: [], theorems: [], lessons: [], identities: [] }
  const identities = toList(data.orbitIdentities || data.identities || []).map(item => {
    if (typeof item === 'string') return item
    return entryText(item)
  }).filter(Boolean)
  return {
    tools: simpleCatalogList(data.tools),
    modes: simpleCatalogList(data.modes),
    lessons: entriesOf(data.lessons).map((item, index) => normalizeLesson(item, index)).filter(lesson => lesson.id || lesson.title),
    theorems: entriesOf(data.theorems).map((item, index) => normalizeTheorem(item, index)).filter(theorem => theorem.id || theorem.name),
    identities
  }
}
