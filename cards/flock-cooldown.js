// One Flock card per five minutes, persisted in the browser.
export const DRAW_COOLDOWN_MS = 5 * 60 * 1000
export const DRAW_KEY = 'cards.flock.draw.v1'

export function readDraw(storage = typeof localStorage === 'undefined' ? null : localStorage) {
  try {
    const raw = String(storage?.getItem(DRAW_KEY) || '').trim()
    const match = /^\(flock-draw \(at (\d+)\) \(index (\d+)\)\)$/.exec(raw)
    if (!match) return null
    const at = Number(match[1]), index = Number(match[2])
    return Number.isFinite(at) && Number.isInteger(index) && index >= 0 ? {at, index} : null
  } catch { return null }
}

export function writeDraw(draw, storage = typeof localStorage === 'undefined' ? null : localStorage) {
  try { storage?.setItem(DRAW_KEY, `(flock-draw (at ${Math.max(0, Math.floor(draw.at))}) (index ${Math.floor(draw.index)}))`) } catch {}
  return draw
}

export function drawRemaining(now = Date.now(), storage = typeof localStorage === 'undefined' ? null : localStorage) {
  const last = readDraw(storage)
  if (!last) return 0
  const elapsed = Math.max(0, now - last.at)
  return Math.max(0, DRAW_COOLDOWN_MS - elapsed)
}

export function canDraw(now = Date.now(), storage = typeof localStorage === 'undefined' ? null : localStorage) {
  return drawRemaining(now, storage) <= 0
}

export function recordDraw(index, now = Date.now(), storage = typeof localStorage === 'undefined' ? null : localStorage) {
  return writeDraw({at: now, index}, storage)
}

export function formatRemaining(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0')
}
