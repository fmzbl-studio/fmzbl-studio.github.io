/**
 * Local chat for the homepage workbench.
 *
 * Self-contained ES module. It injects its markup into `host`, relies on
 * assets/play/local-chat.css (loaded separately with a <link>), and makes no
 * network request until the visitor explicitly chooses "Set up local model".
 *
 * Usage:
 *   import { mountLocalChat } from './assets/play/local-chat.js';
 *   const chat = mountLocalChat(hostElement, { fullPageHref: 'multiverse.html' });
 *   // later: chat.destroy();
 */

const MODEL = {
  repo: 'LiquidAI/LFM2.5-350M-GGUF',
  file: 'LFM2.5-350M-Q4_K_M.gguf',
  label: 'LFM2.5-350M'
};

const RUNTIME = {
  module: 'https://cdn.jsdelivr.net/npm/@wllama/wllama@4.1.0/esm/index.js',
  wasm: 'https://cdn.jsdelivr.net/npm/@wllama/wllama@4.1.0/esm/wasm/wllama.wasm'
};

const AGENTS = [
  {
    id: 'planner', name: 'Planner', role: '01 / Planner', max: 70, temp: 0.2, seed: 11,
    system: 'You are Planner, a software planner. Write a 3-step implementation plan for a developer. Each step is one short sentence. Reply as a numbered list only. No code, no questions.'
  },
  {
    id: 'reviewer', name: 'Reviewer', role: '02 / Reviewer', max: 55, temp: 0.2, seed: 23,
    system: 'You are Reviewer, a strict software reviewer. Find one weakness in the request or plan. Reply with one sentence in this exact form: "Risk: If ..., then ...".\n\nExample:\nRisk: If cached responses are shared between accounts, then one user could see another user\'s data.'
  },
  {
    id: 'tester', name: 'Tester', role: '03 / Tester', max: 55, temp: 0.2, seed: 31,
    system: 'You are Tester, a QA engineer. Write one acceptance test for the request and plan. Reply with one sentence in this exact form: "Check: Given ..., when ..., then ...".\n\nExample:\nCheck: Given a CSV file with a missing column, when the import runs, then it stops and lists the missing header.'
  }
];

const SUGGESTIONS = [
  'Draft an acceptance checklist for a CSV import.',
  'Review a plan to cache API responses for 60 seconds.',
  'Suggest a rollback check for a database migration.'
];

const MAX_CHARS = 500;
let mountCount = 0;

/** Tiny DOM builder: static markup only, never innerHTML. */
function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (value === true) node.setAttribute(key, '');
    else node.setAttribute(key, String(value));
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

const fmtMB = bytes => Math.round(bytes / 1e6) + ' MB';
const truncate = (text, max) => (text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text);
const messageOf = error => (error && error.message ? error.message : String(error || 'Unknown error')).slice(0, 240);
const abortError = () => {
  const error = new Error('Operation aborted');
  error.name = 'AbortError';
  return error;
};
const isAbort = (error, signal) => Boolean(
  signal?.aborted || (error && (error.name === 'AbortError' || /abort/i.test(String(error))))
);

/**
 * Mount the Local chat workbench panel into `host`.
 * @param {Element} host DOM element that will contain the panel.
 * @param {{ fullPageHref?: string }} [options]
 * @returns {{ destroy(): void }}
 */
