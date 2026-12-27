import {
  createWorkspace,
  createAgentSession,
  createBrowserRuntime,
  createWllamaModel,
  visualDocToFrescoScript
} from './assets/play/fresco-lite.js'
import { renderVisual } from './assets/play/visual-preview.js'

const STORAGE_KEY = 'fmzbl.fresco-lite.v1'
const BASE = document.baseURI

const starterDoc = {
  title: 'Release readiness',
  subtitle: 'payments-api 2.8.0 · candidate build 148',
  badge: { text: 'Ready with one warning', tone: 'warn' },
  metrics: [
    { label: 'Checks passed', value: '14 / 15', delta: '2 more than build 147', tone: 'ok' },
    { label: 'Open risks', value: '1', delta: 'Release notes unsigned', tone: 'warn' },
    { label: 'Release notes', value: 'Draft', delta: '4 changes listed', tone: 'neutral' }
  ],
  panels: [
    {
      type: 'checklist', title: 'Release gates',
      items: [
        { label: 'Unit tests', detail: '412 passed, 0 failed in 42 s', status: 'ok' },
        { label: 'Integration tests', detail: '38 passed against staging', status: 'ok' },
        { label: 'Migration dry run', detail: 'Schema 14 to 15 applied cleanly on a copy', status: 'ok' },
        { label: 'Release notes', detail: 'Draft lists 4 changes; awaiting sign-off', status: 'warn' }
      ]
    },
    {
      type: 'bars', title: 'Test duration by suite', unit: 's',
      labels: ['Unit', 'Integration', 'Contract', 'Smoke', 'Load'],
      values: [42, 96, 18, 24, 130]
    },
    {
      type: 'timeline', title: 'Release timeline',
      items: [
        { time: '09:10', title: 'Build 148 cut', detail: 'payments-api 2.8.0 from main@c41f9a2', tone: 'neutral' },
        { time: '09:12', title: 'Test suites passed', detail: '450 unit and integration tests green', tone: 'ok' },
        { time: '09:40', title: 'Release notes drafted', detail: '4 changes listed; sign-off pending', tone: 'warn' }
      ]
    }
  ],
  actions: [
    { id: 'rerun', label: 'Run checks' },
    { id: 'approve', label: 'Approve release', primary: true }
  ]
}

const starterWorkflow = `; Typed AI review workflow with a deterministic local gate.
(import (std ai))

(define review
  '([p"Summarize the change for a release note."]
    (-> p"Check the change for missing tests."
        p"Propose one regression test.")
    (-> p"Check the change for compatibility risk."
        p"Name the affected caller.")))

(define score "(= x (&) |(+ x 2)|)")
(define input (if (null? args) "40" (car args)))

(if (ai-typecheck-ok? review)
    (string-append "workflow=valid score=" (ai-run score input))
    "workflow=invalid")
`

const starterReadme = `# FMZBL Lab project

FMZBL Lab is a software studio in Montevideo. We build our own stack:
programming languages, agent runtimes and the tools that carry software from
first commit to release.

## Fresco

Fresco is a desktop and terminal workspace for coding agents. Projects hold
agent runs, Scheduler, a task board, time ledger, handoff and a release desk.
Plugins add capabilities, settings, persistent state, hooks and native UI
panels. Public plugin examples include commit-check, release-desk,
change-impact, test-shards, incident-desk and invoice-review.

## Fresco Script

Fresco Script is a standalone language and runtime (fres --safe FILE...). It
has pure modules for lists, strings, JSON, CSV, statistics, CLI tools, tests,
formatting, HTTP and typed AI workflows. Typed workflows use p"..." prompts,
-> branches, ai-typecheck-ok? and ai-run. The std/ui library builds native UI
trees and charts. The same runtime runs in WebAssembly in this browser.

## Fresco Lite

Fresco Lite connects a local browser model to this workspace: it writes files,
runs them in WebAssembly, inspects workflows, renders visual apps, repairs
errors and reviews the project.
`

