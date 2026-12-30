// Cards Matrix host: forwards every view/state/event to pure-Cedron ca-view and
// paints the returned pure-Cedron UI tree through the generic host renderer.
import { callEngine } from './engine.js'
import { renderCedronTree } from './cedron-ui.js'

export const CA_VIEW_COMMAND = 'ca-view'
const STATE_KEY = 'cards.ca.view.v1'

export function caViewStep(payload = {}, command = CA_VIEW_COMMAND) {
  const body = {
    state: String(payload.state ?? ''),
    event: String(payload.event ?? 'open'),
    value: String(payload.value ?? ''),
    text: String(payload.text ?? ''),
    title: String(payload.title ?? ''),
    theme: payload.theme === 'dark' ? 'dark' : 'light'
  }
  return callEngine(command, JSON.stringify(body))
}

let dialog, bodyEl, timer = 0, state = '', busy = false
function ensureDialog() {
  if (dialog) return dialog
  dialog = document.createElement('dialog')
  dialog.id = 'caDialog'
  dialog.className = 'ce-dialog'
  dialog.setAttribute('aria-label', 'Text Cellular Automata — Beyond the Matrix')
  const shell = document.createElement('div')
  shell.className = 'ce-shell'
  const close = document.createElement('button')
  close.type = 'button'; close.className = 'ce-close'; close.textContent = 'Close'
  close.addEventListener('click', () => dialog.close())
  bodyEl = document.createElement('div')
  shell.append(close, bodyEl)
  dialog.append(shell)
  dialog.addEventListener('close', () => { clearTimeout(timer); timer = 0 })
  document.body.append(dialog)
  return dialog
}

function context() {
  const draft = document.getElementById('draft')
  const title = document.getElementById('title')
  const projectName = document.getElementById('projects')?.selectedOptions?.[0]?.textContent || ''
  return {
    text: draft ? draft.value : '',
    title: (title && title.value.trim()) || projectName || 'Untitled draft',
    theme: document.body.classList.contains('dark') ? 'dark' : 'light'
  }
}

async function step(event, value = '') {
  if (busy) return
  busy = true
  clearTimeout(timer); timer = 0
  if (dialog?.open && !bodyEl.childElementCount) {
    bodyEl.replaceChildren(Object.assign(document.createElement('div'), { className: 'ce-loading', textContent: 'Growing the structure behind your text…' }))
  }
  try {
    const ctx = context()
    const result = await caViewStep({ state, event, value, ...ctx })
    state = String(result?.state ?? state)
    try { localStorage.setItem(STATE_KEY, state) } catch {}
    const { refresh } = renderCedronTree(bodyEl, result?.tree, { onEvent: (ev, val) => step(ev, val) })
    if (refresh > 0) timer = setTimeout(() => step('tick', ''), refresh)
  } catch (error) {
    bodyEl.replaceChildren(Object.assign(document.createElement('div'), { className: 'ce-loading', textContent: 'Matrix host error: ' + (error?.message || 'unavailable') }))
  } finally {
    busy = false
  }
}

export async function openCA() {
  ensureDialog()
  try { state = localStorage.getItem(STATE_KEY) || '' } catch { state = '' }
  if (!dialog.open) dialog.showModal()
  await step('open', '')
  bodyEl.querySelector('canvas')?.focus()
}

export function initCA({ onView } = {}) {
  if (typeof document === 'undefined') return null
  const open = async detail => {
    if (typeof onView === 'function') {
      try { onView(await caViewStep(detail?.payload || detail || {}), detail, null) } catch (error) { onView(null, detail, error) }
      return
    }
    await openCA()
  }
  const button = document.getElementById('caOpen')
  button?.addEventListener('click', () => open({}))
  document.addEventListener('cards:ca', event => open(event.detail || {}))
  return () => button?.removeEventListener('click', () => open({}))
}
initCA()
