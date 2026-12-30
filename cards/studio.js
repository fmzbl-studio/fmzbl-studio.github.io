import { callEngine } from './engine.js'

const $ = id => typeof document === 'undefined' ? null : document.getElementById(id)

export function scoreLine(result) {
  const s = result?.scores || {}
  return ['overall', 'grammar', 'style', 'readability', 'structure', 'clarity']
    .map(key => key[0].toUpperCase() + key.slice(1) + ' ' + (s[key] ?? 0)).join(' · ')
}

export function analysisNotes(result) {
  const notes = []
  if (!result) return notes
  const issues = result.grammar?.issues || []
  for (const issue of issues.slice(0, 8)) {
    notes.push({ kind: issue.severity || 'info', rule: issue.rule || 'note',
      text: issue.message + (issue.suggestion ? ' → ' + issue.suggestion : '') })
  }
  for (const line of (result.highlights || []).slice(0, 4)) notes.push({ kind: 'highlight', rule: 'highlight', text: line })
  return notes
}

export function joinProposal(value, at, proposal, mode = 'paragraph') {
  const clean = String(proposal || '').trim()
  if (!clean) return value
  const start = Math.max(0, Math.min(at, value.length))
  const before = value.slice(0, start)
  const after = value.slice(start)
  let prefix = ''
  if (before.length) {
    if (mode === 'verse') prefix = before.endsWith('\n') ? '' : '\n'
    else if (before.endsWith('\n\n')) prefix = ''
    else if (before.endsWith('\n')) prefix = '\n'
    else prefix = '\n\n'
  }
  let suffix = ''
  if (after.length && !after.startsWith('\n')) suffix = mode === 'verse' ? '\n' : '\n\n'
  return before.replace(/[ \t]+$/, '') + prefix + clean + suffix + after
}

export function previewLines(text, limit = 5000) {
  const clean = String(text || '')
  return clean.length > limit ? clean.slice(0, limit) + '\n…' : clean
}

let prediction = null
let busy = false
let predictionSerial = 0

function setStudioStatus(text) {
  const node = $('studioStatus')
  if (!node) return
  node.textContent = text
  const busy = /^(Finding|Analyzing|Thinking)/.test(text)
  node.dataset.busy = String(busy)
  node.setAttribute('aria-busy', String(busy))
}

function tagNodes(container, tags) {
  if (!container) return
  container.replaceChildren(...(tags || []).map(tag => {
    const span = document.createElement('span')
    span.className = 'studioTag'
    span.textContent = tag
    return span
  }))
}

function showPrediction(result, at) {
  const section = $('studio')
  if (!section) return
  prediction = { result, at, index: 0 }
  renderPrediction()
  section.hidden = false
  $('studioAccept')?.focus()
}

function renderPrediction() {
  if (!prediction) return
  const { result, index } = prediction
  const alternatives = result.alternatives || []
  const row = index === 0 ? result : (alternatives[index - 1] || result)
  const mode = result.mode || 'auto'
  const title = index === 0 ? 'Suggested next section' : 'Another suggestion'
  const modeNames = {paragraph:'Paragraph', narrative:'Story', essay:'Essay', persuasive:'Persuasive', descriptive:'Description', verse:'Verse', outline:'Outline', auto:'Auto'}
  const words = String(row.proposal || result.proposal || '').trim().split(/\s+/).filter(Boolean).length
  if ($('studioTitle')) $('studioTitle').textContent = title
  if ($('studioMeta')) $('studioMeta').textContent = (modeNames[mode] || mode) + ' · ' + words + ' words'
  if ($('studioProposal')) $('studioProposal').textContent = row.proposal || result.proposal || ''
  tagNodes($('studioTags'), [])
  const rationaleList = $('studioRationale')
  if (rationaleList) {
    rationaleList.replaceChildren(...(row.rationale || result.rationale || []).map(line => {
      const li = document.createElement('li')
      li.textContent = line
      return li
    }))
  }
  const altButton = $('studioAlt')
  if (altButton) {
    altButton.hidden = alternatives.length === 0
    altButton.textContent = 'Alternative ' + (((index) % (alternatives.length + 1)) + 1) + ' of ' + (alternatives.length + 1)
  }
}

function hidePrediction() {
  prediction = null
  const section = $('studio')
  if (section) section.hidden = true
}

export async function requestPrediction({ text, mode, context, length }) {
  return callEngine('predict', text, mode || 'auto', context || '', length || 'auto')
}

async function doPredict() {
  if (busy) return
  const draft = $('draft')
  if (!draft) return
  if (draft.readOnly) return setStudioStatus('Restore this card to edit')
  const value = draft.value
  if (!value.trim()) setStudioStatus('Write a few words first, then predict the next section.')
  const at = draft.selectionEnd >= 0 ? Math.min(draft.selectionEnd, value.length) : value.length
  const before = value.slice(0, at)
  const selected = draft.selectionStart !== draft.selectionEnd ? value.slice(draft.selectionStart, draft.selectionEnd) : ''
  const text = before.length > 5000 ? before.slice(-5000) : before
  const context = [$('title')?.value || '', $('tags')?.value || '', selected].filter(Boolean).join(' ').slice(0, 500)
  const mode = $('predictMode')?.value || 'auto'
  const length = $('predictLength')?.value || 'auto'
  const serial = ++predictionSerial
  busy = true
  const button = $('predict')
  if (button) button.disabled = true
  setStudioStatus('Thinking about the next step…')
  try {
    const result = await requestPrediction({ text, mode, context, length })
    if (serial !== predictionSerial) return
    if (!result || !String(result.proposal || '').trim()) {
      setStudioStatus('No suggestion yet — add a little more context.')
      return
    }
    showPrediction(result, at)
    setStudioStatus('Suggestion ready · review before inserting')
  } catch {
    setStudioStatus('Writing engine unavailable')
  } finally {
    busy = false
    if (button) button.disabled = false
  }
}