const DEFAULT_FILES = {
  'app.fres': visualDocToFrescoScript(starterDoc),
  'workflow.fres': starterWorkflow,
  'README.md': starterReadme
}

const $ = id => document.getElementById(id)
const TEXT_EXT = /\.(fres|md|markdown|txt|json|jsonl|toml|ya?ml|sh|css|js|html?)$/i

const projectNameEl = $('project-name'), projectMeta = $('project-meta')
const openFolderBtn = $('open-folder'), saveBtn = $('save-file'), downloadBtn = $('download-file'), resetBtn = $('reset-project')
const fileList = $('file-list'), fileCount = $('file-count'), newFileForm = $('new-file-form'), newFileName = $('new-file-name'), folderNote = $('folder-note')
const activeFileEl = $('active-file'), editor = $('editor'), runBtn = $('run-file'), inspectBtn = $('inspect-file'), runStatus = $('run-status'), runOutput = $('run-output')
const preview = $('preview'), previewName = $('preview-name')
const pill = $('agent-pill'), consent = $('agent-consent'), chat = $('agent-chat')
const agentActions = $('agent-actions'), setupBtn = $('agent-setup'), skipBtn = $('agent-skip'), reopenBtn = $('agent-reopen'), declined = $('agent-declined')
const note = $('agent-note'), progress = $('agent-progress'), progressBar = $('agent-progress-bar'), progressValue = $('agent-progress-value'), progressLabel = $('agent-progress-label'), progressDetail = $('agent-progress-detail'), cancelBtn = $('agent-cancel')
const errorBox = $('agent-error'), unloadBtn = $('agent-unload')
const modeButtons = [...document.querySelectorAll('.fl-mode')], chipButtons = [...document.querySelectorAll('.fl-chip')]
const activityList = $('agent-activity'), activityCount = $('activity-count'), messages = $('agent-messages')
const agentForm = $('agent-form'), agentRequest = $('agent-request'), agentHint = $('agent-hint'), agentSend = $('agent-send'), agentStop = $('agent-stop'), agentStatus = $('agent-status')

let activePath = 'app.fres'
let taskMode = 'explore'
let model = null
let setupController = null
let taskController = null
let running = false
let folderHandle = null
let folderHandles = new Map()
let dirtyPaths = new Set()
let session = null
let runtimeBusy = false

function decodeResult(value) {
  let out = String(value ?? '')
  if (out.startsWith('"') && out.endsWith('"')) {
    try { out = JSON.parse(out) } catch { /* keep raw */ }
  }
  return out
}

function loadStoredWorkspace() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (saved && saved.files && typeof saved.files === 'object' && Object.keys(saved.files).length) {
      return { files: saved.files, activePath: typeof saved.activePath === 'string' && saved.files[saved.activePath] ? saved.activePath : Object.keys(saved.files)[0] }
    }
  } catch { /* storage optional */ }
  return null
}

const restored = loadStoredWorkspace()
const workspace = createWorkspace(restored ? restored.files : DEFAULT_FILES, {
  onChange(event) {
    persist()
    if (event.type === 'write' || event.type === 'rename') dirtyPaths.add(event.path)
    renderFileList()
  }
})
if (restored && restored.activePath) activePath = restored.activePath
else if (!workspace.has(activePath)) activePath = workspace.list()[0] || 'app.fres'
if (!workspace.list().length) workspace.replace(DEFAULT_FILES)

function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ files: workspace.snapshot(), activePath })) } catch { /* storage optional */ }
}

const runtime = createBrowserRuntime({ workerUrl: new URL('assets/play/worker.js', BASE).href })

function renderFileList() {
  const files = workspace.list()
  fileList.replaceChildren()
  fileCount.textContent = String(files.length)
  for (const path of files) {
    const li = document.createElement('li')
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = path
    button.title = path
    button.classList.toggle('is-active', path === activePath)
    button.setAttribute('aria-current', path === activePath ? 'true' : 'false')
    button.addEventListener('click', () => selectFile(path))
    li.append(button)
    fileList.append(li)
  }
}

