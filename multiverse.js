(() => {
  const $ = id => document.getElementById(id);
  const MODEL = {
    repo: 'LiquidAI/LFM2.5-350M-GGUF',
    file: 'LFM2.5-350M-Q4_K_M.gguf',
    label: 'LFM2.5-350M Q4_K_M'
  };
  const RUNTIME = {
    module: 'https://cdn.jsdelivr.net/npm/@wllama/wllama@4.1.0/esm/index.js',
    wasm: 'https://cdn.jsdelivr.net/npm/@wllama/wllama@4.1.0/esm/wasm/wllama.wasm'
  };
  const AGENTS = [
    {
      id: 'planner', name: 'Planner', max: 75, temp: 0.2, seed: 11,
      system: 'You are Planner, a software planner. Write a 3-step implementation plan for a developer. Each step is one short sentence. Reply as a numbered list only. No code, no questions.'
    },
    {
      id: 'reviewer', name: 'Reviewer', max: 60, temp: 0.2, seed: 23,
      system: 'You are Reviewer, a strict software reviewer. Find one weakness in the request or plan. Reply with one sentence in this exact form: "Risk: If ..., then ...".\n\nExample:\nRisk: If a notebook has thousands of notes, then building the CSV could freeze the page.'
    },
    {
      id: 'tester', name: 'Tester', max: 60, temp: 0.2, seed: 31,
      system: 'You are Tester, a QA engineer. Write one acceptance test for the request and plan. Reply with one sentence in this exact form: "Check: Given ..., when ..., then ...".\n\nExample:\nCheck: Given three notes, when I click Export, then a CSV file with three rows downloads.'
    }
  ];
  const ROLES = { planner: '01 / Planner', reviewer: '02 / Reviewer', tester: '03 / Tester' };

  const consent = $('consent'), chat = $('chat');
  if (!consent || !chat) return;

  const setupActions = $('setup-actions'), setupSkip = $('setup-skip'), setupStart = $('setup-start');
  const setupReopen = $('setup-reopen'), setupDeclined = $('setup-declined');
  const setupProgress = $('setup-progress'), setupCancel = $('setup-cancel');
  const progressBar = $('model-progress'), progressValue = $('progress-value');
  const progressLabel = $('progress-label'), progressDetail = $('progress-detail');
  const setupError = $('setup-error'), setupNote = $('setup-note'), pill = document.querySelector('.mv-pill');
  const thread = $('thread'), threadEmpty = $('thread-empty');
  const prompt = $('prompt'), promptHint = $('prompt-hint'), composer = $('composer');
  const send = $('send'), stop = $('stop'), chatStatus = $('chat-status');
  const modelStatus = $('model-status'), unload = $('unload-model');
  const chips = [...document.querySelectorAll('.mv-chip')];

  let wllama = null;
  let ready = false;
  let busy = false;
  let stopped = false;
  let setupController = null;
  let chatController = null;
  let history = [];

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const fmtMB = bytes => Math.round(bytes / 1e6) + ' MB';
  const truncate = (text, max) => text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
  const messageOf = error => (error && error.message ? error.message : String(error || 'Unknown error')).slice(0, 240);

  function setProgress(pct) {
    const value = Math.max(0, Math.min(100, Math.round(pct)));
    progressBar.value = value;
    progressValue.textContent = value + '%';
  }

  function setNote(text) {
    setupNote.textContent = text;
  }

  function setSetupVisible(mode) {
    // mode: 'actions' | 'declined'
    setupActions.hidden = mode !== 'actions';
    setupNote.hidden = mode !== 'actions';
    setupDeclined.hidden = mode !== 'declined';
    setupProgress.hidden = true;
    setupError.hidden = true;
  }

  function resetProgress(text) {
    setupProgress.hidden = false;
    setProgress(0);
    progressLabel.textContent = text || 'Preparing setup…';
    progressDetail.textContent = 'Starting download…';
    setupError.hidden = true;
  }

  function failSetup(message) {
    setupProgress.hidden = true;
    setupActions.hidden = false;
    setupNote.hidden = false;
    setupStart.disabled = false;
    setupSkip.disabled = false;
    setupError.hidden = false;
    setupError.textContent = message;
    setNote('Nothing is running.');
    pill.textContent = 'No model loaded';
  }

  async function teardownModel() {
    const current = wllama;
    wllama = null;
    ready = false;
    if (current) {
      try { await current.exit(); } catch { /* already stopped */ }
    }
  }

  async function startSetup() {
    if (ready || setupController) return;
    if (!('WebAssembly' in window) || typeof Worker === 'undefined') {
      failSetup('This browser lacks WebAssembly or Worker support. Try a current desktop browser.');
      return;
    }
    setupActions.hidden = true;
    setupNote.hidden = true;
    setupDeclined.hidden = true;
    setupStart.disabled = true;
    setupSkip.disabled = true;
    pill.textContent = 'Preparing setup';
    resetProgress('Loading runtime…');
    progressDetail.textContent = 'Fetching wllama 4.1.0 from jsDelivr…';
    const controller = new AbortController();
    setupController = controller;
    let local = null;
    try {
      const mod = await import(RUNTIME.module);
      if (controller.signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
      progressLabel.textContent = 'Preparing model…';
      progressDetail.textContent = 'Checking browser storage, then downloading if needed…';
      local = new mod.Wllama(
        { default: RUNTIME.wasm },
        { logger: mod.LoggerWithoutDebug, allowOffline: true, parallelDownloads: 3 }
      );
      wllama = local;
      await local.loadModelFromHF(
        { repo: MODEL.repo, file: MODEL.file },
        {
          n_ctx: 2048,
          signal: controller.signal,
          progressCallback: progress => {
            if (controller.signal.aborted || !progress || !progress.total) return;
            const loaded = Number(progress.loaded) || 0;
            const total = Number(progress.total) || 0;
            const pct = Math.min(100, Math.round(loaded / total * 100));
            setProgress(pct);
            if (loaded >= total) {
              progressLabel.textContent = 'Loading model into memory…';
              progressDetail.textContent = 'Download complete. Loading the model into memory…';
            } else {
              progressLabel.textContent = 'Downloading model…';
              progressDetail.textContent = `${fmtMB(loaded)} of ${fmtMB(total)} · cached in this browser for next time`;
            }
          }
        }
      );
      if (controller.signal.aborted) {
        await teardownModel();
        return;
      }
      setupController = null;
      ready = true;
      setProgress(100);
      pill.textContent = 'Model loaded locally';
      consent.hidden = true;
      chat.hidden = false;
      modelStatus.textContent = `${MODEL.label} · running locally`;
      chatStatus.textContent = 'Ready. Describe a small task to begin.';
      prompt.focus({ preventScroll: true });
    } catch (error) {
      const aborted = controller.signal.aborted || (error && (error.name === 'AbortError' || /abort/i.test(String(error))));
      if (setupController === controller) setupController = null;
      if (local && wllama === local) await teardownModel();
      if (aborted) {
        pill.textContent = 'No model loaded';
        setSetupVisible('actions');
        setNote('Setup cancelled. Nothing is running and no conversation started.');
      } else {
        failSetup('Setup failed: ' + messageOf(error) + '. Check your connection and try again.');
      }
    }
  }

  function cancelSetup() {
    if (!setupController) return;
    setupController.abort();
    setupController = null;
    if (wllama) teardownModel();
    pill.textContent = 'No model loaded';
    setSetupVisible('actions');
    setNote('Setup cancelled. Nothing is running and no conversation started.');
    setupStart.disabled = false;
    setupSkip.disabled = false;
  }

  function declineSetup() {
    if (setupController) return;
    pill.textContent = 'Off · nothing loaded';
    setSetupVisible('declined');
  }

  function reopenSetup() {
    pill.textContent = 'No model loaded';
    setSetupVisible('actions');
    setNote('Nothing has been downloaded.');
  }

  async function unloadModel() {
    if (busy) {
      stopped = true;
      chatController?.abort();
    }
    await teardownModel();
    setupController = null;
    ready = false;
    busy = false;
    chat.hidden = true;
    consent.hidden = false;
    pill.textContent = 'No model loaded';
    setSetupVisible('actions');
    setNote('Model unloaded. It stays cached in your browser, so setup loads it again quickly.');
    setupStart.disabled = false;
    setupSkip.disabled = false;
    resetHint();
  }

  function resetHint() {
    promptHint.textContent = `${prompt.value.length} / 500 · Ctrl or ⌘ + Enter sends`;
  }

  function historyContext() {
    if (!history.length) return '';
    return history.slice(-2).map(turn =>
      `User: ${truncate(turn.prompt, 180)}\nPlanner: ${truncate(turn.planner, 240)}`
    ).join('\n');
  }

  function buildPrompt(agentId, request, outputs, context) {
    let text;
    if (agentId === 'planner') {
      text = `Request: ${request}`;
    } else if (agentId === 'reviewer') {
      text = `Request: ${request}\nPlan:\n${outputs.planner}`;
    } else {
      text = `Request: ${request}\nPlan:\n${outputs.planner}\nReviewer note:\n${outputs.reviewer}`;
    }
    if (context) text += `\n\nEarlier conversation:\n${context}`;
    return text;
  }

  function addTurn(request) {
    threadEmpty.hidden = true;
    const article = document.createElement('article');
    article.className = 'mv-turn';
    const user = document.createElement('div');
    user.className = 'mv-user';
    const who = document.createElement('small'); who.textContent = 'You';
    const userText = document.createElement('p'); userText.textContent = request;
    user.append(who, userText);
    const grid = document.createElement('div');
    grid.className = 'mv-agents';
    const cards = {};
    for (const agent of AGENTS) {
      const card = document.createElement('div');
      card.className = 'mv-agent';
      card.dataset.agent = agent.id;
      const head = document.createElement('div');
      head.className = 'mv-agent-head';
      const role = document.createElement('span'); role.textContent = ROLES[agent.id];
      const state = document.createElement('span'); state.className = 'mv-state'; state.textContent = 'Waiting';
      head.append(role, state);
      const text = document.createElement('div');
      text.className = 'mv-agent-text';
      const meta = document.createElement('div');
      meta.className = 'mv-agent-meta';
      card.append(head, text, meta);
      grid.append(card);
      cards[agent.id] = { card, state, text, meta };
    }
    article.append(user, grid);
    thread.append(article);
    return cards;
  }

  function setControls(running) {
    busy = running;
    send.disabled = running;
    stop.hidden = !running;
    prompt.disabled = running;
    for (const chip of chips) chip.disabled = running;
  }

  function finishRun() {
    setControls(false);
    resetHint();
    if (ready) prompt.focus({ preventScroll: true });
  }

  async function runTeam(request) {
    if (!ready || busy || !wllama) return;
    if (!request) {
      chatStatus.textContent = 'Type a request first.';
      prompt.focus();
      return;
    }
    stopped = false;
    chatController = new AbortController();
    const signal = chatController.signal;
    setControls(true);
    stop.hidden = false;
    chatStatus.textContent = 'Planner is writing…';
    prompt.value = '';
    resetHint();
    const cards = addTurn(request);
    const outputs = { planner: '', reviewer: '', tester: '' };
    const context = historyContext();
    const started = performance.now();
    let failed = '';

    for (const agent of AGENTS) {
      const ui = cards[agent.id];
      if (stopped || signal.aborted) {
        ui.card.classList.add('error');
        ui.state.textContent = 'Stopped';
        ui.text.textContent = outputs[agent.id] || '';
        continue;
      }
      ui.card.classList.add('active');
      ui.state.textContent = 'Writing…';
      chatStatus.textContent = `${agent.name} is writing…`;
      const agentStart = performance.now();
      let accumulated = '';
      try {
        await wllama.createChatCompletion({
          messages: [
            { role: 'system', content: agent.system },
            { role: 'user', content: buildPrompt(agent.id, request, outputs, context) }
          ],
          stream: true,
          max_tokens: agent.max,
          temperature: agent.temp,
          top_p: 0.9,
          top_k: 50,
          penalty_repeat: 1.05,
          penalty_last_n: 64,
          seed: agent.seed,
          cache_prompt: true,
          abortSignal: signal,
          onData: chunk => {
            const delta = chunk?.choices?.[0]?.delta?.content ?? '';
            if (!delta) return;
            accumulated += delta;
            ui.text.textContent = accumulated.trimStart();
          }
        });
        if (stopped || signal.aborted) {
          ui.card.classList.remove('active');
          ui.card.classList.add('error');
          ui.state.textContent = 'Stopped';
          ui.text.textContent = accumulated.trim() || 'Stopped before any text was returned.';
          ui.meta.textContent = `${((performance.now() - agentStart) / 1000).toFixed(1)} s`;
        } else {
          const finalText = accumulated.trim();
          outputs[agent.id] = finalText;
          ui.card.classList.remove('active');
          ui.card.classList.add('done');
          ui.state.textContent = 'Done';
          ui.text.textContent = finalText || '(The model returned no text.)';
          ui.meta.textContent = `Answered in ${((performance.now() - agentStart) / 1000).toFixed(1)} s`;
        }
      } catch (error) {
        const aborted = stopped || signal.aborted || (error && (error.name === 'AbortError' || /abort/i.test(String(error))));
        ui.card.classList.remove('active');
        ui.card.classList.add('error');
        if (aborted) {
          ui.state.textContent = 'Stopped';
          ui.text.textContent = accumulated.trim() || 'Stopped before any text was returned.';
          ui.meta.textContent = `${((performance.now() - agentStart) / 1000).toFixed(1)} s`;
        } else {
          failed = `${agent.name} could not finish: ${messageOf(error)}`;
          ui.state.textContent = 'Error';
          ui.text.textContent = accumulated.trim() || 'No response.';
          ui.meta.textContent = messageOf(error);
          break;
        }
      }
    }

    if (failed) {
      chatStatus.textContent = failed;
    } else if (stopped || signal.aborted) {
      chatStatus.textContent = 'Stopped. Edit your request or send a new one.';
    } else {
      history.push({ prompt: request, ...outputs });
      if (history.length > 4) history = history.slice(-4);
      chatStatus.textContent = `Team finished in ${((performance.now() - started) / 1000).toFixed(1)} s.`;
    }
    chatController = null;
    finishRun();
  }

  // Setup handlers. No runtime or model request happens before setup-start is pressed.
  setupStart.addEventListener('click', startSetup);
  setupSkip.addEventListener('click', declineSetup);
  setupReopen.addEventListener('click', reopenSetup);
  setupCancel.addEventListener('click', cancelSetup);
  unload.addEventListener('click', unloadModel);

  // Composer handlers.
  prompt.addEventListener('input', resetHint);
  prompt.addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      composer.requestSubmit();
    }
  });
  composer.addEventListener('submit', event => {
    event.preventDefault();
    runTeam(prompt.value.trim());
  });
  stop.addEventListener('click', () => {
    if (!busy) return;
    stopped = true;
    chatStatus.textContent = 'Stopping…';
    chatController?.abort();
  });
  for (const chip of chips) {
    chip.addEventListener('click', () => {
      if (busy) return;
      prompt.value = chip.dataset.prompt || chip.textContent || '';
      resetHint();
      prompt.focus();
    });
  }
  addEventListener('pagehide', () => { try { wllama?.exit(); } catch { /* ignore */ } });
  if (reduceMotion.matches) {
    // CSS already honors reduced motion; no special setup required.
  }
})();
