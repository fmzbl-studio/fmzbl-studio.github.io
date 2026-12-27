(() => {
  const el = id => document.getElementById(id);
  const STORAGE = 'fmzbl.museum.v1';
  const defaultState = () => ({ version: 1, solved: [], drafts: {} });
  const BROKEN_IDLE = 'Run the broken program to see its output or failure.';
  const RESULT_IDLE = 'Edit the program and run the checks.';
  const RUN_LABEL = 'Run checks';
  const BROKEN_LABEL = 'Run broken program';

  let state = defaultState();
  let exhibits = [];
  let current = null;
  let compiledModule = null;
  let running = false;
  let runSeq = 0;

  // ---------- Saved progress and drafts ----------
  function loadState() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE) || 'null');
      if (raw && typeof raw === 'object') {
        const solved = Array.isArray(raw.solved)
          ? raw.solved
          : raw.solved && typeof raw.solved === 'object'
            ? Object.keys(raw.solved).filter(key => raw.solved[key])
            : [];
        state = {
          version: 1,
          solved: [...new Set(solved.map(Number).filter(id => Number.isInteger(id) && id > 0))].sort((a, b) => a - b),
          drafts: raw.drafts && typeof raw.drafts === 'object' && !Array.isArray(raw.drafts) ? { ...raw.drafts } : {}
        };
      }
    } catch { state = defaultState(); }
  }
  function saveState() {
    try { localStorage.setItem(STORAGE, JSON.stringify(state)); } catch { /* storage unavailable */ }
  }
  const isSolved = id => state.solved.includes(id);

  // ---------- Small helpers ----------
  function normalizeOutput(value) {
    if (value === undefined || value === null) return '';
    let out = String(value);
    if (out.length >= 2 && out.startsWith('"') && out.endsWith('"')) {
      try {
        const parsed = JSON.parse(out);
        if (typeof parsed === 'string') out = parsed;
      } catch { /* keep the raw output */ }
    }
    return out.replace(/\r\n/g, '\n').trimEnd();
  }
  function formatArgs(args) {
    if (!Array.isArray(args) || args.length === 0) return '(no arguments)';
    return `[${args.map(value => JSON.stringify(String(value))).join(', ')}]`;
  }
  const displayValue = value => value === '' ? '(empty string)' : value;
  const prefersReducedMotion = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  function setRunStatus(text) { el('run-status').textContent = text; }
  function setRunning(on) {
    running = on;
    el('run-checks').disabled = on;
    el('run-broken').disabled = on;
  }
  function cancelActiveRun() {
    runSeq++;
    setRunning(false);
    el('run-checks').textContent = RUN_LABEL;
    el('run-broken').textContent = BROKEN_LABEL;
  }

  // ---------- Sidebar list and progress ----------
  function updateList() {
    for (const button of el('exhibit-list').querySelectorAll('.exhibit-tab')) {
      const id = Number(button.dataset.id);
      const exhibit = exhibits.find(item => item.id === id);
      if (!exhibit) continue;
      const solved = isSolved(id);
      const active = !!current && current.id === id;
      button.classList.toggle('solved', solved);
      button.setAttribute('aria-current', active ? 'true' : 'false');
      button.setAttribute('aria-label', `Exhibit ${exhibit.id}: ${exhibit.title} — ${exhibit.concepts[0]}${solved ? '. Solved.' : '. Not solved.'}`);
      button.querySelector('.tab-mark').textContent = solved ? '✓' : '';
    }
  }
  function buildList() {
    const list = el('exhibit-list');
    list.replaceChildren();
    for (const exhibit of exhibits) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'exhibit-tab';
      button.dataset.id = String(exhibit.id);
      button.setAttribute('aria-controls', 'exhibit-panel');
      const no = document.createElement('span');
      no.className = 'tab-no';
      no.textContent = String(exhibit.id).padStart(2, '0');
      const copy = document.createElement('span');
      copy.className = 'tab-copy';
      const strong = document.createElement('strong');
      strong.textContent = exhibit.title;
      const small = document.createElement('small');
      small.textContent = exhibit.concepts[0];
      copy.append(strong, small);
      const mark = document.createElement('span');
      mark.className = 'tab-mark';
      mark.setAttribute('aria-hidden', 'true');
      button.append(no, copy, mark);
      button.addEventListener('click', () => selectExhibit(exhibit.id));
      list.append(button);
    }
    updateList();
  }
  function renderProgress() {
    const total = exhibits.length || 6;
    const solved = exhibits.filter(exhibit => isSolved(exhibit.id)).length;
    el('solved-count').textContent = `${solved} of ${total}`;
    el('solved-progress').max = total;
    el('solved-progress').value = solved;
    el('solved-progress').textContent = `${solved} of ${total} exhibits solved`;
    el('nav-count').textContent = `${solved} of ${total} solved`;
    const stamps = el('solved-stamps');
    stamps.replaceChildren();
    for (const exhibit of exhibits) {
      const stamp = document.createElement('span');
      stamp.textContent = `${String(exhibit.id).padStart(2, '0')} ${exhibit.concepts[0]}`;
      if (isSolved(exhibit.id)) stamp.className = 'earned';
      stamps.append(stamp);
    }
  }

  // ---------- Bench ----------
  function benchLine(label, value, extraClass = '') {
    const line = document.createElement('p');
    line.className = 'bench-line' + (extraClass ? ' ' + extraClass : '');
    if (value === undefined) {
      line.textContent = label;
      return line;
    }
    const key = document.createElement('span');
    key.className = 'bench-key';
    key.textContent = label;
    const val = document.createElement('span');
    val.className = 'bench-val';
    val.textContent = value;
    line.append(key, val);
    return line;
  }
  function setBenchRow(exhibit, index, status, actual = '') {
    const row = el('bench').querySelector(`[data-index="${index}"]`);
    if (!row) return;
    const check = exhibit.cases[index];
    const body = row.querySelector('.bench-body');
    body.replaceChildren();
    if (check.hidden) {
      if (status === 'fail') {
        body.append(benchLine('Expected', check.expected), benchLine('Actual', displayValue(String(actual))));
      } else if (status === 'pass') {
        body.append(benchLine('Passed. Details stay hidden.', undefined, 'bench-hidden-note'));
      } else if (status === 'running') {
        body.append(benchLine('Running the boundary check…', undefined, 'bench-hidden-note'));
      } else {
        body.append(benchLine('Hidden case. Details appear only if this check fails.', undefined, 'bench-hidden-note'));
      }
    } else if (status === 'pending') {
      body.append(benchLine('Expected', check.expected), benchLine('Actual', '—'));
    } else if (status === 'running') {
      body.append(benchLine('Expected', check.expected), benchLine('Actual', '…'));
    } else {
      body.append(benchLine('Expected', check.expected), benchLine('Actual', displayValue(String(actual))));
    }
    row.classList.remove('pass', 'fail', 'running');
    if (status !== 'pending') row.classList.add(status);
    row.querySelector('.bench-mark').textContent = status === 'pass' ? '✓' : status === 'fail' ? '✗' : status === 'running' ? '…' : '○';
    row.querySelector('.bench-state').textContent = status === 'pass' ? 'Pass' : status === 'fail' ? 'Fail' : status === 'running' ? 'Running' : 'Pending';
  }
  function renderBench(exhibit) {
    const bench = el('bench');
    bench.replaceChildren();
    exhibit.cases.forEach((check, index) => {
      const row = document.createElement('div');
      row.className = 'bench-row' + (check.hidden ? ' hidden-case' : '');
      row.dataset.index = String(index);
      const mark = document.createElement('span');
      mark.className = 'bench-mark';
      mark.setAttribute('aria-hidden', 'true');
      const copy = document.createElement('div');
      copy.className = 'bench-copy';
      const head = document.createElement('div');
      head.className = 'bench-head-row';
      const name = document.createElement('strong');
      name.textContent = check.hidden ? 'Boundary check' : `Case ${index + 1}`;
      const stateLabel = document.createElement('span');
      stateLabel.className = 'bench-state';
      head.append(name, stateLabel);
      const input = benchLine('Input', formatArgs(check.args));
      const body = document.createElement('div');
      body.className = 'bench-body';
      copy.append(head, input, body);
      row.append(mark, copy);
      bench.append(row);
      setBenchRow(exhibit, index, 'pending');
    });
    const hiddenCount = exhibit.cases.filter(check => check.hidden).length;
    const visibleCount = exhibit.cases.length - hiddenCount;
    el('bench-count').textContent = `${visibleCount} visible · ${hiddenCount} hidden`;
  }

  // ---------- Explanation and next exhibit ----------
  function nextExhibitFor(exhibit) {
    const following = exhibits.find(item => item.id === exhibit.id + 1);
    if (following) return { exhibit: following, label: 'Next exhibit →' };
    const unsolved = exhibits.find(item => !isSolved(item.id));
    if (unsolved) return { exhibit: unsolved, label: 'Next unsolved exhibit →' };
    return { exhibit: exhibits[0], label: 'Review exhibit 1 →' };
  }
  function showWin(exhibit) {
    const next = nextExhibitFor(exhibit);
    el('explain-text').textContent = exhibit.explanation;
    const nextButton = el('next-exhibit');
    nextButton.textContent = next.label;
    nextButton.dataset.next = String(next.exhibit.id);
    el('explain').hidden = false;
  }
  function hideWin() { el('explain').hidden = true; }

  // ---------- Exhibit selection ----------
  function selectExhibit(id) {
    const exhibit = exhibits.find(item => item.id === Number(id));
    if (!exhibit) return;
    cancelActiveRun();
    current = exhibit;
    el('exhibit-kicker').textContent = `Exhibit ${exhibit.id} of ${exhibits.length} · ${exhibit.concepts[0]}`;
    el('exhibit-title').textContent = exhibit.title;
    el('exhibit-story').textContent = exhibit.story;
    el('exhibit-brief-text').textContent = exhibit.brief;
    const concepts = el('exhibit-concepts');
    concepts.replaceChildren();
    exhibit.concepts.forEach((concept, index) => {
      const item = document.createElement('li');
      item.textContent = concept;
      if (index === 0) item.className = 'concept-pattern';
      concepts.append(item);
    });
    el('broken-label').textContent = exhibit.file;
    el('broken-source').textContent = exhibit.broken;
    el('broken-status').textContent = 'Not run';
    const brokenResult = el('broken-result');
    brokenResult.dataset.state = 'idle';
    brokenResult.textContent = BROKEN_IDLE;
    const draft = state.drafts[String(exhibit.id)];
    const hasDraft = typeof draft === 'string' && draft !== exhibit.broken;
    el('editor-label').textContent = exhibit.file;
    const editor = el('editor');
    editor.value = hasDraft ? draft : exhibit.broken;
    editor.scrollTop = 0;
    editor.scrollLeft = 0;
    el('draft-note').textContent = hasDraft ? 'Draft loaded' : 'No draft saved';
    el('run-result').textContent = RESULT_IDLE;
    setRunStatus('Ready');
    renderBench(exhibit);
    if (isSolved(exhibit.id)) showWin(exhibit); else hideWin();
    updateList();
    try { history.replaceState(null, '', `?exhibit=${exhibit.id}`); } catch { /* ignore */ }
  }

  // ---------- Worker runner (one fresh module worker per run) ----------
  function runOnce(source, args) {
    return new Promise(resolve => {
      let settled = false;
      let worker;
      let timer, loadTimer;
      const done = result => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearTimeout(loadTimer);
        try { worker.terminate(); } catch { /* already stopped */ }
        resolve(result);
      };
      try {
        worker = new Worker('assets/play/worker.js', { type: 'module' });
      } catch {
        resolve({ error: 'Runtime unavailable. Reload in a browser with WebAssembly support.' });
        return;
      }
      loadTimer = setTimeout(() => done({ error: 'Load timed out. Check your connection and try again.' }), 60000);
      worker.onmessage = ({ data }) => {
        if (data && data.ready) {
          compiledModule = data.module;
          clearTimeout(loadTimer);
          clearTimeout(timer);
          timer = setTimeout(() => done({ error: 'Stopped after 5 seconds. Check for a loop or a smaller input.' }), 5000);
        } else if (data && 'error' in data) {
          done({ error: data.error });
        } else if (data && 'value' in data) {
          done({ value: data.value });
        } else {
          done({ error: 'Runtime returned an unexpected message.' });
        }
      };
      worker.onerror = () => done({ error: 'Runtime unavailable. Reload in a browser with WebAssembly support.' });
      worker.onmessageerror = () => done({ error: 'Runtime returned an unreadable message.' });
      try {
        worker.postMessage({ module: compiledModule, source, args });
      } catch {
        done({ error: 'Could not start the run. Reload the page and try again.' });
      }
    });
  }

  async function runBroken() {
    if (!current || running) return;
    const exhibit = current;
    const args = Array.isArray(exhibit.reproArgs) ? exhibit.reproArgs : exhibit.cases[0].args;
    const token = ++runSeq;
    setRunning(true);
    el('run-broken').textContent = 'Running…';
    const status = el('broken-status');
    const out = el('broken-result');
    status.textContent = 'Running';
    out.dataset.state = 'pending';
    out.textContent = `Input: ${formatArgs(args)}\nLoading the WebAssembly runtime…`;
    let result;
    try {
      result = await runOnce(exhibit.broken, args);
    } catch {
      result = { error: 'The run stopped unexpectedly. Reload the page and try again.' };
    }
    if (token !== runSeq) return;
    setRunning(false);
    el('run-broken').textContent = BROKEN_LABEL;
    if (result.error) {
      status.textContent = 'Failure';
      out.dataset.state = 'error';
      out.textContent = `Input: ${formatArgs(args)}\nFailure: ${result.error}`;
    } else {
      status.textContent = 'Output';
      out.dataset.state = 'value';
      out.textContent = `Input: ${formatArgs(args)}\nOutput: ${displayValue(normalizeOutput(result.value))}`;
    }
  }

  async function runChecks() {
    if (!current || running) return;
    const exhibit = current;
    const source = el('editor').value;
    if (!source.trim()) {
      hideWin();
      setRunStatus('Empty program');
      el('run-result').textContent = 'Enter a program before running the checks.';
      return;
    }
    if (source.length > 65536) {
      hideWin();
      setRunStatus('Input too long');
      el('run-result').textContent = 'Keep the program under 65,536 characters.';
      return;
    }
    const token = ++runSeq;
    const total = exhibit.cases.length;
    setRunning(true);
    el('run-checks').textContent = 'Running…';
    renderBench(exhibit);
    hideWin();
    el('run-result').textContent = 'Running the bench checks…';
    let passed = 0;
    for (let index = 0; index < total; index++) {
      if (token !== runSeq) return;
      const check = exhibit.cases[index];
      const label = check.hidden ? 'Boundary check' : `Case ${index + 1}`;
      setRunStatus(`Running ${label} · ${index + 1} of ${total}`);
      setBenchRow(exhibit, index, 'running');
      let result;
      try {
        result = await runOnce(source, check.args);
      } catch {
        result = { error: 'The run stopped unexpectedly. Reload the page and try again.' };
      }
      if (token !== runSeq) return;
      if (result.error) {
        setBenchRow(exhibit, index, 'fail', result.error);
      } else {
        const actual = normalizeOutput(result.value);
        const ok = actual === normalizeOutput(check.expected);
        if (ok) passed++;
        setBenchRow(exhibit, index, ok ? 'pass' : 'fail', actual);
      }
    }
    setRunning(false);
    el('run-checks').textContent = RUN_LABEL;
    if (passed === total) {
      if (!isSolved(exhibit.id)) {
        state.solved.push(exhibit.id);
        state.solved.sort((a, b) => a - b);
      }
      saveState();
      setRunStatus(`All checks passed · ${passed} of ${total}`);
      el('run-result').textContent = `All ${total} checks passed. Read the explanation, then continue to the next exhibit.`;
      showWin(exhibit);
      renderProgress();
      updateList();
    } else {
      setRunStatus(`${passed} of ${total} checks passed`);
      el('run-result').textContent = `${passed} of ${total} checks passed. Compare the failing rows on the bench, edit the program and run the checks again.`;
      hideWin();
    }
  }

  // ---------- Editor actions ----------
  function onEditorInput() {
    if (!current) return;
    const value = el('editor').value;
    const key = String(current.id);
    if (value === current.broken) delete state.drafts[key];
    else state.drafts[key] = value;
    saveState();
    el('draft-note').textContent = value === current.broken ? 'Matches the broken program' : 'Draft saved locally';
  }
  function resetCode() {
    if (!current) return;
    cancelActiveRun();
    delete state.drafts[String(current.id)];
    saveState();
    el('editor').value = current.broken;
    el('draft-note').textContent = 'No draft saved';
    renderBench(current);
    el('run-result').textContent = 'Restored the broken program. Edit it, then run the checks.';
    setRunStatus('Ready');
    if (isSolved(current.id)) showWin(current); else hideWin();
    el('editor').focus();
  }
  function resetProgress() {
    cancelActiveRun();
    state = defaultState();
    saveState();
    renderProgress();
    if (current) selectExhibit(current.id);
    if (exhibits.length) {
      setRunStatus('Progress reset');
      el('run-result').textContent = 'Solved exhibits and saved drafts were cleared. Every exhibit starts from the broken program again.';
    }
  }
  function goNext() {
    if (!current) return;
    const next = exhibits.find(item => item.id === Number(el('next-exhibit').dataset.next));
    if (!next) return;
    selectExhibit(next.id);
    el('exhibit-panel').scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    el('exhibit-title').focus({ preventScroll: true });
  }

  function bindEvents() {
    el('run-broken').addEventListener('click', runBroken);
    el('run-checks').addEventListener('click', runChecks);
    el('reset-code').addEventListener('click', resetCode);
    el('reset-progress').addEventListener('click', resetProgress);
    el('next-exhibit').addEventListener('click', goNext);
    el('editor').addEventListener('input', onEditorInput);
    el('exhibits').addEventListener('keydown', event => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        if (!running) runChecks();
      }
    });
  }

  function init() {
    loadState();
    bindEvents();
    fetch('assets/museum/exhibits.json')
      .then(response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then(data => {
        exhibits = (Array.isArray(data.exhibits) ? data.exhibits : [])
          .filter(item => item && Number.isInteger(item.id) && typeof item.broken === 'string' && Array.isArray(item.cases) && item.cases.length)
          .sort((a, b) => a.id - b.id);
        if (!exhibits.length) throw new Error('No exhibits');
        const ids = new Set(exhibits.map(item => item.id));
        state.solved = state.solved.filter(id => ids.has(id));
        for (const key of Object.keys(state.drafts)) {
          if (!ids.has(Number(key)) || typeof state.drafts[key] !== 'string') delete state.drafts[key];
        }
        saveState();
        renderProgress();
        buildList();
        const requested = Number(new URLSearchParams(location.search).get('exhibit'));
        const match = exhibits.find(item => item.id === requested);
        selectExhibit(match ? match.id : exhibits[0].id);
      })
      .catch(() => {
        el('exhibit-kicker').textContent = 'Debugging exhibits';
        el('exhibit-title').textContent = 'The exhibits could not load.';
        el('exhibit-story').textContent = 'Reload the page to try again. The exhibit data file did not load.';
        el('broken-source').textContent = 'Unavailable';
        setRunStatus('Could not load exhibits');
        el('run-result').textContent = 'Check your connection and reload the page.';
        el('run-checks').disabled = true;
        el('run-broken').disabled = true;
      });
  }

  init();
})();