async function selectFile(path, { run = true } = {}) {
  if (!workspace.has(path)) return
  activePath = path
  editor.value = workspace.read(path)
  activeFileEl.textContent = path
  previewName.textContent = path
  renderFileList()
  persist()
  runStatus.textContent = 'Ready'
  runOutput.textContent = 'Run the file to see its result.'
  if (run) await runActiveFile()
  else if (!/\.fres$/i.test(path)) showPreviewMessage('Switch to a Fresco Script app file or ask Fresco Lite to build one.')
}

function showPreviewMessage(text) {
  const box = document.createElement('div')
  box.className = 'fl-preview-empty'
  box.textContent = text
  preview.replaceChildren(box)
}

async function runActiveFile(args = [], { quiet = false, logAction = '' } = {}) {
  if (runtimeBusy) return
  const source = workspace.read(activePath)
  runtimeBusy = true
  if (!quiet) { runStatus.textContent = 'Running…'; runOutput.textContent = '' }
  try {
    const result = await runtime.run(source, args)
    const decoded = decodeResult(result.value)
    runStatus.textContent = `Complete · ${result.ms} ms`
    runOutput.textContent = decoded || '(no output)'
    if (logAction) addActivity('computer.preview_action', 'ok', logAction)
    let doc = null
    try {
      const parsed = JSON.parse(decoded)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.title && (Array.isArray(parsed.panels) || Array.isArray(parsed.metrics))) doc = parsed
    } catch { /* not a visual document */ }
    if (doc) {
      renderVisual(preview, doc, {
        onAction: async (actionId, fields) => {
          await runActiveFile([JSON.stringify({ action: actionId, fields: fields || {} }), ], { logAction: `${actionId} in ${activePath}` })
        }
      })
    } else {
      showPreviewMessage(/\.fres$/i.test(activePath) ? 'This file does not return a visual document. Ask Fresco Lite to build a visual app from it.' : 'Visual preview is available for Fresco Script apps that return JSON.')
    }
  } catch (error) {
    runStatus.textContent = 'Error'
    runOutput.textContent = error.message || String(error)
    if (!quiet) showPreviewMessage('Fix the runtime error, then run again.')
  } finally {
    runtimeBusy = false
  }
}

async function runWorkflowInspect(source) {
  if (runtimeBusy) return
  runtimeBusy = true
  runStatus.textContent = 'Inspecting workflow…'
  try {
    const inspected = await runtime.inspect(source)
    runStatus.textContent = 'Workflow inspected'
    runOutput.textContent = String(inspected.value)
    showPreviewMessage('Typed AI workflows run through the Inspect and Run controls or through the agent.')
  } catch (error) {
    runStatus.textContent = 'Inspect error'
    runOutput.textContent = error.message || String(error)
  } finally {
    runtimeBusy = false
  }
}

function workspaceKind() {
  return /\.md$/i.test(activePath) ? 'notes' : /workflow/i.test(activePath) ? 'workflow' : 'fresco'
}

// ---------------------------------------------------------------- local folder

async function readFolderTree(dirHandle, prefix, files, depth = 0) {
  if (depth > 3 || files.size >= 80) return
  for await (const [name, handle] of dirHandle.entries()) {
    if (['.git', 'node_modules', 'target', 'dist', 'build'].includes(name)) continue
    const path = prefix ? `${prefix}/${name}` : name
    if (handle.kind === 'directory') await readFolderTree(handle, path, files, depth + 1)
    else if (TEXT_EXT.test(name) && files.size < 80) {
      const file = await handle.getFile()
      if (file.size > 262144) continue
      files.set(path, { handle, text: await file.text() })
    }
  }
}

