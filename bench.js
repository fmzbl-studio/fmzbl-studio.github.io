const WORKBENCH_KEY = 'fmzbl.workbench.v2'

const SCRIPT_TEMPLATES = [
  {
    id: 'orbit', name: 'Solve a pair of equations', tag: 'ORBIT',
    about: 'The sum is 10 and the difference is 4. Orbit finds x and y. Change either number to try another pair.',
    args: '',
    source: `o[(= (+ x y) 10)]o[
  (= (- x y) 4)]o[
  (solve x y)]o`
  },
  {
    id: 'orbit-library', name: 'Learn a rule from examples', tag: 'ORBIT',
    about: 'The examples pair each number with its square. The search checks candidate powers against every pair, then applies the first match to 5.',
    args: '',
    source: `(import "std/orbit")
(orbit-predict '((2 4) (3 9) (4 16)) 5)`
  },
  {
    id: 'invoice-batch', name: 'Validate an invoice batch', tag: 'VALIDATION',
    about: 'Reject the whole invoice batch when any line is not a valid nonnegative amount in cents.',
    args: '1250 300 75',
    source: `(define (cents? n)
  (and (integer? n) (>= n 0)))

(define amounts (map string->number args))
(define valid (filter cents? amounts))

(if (and (pair? amounts)
         (= (length valid) (length amounts)))
    (fold-left + 0 valid)
    "Enter one or more nonnegative amounts in cents")`
  },
  {
    id: 'commit-title', name: 'Enforce a commit title rule', tag: 'RELEASE',
    about: 'Titles must start with APP- and stay within 20 characters. Try a valid title, a missing prefix or an overlong one.',
    args: '"APP-42 Fix login"',
    source: `(define prefix "APP-")
(define limit 20)
(define title (if (null? args) "" (car args)))

(define (has-prefix? text)
  (and (>= (string-length text) (string-length prefix))
       (string=? (substring text 0 (string-length prefix)) prefix)))

(cond
  ((not (has-prefix? title)) "Start with APP-")
  ((> (string-length title) limit)
   (string-append "Over limit by " (number->string (- (string-length title) limit))))
  (else "OK"))`
  },
  {
    id: 'recovery-forecast', name: 'Forecast service recovery', tag: 'RELIABILITY',
    about: 'Advance a three-state service model (healthy, degraded, offline) by a number of steps using matrix exponentiation.',
    args: '6',
    source: `; State order is healthy, degraded, offline.
(define transition
  '((0.97 0.03 0.00)
    (0.20 0.70 0.10)
    (0.50 0.00 0.50)))

(define (dot xs ys)
  (fold-left + 0 (map * xs ys)))

(define (advance row matrix)
  (map (lambda (column) (dot row column))
       (apply map list matrix)))

(define (square matrix)
  (map (lambda (row) (advance row matrix)) matrix))

(define (forecast row matrix n)
  (cond ((zero? n) row)
        ((even? n) (forecast row (square matrix) (quotient n 2)))
        (else (forecast (advance row matrix) matrix (- n 1)))))

(define steps (string->number (car args)))
(if (and (integer? steps) (>= steps 0))
    (forecast '(1 0 0) transition steps)
    "Use a nonnegative whole number of steps")`
  }
]