export function mountLocalChat(host, options = {}) {
  if (!host || host.nodeType !== 1) {
    throw new TypeError('mountLocalChat(host, options): host must be a DOM element');
  }
  const opts = options || {};
  const fullPageHref = typeof opts.fullPageHref === 'string' && opts.fullPageHref.trim()
    ? opts.fullPageHref.trim()
    : 'multiverse.html';

  const ns = 'lc' + (++mountCount);
  const id = name => `${ns}-${name}`;

  // ---------------------------------------------------------------- markup
  const root = h('div', { class: 'lc-root' });
  const shell = h('div', { class: 'lc-shell' });
  root.append(shell);

  // Consent card
  const pill = h('span', { class: 'lc-pill', text: 'Model off' });
  const consentTitle = h('h3', { class: 'lc-title', id: id('consent-title'), text: 'Local model chat' });
  const setupStart = h('button', { type: 'button', class: 'lc-btn lc-btn-primary lc-setup-start', text: 'Set up local model' });
  const setupSkip = h('button', { type: 'button', class: 'lc-btn lc-btn-ghost lc-setup-skip', text: 'Not now' });
  const setupActions = h('div', { class: 'lc-actions lc-setup-actions' }, setupStart, setupSkip);

  const errorText = h('p', { class: 'lc-error-text' });
  const errorRetry = h('button', { type: 'button', class: 'lc-btn lc-btn-small lc-error-retry', text: 'Retry setup' });
  const setupError = h('div', { class: 'lc-error lc-setup-error', role: 'alert', hidden: true }, errorText, errorRetry);

  const setupNote = h('p', {
    class: 'lc-note lc-setup-note', role: 'status', 'aria-live': 'polite',
    text: 'Model not loaded.'
  });

  const progressBar = h('progress', {
    class: 'lc-progress', max: '100', value: '0', 'aria-label': 'Model setup progress'
  });
  const progressValue = h('span', { class: 'lc-progress-value', text: '0%' });
  const progressLabel = h('strong', { class: 'lc-progress-label', text: 'Preparing model…' });
  const progressDetail = h('p', { class: 'lc-progress-detail', text: 'Starting download…' });
  const setupCancel = h('button', { type: 'button', class: 'lc-btn lc-btn-ghost lc-btn-small lc-setup-cancel', text: 'Cancel setup' });
  const setupProgress = h('div', { class: 'lc-progress-box lc-setup-progress', hidden: true },
    h('div', { class: 'lc-progress-head' }, progressLabel, progressValue),
    progressBar,
    progressDetail,
    setupCancel
  );

  const setupReopen = h('button', { type: 'button', class: 'lc-btn lc-btn-ghost lc-setup-reopen', text: 'Setup options' });
  const declinedBox = h('div', { class: 'lc-declined', hidden: true },
    h('p', {},
      h('strong', { text: 'Local model is off.' }),
      ' Nothing was downloaded. Setup remains available when you need it.'
    ),
    setupReopen
  );

  const specs = h('dl', { class: 'lc-specs' },
    h('div', { class: 'lc-spec' },
      h('dt', { text: 'Model' }),
      h('dd', {},
        h('strong', { text: 'LFM2.5-350M Q4_K_M' }),
        ' · ~229 MB · Hugging Face · ',
        h('a', {
          href: 'https://huggingface.co/LiquidAI/LFM2.5-350M-GGUF',
          target: '_blank', rel: 'noopener',
          class: 'lc-external', text: 'LiquidAI/LFM2.5-350M-GGUF'
        }),
        ' · ',
        h('a', {
          href: 'https://huggingface.co/LiquidAI/LFM2.5-350M-GGUF/blob/main/LICENSE',
          target: '_blank', rel: 'noopener',
          class: 'lc-external', text: 'LFM Open License 1.0'
        })
      )
    ),
    h('div', { class: 'lc-spec' },
      h('dt', { text: 'Runtime' }),
      h('dd', {},
        h('strong', { text: 'wllama 4.1.0' }),
        ' (MIT) from jsDelivr · runs locally via WebAssembly in a browser worker'
      )
    ),
    h('div', { class: 'lc-spec' },
      h('dt', { text: 'Storage' }),
      h('dd', {
        text: 'Cached in this browser after the first setup so later starts are quick. Messages stay on this device; clear site data to remove the model.'
      })
    ),
    h('div', { class: 'lc-spec' },
      h('dt', { text: 'Footprint' }),
      h('dd', {
        text: 'About 1 GB of memory while loaded · CPU-only: roughly 10–30 s per role'
      })
    )
  );

  const honest = h('p', { class: 'lc-honest' },
    h('strong', { text: 'Model scope.' }),
    ' LFM2.5-350M is a small model: useful for short plans, risks and checks, and fallible. It has no file, tool or network access. Expect roughly 10–30 seconds per role on CPU-only devices.'
  );

  const fullPageLink = h('a', { class: 'lc-full-link lc-external', href: fullPageHref, text: 'Open full page' });

  const consent = h('section', { class: 'lc-consent', 'aria-labelledby': consentTitle.id },
    h('div', { class: 'lc-consent-head' },
      h('p', { class: 'lc-kicker', text: 'Local chat · optional' }),
      pill
    ),
    consentTitle,
    h('p', {
      class: 'lc-lede',
      text: 'Planner, Reviewer and Tester answer in order from one small model in this tab. Setup is explicit; nothing loads before you start it.'
    }),
    specs,
    honest,
    setupActions,
    setupError,
    setupNote,
    setupProgress,
    declinedBox,
    h('div', { class: 'lc-consent-foot' }, fullPageLink)
  );

  // Chat workspace
  const modelStatus = h('span', { class: 'lc-model-status', text: `${MODEL.label} · running locally` });
  const unload = h('button', { type: 'button', class: 'lc-btn lc-btn-ghost lc-btn-small lc-unload', text: 'Unload model' });
  const chatHead = h('div', { class: 'lc-chat-head' },
    h('div', { class: 'lc-chat-heading' },
      h('p', { class: 'lc-kicker', text: 'Local chat' }),
      h('p', { class: 'lc-model-line' },
        h('span', { class: 'lc-dot', 'aria-hidden': 'true' }),
        modelStatus
      )
    ),
    unload
  );

  const empty = h('div', { class: 'lc-empty' },
    h('p', {
      text: 'Send a request. Planner drafts a plan, Reviewer flags one risk, Tester writes an acceptance check. Follow-ups carry recent turns.'
    })
  );
  const thread = h('div', { class: 'lc-thread', role: 'region', 'aria-label': 'Conversation transcript' }, empty);

  const chipsLabel = h('p', { class: 'lc-chips-label', id: id('chips-label'), text: 'Example requests' });
  const chips = SUGGESTIONS.map(text => h('button', {
    type: 'button', class: 'lc-chip', 'data-prompt': text, text
  }));
  const chipRow = h('div', { class: 'lc-chips', role: 'group', 'aria-labelledby': chipsLabel.id }, ...chips);

  const promptLabel = h('label', { class: 'lc-sr', for: id('prompt'), text: 'Message the agent team' });
  const prompt = h('textarea', {
    id: id('prompt'), class: 'lc-prompt', rows: '2', maxlength: String(MAX_CHARS),
    placeholder: 'Describe a task, bug or small feature…', spellcheck: 'true'
  });
  const promptHint = h('span', { class: 'lc-hint', text: `0 / ${MAX_CHARS} · Ctrl or ⌘ + Enter sends` });
  const stop = h('button', { type: 'button', class: 'lc-btn lc-btn-ghost lc-stop', text: 'Stop', hidden: true });
  const send = h('button', { type: 'submit', class: 'lc-btn lc-btn-primary lc-send', text: 'Send to team' });
  const composer = h('form', { class: 'lc-composer', novalidate: true },
    promptLabel,
    prompt,
    h('div', { class: 'lc-composer-foot' },
      promptHint,
      h('div', { class: 'lc-composer-buttons' }, stop, send)
    )
  );
  const chatStatus = h('p', {
    class: 'lc-chat-status', role: 'status', 'aria-live': 'polite',
    text: 'Ready.'
  });

  const chat = h('section', { class: 'lc-chat', 'aria-label': 'Local chat', hidden: true },
    chatHead,
    thread,
    h('div', { class: 'lc-suggest' }, chipsLabel, chipRow),
    composer,
    chatStatus
  );

  shell.append(consent, chat);
  host.append(root);

  // ---------------------------------------------------------------- state
  let wllama = null;
  let ready = false;
  let busy = false;
  let stopped = false;
  let destroyed = false;
  let setupRun = 0;
  let setupController = null;
  let runtimeImportFailures = 0;
  let chatRun = 0;
  let chatController = null;
  let history = [];

  // ---------------------------------------------------------------- setup UI
  function setProgress(pct) {
    const value = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
    progressBar.value = value;
    progressValue.textContent = value + '%';
  }

  function setPill(text, active = false) {
    pill.textContent = text;
    pill.classList.toggle('is-busy', active);
  }

  function resetSetupButtons() {
    setupStart.disabled = false;
    setupSkip.disabled = false;
    setupCancel.disabled = false;
    errorRetry.disabled = false;
  }

  function showSetupActions(note) {
    setupActions.hidden = false;
    setupNote.hidden = false;
    setupNote.textContent = note;
    declinedBox.hidden = true;
    setupProgress.hidden = true;
    setupError.hidden = true;
    resetSetupButtons();
  }

  function failSetup(message) {
    setupProgress.hidden = true;
    setupError.hidden = false;
    errorText.textContent = message;
    setupActions.hidden = false;
    setupNote.hidden = false;
    setupNote.textContent = 'Model not loaded.';
    declinedBox.hidden = true;
    resetSetupButtons();
    setPill('Model off');
    errorRetry.focus({ preventScroll: true });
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
    if (ready || setupController || destroyed) return;
    if (!('WebAssembly' in window) || typeof Worker === 'undefined') {
      failSetup('This browser lacks WebAssembly or Worker support. Try a current desktop browser.');
      return;
    }
    const run = ++setupRun;
    const controller = new AbortController();
    setupController = controller;

    setupActions.hidden = true;
    setupNote.hidden = true;
    declinedBox.hidden = true;
    setupError.hidden = true;
    setupStart.disabled = true;
    setupSkip.disabled = true;
    setupCancel.disabled = false;
    setPill('Preparing model', true);
    setProgress(0);
    progressLabel.textContent = 'Loading runtime…';
    progressDetail.textContent = 'Fetching wllama 4.1.0 from jsDelivr…';
    setupProgress.hidden = false;
    setupCancel.focus({ preventScroll: true });

    let local = null;
    let imported = false;
    try {
      // Chromium remembers a failed module fetch for the lifetime of the document,
      // so a retry after a failed CDN import uses a cache-busting query string.
      const mod = runtimeImportFailures === 0
        ? await import('https://cdn.jsdelivr.net/npm/@wllama/wllama@4.1.0/esm/index.js')
        : await import(`${RUNTIME.module}?retry=${runtimeImportFailures}`);
      imported = true;
      if (controller.signal.aborted || run !== setupRun) throw abortError();
      progressLabel.textContent = 'Preparing model…';
      progressDetail.textContent = 'Checking browser storage, then downloading if needed…';
      local = new mod.Wllama(
        { default: RUNTIME.wasm },
        { logger: mod.LoggerWithoutDebug, allowOffline: true, parallelDownloads: 3 }
      );
      wllama = local;
      if (controller.signal.aborted || run !== setupRun) throw abortError();
      await local.loadModelFromHF(
        { repo: MODEL.repo, file: MODEL.file },
        {
          n_ctx: 2048,
          signal: controller.signal,
          progressCallback: progress => {
            if (controller.signal.aborted || run !== setupRun || !progress || !progress.total) return;
            const loaded = Number(progress.loaded) || 0;
            const total = Number(progress.total) || 0;
            setProgress(Math.min(100, Math.round(loaded / total * 100)));
            if (loaded >= total) {
              progressLabel.textContent = 'Loading model into memory…';
              progressDetail.textContent = `${fmtMB(total)} ready · loading the model into memory…`;
            } else {
              progressLabel.textContent = 'Downloading model…';
              progressDetail.textContent = `${fmtMB(loaded)} of ${fmtMB(total)} · cached in this browser for next time`;
            }
          }
        }
      );
      if (controller.signal.aborted || run !== setupRun) throw abortError();

      setupController = null;
      ready = true;
      setProgress(100);
      setupProgress.hidden = true;
      setPill('Model loaded');
      consent.hidden = true;
      chat.hidden = false;
      resetWorkspace();
      prompt.focus({ preventScroll: true });
    } catch (error) {
      // Only exit the instance this run still owns (a newer run may exist).
      if (local && wllama === local) {
        wllama = null;
        try { await local.exit(); } catch { /* already stopped */ }
      }
      if (run !== setupRun || destroyed) return;
      setupController = null;
      ready = false;
      const aborted = isAbort(error, controller.signal);
      if (!imported && !aborted) runtimeImportFailures++;
      if (aborted) {
        setPill('Model off');
        showSetupActions('Setup cancelled.');
        setupStart.focus({ preventScroll: true });
      } else {
        failSetup('Setup failed: ' + messageOf(error) + '. Check your connection and try again.');
      }
    }
  }

  function cancelSetup() {
    const controller = setupController;
    if (!controller) return;
    setupRun++;
    setupController = null;
    controller.abort();
    const current = wllama;
    wllama = null;
    ready = false;
    if (current) {
      try { Promise.resolve(current.exit()).catch(() => { /* nothing to stop */ }); } catch { /* already stopped */ }
    }
    setPill('Model off');
    showSetupActions('Setup cancelled.');
    setupStart.focus({ preventScroll: true });
  }

  function declineSetup() {
    if (setupController) return;
    setPill('Model off');
    setupActions.hidden = true;
    setupNote.hidden = true;
    setupError.hidden = true;
    setupProgress.hidden = true;
    declinedBox.hidden = false;
    setupReopen.focus({ preventScroll: true });
  }

  function reopenSetup() {
    if (setupController) return;
    setPill('Model off');
    showSetupActions('Model not loaded.');
    setupStart.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- chat UI
  function resetHint() {
    promptHint.textContent = `${prompt.value.length} / ${MAX_CHARS} · Ctrl or ⌘ + Enter sends`;
  }

  function setControls(running) {
    busy = running;
    send.disabled = running;
    stop.hidden = !running;
    prompt.disabled = running;
    composer.classList.toggle('is-busy', running);
    for (const chip of chips) chip.disabled = running;
  }

  function resetWorkspace() {
    busy = false;
    thread.replaceChildren(empty);
    empty.hidden = false;
    history = [];
    prompt.value = '';
    prompt.disabled = false;
    send.disabled = false;
    stop.hidden = true;
    composer.classList.remove('is-busy');
    for (const chip of chips) chip.disabled = false;
    chatStatus.textContent = 'Ready.';
    resetHint();
  }

  function isNearBottom() {
    return thread.scrollHeight - thread.scrollTop - thread.clientHeight < 48;
  }

  function scrollThreadToEnd() {
    thread.scrollTop = thread.scrollHeight;
  }

  function setAgentText(ui, text) {
    const stick = isNearBottom();
    ui.text.textContent = text;
    if (stick) scrollThreadToEnd();
  }

  function addTurn(request) {
    empty.hidden = true;
    const user = h('div', { class: 'lc-user' },
      h('small', { class: 'lc-user-role', text: 'You' }),
      h('p', { class: 'lc-user-text', text: request })
    );
    const grid = h('div', { class: 'lc-agents' });
    const cards = {};
    for (const agent of AGENTS) {
      const state = h('span', { class: 'lc-state', text: 'Waiting' });
      const text = h('div', { class: 'lc-agent-text' });
      const meta = h('div', { class: 'lc-agent-meta' });
      const card = h('article', {
        class: 'lc-agent', 'data-agent': agent.id, 'data-state': 'waiting', 'aria-label': agent.name
      },
        h('div', { class: 'lc-agent-head' },
          h('span', { class: 'lc-role', text: agent.role }),
          state
        ),
        text,
        meta
      );
      grid.append(card);
      cards[agent.id] = { card, state, text, meta };
    }
    const article = h('article', { class: 'lc-turn' }, user, grid);
    thread.append(article);
    scrollThreadToEnd();
    return cards;
  }

  function markNotRun(ui, note) {
    ui.card.classList.remove('is-active', 'is-done');
    ui.card.classList.add('is-error');
    ui.card.dataset.state = 'stopped';
    ui.state.textContent = 'Stopped';
    setAgentText(ui, note);
    ui.meta.textContent = 'Not run';
  }

  function historyContext() {
    if (!history.length) return '';
    return history.slice(-2).map(turn => [
      `User: ${truncate(turn.prompt, 160)}`,
      `Plan: ${truncate(turn.planner, 200)}`,
      `Risk: ${truncate(turn.reviewer, 110)}`,
      `Check: ${truncate(turn.tester, 110)}`
    ].join('\n')).join('\n\n');
  }

  function buildPrompt(agentId, request, outputs, context) {
    const plan = outputs.planner || '(no plan text)';
    const review = outputs.reviewer || '(no reviewer note)';
    let text;
    if (agentId === 'planner') {
      text = `Request: ${request}`;
    } else if (agentId === 'reviewer') {
      text = `Request: ${request}\nPlan:\n${plan}`;
    } else {
      text = `Request: ${request}\nPlan:\n${plan}\nReviewer note:\n${review}`;
    }
    if (context) text += `\n\nEarlier conversation:\n${context}`;
    return text;
  }

  function finishRun() {
    setControls(false);
    resetHint();
    if (ready && !destroyed) prompt.focus({ preventScroll: true });
  }

  async function runTeam(raw) {
    if (!ready || busy || !wllama || destroyed) return;
    const request = String(raw ?? '').trim().slice(0, MAX_CHARS);
    if (!request) {
      chatStatus.textContent = 'Enter a request first.';
      prompt.focus({ preventScroll: true });
      return;
    }

    const run = ++chatRun;
    stopped = false;
    const controller = new AbortController();
    chatController = controller;
    const signal = controller.signal;

    setControls(true);
    prompt.value = '';
    resetHint();
    chatStatus.textContent = 'Planner is writing…';
    const cards = addTurn(request);
    const outputs = { planner: '', reviewer: '', tester: '' };
    const context = historyContext();
    const started = performance.now();
    let failed = '';

    for (const agent of AGENTS) {
      if (run !== chatRun || destroyed) return;
      const ui = cards[agent.id];
      if (stopped || signal.aborted) {
        markNotRun(ui, 'Stopped before this role ran.');
        continue;
      }
      const model = wllama;
      if (!model) {
        markNotRun(ui, 'Stopped before this role ran.');
        continue;
      }
      ui.card.dataset.state = 'writing';
      ui.card.classList.add('is-active');
      ui.state.textContent = 'Writing…';
      chatStatus.textContent = `${agent.name} is writing…`;
      const agentStart = performance.now();
      let accumulated = '';

      try {
        await model.createChatCompletion({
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
            if (run !== chatRun || destroyed || stopped || signal.aborted) return;
            const delta = chunk?.choices?.[0]?.delta?.content ?? '';
            if (!delta) return;
            accumulated += delta;
            setAgentText(ui, accumulated.trimStart());
          }
        });
        if (run !== chatRun || destroyed) return;
        const elapsed = ((performance.now() - agentStart) / 1000).toFixed(1) + ' s';
        ui.card.classList.remove('is-active');
        if (stopped || signal.aborted) {
          ui.card.classList.add('is-error');
          ui.card.dataset.state = 'stopped';
          ui.state.textContent = 'Stopped';
          setAgentText(ui, accumulated.trim() || 'Stopped before any text was returned.');
          ui.meta.textContent = elapsed;
        } else {
          const finalText = accumulated.trim();
          outputs[agent.id] = finalText;
          ui.card.classList.add('is-done');
          ui.card.dataset.state = 'done';
          ui.state.textContent = 'Done';
          setAgentText(ui, finalText || '(The model returned no text for this role.)');
          ui.meta.textContent = elapsed;
        }
      } catch (error) {
        if (run !== chatRun || destroyed) return;
        const elapsed = ((performance.now() - agentStart) / 1000).toFixed(1) + ' s';
        const aborted = stopped || signal.aborted || isAbort(error);
        ui.card.classList.remove('is-active');
        ui.card.classList.add('is-error');
        if (aborted) {
          ui.card.dataset.state = 'stopped';
          ui.state.textContent = 'Stopped';
          setAgentText(ui, accumulated.trim() || 'Stopped before any text was returned.');
          ui.meta.textContent = elapsed;
        } else {
          failed = `${agent.name} could not finish: ${messageOf(error)}`;
          ui.card.dataset.state = 'error';
          ui.state.textContent = 'Error';
          setAgentText(ui, accumulated.trim() || 'No response.');
          ui.meta.textContent = messageOf(error);
          break;
        }
      }
    }

    if (run !== chatRun || destroyed) return;

    if (failed) {
      chatStatus.textContent = failed;
      for (const agent of AGENTS) {
        const ui = cards[agent.id];
        if (ui.card.dataset.state === 'waiting') markNotRun(ui, 'Not run because an earlier role failed.');
      }
    } else if (stopped || signal.aborted) {
      chatStatus.textContent = 'Stopped. Edit the request or send another.';
    } else {
      history.push({
        prompt: request,
        planner: outputs.planner,
        reviewer: outputs.reviewer,
        tester: outputs.tester
      });
      if (history.length > 2) history = history.slice(-2);
      chatStatus.textContent = `Team finished in ${((performance.now() - started) / 1000).toFixed(1)} s.`;
    }
    if (chatController === controller) chatController = null;
    finishRun();
  }

  async function unloadModel() {
    if (destroyed) return;
    if (busy) {
      stopped = true;
      chatController?.abort();
    }
    chatRun++;
    chatController = null;
    await teardownModel();
    if (destroyed) return;
    resetWorkspace();
    chat.hidden = true;
    consent.hidden = false;
    setPill('Model off');
    showSetupActions('Model unloaded. It stays cached in your browser, so setup loads it again quickly.');
    setupStart.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- events
  setupStart.addEventListener('click', startSetup);
  errorRetry.addEventListener('click', startSetup);
  setupSkip.addEventListener('click', declineSetup);
  setupReopen.addEventListener('click', reopenSetup);
  setupCancel.addEventListener('click', cancelSetup);
  unload.addEventListener('click', unloadModel);

  prompt.addEventListener('input', resetHint);
  prompt.addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      if (!busy) composer.requestSubmit();
    }
  });
  composer.addEventListener('submit', event => {
    event.preventDefault();
    if (busy) return;
    runTeam(prompt.value);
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
      prompt.focus({ preventScroll: true });
    });
  }

  const onPageHide = () => {
    const current = wllama;
    wllama = null;
    ready = false;
    if (current) {
      try { Promise.resolve(current.exit()).catch(() => { /* page is going away */ }); } catch { /* ignore */ }
    }
  };
  addEventListener('pagehide', onPageHide);

  resetHint();

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      setupRun++;
      chatRun++;
      setupController?.abort();
      setupController = null;
      chatController?.abort();
      chatController = null;
      const current = wllama;
      wllama = null;
      ready = false;
      busy = false;
      if (current) {
        try { Promise.resolve(current.exit()).catch(() => { /* tearing down */ }); } catch { /* ignore */ }
      }
      removeEventListener('pagehide', onPageHide);
      root.remove();
    }
  };
}