async function openLocalFolder() {
  try {
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' })
    const found = new Map()
    await readFolderTree(handle, '', found)
    folderHandle = handle
    folderHandles = new Map([...found.entries()].map(([path, item]) => [path, item.handle]))
    const files = Object.fromEntries([...found.entries()].map(([path, item]) => [path, item.text]))
    dirtyPaths.clear()
    if (Object.keys(files).length) workspace.replace(files)
    projectNameEl.textContent = handle.name
    const nextPath = files['app.fres'] ? 'app.fres' : Object.keys(files)[0] || activePath
    if (!Object.keys(files).length) {
      folderNote.textContent = `Connected to ${handle.name}. New files are written to this folder on save or after an agent task.`
      showPreviewMessage('This folder has no supported text files yet. Create a file or ask Fresco Lite to build one.')
    } else {
      await selectFile(nextPath)
      folderNote.textContent = `Connected to ${handle.name}. Agent edits save to disk after each task.`
    }
    projectMeta.textContent = `Folder · ${workspace.list().length} files`
  } catch (error) {
    if (error && error.name === 'AbortError') return
    folderNote.textContent = 'Could not open the folder: ' + (error.message || String(error))
  }
}

async function writeLocalFile(path, content) {
  if (!folderHandle) return
  const parts = path.split('/')
  let dir = folderHandle
  for (let i = 0; i < parts.length - 1; i += 1) dir = await dir.getDirectoryHandle(parts[i], { create: true })
  const handle = await dir.getFileHandle(parts[parts.length - 1], { create: true })
  const writable = await handle.createWritable()
  await writable.write(content)
  await writable.close()
  folderHandles.set(path, handle)
}

async function flushAgentWrites() {
  if (!folderHandle || !dirtyPaths.size) { dirtyPaths.clear(); return }
  const paths = [...dirtyPaths]
  try {
    for (const path of paths) if (workspace.has(path)) await writeLocalFile(path, workspace.read(path))
    dirtyPaths.clear()
    addActivity('computer.write_folder', 'ok', `Saved ${paths.join(', ')} to ${folderHandle.name}`)
    folderNote.textContent = `Connected to ${folderHandle.name}. Last write: ${paths.join(', ')}.`
  } catch (error) {
    addActivity('computer.write_folder', 'error', error.message || String(error))
    folderNote.textContent = 'Folder write failed: ' + (error.message || String(error))
  }
}

// ---------------------------------------------------------------- editor controls