function insertProposal() {
  if (!prediction) return
  const draft = $('draft')
  if (!draft || draft.readOnly) return
  const { result, at, index } = prediction
  const alternatives = result.alternatives || []
  const row = index === 0 ? result : (alternatives[index - 1] || result)
  const next = joinProposal(draft.value, at, row.proposal || result.proposal || '', result.mode || 'paragraph')
  const inserted = String(row.proposal || result.proposal || '').trim()
  const before = draft.value.slice(0, at)
  const prefixLen = next.indexOf(inserted, Math.max(0, at - 2))
  draft.value = next
  const caret = prefixLen >= 0 ? prefixLen + inserted.length : at + inserted.length
  draft.setSelectionRange(caret, caret)
  draft.dispatchEvent(new Event('input', { bubbles: true }))
  hidePrediction()
  setStudioStatus('Proposal inserted')
  draft.focus()
}

export function renderAnalysis(result, label = 'Writing analysis') {
  const panel = $('analysis')
  if (!panel) return
  panel.hidden = false
  if ($('analysisLabel')) $('analysisLabel').textContent = label
  if ($('analysisSummary')) $('analysisSummary').textContent = result.summary || 'No text to analyze.'
  if ($('analysisScores')) $('analysisScores').textContent = scoreLine(result)
  const notes = $('analysisNotes')
  if (notes) {
    notes.replaceChildren(...analysisNotes(result).map(note => {
      const li = document.createElement('li')
      li.className = 'analysisNote ' + (note.kind || 'info')
      li.textContent = note.text
      return li
    }))
  }
  if (label === 'Writing analysis') panel.scrollIntoView?.({ block: 'nearest' })
}

export function clearAnalysis() {
  const panel = $('analysis')
  if (panel) panel.hidden = true
}

export async function requestAnalysis(text) {
  const clean = String(text || '').trim()
  if (!clean) return null
  return callEngine('analyze', clean.slice(0, 6000), 'auto')
}

export function showAgentProposal({ proposal, meta = '', alt = '', mode = 'auto' }) {
  if (!String(proposal || '').trim()) return false
  const alternatives = alt ? [{ proposal: alt, tags: [], rationale: meta ? [meta] : ['Alternative proposal from the Cards agent.'] }] : []
  const result = {
    mode, proposal, strategy: 'agent', verified: false,
    tags: ['agent', 'mode:' + mode],
    rationale: meta ? String(meta).split('\n').filter(Boolean) : ['Proposed by the Cards writing agent.'],
    alternatives
  }
  const draft = $('draft')
  const at = draft ? (document.activeElement === draft ? draft.selectionEnd : draft.value.length) : 0
  showPrediction(result, at)
  return true
}

async function doAnalyze() {
  const draft = $('draft')
  if (!draft) return
  const value = draft.value
  if (!value.trim()) return setStudioStatus('Write something to analyze.')
  const selected = draft.selectionStart !== draft.selectionEnd ? value.slice(draft.selectionStart, draft.selectionEnd).trim() : ''
  const text = selected || (value.length > 1500 ? value.slice(-1500) : value)
  const button = $('analyze')
  if (button) button.disabled = true
  setStudioStatus('Analyzing with the Cedron writing engine…')
  try {
    const result = await requestAnalysis(text)
    if (!result) return setStudioStatus('No text to analyze.')
    renderAnalysis(result, selected ? 'Selection analysis' : 'Writing analysis')
    setStudioStatus('Analysis ready')
  } catch {
    setStudioStatus('Writing engine unavailable')
  } finally {
    if (button) button.disabled = false
  }
}

function setup() {
  if (typeof document === 'undefined') return
  $('predict')?.addEventListener('click', doPredict)
  $('analyze')?.addEventListener('click', doAnalyze)
  $('studioAccept')?.addEventListener('click', insertProposal)
  $('studioDismiss')?.addEventListener('click', () => { predictionSerial++; hidePrediction(); setStudioStatus('') })
  $('studioAlt')?.addEventListener('click', () => {
    if (!prediction) return
    const count = 1 + (prediction.result.alternatives || []).length
    prediction.index = (prediction.index + 1) % count
    renderPrediction()
  })
  $('analysisClose')?.addEventListener('click', clearAnalysis)
  $('draft')?.addEventListener('input', () => {
    hidePrediction()
    clearAnalysis()
  })
  document.addEventListener('cards:open', () => {
    predictionSerial++
    hidePrediction()
    clearAnalysis()
    setStudioStatus('')
  })
}

setup()
