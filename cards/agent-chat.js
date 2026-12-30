import { callEngine } from './engine.js'
import { showAgentProposal } from './studio.js'

const $ = id => typeof document === 'undefined' ? null : document.getElementById(id)
const STORE_KEY = 'cards.agent.v1'

export function defaultAgentStore() {
  return { session: '', workspace: '', transcript: '',
    pending: null, preview: null, planTasks: [], audit: '', status: '', summary: '' }
}

export function readAgentStore(storage = typeof localStorage === 'undefined' ? null : localStorage) {
  if (!storage) return defaultAgentStore()
  try {
    const raw = JSON.parse(storage.getItem(STORE_KEY) || '{}')
    return { ...defaultAgentStore(), ...raw }
  } catch { return defaultAgentStore() }
}

export function writeAgentStore(value, storage = typeof localStorage === 'undefined' ? null : localStorage) {
  if (!storage) return
  try { storage.setItem(STORE_KEY, JSON.stringify(value)) } catch {}
}

export function buildAgentPayload({ action = 'send', message = '', role = 'editor',
  session = '', workspace = '', appState = '' }) {
  return {
    action, message, role, session: session || '', workspace: workspace || '',
    appState: typeof appState === 'string' ? appState : JSON.stringify(appState)
  }
}

export function pendingSummary(result) {
  if (!result || !result.pending) return { action: '', preview: '' }
  return {
    action: JSON.stringify(result.pending, null, 2),
    preview: result.preview ? JSON.stringify(result.preview, null, 2) : ''
  }
}

export function planAuditText(result) {
  if (!result) return ''
  const lines = []
  const tasks = result.planTasks || result['plan-tasks'] || []
  if (tasks.length) {
    lines.push('Plan')
    for (const task of tasks) {
      lines.push(' • ' + task.id + ' [' + task.status + '] ' + task.title +
        (task.deps && task.deps.length ? ' (deps: ' + task.deps.join(', ') + ')' : ''))
    }
    lines.push('')
  }
  if (result.audit) {
    lines.push('Audit')
    lines.push(result.audit)
  }
  return lines.join('\n').trim()
}

export function modeLabel(mode) {
  return String(mode || 'auto').replace(/^./, c => c.toUpperCase())
}

let store = defaultAgentStore()
let hooks = { getState: () => '{}', applyState: async () => {}, openPanel: () => {} }
let busy = false

function renderTranscript(node, text) {
  node.replaceChildren()
  const parts = String(text).split(/(\*\*[^*]+\*\*)/g)
  const roles = new Set(['You', 'Cards agent', 'Tool', 'System'])
  for (const part of parts) {
    if (!part) continue
    const bold = part.match(/^\*\*(.+)\*\*$/)
    if (bold) {
      const label = bold[1]
      if (roles.has(label)) {
        const chip = document.createElement('span')
        chip.className = 'agentLabel ' + label.toLowerCase().replace(/[^a-z]+/g, '-')
        chip.textContent = label
        node.append(chip)
      } else {
        const strong = document.createElement('strong')
        strong.textContent = label
        node.append(strong)
      }
    } else node.append(document.createTextNode(part))
  }
}

function render() {
  const transcript = $('agentTranscript')
  if (transcript) {
    renderTranscript(transcript, store.transcript || 'Plan, chat or ask Cards. Try: plan a short essay · how do I write a haiku? · new card Field Notes · mode verse · theme dark')
  }
  const pendingSection = $('agentPending')
  if (pendingSection) {
    const pending = store.pending
    pendingSection.hidden = !pending
    if (pending) {
      const summary = pendingSummary(store)
      if ($('agentPendingAction')) $('agentPendingAction').textContent = summary.action
      if ($('agentPreview')) {
        $('agentPreview').hidden = !summary.preview
        $('agentPreview').textContent = summary.preview
      }
      if ($('agentApprove')) $('agentApprove').disabled = busy
      if ($('agentDeny')) $('agentDeny').disabled = busy
    }
  }
  if ($('agentStatus')) {
    const node = $('agentStatus')
    node.textContent = busy ? 'Model thinking…' : (store.status || 'Memory keeps the last 12 messages · audited tools · confirmations required for edits and deletes')
    node.dataset.busy = String(busy)
    node.setAttribute('aria-busy', String(busy))
  }
  if ($('agentSend')) $('agentSend').textContent = busy ? 'Thinking…' : 'Send'
  if ($('agentAudit')) $('agentAudit').textContent = planAuditText(store) || 'No plan or audited actions yet.'
  if ($('agentInput')) $('agentInput').disabled = busy
  if ($('agentSend')) $('agentSend').disabled = busy
}

async function act(action, message = '') {
  if (busy) return
  busy = true
  render()
  try {
    const appState = hooks.getState()
    const payload = buildAgentPayload({
      action, message, session: store.session, workspace: store.workspace, appState
    })
    const result = await callEngine('agent', JSON.stringify(payload))
    if (!result) throw Error('Empty agent response')
    store.session = result.session || store.session
    store.workspace = result.workspace || store.workspace
    store.transcript = result.transcript || store.transcript
    store.pending = result.pending || null
    store.preview = result.preview || null
    store.planTasks = result['plan-tasks'] || result.planTasks || []
    store.audit = result.audit || ''
    store.summary = result.summary || ''
    store.status = result.status === 'confirm' ? 'Confirmation required · approve or deny before the change runs'
      : result.status === 'error' ? ('Agent error: ' + (result.error || result.code || 'unavailable'))
      : result.status === 'limit' ? 'Agent limit reached'
      : result.status === 'cancelled' ? 'Cancelled'
      : (result.status === 'ask' ? 'Agent is waiting for your answer' : 'Ready')
    const appStateText = result.appState || result['app-state']
    if (appStateText) {
      let state
      try { state = JSON.parse(appStateText) } catch { state = null }
      if (state) await hooks.applyState(state)
    }
    writeAgentStore(store)
  } catch (error) {
    store.status = 'Agent unavailable · ' + (error.message || 'try again')
  } finally {
    busy = false
    render()
  }
}

function initAgentChat(options = {}) {
  if (typeof document === 'undefined') return
  if (options && typeof options === 'object') hooks = { ...hooks, ...options }
  store = readAgentStore()
  const chat = $('agentChat')
  const openChat = () => {
    render()
    if (!chat) return
    if (chat.tagName === 'DIALOG') {
      if (!chat.open) chat.showModal()
    } else {
      chat.open = true
      chat.scrollIntoView?.({ block: 'nearest' })
    }
    $('agentInput')?.focus()
  }
  const closeChat = event => {
    if (event) { event.preventDefault(); event.stopPropagation() }
    if (!chat) return
    if (chat.tagName === 'DIALOG') chat.close()
    else chat.open = false
  }
  for (const trigger of document.querySelectorAll('[data-agent-open],#agentOpen')) trigger.addEventListener('click', openChat)
  $('agentClose')?.addEventListener('click', closeChat)
  const send = () => {
    const input = $('agentInput')
    const message = input ? input.value.trim() : ''
    if (!message) return
    input.value = ''
    act('send', message)
  }
  $('agentForm')?.addEventListener('submit', event => { event.preventDefault(); send() })
  $('agentApprove')?.addEventListener('click', () => act('approve'))
  $('agentDeny')?.addEventListener('click', () => act('deny'))
  $('agentSummarize')?.addEventListener('click', () => act('summarize'))
  $('agentNew')?.addEventListener('click', () => act('new'))
  $('agentCancel')?.addEventListener('click', () => act('cancel'))
  render()
}

export { initAgentChat, act as runAgentAction, showAgentProposal }