editor.addEventListener('input', () => {
  workspace.write(activePath, editor.value)
})
newFileForm.addEventListener('submit', event => {
  event.preventDefault()
  let name = newFileName.value.trim()
  if (!name) return
  if (!/^[a-z0-9._/-]+$/i.test(name) || name.includes('..')) { projectMeta.textContent = 'Use letters, numbers, dots, dashes or slashes.'; return }
  if (workspace.has(name)) { newFileName.value = ''; selectFile(name); return }
  const isCode = /\.fres$/i.test(name)
  const content = isCode ? '; New Fresco Script file\n\n' : name.endsWith('.md') ? `# ${name.replace(/\.md$/i, '')}\n\n` : ''
  workspace.write(name, content)
  newFileName.value = ''
  selectFile(name, { run: false })
  projectMeta.textContent = `Added ${name}`
})
runBtn.addEventListener('click', () => runActiveFile())
inspectBtn.addEventListener('click', () => runWorkflowInspect(workspace.read(activePath)))
resetBtn.addEventListener('click', async () => {
  folderHandle = null
  folderHandles.clear()
  dirtyPaths.clear()
  projectNameEl.textContent = 'Browser project'
  folderNote.textContent = 'Files are stored in this browser. Open a local folder to work on disk.'
  workspace.replace(DEFAULT_FILES)
  await selectFile('app.fres')
  projectMeta.textContent = 'Browser workspace · restored defaults'
})
saveBtn.addEventListener('click', async () => {
  if (folderHandle) {
    try {
      await writeLocalFile(activePath, workspace.read(activePath))
      projectMeta.textContent = `Saved ${activePath} to ${folderHandle.name}`
    } catch (error) { projectMeta.textContent = 'Save failed: ' + (error.message || String(error)) }
  } else {
    persist()
    projectMeta.textContent = `Saved ${activePath} in this browser`
  }
})
downloadBtn.addEventListener('click', () => {
  const blob = new Blob([workspace.read(activePath)], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = activePath.split('/').pop()
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
})

// ---------------------------------------------------------------- agent UI

function setPill(text) { pill.textContent = text }

function addActivity(tool, status, detail) {
  const li = document.createElement('li')
  li.dataset.status = status || 'ok'
  const name = document.createElement('span'); name.className = 'tool'; name.textContent = tool
  const text = document.createElement('span'); text.textContent = detail || ''
  li.append(name, text)
  activityList.append(li)
  while (activityList.children.length > 40) activityList.firstElementChild.remove()
  activityList.scrollTop = activityList.scrollHeight
  activityCount.textContent = `${activityList.children.length} ${activityList.children.length === 1 ? 'tool' : 'tools'}`
}

function clearActivity() {
  activityList.replaceChildren()
  activityCount.textContent = '0 tools'
}

function appendMessage(role, content) {
  const box = document.createElement('div')
  box.className = `fl-msg ${role}`
  if (content instanceof Node) box.append(content)
  else box.textContent = String(content)
  messages.append(box)
  messages.scrollTop = messages.scrollHeight
  return box
}

function reportNode(report) {
  const wrap = document.createElement('div')
  wrap.className = 'fl-report'
  const section = (title, items, render) => {
    if (!items || !items.length) return
    const h = document.createElement('h4'); h.textContent = title; wrap.append(h)
    const ul = document.createElement('ul')
    for (const item of items) {
      const li = document.createElement('li')
      render(li, item)
      ul.append(li)
    }
    wrap.append(ul)
  }
  section('Strengths', report.strengths, (li, item) => { li.textContent = item })
  section('Creative uses', report.creativeUses, (li, item) => {
    const b = document.createElement('b'); b.textContent = (item.title || 'Use case') + (item.audience ? ` · ${item.audience}` : '')
    li.append(b, item.idea ? ' — ' + item.idea : '')
  })
  section('Product ideas', report.productIdeas, (li, item) => {
    const b = document.createElement('b'); b.textContent = item.title || 'Idea'
    li.append(b, item.idea ? ' — ' + item.idea : '')
  })
  section('Next builds', report.nextBuilds, (li, item) => {
    const b = document.createElement('b'); b.textContent = item.title || 'Build'
    li.append(b, item.why ? ' — ' + item.why : '')
  })
  return wrap
}

function handleEvent(event) {
  if (event.kind === 'plan') { addActivity('agent.plan', 'ok', event.detail); return }
  if (event.kind === 'tool') { addActivity(event.tool, event.status, event.detail); if (event.status === 'running') agentStatus.textContent = event.detail; return }
  if (event.kind === 'repair') { addActivity('repair', event.status, event.detail); return }
  if (event.kind === 'final') { addActivity('final', event.status, event.detail); return }
}

const modelProxy = { chat: (messagesList, options) => { if (!model) throw new Error('Local model is not loaded.'); return model.chat(messagesList, options) } }
session = createAgentSession({
  workspace, runtime, model: modelProxy,
  preview: { render: async doc => { /* rendered by the page after task completion or run */ } },
  onEvent: handleEvent
})

function resetHint() { agentHint.textContent = `${agentRequest.value.length} / 700 · Ctrl or ⌘ + Enter sends` }

function setTaskMode(mode) {
  taskMode = mode
  for (const button of modeButtons) {
    const active = button.dataset.mode === mode
    button.classList.toggle('is-active', active)
    button.setAttribute('aria-pressed', String(active))
  }
}

for (const button of modeButtons) button.addEventListener('click', () => setTaskMode(button.dataset.mode))
for (const chip of chipButtons) {
  chip.addEventListener('click', () => {
    if (chip.dataset.mode) setTaskMode(chip.dataset.mode)
    agentRequest.value = chip.dataset.prompt || chip.textContent || ''
    resetHint()
    agentRequest.focus()
  })
}
agentRequest.addEventListener('input', resetHint)
agentRequest.addEventListener('keydown', event => {
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); agentForm.requestSubmit() }
})