const WORKFLOW_TEMPLATES = [
  {
    id: 'release-ai-gate', name: 'Release AI gate', tag: 'TYPED WORKFLOW',
    about: 'Typecheck a two-branch review workflow offline, then run its deterministic local gate. Input is a number passed into the local expression.',
    args: '40',
    source: `; Validate a two-branch review workflow offline, then run a deterministic
; local body. No model is called; ai-run evaluates only its local expression.
(import (std ai))

(define review
  '([p"Compare the two reviews and list unresolved risks."]
    (-> p"Inspect the change for missing tests."
        p"Propose the smallest regression test.")
    (-> p"Inspect the change for compatibility risks."
        p"Identify which callers could break.")))

(define adjustment "(= x (&) |(+ x 2)|)")

(if (ai-typecheck-ok? review)
    (string-append "workflow=valid total=" (ai-run adjustment (car args)))
    "workflow=invalid")`
  },
  {
    id: 'change-risk', name: 'Change risk workflow', tag: 'TYPED WORKFLOW',
    about: 'A second typed workflow with a release summary, test and compatibility branches, plus an offline numeric gate.',
    args: '40',
    source: `(import (std ai))

(define review
  '([p"Summarize the change for a release note."]
    (-> p"Check the change for missing tests."
        p"Propose one regression test.")
    (-> p"Check the change for compatibility risk."
        p"Name the affected caller.")))

(define score "(= x (&) |(+ x 2)|)")

(if (ai-typecheck-ok? review)
    (string-append "workflow=valid score=" (ai-run score (car args)))
    "workflow=invalid")`
  }
]

const MODE_INFO = {
  script: { label: 'Run program', argsLabel: 'INPUT ARGUMENTS' },
  workflow: { label: 'Run workflow', argsLabel: 'INPUT ARGUMENTS' }
}

function panelMarkup(mode) {
  const isWorkflow = mode === 'workflow'
  const templateLabel = isWorkflow ? 'WORKFLOWS' : 'PROGRAMS'
  const note = isWorkflow
    ? 'Typed prompts use <code>p"…"</code> and <code>-&gt;</code>. <code>ai-typecheck-ok?</code> checks the workflow and <code>ai-run</code> executes its local expression without a model.'
    : 'Real Fresco Script evaluated in a disposable WebAssembly worker. Edit the source or inputs; drafts stay in this browser.'
  const codeLabel = isWorkflow ? 'WORKFLOW PROGRAM' : 'PROGRAM'
  const codeHint = isWorkflow ? 'Fresco Script with typed AI syntax' : 'Fresco Script source'
  const outputSpan = isWorkflow ? 'TYPED WORKFLOW TREE OR RESULT' : 'OUTPUT'
  return `<div class="fb-panel" data-panel="${mode}" role="tabpanel" ${mode === 'script' ? '' : 'hidden'}>
    <div class="fb-layout">
      <aside class="fb-side">
        <div class="fb-side-label">${templateLabel}</div>
        <div class="fb-recipes" role="tablist" aria-label="${isWorkflow ? 'Workflow templates' : 'Script templates'}" data-list="${mode}"></div>
        <div class="fb-side-note"><span>↳</span> ${note}</div>
      </aside>
      <div class="fb-work">
        <div class="fb-toolbar">
          <div class="fb-file"><span class="fb-file-icon">⌘</span><span class="fb-filename"></span><span class="fb-saved">Drafts saved locally</span></div>
          <div class="fb-actions"><button type="button" class="fb-quiet" data-reset="${mode}">Reset</button><button type="button" class="fb-quiet" data-download="${mode}">Save .fres</button></div>
        </div>
        <div class="fb-description"></div>
        <label class="fb-label" for="fb-${mode}-args">${MODE_INFO[mode].argsLabel} <span>space-separated · quote values with spaces</span></label>
        <input class="fb-args" id="fb-${mode}-args" data-args="${mode}" type="text" spellcheck="false" autocomplete="off">
        <div class="fb-code-head"><label class="fb-label" for="fb-${mode}-source">${codeLabel} <span>${codeHint}</span></label><span class="fb-code-kind">.FRES</span></div>
        <textarea class="fb-source" id="fb-${mode}-source" data-source="${mode}" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="${isWorkflow ? 'Fresco Script workflow' : 'Fresco Script program'}"></textarea>
        <div class="fb-runbar">
          <button type="button" class="fb-run" data-primary="${mode}"><span class="fb-run-glyph">▶︎</span> ${MODE_INFO[mode].label} <kbd>Ctrl / ⌘ ↵</kbd></button>
          ${isWorkflow ? '<button type="button" class="fb-quiet fb-inspect" data-inspect="workflow">Inspect workflow tree</button>' : ''}
          <div class="fb-runtime"><i></i><span>WebAssembly · local</span></div>
        </div>
        <section class="fb-output" aria-live="polite"><div class="fb-output-head"><span>${outputSpan}</span><span class="fb-status" data-status="${mode}">Ready</span></div><pre class="fb-result" data-result="${mode}">Run the program to see its result.</pre></section>
        <div class="fb-foot"><span>Fresco Script · WebAssembly</span><span>Runs in a disposable worker</span></div>
      </div>
    </div>
  </div>`
}

