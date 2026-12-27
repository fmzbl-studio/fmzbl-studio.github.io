(() => {
  const el = id => document.getElementById(id)
  const examples = {
    restock: ['"A5 notebooks" 17 40 6', 'Item, stock on hand, target, pack size. Change 17 to 34 to see when a single pack is enough.'],
    clean: ['', 'Leave the field empty for six sample registrations or enter addresses separated by spaces.'],
    agenda: ['45 5 15 20 10 5', 'Enter the time available, followed by each agenda item in minutes. Try a 60-minute slot.'],
    dispatch: ['A17 B03 C21 / A17 A17 D09', 'Put expected parcel IDs before the slash and scanned IDs after it. Use one space between IDs.'],
    double: ['21', 'A function takes a number and returns twice its value. Try 0 or -5.'],
    total: ['120 80', 'Amounts are in cents. Try 120 80, then replace 80 with a word to test the validation.'],
    workflow: ['40', 'The workflow adds two to its input and returns a line of text.'],
    review: ['', 'Inspect the two branches of this workflow. No model calls are made.'],
    plan: ['', 'Look for the selected model, how many tasks can start immediately and the final status.'],
    forecast: ['1000000', 'The three values are the healthy, degraded and offline shares. Try 0, 1 and 2 hours.']
  }
  const labels = {
    restock: 'Reorder stock', clean: 'Clean sign-ups', agenda: 'Plan a workshop',
    dispatch: 'Check shipments', double: 'Double a number', total: 'Total an invoice',
    workflow: 'Apply an adjustment', review: 'Inspect a review', plan: 'Plan a release', forecast: 'Forecast availability'
  }
  const scenarios = {
    restock: [['Exact fit', '"A5 notebooks" 34 40 6'], ['Full shelf', '"A5 notebooks" 40 40 6'], ['Invalid pack', '"A5 notebooks" 17 40 0']],
    clean: [['Repeated entry', '" Lee@example.org " lee@example.org lee+team@example.org'], ['Blank rows', '" " "  "']],
    agenda: [['Shorter activities', '45 5 10 15 10 5'], ['Longer slot', '60 5 15 20 10 5']],
    dispatch: [['All matched', 'A17 B03 C21 / C21 A17 B03'], ['Duplicate scan', 'A17 B03 / B03 A17 A17']],
    total: [['Zero total', '0'], ['Invalid amount', '120 bad 80']],
    forecast: [['One hour', '1'], ['Two hours', '2'], ['One day', '24']]
  }
  const chapters = new Map()
  for (const link of document.querySelectorAll('[data-example]')) {
    link.onclick = event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      select(link.dataset.example)
      location.hash = 'play'
    }
  }
  let fileNumber = 0
  const picker = el('example'), editor = el('source'), args = el('arguments'), button = el('run')
  const originals = new Map(), drafts = new Map()
  let current, worker, timer, compiled
  for (const link of document.querySelectorAll('.sample a[download]')) {
    const name = link.getAttribute('href').split('/').pop().split('.')[0]
    if (!Object.hasOwn(examples, name)) continue
    originals.set(name, link.closest('.sample').querySelector('code').textContent)
    chapters.set(name, link.closest('section').id)
    picker.add(new Option(labels[name], name))
    const open = document.createElement('a')
    open.textContent = 'Try it'
    open.href = '#play'
    open.onclick = () => select(name)
    link.after(open)
  }
  function finish(status, result) {
    clearTimeout(timer)
    worker?.terminate()
    worker = null
    button.textContent = current === 'review' ? '▶ Inspect' : '▶ Run'
    el('status').textContent = status
    el('result').textContent = result
  }
  function select(name, reset = false) {
    if (current) drafts.set(current, [editor.value, args.value])
    if (reset) drafts.delete(name)
    current = picker.value = name
    const [value, help] = examples[name]
    const [source, input] = drafts.get(name) || [originals.get(name), value]
    editor.value = source
    editor.rows = Math.min(16, Math.max(5, source.split('\n').length + 1))
    editor.scrollTop = editor.scrollLeft = 0
    args.value = input
    args.disabled = name === 'review'
    el('hint').textContent = help
    const cases = el('cases')
    cases.hidden = !scenarios[name]
    cases.replaceChildren()
    if (scenarios[name]) {
      for (const [label, values] of [['Original inputs', value], ...scenarios[name]]) {
        const preset = document.createElement('button')
        preset.textContent = label
        preset.onclick = () => {
          args.value = values
          finish('Ready', 'Press Run to check these inputs.')
        }
        cases.append(preset)
      }
    }
    el('editor-panel').open = !['restock','clean','agenda','dispatch'].includes(name)
    el('edit-label').textContent = 'Edit ' + (chapters.has(name) ? name + '.fsct' : picker.selectedOptions[0].textContent)
    el('lesson').hidden = !chapters.has(name)
    if (chapters.has(name)) {
      el('lesson').href = '#' + chapters.get(name)
      el('lesson').textContent = 'Walkthrough · ' + labels[name] + ' ↓'
    }
    button.disabled = false
    finish('Ready', name === 'review' ? 'The workflow tree appears here.' : 'The final value appears here.')
  }
  function execute() {
    if (worker) return finish('Stopped', 'Run again to start over.')
    if (!editor.value.trim()) return finish('Empty program', 'Enter an expression such as (+ 2 3).')
    if (editor.value.length + args.value.length > 65536) return finish('Input too long', 'Use fewer than 65,536 characters.')
    const inputs = []
    let token = '', quoted = false, started = false
    for (const char of args.value) {
      if (char === '"') {
        quoted = !quoted
        started = true
      } else if (!quoted && /\s/.test(char)) {
        if (started) inputs.push(token)
        token = ''
        started = false
      } else {
        token += char
        started = true
      }
    }
    if (quoted) return finish('Check arguments', 'Close the double quote around the value.')
    if (started) inputs.push(token)
    try {
      const job = worker = new Worker('assets/play/worker.js', {type:'module'})
      button.textContent = '■ Stop'
      el('status').textContent = 'Loading runtime…'
      el('result').textContent = ''
      timer = setTimeout(() => finish('Load timed out', 'Check your connection and try again.'), 60000)
      job.onmessage = ({data}) => {
        if (worker !== job) return
        if (data.ready) {
          compiled = data.module
          clearTimeout(timer)
          el('status').textContent = 'Running…'
          timer = setTimeout(() => finish('Stopped after 5 seconds', 'Check for a loop or try a smaller input.'), 5000)
        } else if ('error' in data) finish('Error', data.error)
        else {
          let output = data.value
          if (output.startsWith('"') && output.endsWith('"')) {
            try { output = JSON.parse(output) || '""' } catch { /* Keep Scheme-specific escapes. */ }
          }
          finish(current === 'review' ? 'Workflow tree' : 'Result', output || 'No final value.')
        }
      }
      job.onerror = () => {
        if (worker === job) finish('Runtime unavailable', 'Reload the page in a browser with WebAssembly support.')
      }
      job.postMessage({module: compiled, source: editor.value, args: inputs, inspect: current === 'review'})
    } catch (error) { finish('Runtime unavailable', String(error)) }
  }
  picker.onchange = () => select(picker.value)
  const localFile = el('local-file')
  el('open-code').onclick = () => localFile.click()
  localFile.onchange = async () => {
    const file = localFile.files[0]
    if (!file) return
    localFile.value = ''
    if (file.size > 65536 || !/\.fsct$/i.test(file.name)) {
      finish('Cannot open file', 'Choose a .fsct file up to 64 KiB.')
      return
    }
    try {
      const source = await file.text()
      const name = 'local-' + (++fileNumber)
      examples[name] = ['', 'Local copy. Reset restores the file as you opened it. Download saves a separate copy.']
      originals.set(name, source)
      picker.add(new Option(file.name, name))
      select(name)
    } catch { finish('Cannot open file', 'Check that the file is readable and try again.') }
  }
  el('reset-code').onclick = () => {
    if ((editor.value === originals.get(current) && args.value === examples[current][0]) ||
        confirm('Discard your changes to this example?')) select(current, true)
  }
  el('save-code').onclick = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([editor.value], {type:'text/plain'}))
    link.download = chapters.has(current) ? current + '.fsct' : picker.selectedOptions[0].textContent
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  args.oninput = editor.oninput = () => finish('Ready', current === 'review' ? 'Inspect the updated workflow.' : 'Run to check your changes.')
  button.onclick = execute
  el('play').onkeydown = e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      if (!worker) execute()
    }
  }
  const requested = new URLSearchParams(location.search).get('example')
  select(originals.has(requested) ? requested : 'restock')
})()