function showConsent() {
  consent.hidden = false
  chat.hidden = true
}
function showChat() {
  consent.hidden = true
  chat.hidden = false
  resetHint()
  agentRequest.focus({ preventScroll: true })
}

async function setupModel() {
  if (model || setupController) return
  setupController = new AbortController()
  const controller = setupController
  agentActions.hidden = true
  note.hidden = true
  declined.hidden = true
  errorBox.hidden = true
  progress.hidden = false
  progressBar.value = 0
  progressValue.textContent = '0%'
  progressLabel.textContent = 'Loading runtime…'
  progressDetail.textContent = 'Fetching wllama 4.1.0 from jsDelivr…'
  setupBtn.disabled = true
  skipBtn.disabled = true
  setPill('Preparing model')
  try {
    const loaded = await createWllamaModel({
      signal: controller.signal,
      onProgress: p => {
        if (controller.signal.aborted || !p || !p.total) return
        const pct = Math.min(100, Math.round((p.loaded / p.total) * 100))
        progressBar.value = pct
        progressValue.textContent = pct + '%'
        if (p.loaded >= p.total) {
          progressLabel.textContent = 'Loading model into memory…'
          progressDetail.textContent = 'Download complete. Loading the model into memory…'
        } else {
          progressLabel.textContent = 'Downloading model…'
          progressDetail.textContent = `${Math.round(p.loaded / 1e6)} MB of ${Math.round(p.total / 1e6)} MB · cached for next time`
        }
      }
    })
    if (controller.signal.aborted) { try { await loaded.unload() } catch { /* ignore */ } return }
    model = loaded
    setupController = null
    progress.hidden = true
    setPill('Model loaded')
    showChat()
    agentSend.disabled = false
    agentStatus.textContent = 'Ready.'
  } catch (error) {
    const aborted = controller.signal.aborted || (error && (error.name === 'AbortError' || /abort/i.test(String(error))))
    if (setupController === controller) setupController = null
    progress.hidden = true
    agentActions.hidden = false
    note.hidden = false
    setupBtn.disabled = false
    skipBtn.disabled = false
    setPill('Model off')
    if (aborted) {
      note.textContent = 'Setup cancelled.'
    } else {
      errorBox.hidden = false
      errorBox.textContent = 'Setup failed: ' + (error.message || String(error)).slice(0, 240)
      note.textContent = 'Model not loaded.'
    }
  }
}

function cancelSetup() {
  if (!setupController) return
  const controller = setupController
  setupController = null
  controller.abort()
  progress.hidden = true
  agentActions.hidden = false
  note.hidden = false
  setupBtn.disabled = false
  skipBtn.disabled = false
  setPill('Model off')
  note.textContent = 'Setup cancelled.'
}

setupBtn.addEventListener('click', setupModel)
cancelBtn.addEventListener('click', cancelSetup)
skipBtn.addEventListener('click', () => {
  setPill('Model off')
  agentActions.hidden = true
  note.hidden = true
  declined.hidden = false
})
reopenBtn.addEventListener('click', () => {
  setPill('Model off')
  declined.hidden = true
  agentActions.hidden = false
  note.hidden = false
  note.textContent = 'Model not loaded.'
})
unloadBtn.addEventListener('click', async () => {
  if (taskController) taskController.abort()
  const current = model
  model = null
  if (current) { try { await current.unload() } catch { /* ignore */ } }
  agentSend.disabled = true
  setPill('Model off')
  showConsent()
  agentActions.hidden = false
  note.hidden = false
  note.textContent = 'Model unloaded. The cached file remains in this browser.'
})