const VISUAL_PANEL = `<div class="fb-panel" data-panel="visual" role="tabpanel" hidden>
  <div class="fb-layout fb-layout-visual">
    <aside class="fb-side">
      <div class="fb-side-label">VISUAL APPS</div>
      <div class="fb-recipes" role="tablist" aria-label="Visual app templates" data-list="visual"></div>
      <div class="fb-side-note"><span>↳</span> Programs build a JSON interface with <code>std/json</code>. The sandbox renders it and sends button and form events back into the program as arguments.</div>
    </aside>
    <div class="fb-work">
      <div class="fb-toolbar">
        <div class="fb-file"><span class="fb-file-icon">⌘</span><span class="fb-filename"></span><span class="fb-saved">Drafts saved locally</span></div>
        <div class="fb-actions"><button type="button" class="fb-quiet" data-reset="visual">Reset</button><button type="button" class="fb-quiet" data-download="visual">Save .fres</button></div>
      </div>
      <div class="fb-description"></div>
      <div class="fb-visual-grid">
        <div class="fb-visual-editor">
          <div class="fb-code-head"><label class="fb-label" for="fb-visual-source">APP PROGRAM <span>returns UI JSON</span></label><span class="fb-code-kind">.FRES</span></div>
          <textarea class="fb-source" id="fb-visual-source" data-source="visual" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Fresco Script visual app program"></textarea>
          <div class="fb-runbar">
            <button type="button" class="fb-run" data-primary="visual"><span class="fb-run-glyph">▶︎</span> Run app <kbd>Ctrl / ⌘ ↵</kbd></button>
            <div class="fb-runtime"><i></i><span>Live preview</span></div>
          </div>
          <p class="fb-status-line"><span data-status="visual">Ready</span></p>
          <details class="fb-raw"><summary>JSON output</summary><pre class="fb-result" data-result="visual">Run the app to see its JSON.</pre></details>
        </div>
        <div class="fb-preview-wrap">
          <div class="fb-preview-head"><span>LIVE PREVIEW</span><span class="fb-preview-note">Interactive app rendered from Fresco Script data</span></div>
          <div class="fb-preview" data-preview="visual" aria-live="polite"><div class="fb-preview-empty">Run the app to open the visual sandbox.</div></div>
        </div>
      </div>
      <div class="fb-foot"><span>Fresco Script · WebAssembly · JSON interface</span><span>Preview stays in this tab</span></div>
    </div>
  </div>
</div>`

const CHAT_PANEL = `<div class="fb-panel" data-panel="chat" role="tabpanel" hidden>
  <div id="fb-chat-host" class="fb-chat-host"></div>
</div>`

