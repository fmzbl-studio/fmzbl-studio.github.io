(() => {
  const el = id => document.getElementById(id);
  const STORAGE = 'fmzbl.learn.v1';
  const defaultState = () => ({ version: 1, stages: {}, shifts: {}, drafts: {}, hints: {} });
  let state = defaultState();

  function loadState() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE) || 'null');
      if (raw && typeof raw === 'object') {
        state = { ...defaultState(), ...raw,
          stages: raw.stages && typeof raw.stages === 'object' ? raw.stages : {},
          shifts: raw.shifts && typeof raw.shifts === 'object' ? raw.shifts : {},
          drafts: raw.drafts && typeof raw.drafts === 'object' ? raw.drafts : {},
          hints: raw.hints && typeof raw.hints === 'object' ? raw.hints : {} };
      }
    } catch { state = defaultState(); }
  }
  function saveState() {
    try { localStorage.setItem(STORAGE, JSON.stringify(state)); } catch { /* storage unavailable */ }
  }
  const STAGE_NAMES = ['Bench tour','First forms','Data and reasoning','Local tools','Workflows and AI','Fresco workspace','Plugins and panels','Platform builder'];
  function renderStages() {
    const done = Object.keys(state.stages).filter(k => state.stages[k] === true);
    const count = done.length;
    el('stage-count').textContent = count + ' of 8';
    el('stage-progress').value = count;
    const stamps = el('stamps');
    stamps.replaceChildren();
    STAGE_NAMES.forEach((name, i) => {
      const s = document.createElement('span');
      s.textContent = name;
      if (state.stages[String(i)] === true) s.className = 'earned';
      stamps.append(s);
    });
    for (const button of document.querySelectorAll('.stage-done')) {
      const on = state.stages[button.dataset.stage] === true;
      button.setAttribute('aria-pressed', String(on));
      button.textContent = on ? 'Completed ✓' : 'Complete stage';
      button.closest('.stage').classList.toggle('done', on);
    }
  }
  for (const button of document.querySelectorAll('.stage-done')) {
    button.addEventListener('click', () => {
      const id = button.dataset.stage;
      if (state.stages[id] === true) delete state.stages[id];
      else state.stages[id] = true;
      saveState(); renderStages();
    });
  }
  el('export-progress').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ ...state, exportedAt: new Date().toISOString() }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'fmzbl-lab-progress.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  el('import-progress').addEventListener('change', async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      const incoming = JSON.parse(await file.text());
      if (!incoming || typeof incoming !== 'object') throw new Error('bad');
      state = { ...defaultState(), ...incoming };
      state.stages = state.stages && typeof state.stages === 'object' ? state.stages : {};
      state.shifts = state.shifts && typeof state.shifts === 'object' ? state.shifts : {};
      state.drafts = {};
      state.hints = {};
      saveState(); renderStages(); renderShiftBar();
      if (currentShift) selectShift(currentShift.id);
      setStatus('Progress imported');
    } catch { setStatus('Could not import that file'); }
  });
  el('reset-progress').addEventListener('click', () => {
    if (!confirm('Reset all roadmap and game progress in this browser?')) return;
    state = defaultState(); saveState(); renderStages(); renderShiftBar();
    if (currentShift) selectShift(currentShift.id);
    renderCrown();
  });

  // ---------- WASM Night Shift game ----------
  let shifts = [];
  let currentShift = null;
  let compiledModule = null;
  let running = false;

  function renderCrown() {
    const svg = el('crown-svg');
    if (!svg) return;
    const solved = shifts.filter(s => state.shifts[String(s.id)] === true).length;
    const lit = shifts.length ? Math.round(solved * 26 / shifts.length) : 0;
    const ns = 'http://www.w3.org/2000/svg';
    svg.replaceChildren();
    const disc = document.createElementNS(ns, 'circle');
    disc.setAttribute('cx', '120'); disc.setAttribute('cy', '120'); disc.setAttribute('r', '54');
    disc.setAttribute('fill', '#212225'); disc.setAttribute('stroke', 'rgba(248,249,248,.28)'); disc.setAttribute('stroke-width', '1.5');
    svg.append(disc);
    for (let i = 0; i < 26; i++) {
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', '120'); line.setAttribute('y1', '58'); line.setAttribute('x2', '120'); line.setAttribute('y2', '30');
      line.setAttribute('transform', `rotate(${i * (360 / 26)} 120 120)`);
      line.setAttribute('class', 'relay' + (i < lit ? ' lit' : ''));
      svg.append(line);
    }
    el('crown-count').textContent = `${solved} of ${shifts.length} challenges passed`;
  }
  function renderShiftBar() {
    const bar = el('shift-list');
    if (!bar) return;
    bar.replaceChildren();
    for (const shift of shifts) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-label', `Shift ${shift.id}: ${shift.title}`);
      b.setAttribute('aria-selected', String(currentShift && currentShift.id === shift.id));
      if (state.shifts[String(shift.id)] === true) b.classList.add('solved');
      b.textContent = state.shifts[String(shift.id)] === true ? '✓' : String(shift.id);
      b.addEventListener('click', () => selectShift(shift.id));
      bar.append(b);
    }
  }
  function setStatus(text) { el('game-status').textContent = text; }
  function renderBench(cases) {
    const bench = el('bench');
    bench.replaceChildren();
    cases.forEach((c, i) => {
      const row = document.createElement('div');
      row.className = 'bench-row';
      row.dataset.index = i;
      const mark = document.createElement('span'); mark.className = 'bench-mark'; mark.textContent = '○';
      const copy = document.createElement('div'); copy.className = 'bench-copy';
      const strong = document.createElement('strong');
      strong.textContent = `Case ${i + 1}: args [${c.args.join(', ')}]`;
      const span = document.createElement('span');
      span.textContent = `Expected: ${c.expected}`;
      copy.append(strong, span); row.append(mark, copy); bench.append(row);
    });
  }
  function updateBenchRow(i, cls, actual) {
    const row = el('bench').querySelector(`[data-index="${i}"]`);
    if (!row) return;
    row.classList.remove('pass', 'fail'); row.classList.add(cls);
    row.querySelector('.bench-mark').textContent = cls === 'pass' ? '✓' : '✗';
    const span = row.querySelector('.bench-copy span');
    const c = currentShift.cases[i];
    span.textContent = `Expected: ${c.expected}\nActual: ${actual}`;
  }
  function selectShift(id) {
    const shift = shifts.find(s => s.id === Number(id)) || shifts[0];
    if (!shift) return;
    currentShift = shift;
    el('shift-act').textContent = `Challenge ${shift.id} · ${shift.act}`;
    el('shift-title').textContent = shift.title;
    el('shift-story').textContent = shift.story;
    el('shift-goal').textContent = shift.goal;
    el('shift-hint').textContent = shift.hint;
    el('console-label').textContent = `shift-${shift.id}.fres`;
    const concepts = el('shift-concepts'); concepts.replaceChildren();
    for (const c of shift.concepts) { const s = document.createElement('span'); s.textContent = c; concepts.append(s); }
    const draft = state.drafts[String(shift.id)];
    el('game-source').value = typeof draft === 'string' ? draft : shift.starter;
    el('shift-hint').closest('details').open = state.hints[String(shift.id)] === true;
    renderBench(shift.cases);
    el('game-result').textContent = 'Edit the program and run the bench.';
    setStatus('Ready');
    el('shift-win').hidden = true;
    renderShiftBar();
    try { history.replaceState(null, '', `?shift=${shift.id}#crown`); } catch { /* ignore */ }
  }
  function normalizeOutput(value) {
    if (value === undefined || value === null) return '';
    let out = String(value);
    if (out.startsWith('"') && out.endsWith('"')) {
      try { out = JSON.parse(out) || ''; } catch { /* keep raw */ }
    }
    return out.replace(/\r\n/g, '\n').trimEnd();
  }
  function runOnce(source, args) {
    return new Promise(resolve => {
      let settled = false;
      const worker = new Worker('assets/play/worker.js', { type: 'module' });
      let timer, loadTimer;
      const done = result => {
        if (settled) return;
        settled = true;
        clearTimeout(timer); clearTimeout(loadTimer);
        worker.terminate();
        resolve(result);
      };
      loadTimer = setTimeout(() => done({ error: 'Load timed out. Check your connection and try again.' }), 60000);
      worker.onmessage = ({ data }) => {
        if (data.ready) {
          compiledModule = data.module;
          clearTimeout(loadTimer);
          clearTimeout(timer);
          timer = setTimeout(() => done({ error: 'Stopped after 5 seconds. Check for a loop or a smaller input.' }), 5000);
        } else if ('error' in data) done({ error: data.error });
        else done({ value: data.value });
      };
      worker.onerror = () => done({ error: 'Runtime unavailable. Reload in a browser with WebAssembly support.' });
      worker.postMessage({ module: compiledModule, source, args });
    });
  }
  async function runBench() {
    if (!currentShift || running) return;
    running = true;
    const runButton = el('run-shift');
    runButton.disabled = true;
    el('shift-win').hidden = true;
    renderBench(currentShift.cases);
    setStatus('Running…');
    el('game-result').textContent = '';
    const source = el('game-source').value;
    if (!source.trim()) {
      running = false; runButton.disabled = false;
      setStatus('Empty program'); el('game-result').textContent = 'Enter an expression first.';
      return;
    }
    if (source.length > 65536) {
      running = false; runButton.disabled = false;
      setStatus('Input too long'); el('game-result').textContent = 'Keep the program under 65,536 characters.';
      return;
    }
    let passed = 0;
    let lastActual = '';
    for (let i = 0; i < currentShift.cases.length; i++) {
      const c = currentShift.cases[i];
      const result = await runOnce(source, c.args);
      if (result.error) {
        lastActual = result.error;
        updateBenchRow(i, 'fail', result.error);
        setStatus('Error');
        el('game-result').textContent = /Unexpected EOF/i.test(result.error)
          ? result.error + '\nCount the parentheses around the expression.'
          : result.error;
      } else {
        const actual = normalizeOutput(result.value);
        lastActual = actual;
        const ok = actual === normalizeOutput(c.expected);
        if (ok) passed++;
        updateBenchRow(i, ok ? 'pass' : 'fail', actual);
      }
    }
    if (passed === currentShift.cases.length) {
      state.shifts[String(currentShift.id)] = true;
      saveState();
      setStatus('All checks passed');
      el('game-result').textContent = lastActual;
      el('shift-learned').textContent = `Concepts: ${currentShift.concepts.join(', ')}.`;
      const next = shifts.find(s => s.id === currentShift.id + 1);
      el('next-shift').hidden = !next;
      el('shift-win').hidden = false;
      renderCrown(); renderShiftBar();
    } else {
      setStatus(`${passed} of ${currentShift.cases.length} checks passed`);
      el('game-result').textContent = lastActual || 'Check the failing rows on the bench.';
    }
    running = false;
    runButton.disabled = false;
  }
  function initGame() {
    fetch('assets/learn/roadmap.json').then(r => r.json()).then(data => {
      shifts = Array.isArray(data.shifts) ? data.shifts : [];
      renderCrown();
      const wanted = new URLSearchParams(location.search).get('shift');
      selectShift(wanted || 1);
      el('run-shift').addEventListener('click', runBench);
      el('reset-shift').addEventListener('click', () => {
        if (!currentShift) return;
        state.drafts[String(currentShift.id)] = currentShift.starter;
        el('game-source').value = currentShift.starter;
        saveState(); renderBench(currentShift.cases); setStatus('Ready');
        el('game-result').textContent = 'Reset to the starter program.';
        el('shift-win').hidden = true;
      });
      el('download-shift').addEventListener('click', () => {
        if (!currentShift) return;
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([el('game-source').value], { type: 'text/plain' }));
        a.download = `shift-${currentShift.id}.fres`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      });
      el('next-shift').addEventListener('click', () => {
        if (!currentShift) return;
        const next = shifts.find(s => s.id === currentShift.id + 1);
        if (next) { selectShift(next.id); el('crown').scrollIntoView({ behavior: 'smooth' }); }
      });
      el('game-source').addEventListener('input', () => {
        if (!currentShift) return;
        state.drafts[String(currentShift.id)] = el('game-source').value;
        saveState(); setStatus('Draft saved');
      });
      el('crown').addEventListener('toggle', e => {
        if (e.target.matches('.shift-hint') && currentShift) {
          state.hints[String(currentShift.id)] = e.target.open; saveState();
        }
      }, true);
      el('crown').addEventListener('keydown', e => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); if (!running) runBench(); }
      });
    }).catch(() => {
      setStatus('Could not load shifts');
      el('shift-story').textContent = 'Reload the page to try again.';
    });
  }

  loadState();
  renderStages();
  initGame();
})();