function setRunning(value) {
  running = value
  agentSend.disabled = value || !model
  agentRequest.disabled = value
  agentStop.hidden = !value
  for (const button of modeButtons) button.disabled = value
  for (const chip of chipButtons) chip.disabled = value
}

async function runAgentTask() {
  const request = agentRequest.value.trim()
  if (!request || running) return
  if (!model) { agentStatus.textContent = 'Set up the local model first.'; return }
  setRunning(true)
  clearActivity()
  appendMessage('user', request)
  agentRequest.value = ''
  resetHint()
  agentStatus.textContent = 'Planning task…'
  taskController = new AbortController()
  const started = performance.now()
  try {
    const activeContent = workspace.has(activePath) ? workspace.read(activePath) : ''
    const result = await session.runTask(request, {
      mode: taskMode,
      activePath,
      activeContent,
      signal: taskController.signal
    })
    const elapsed = ((performance.now() - started) / 1000).toFixed(1)
    if (result.kind === 'app') {
      await selectFile(result.path, { run: false })
      renderVisual(preview, result.doc, {
        onAction: async (actionId, fields) => {
          await runActiveFile([JSON.stringify({ action: actionId, fields: fields || {} })], { logAction: `${actionId} in ${result.path}` })
        }
      })
      runStatus.textContent = 'Rendered'
      runOutput.textContent = JSON.stringify(result.doc, null, 2).slice(0, 6000)
      appendMessage('assistant', `${result.summary}${result.attempts > 1 ? ` (repaired after ${result.attempts} attempts)` : ''}`)
    } else if (result.kind === 'workflow') {
      await selectFile(result.path, { run: false })
      runStatus.textContent = 'Workflow inspected'
      runOutput.textContent = `${result.tree}\n\n${result.output}`
      showPreviewMessage('Typed AI workflow checked by Fresco Lite. Open the file to edit it or ask for a visual app.')
      appendMessage('assistant', result.summary)
    } else if (result.kind === 'script') {
      await selectFile(result.path, { run: false })
      runStatus.textContent = 'Complete'
      runOutput.textContent = String(result.output)
      showPreviewMessage('Fresco Script file updated and executed in WebAssembly.')
      appendMessage('assistant', result.summary)
    } else if (result.kind === 'explore') {
      renderFileList()
      const node = reportNode(result.report)
      appendMessage('assistant', node)
      appendMessage('assistant', `Saved the review to ${result.path}.`)
      if (folderHandle) await flushAgentWrites()
    } else {
      appendMessage('assistant', result.text || result.summary || 'Done.')
    }
    if (result.kind !== 'explore') await flushAgentWrites()
    agentStatus.textContent = `Done in ${elapsed} s.`
  } catch (error) {
    const aborted = taskController && taskController.signal.aborted
    if (aborted || (error && (error.name === 'AbortError' || /abort/i.test(String(error))))) {
      agentStatus.textContent = 'Stopped.'
      appendMessage('assistant', 'Stopped. Edit the request or send another task.')
    } else {
      const message = error && error.message ? error.message : String(error)
      agentStatus.textContent = 'Task failed.'
      appendMessage('error', message)
      if (folderHandle) await flushAgentWrites()
    }
  } finally {
    taskController = null
    setRunning(false)
    resetHint()
    if (model) agentRequest.focus({ preventScroll: true })
  }
}

agentForm.addEventListener('submit', event => { event.preventDefault(); runAgentTask() })
agentStop.addEventListener('click', () => {
  if (taskController) {
    agentStatus.textContent = 'Stopping…'
    taskController.abort()
  }
})
addEventListener('pagehide', () => { try { model?.unload() } catch { /* ignore */ } })

// ---------------------------------------------------------------- boot

if ('showDirectoryPicker' in window) openFolderBtn.hidden = false
openFolderBtn.addEventListener('click', openLocalFolder)
renderFileList()
projectMeta.textContent = `Browser workspace · ${workspace.list().length} files`
setTaskMode('explore')
resetHint()
selectFile(activePath)