;(function initWorkbench() {
  const host = document.getElementById('bench')
  if (!host || host.dataset.frescoBench === 'ready') return
  host.dataset.frescoBench = 'ready'

  host.innerHTML = `<section class="fresco-bench" aria-label="Fresco workbench">
    <div class="fb-modes" role="tablist" aria-label="Workbench modes">
      <button type="button" class="fb-mode is-active" role="tab" data-mode="script" aria-selected="true">Scripts</button>
      <button type="button" class="fb-mode" role="tab" data-mode="workflow" aria-selected="false">AI workflows</button>
      <button type="button" class="fb-mode" role="tab" data-mode="visual" aria-selected="false">Visual app</button>
      <button type="button" class="fb-mode" role="tab" data-mode="chat" aria-selected="false">Local chat <span class="fb-optional">optional</span></button>
    </div>
    ${panelMarkup('script')}
    ${panelMarkup('workflow')}
    ${VISUAL_PANEL}
    ${CHAT_PANEL}
  </section>`

  const $ = (selector, root = host) => root.querySelector(selector)
  const $$ = (selector, root = host) => [...root.querySelectorAll(selector)]
  const panel = mode => $(`.fb-panel[data-panel="${mode}"]`)
  const sourceEl = mode => $(`[data-source="${mode}"]`, panel(mode))
  const argsEl = mode => $(`[data-args="${mode}"]`, panel(mode))
  const listEl = mode => $(`[data-list="${mode}"]`, panel(mode))
  const statusEl = mode => $(`[data-status="${mode}"]`, panel(mode))
  const resultEl = mode => $(`[data-result="${mode}"]`, panel(mode))
  const primaryEl = mode => $(`[data-primary="${mode}"]`, panel(mode))

  const templates = { script: SCRIPT_TEMPLATES, workflow: WORKFLOW_TEMPLATES, visual: [] }
  const active = { script: null, workflow: null, visual: null }
  const busy = { script: false, workflow: false, visual: false }
  let mode = 'script'
  let drafts = {}
  try {
    const stored = JSON.parse(localStorage.getItem(WORKBENCH_KEY) || '{}')
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) drafts = stored
  } catch { drafts = {} }
  let currentJob = null
  let wasmModule = null
  let visualLoaded = false
  let visualModulePromise = null
  let chatMounted = false
  let chatLoading = false
  let visualDoc = null

  function persist(modeName = mode) {
    const item = active[modeName]
    if (!item) return
    const entry = { source: sourceEl(modeName).value }
    if (modeName !== 'visual') entry.args = argsEl(modeName).value
    drafts[`${modeName}:${item.id}`] = entry
    try { localStorage.setItem(WORKBENCH_KEY, JSON.stringify(drafts)) } catch { /* storage optional */ }
  }

  function savedDraft(modeName, item) {
    const entry = drafts[`${modeName}:${item.id}`]
    if (!entry || typeof entry !== 'object') return null
    return {
      source: typeof entry.source === 'string' ? entry.source : item.source,
      args: typeof entry.args === 'string' ? entry.args : (item.args || '')
    }
  }

  function parseArgs(text) {
    const out = []
    let token = '', quoted = false, escaped = false, started = false
    for (const char of text) {
      if (escaped) { token += char; escaped = false; started = true }
      else if (char === '\\' && quoted) escaped = true
      else if (char === '"') { quoted = !quoted; started = true }
      else if (!quoted && /\s/.test(char)) {
        if (started) out.push(token)
        token = ''; started = false
      } else { token += char; started = true }
    }
    if (escaped) token += '\\'
    if (quoted) throw new Error('Close the double quote around the input value.')
    if (started) out.push(token)
    return out
  }

  function decode(value) {
    if (typeof value !== 'string') return String(value ?? '')
    if (value.startsWith('"') && value.endsWith('"')) {
      try { return JSON.parse(value) } catch { /* keep language formatting */ }
    }
    return value
  }

  function setPrimaryLabel(modeName, running, label) {
    const button = primaryEl(modeName)
    if (!button) return
    button.innerHTML = running
      ? '<span class="fb-run-glyph">■</span> Stop <kbd>Esc</kbd>'
      : `<span class="fb-run-glyph">▶︎</span> ${label} <kbd>Ctrl / ⌘ ↵</kbd>`
  }

  function setBusy(modeName, running, label = MODE_INFO[modeName]?.label || 'Run app') {
    busy[modeName] = running
    setPrimaryLabel(modeName, running, label)
    panel(modeName).classList.toggle('is-busy', running)
    const inspect = $(`[data-inspect="${modeName}"]`, panel(modeName))
    if (inspect) inspect.disabled = running
    if (modeName === 'visual') $('.fb-preview', panel('visual')).classList.toggle('is-loading', running)
  }

  function cancelActive() {
    if (!currentJob) return
    const job = currentJob
    currentJob = null
    job.cancel()
  }

  function runWorker(source, args, { inspect = false, modeName }) {
    cancelActive()
    return new Promise(resolve => {
      let settled = false
      const worker = new Worker(new URL('assets/play/worker.js', document.baseURI), { type: 'module' })
      let timer = null
      const done = result => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        worker.terminate()
        if (currentJob && currentJob.worker === worker) currentJob = null
        resolve(result)
      }
      currentJob = {
        worker,
        cancel: () => done({ cancelled: true })
      }
      timer = setTimeout(() => done({ error: 'The runtime did not load in time. Check the local WebAssembly files and try again.' }), 20000)
      worker.onmessage = ({ data }) => {
        if (settled) return
        if (data.ready) {
          wasmModule = data.module
          clearTimeout(timer)
          timer = setTimeout(() => done({ error: 'Stopped after five seconds. Check for a loop or try smaller inputs.' }), 5000)
        } else if (Object.hasOwn(data, 'error')) {
          done({ error: data.error })
        } else {
          done({ value: data.value })
        }
      }
      worker.onerror = () => done({ error: 'Could not run Fresco Script. Check that the WebAssembly files are available.' })
      worker.postMessage({ module: wasmModule, source, args, inspect })
    })
  }

  function renderTemplateList(modeName) {
    const list = listEl(modeName)
    if (!list) return
    list.replaceChildren()
    const items = templates[modeName]
    if (!items.length) {
      const status = document.createElement('p')
      status.className = 'fb-side-empty'
      status.textContent = modeName === 'visual' ? 'Loading visual templates…' : 'No templates.'
      list.append(status)
      return
    }
    for (const item of items) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'fb-recipe'
      button.setAttribute('role', 'tab')
      button.setAttribute('aria-selected', 'false')
      button.dataset.id = item.id
      button.tabIndex = -1
      const top = document.createElement('span')
      top.className = 'fb-recipe-top'
      const tag = document.createElement('span')
      tag.className = 'fb-recipe-tag'
      tag.textContent = item.tag || 'TEMPLATE'
      const arrow = document.createElement('span')
      arrow.className = 'fb-arrow'
      arrow.classList.add('lab-diagonal')
      arrow.setAttribute('aria-hidden', 'true')
      top.append(tag, arrow)
      const strong = document.createElement('strong')
      strong.textContent = item.name
      const small = document.createElement('small')
      small.textContent = item.about
      button.append(top, strong, small)
      button.addEventListener('click', () => selectTemplate(modeName, item))
      list.append(button)
    }
  }

  function updateActiveButtons(modeName) {
    const list = listEl(modeName)
    if (!list) return
    const item = active[modeName]
    for (const button of list.querySelectorAll('.fb-recipe')) {
      const selected = item && button.dataset.id === item.id
      button.classList.toggle('is-active', !!selected)
      button.setAttribute('aria-selected', String(!!selected))
      button.tabIndex = selected ? 0 : -1
    }
  }

  async function selectTemplate(modeName, item, { rerun = true } = {}) {
    if (busy[modeName]) { cancelActive(); await new Promise(resolve => setTimeout(resolve, 0)) }
    const previous = active[modeName]
    if (previous && previous.id !== item.id) persist(modeName)
    active[modeName] = item
    const saved = savedDraft(modeName, item)
    sourceEl(modeName).value = saved ? saved.source : item.source
    if (modeName !== 'visual') argsEl(modeName).value = saved ? saved.args : (item.args || '')
    $( '.fb-filename', panel(modeName)).textContent = item.id + '.fres'
    $('.fb-description', panel(modeName)).textContent = item.about
    updateActiveButtons(modeName)
    if (modeName === 'visual') {
      visualDoc = null
      statusEl('visual').textContent = 'Ready'
      resultEl('visual').textContent = 'Run the app to see its JSON.'
      const preview = $('.fb-preview', panel('visual'))
      const empty = document.createElement('div')
      empty.className = 'fb-preview-empty'
      empty.textContent = 'Run the app to open the visual sandbox.'
      preview.replaceChildren(empty)
      if (rerun) await runVisual()
    } else {
      statusEl(modeName).textContent = 'Ready'
      resultEl(modeName).textContent = 'Run the program to see its result.'
    }
  }

  async function runScript() {
    const modeName = 'script'
    if (busy[modeName]) { cancelActive(); return }
    persist(modeName)
    const source = sourceEl(modeName).value
    if (!source.trim()) { statusEl(modeName).textContent = 'Empty program'; resultEl(modeName).textContent = 'Add a Fresco Script expression, then run it.'; return }
    let inputs
    try { inputs = parseArgs(argsEl(modeName).value) } catch (error) { statusEl(modeName).textContent = 'Check inputs'; resultEl(modeName).textContent = error.message; return }
    if (source.length + argsEl(modeName).value.length > 65536) { statusEl(modeName).textContent = 'Input too long'; resultEl(modeName).textContent = 'Keep the program and inputs under 65,536 characters.'; return }
    setBusy(modeName, true)
    statusEl(modeName).textContent = 'Loading runtime…'
    resultEl(modeName).textContent = ''
    const res = await runWorker(source, inputs, { modeName })
    setBusy(modeName, false)
    if (res.cancelled) { statusEl(modeName).textContent = 'Stopped'; resultEl(modeName).textContent = 'Run again when you are ready.'; return }
    if (res.error) { statusEl(modeName).textContent = 'Runtime error'; resultEl(modeName).textContent = res.error; return }
    statusEl(modeName).textContent = 'Complete'
    resultEl(modeName).textContent = decode(res.value) || 'No final value.'
  }

  async function runWorkflow(action = 'run') {
    const modeName = 'workflow'
    if (busy[modeName]) {
      if (action === 'run') cancelActive()
      return
    }
    if (action === 'inspect' && busy[modeName]) return
    persist(modeName)
    const source = sourceEl(modeName).value
    if (!source.trim()) { statusEl(modeName).textContent = 'Empty workflow'; resultEl(modeName).textContent = 'Add a Fresco Script workflow, then run or inspect it.'; return }
    let inputs = []
    if (action === 'run') {
      try { inputs = parseArgs(argsEl(modeName).value) } catch (error) { statusEl(modeName).textContent = 'Check inputs'; resultEl(modeName).textContent = error.message; return }
    }
    setBusy(modeName, true, MODE_INFO.workflow.label)
    statusEl(modeName).textContent = action === 'inspect' ? 'Reading workflow tree…' : 'Loading runtime…'
    resultEl(modeName).textContent = ''
    const res = await runWorker(source, inputs, { inspect: action === 'inspect', modeName })
    setBusy(modeName, false)
    if (res.cancelled) { statusEl(modeName).textContent = 'Stopped'; resultEl(modeName).textContent = 'Run or inspect again when you are ready.'; return }
    if (res.error) {
      statusEl(modeName).textContent = action === 'inspect' ? 'Inspect error' : 'Runtime error'
      resultEl(modeName).textContent = res.error
      return
    }
    statusEl(modeName).textContent = action === 'inspect' ? 'Workflow inspected' : 'Complete'
    resultEl(modeName).textContent = action === 'inspect' ? res.value : (decode(res.value) || 'No final value.')
  }

  async function runVisual(action = 'view', fields = null) {
    const modeName = 'visual'
    if (busy[modeName]) return
    persist(modeName)
    const item = active[modeName]
    if (!item) return
    const source = sourceEl(modeName).value
    if (!source.trim()) { statusEl(modeName).textContent = 'Empty app'; return }
    let args = []
    if (action !== 'view' || fields) {
      args = [JSON.stringify({ action, fields: fields && typeof fields === 'object' ? fields : {} })]
    }
    setBusy(modeName, true, 'Run app')
    statusEl(modeName).textContent = action === 'view' ? 'Running app…' : 'Running action…'
    const res = await runWorker(source, args, { modeName })
    setBusy(modeName, false)
    const preview = $('.fb-preview', panel(modeName))
    if (res.cancelled) { statusEl(modeName).textContent = 'Stopped'; return }
    if (res.error) {
      statusEl(modeName).textContent = 'Runtime error'
      const box = document.createElement('div')
      box.className = 'fb-preview-error'
      box.textContent = res.error
      preview.replaceChildren(box)
      return
    }
    const decoded = decode(res.value)
    resultEl(modeName).textContent = decoded || 'No output.'
    let doc
    try { doc = JSON.parse(decoded) } catch {
      statusEl(modeName).textContent = 'Invalid app output'
      const box = document.createElement('div')
      box.className = 'fb-preview-error'
      box.textContent = 'The program did not return a JSON object. Use (import (std json)) and (json-encode ...) to describe the interface.'
      preview.replaceChildren(box)
      return
    }
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
      statusEl(modeName).textContent = 'Invalid app output'
      const box = document.createElement('div')
      box.className = 'fb-preview-error'
      box.textContent = 'The app output must be a JSON object describing a title, metrics, panels and actions.'
      preview.replaceChildren(box)
      return
    }
    try {
      if (!visualModulePromise) visualModulePromise = import('./assets/play/visual-preview.js')
      const { renderVisual } = await visualModulePromise
      visualDoc = doc
      renderVisual(preview, doc, {
        onAction: (actionId, collected) => runVisual(actionId, collected)
      })
      resultEl(modeName).textContent = JSON.stringify(doc, null, 2)
      statusEl(modeName).textContent = 'Rendered'
    } catch (error) {
      statusEl(modeName).textContent = 'Preview error'
      const box = document.createElement('div')
      box.className = 'fb-preview-error'
      box.textContent = 'Could not render the visual preview: ' + (error && error.message ? error.message : String(error))
      preview.replaceChildren(box)
    }
  }

  async function ensureVisualTemplates() {
    if (visualLoaded) return
    visualLoaded = true
    try {
      const response = await fetch(new URL('assets/play/visual-templates.json', document.baseURI))
      if (!response.ok) throw new Error('HTTP ' + response.status)
      const data = await response.json()
      if (!Array.isArray(data) || !data.length) throw new Error('No visual templates found')
      templates.visual = data
      renderTemplateList('visual')
      if (mode === 'visual' && !active.visual) selectTemplate('visual', templates.visual[0])
    } catch (error) {
      templates.visual = []
      renderTemplateList('visual')
      const list = listEl('visual')
      if (list) {
        const status = document.createElement('p')
        status.className = 'fb-side-empty'
        status.textContent = 'Could not load visual templates: ' + (error.message || error)
        list.replaceChildren(status)
      }
    }
  }

  async function openChat() {
    if (chatMounted || chatLoading) return
    chatLoading = true
    const chatHost = $('#fb-chat-host', panel('chat'))
    try {
      const module = await import('./assets/play/local-chat.js')
      if (module && typeof module.mountLocalChat === 'function') {
        module.mountLocalChat(chatHost, { fullPageHref: 'multiverse.html' })
        chatMounted = true
      } else {
        chatHost.textContent = 'Local chat module is unavailable.'
      }
    } catch (error) {
      chatHost.textContent = 'Could not load the local chat module.'
    }
    chatLoading = false
  }

  function switchMode(nextMode) {
    if (!panel(nextMode)) return
    if (currentJob) cancelActive()
    mode = nextMode
    for (const button of $$('.fb-mode')) {
      const selected = button.dataset.mode === nextMode
      button.classList.toggle('is-active', selected)
      button.setAttribute('aria-selected', String(selected))
      button.tabIndex = selected ? 0 : -1
    }
    for (const section of $$('.fb-panel')) section.hidden = section.dataset.panel !== nextMode
    if (nextMode === 'visual') {
      ensureVisualTemplates().then(() => {
        if (mode === 'visual' && !active.visual && templates.visual.length) selectTemplate('visual', templates.visual[0])
      })
      if (active.visual && !visualDoc && !busy.visual) runVisual()
    }
    if (nextMode === 'chat') openChat()
  }

  function selectInitial(modeName) {
    const list = templates[modeName]
    if (!list.length) return
    const saved = drafts[`${modeName}:${list[0].id}`]
    selectTemplate(modeName, list[0], { rerun: false })
    if (modeName === 'script' && saved) {
      // Drafts are restored by selectTemplate; output remains ready.
    }
  }

  // Initial template lists and defaults.
  renderTemplateList('script')
  renderTemplateList('workflow')
  selectInitial('script')
  selectInitial('workflow')
  renderTemplateList('visual')

  // Mode tabs.
  for (const button of $$('.fb-mode')) {
    button.addEventListener('click', () => switchMode(button.dataset.mode))
    button.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return
      event.preventDefault()
      const items = $$('.fb-mode')
      const index = items.indexOf(button)
      const next = items[(index + (event.key === 'ArrowRight' ? 1 : items.length - 1)) % items.length]
      next.focus()
      switchMode(next.dataset.mode)
    })
  }
  const requested = new URLSearchParams(location.search).get('mode')
  switchMode(['workflow','visual','chat'].includes(requested) ? requested : 'script')

  // Per-panel editors, reset and download.
  for (const modeName of ['script', 'workflow', 'visual']) {
    const section = panel(modeName)
    sourceEl(modeName).addEventListener('input', () => persist(modeName))
    if (modeName !== 'visual') argsEl(modeName).addEventListener('input', () => persist(modeName))
    $(`[data-reset="${modeName}"]`, section).addEventListener('click', async () => {
      if (busy[modeName]) { cancelActive(); await new Promise(resolve => setTimeout(resolve, 0)) }
      const item = active[modeName]
      if (!item) return
      sourceEl(modeName).value = item.source
      if (modeName !== 'visual') argsEl(modeName).value = item.args || ''
      delete drafts[`${modeName}:${item.id}`]
      persist(modeName)
      statusEl(modeName).textContent = 'Reset'
      if (modeName === 'visual') await runVisual()
      else resultEl(modeName).textContent = 'Template restored. Run it when you are ready.'
    })
    $(`[data-download="${modeName}"]`, section).addEventListener('click', () => {
      const item = active[modeName]
      if (!item) return
      const blob = new Blob([sourceEl(modeName).value], { type: 'text/plain;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = item.id + '.fres'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    })
    const list = listEl(modeName)
    list.addEventListener('keydown', event => {
      if (!['ArrowDown', 'ArrowUp'].includes(event.key) || !event.target.matches('.fb-recipe')) return
      event.preventDefault()
      const buttons = [...list.querySelectorAll('.fb-recipe')]
      if (!buttons.length) return
      const index = buttons.indexOf(event.target)
      buttons[(index + (event.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length].focus()
    })
  }

  primaryEl('script').addEventListener('click', runScript)
  primaryEl('workflow').addEventListener('click', () => runWorkflow('run'))
  primaryEl('visual').addEventListener('click', () => runVisual())
  $('[data-inspect="workflow"]', panel('workflow')).addEventListener('click', () => runWorkflow('inspect'))

  host.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      if (event.target.closest('.fb-chat-host')) return
      event.preventDefault()
      if (mode === 'script' && !busy.script) runScript()
      else if (mode === 'workflow' && !busy.workflow) runWorkflow('run')
      else if (mode === 'visual' && !busy.visual) runVisual()
    }
    if (event.key === 'Escape' && currentJob) cancelActive()
  })

  // Preload template data for the visual sandbox when the page is idle.
  if ('requestIdleCallback' in window) requestIdleCallback(ensureVisualTemplates, { timeout: 2500 })
  else setTimeout(ensureVisualTemplates, 600)
})()
