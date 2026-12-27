(() => {
  const host = document.getElementById('bench')
  if (!host || host.dataset.frescoBench === 'ready') return
  host.dataset.frescoBench = 'ready'

  const samples = [
    {
      id: 'clean', name: 'Clean a contact list', tag: 'TEXT',
      about: 'Trim, lowercase, remove blanks, and keep one copy of each address.',
      args: ' " Mia@example.org " lee@example.org "   " mia@example.org "Sam@example.org" " LEE@example.org"',
      source: `(import "std/list")

(define (normalize address)
  (string-downcase (trim address)))

(define cleaned (map normalize args))
(define nonempty (filter (lambda (s) (not (string=? s ""))) cleaned))
(define contacts (unique nonempty))

(if (null? contacts)
    "No addresses left"
    (string-join contacts "\\n"))`
    },
    {
      id: 'split', name: 'Split an expense', tag: 'MONEY',
      about: 'Enter a total in cents and the number of people. Extra cents go to the first people.',
      args: '2575 4',
      source: `(define (amount cents n)
  (string-append "$" (number->string (quotient cents 100)) "."
    (if (< (remainder cents 100) 10) "0" "")
    (number->string (remainder cents 100))
    " × " (number->string n) (if (= n 1) " share" " shares")))

(define (split total people)
  (if (and (exact-integer? total) (>= total 0)
           (exact-integer? people) (> people 0))
      (let ((base (quotient total people))
            (extra (remainder total people)))
        (if (= extra 0)
            (amount base people)
            (string-append (amount (+ base 1) extra)
              "\\n" (amount base (- people extra)))))
      "Use whole cents and a positive number of people."))

(if (= (length args) 2)
    (apply split (map string->number args))
    "Enter a total in cents and a group size.")`
    },
    {
      id: 'seating', name: 'Plan the seating', tag: 'PLANNING',
      about: 'Enter the guest count followed by the number of seats per table.',
      args: '23 6',
      source: `(define guests (string->number (car args)))
(define seats (string->number (cadr args)))

(if (and (exact-integer? guests) (>= guests 0)
         (exact-integer? seats) (> seats 0))
    (let ((tables (quotient (+ guests (- seats 1)) seats)))
      (string-append
        "Guests: " (number->string guests)
        "\\nTables: " (number->string tables)
        "\\nSpare seats: " (number->string (- (* tables seats) guests))))
    "Enter a whole number of guests (zero or more) and a positive seats-per-table value.")`
    }
  ]

  host.innerHTML = `<section class="fresco-bench" aria-label="Fresco Script scratchpad">
    <div class="fb-layout">
      <aside class="fb-side">
        <div class="fb-side-label">START WITH A RECIPE</div>
        <div class="fb-recipes" role="tablist" aria-label="Example programs"></div>
        <div class="fb-side-note"><span>↳</span> Each recipe is real Fresco Script. Change the inputs or the program, then run it.</div>
      </aside>
      <div class="fb-work">
        <div class="fb-toolbar"><div class="fb-file"><span class="fb-file-icon">⌘</span><span class="fb-filename">clean.fres</span><span class="fb-saved">Drafts saved in this browser</span></div>
          <div class="fb-actions"><button type="button" class="fb-quiet fb-reset">Reset</button><button type="button" class="fb-quiet fb-download">Save .fres</button></div>
        </div>
        <div class="fb-description"></div>
        <label class="fb-label" for="fb-args">INPUTS <span>space-separated · wrap text in double quotes</span></label>
        <input class="fb-args" id="fb-args" type="text" spellcheck="false" autocomplete="off">
        <div class="fb-code-head"><label class="fb-label" for="fb-source">PROGRAM <span>edit the Fresco Script source</span></label><span class="fb-code-kind">.FRES</span></div>
        <textarea class="fb-source" id="fb-source" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Fresco Script program"></textarea>
        <div class="fb-runbar"><button type="button" class="fb-run"><span class="fb-run-glyph">▶</span> Run program <kbd>Ctrl / ⌘ ↵</kbd></button><div class="fb-runtime"><i></i><span>Local runtime</span></div></div>
        <section class="fb-output" aria-live="polite"><div class="fb-output-head"><span>OUTPUT</span><span class="fb-status">Ready</span></div><pre class="fb-result">Run the program to see its result.</pre></section>
        <div class="fb-foot"><span>Fresco Script · WebAssembly</span><span>Runs in a separate worker</span></div>
      </div>
    </div>
  </section>`

  const $ = s => host.querySelector(s)
  const recipeList = $('.fb-recipes')
  const source = $('.fb-source'), args = $('.fb-args'), runButton = $('.fb-run')
  const status = $('.fb-status'), result = $('.fb-result')
  const key = 'fresco-bench-drafts-v1'
  let drafts = {}
  try {
    const value = JSON.parse(localStorage.getItem(key) || '{}')
    if (value && typeof value === 'object' && !Array.isArray(value)) drafts = value
  } catch { drafts = {} }
  let active = null, worker = null, timer = null, wasmModule = null

  for (const item of samples) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'fb-recipe'
    button.setAttribute('role', 'tab')
    button.dataset.id = item.id
    button.innerHTML = `<span class="fb-recipe-top"><span class="fb-recipe-tag">${item.tag}</span><span class="fb-arrow">↗</span></span><strong>${item.name}</strong><small>${item.about}</small>`
    button.addEventListener('click', () => select(item))
    recipeList.append(button)
  }

  function persist() {
    drafts[active.id] = {source: source.value, args: args.value}
    try { localStorage.setItem(key, JSON.stringify(drafts)) } catch { $('.fb-saved').textContent = 'Local save unavailable' }
  }
  function stop(label = 'Stopped', message = 'Run again when you are ready.') {
    clearTimeout(timer)
    if (worker) worker.terminate()
    worker = null
    runButton.innerHTML = '<span class="fb-run-glyph">▶</span> Run program <kbd>Ctrl / ⌘ ↵</kbd>'
    status.textContent = label
    result.textContent = message
  }
  function select(item) {
    if (worker) stop('Stopped', 'The previous run was cancelled.')
    active = item
    const saved = drafts[item.id]
    source.value = saved && typeof saved.source === 'string' ? saved.source : item.source
    args.value = saved && typeof saved.args === 'string' ? saved.args : item.args
    $('.fb-filename').textContent = item.id + '.fres'
    $('.fb-description').textContent = item.about
    for (const button of recipeList.children) {
      const selected = button.dataset.id === item.id
      button.classList.toggle('is-active', selected)
      button.setAttribute('aria-selected', String(selected))
      button.tabIndex = selected ? 0 : -1
    }
    status.textContent = 'Ready'
    result.textContent = 'Run the program to see its result.'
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
  function execute() {
    if (worker) { stop(); return }
    if (active) persist()
    if (!source.value.trim()) { stop('Empty program', 'Add a Fresco Script expression, then run it.'); return }
    if (source.value.length + args.value.length > 65536) { stop('Input too long', 'Keep the program and inputs under 65,536 characters.'); return }
    let inputs
    try { inputs = parseArgs(args.value) } catch (error) { stop('Check inputs', error.message); return }
    try {
      const job = new Worker(new URL('assets/play/worker.js', document.baseURI), {type: 'module'})
      worker = job
      runButton.innerHTML = '<span class="fb-run-glyph">■</span> Stop program <kbd>Esc</kbd>'
      status.textContent = 'Loading runtime…'
      result.textContent = ''
      timer = setTimeout(() => { if (worker === job) stop('Timed out', 'The runtime did not load in time. Check the local runtime files and try again.') }, 20000)
      job.onmessage = ({data}) => {
        if (worker !== job) return
        if (data.ready) {
          wasmModule = data.module
          clearTimeout(timer)
          status.textContent = 'Running…'
          timer = setTimeout(() => { if (worker === job) stop('Timed out', 'Stopped after five seconds. Check for a loop or try smaller inputs.') }, 5000)
        } else if (Object.hasOwn(data, 'error')) stop('Runtime error', data.error)
        else stop('Complete', decode(data.value) || 'No final value.')
      }
      job.onerror = () => { if (worker === job) stop('Runtime unavailable', 'Could not run Fresco Script. Check that the local WebAssembly files are available.') }
      job.postMessage({module: wasmModule, source: source.value, args: inputs})
    } catch (error) { stop('Runtime unavailable', String(error)) }
  }
  source.addEventListener('input', persist)
  args.addEventListener('input', persist)
  runButton.addEventListener('click', execute)
  $('.fb-reset').addEventListener('click', () => {
    if (worker) stop()
    source.value = active.source; args.value = active.args
    delete drafts[active.id]
    try { localStorage.setItem(key, JSON.stringify(drafts)) } catch { /* storage is optional */ }
    status.textContent = 'Reset'; result.textContent = 'Example restored. Run the program to see its result.'
  })
  $('.fb-download').addEventListener('click', () => {
    const blob = new Blob([source.value], {type: 'text/plain;charset=utf-8'})
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url; link.download = active.id + '.fres'; link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  })
  host.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') { event.preventDefault(); if (!worker) execute() }
    if (event.key === 'Escape' && worker) stop('Stopped', 'Run again when you are ready.')
    if (event.target.matches('.fb-recipe') && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault()
      const index = [...recipeList.children].indexOf(event.target)
      recipeList.children[(index + (event.key === 'ArrowDown' ? 1 : samples.length - 1)) % samples.length].focus()
    }
  })
  select(samples[0])
})()
