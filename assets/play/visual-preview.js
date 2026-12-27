// FMZBL Lab - Fresco Script visual preview renderer.
// Renders a normalized visual document using DOM APIs only (no HTML strings,
// no eval). All user/template data reaches the page through textContent and
// form control properties.

const TONES = new Set(['ok', 'warn', 'bad', 'neutral']);
const FIELD_TYPES = new Set(['text', 'select', 'toggle']);
const PANEL_TYPES = new Set(['checklist', 'bars', 'table', 'form', 'timeline', 'log']);
const STYLE_HREF = new URL('./visual-preview.css', import.meta.url).href;

let instanceCounter = 0;

// ---- Small defensive helpers -------------------------------------------------

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asString(value) {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return '';
}

function asOptionalString(value) {
  if (typeof value === 'string') return value.trim() ? value : undefined;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

function asTone(value, fallback = 'neutral') {
  return typeof value === 'string' && TONES.has(value) ? value : fallback;
}

function asBool(value) {
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === '1' || value === 1) return true;
  if (value === 'false' || value === '0' || value === 0 || value === '' || value == null) return false;
  return Boolean(value);
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function normalizeAction(raw) {
  if (!isObject(raw)) return null;
  const id = asString(raw.id).trim();
  if (!id) return null;
  const label = asString(raw.label).trim() || id;
  return { id, label, primary: raw.primary === true };
}

function normalizeActions(raw) {
  return asArray(raw).map(normalizeAction).filter(Boolean);
}

function normalizeField(raw) {
  if (!isObject(raw)) return null;
  const id = asString(raw.id).trim();
  if (!id) return null;
  const label = asString(raw.label).trim() || id;
  let type = FIELD_TYPES.has(raw.type) ? raw.type : 'text';
  const hint = asOptionalString(raw.hint);
  if (type === 'toggle') {
    return { id, label, type, value: asBool(raw.value), hint };
  }
  if (type === 'select') {
    const options = asArray(raw.options).map((option) => asString(option)).filter((option) => option !== '');
    let value = asString(raw.value);
    if (options.length === 0) {
      options.push(value);
    } else if (value === '') {
      value = options[0];
    } else if (!options.includes(value)) {
      options.push(value);
    }
    return { id, label, type, value, options, hint };
  }
  type = 'text';
  const value = typeof raw.value === 'string' ? raw.value : asString(raw.value);
  return { id, label, type, value, hint };
}

function normalizePanel(raw) {
  if (!isObject(raw) || !PANEL_TYPES.has(raw.type)) return null;
  const type = raw.type;
  const title = asString(raw.title).trim() || defaultPanelTitle(type);

  if (type === 'checklist') {
    const items = asArray(raw.items)
      .map((item) => {
        if (!isObject(item)) return null;
        const label = asString(item.label).trim();
        if (!label) return null;
        return {
          label: asString(item.label),
          detail: asOptionalString(item.detail),
          status: asTone(item.status)
        };
      })
      .filter(Boolean);
    return { type, title, items };
  }

  if (type === 'bars') {
    const labels = asArray(raw.labels);
    const values = asArray(raw.values);
    const pairs = [];
    const count = Math.min(labels.length, values.length);
    for (let i = 0; i < count; i += 1) {
      const label = asString(labels[i]);
      if (!label.trim()) continue;
      const numeric = typeof values[i] === 'number' ? values[i] : Number(values[i]);
      if (!Number.isFinite(numeric)) continue;
      pairs.push({ label, value: Math.max(0, Math.round(numeric)) });
    }
    const unit = asOptionalString(raw.unit);
    return { type, title, pairs, unit };
  }

  if (type === 'table') {
    const columns = asArray(raw.columns).map((column) => asString(column));
    if (columns.length === 0) return null;
    const rows = asArray(raw.rows)
      .filter((row) => Array.isArray(row))
      .map((row) => columns.map((_, index) => {
        const cell = row[index];
        if (typeof cell === 'number' && Number.isFinite(cell)) {
          return { text: String(cell), numeric: true };
        }
        return { text: asString(cell), numeric: false };
      }));
    const numericColumns = columns.map((_, index) =>
      rows.length > 0 && rows.every((row) => row[index].numeric));
    return { type, title, columns, rows, numericColumns };
  }

  if (type === 'form') {
    return {
      type,
      title,
      fields: asArray(raw.fields).map(normalizeField).filter(Boolean),
      actions: normalizeActions(raw.actions)
    };
  }

  if (type === 'timeline') {
    const items = asArray(raw.items)
      .map((item) => {
        if (!isObject(item)) return null;
        const time = asString(item.time);
        const heading = asString(item.title);
        if (!time.trim() && !heading.trim()) return null;
        return {
          time,
          title: heading,
          detail: asOptionalString(item.detail),
          tone: asTone(item.tone)
        };
      })
      .filter(Boolean);
    return { type, title, items };
  }

  // log
  const lines = asArray(raw.lines).map((line) => asString(line));
  return { type, title, lines };
}

function defaultPanelTitle(type) {
  switch (type) {
    case 'checklist': return 'Checklist';
    case 'bars': return 'Bars';
    case 'table': return 'Table';
    case 'form': return 'Form';
    case 'timeline': return 'Timeline';
    case 'log': return 'Log';
    default: return 'Panel';
  }
}

// Returns a normalized document or null when the value is not a usable visual
// document.
function normalizeDoc(input) {
  let raw = input;
  // Accept a document object, its JSON text, or a quoted JSON string as
  // returned by the Fresco Script worker before decoding.
  for (let attempt = 0; attempt < 2 && typeof raw === 'string'; attempt += 1) {
    try {
      raw = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!isObject(raw)) return null;
  if (!Array.isArray(raw.panels)) return null;

  const title = asString(raw.title).trim() || 'Untitled visual';
  const subtitle = asString(raw.subtitle);

  let metricBadge = null;
  if (isObject(raw.badge)) {
    const badgeText = asString(raw.badge.text).trim();
    if (badgeText) metricBadge = { text: badgeText, tone: asTone(raw.badge.tone) };
  }

  const metrics = asArray(raw.metrics)
    .map((metric) => {
      if (!isObject(metric)) return null;
      const label = asString(metric.label).trim();
      if (!label) return null;
      const value = asString(metric.value);
      const delta = asOptionalString(metric.delta);
      const tone = typeof metric.tone === 'string' && TONES.has(metric.tone) ? metric.tone : undefined;
      return { label, value: value === '' ? '-' : value, delta, tone };
    })
    .filter(Boolean);

  const panels = raw.panels.map(normalizePanel).filter(Boolean);
  const actions = normalizeActions(raw.actions);

  if (panels.length === 0 && metrics.length === 0) return null;

  return { title, subtitle, badge: metricBadge, metrics, panels, actions };
}

// ---- DOM helpers -------------------------------------------------------------

function make(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const TONE_LABELS = { ok: 'Passed', warn: 'Warning', bad: 'Failed', neutral: 'Note' };
const TONE_GLYPHS = { ok: '\u2713', warn: '!', bad: '\u00d7', neutral: '\u2022' };

function toneClass(node, tone, prefix = 'vp-tone-') {
  if (tone && TONES.has(tone)) node.classList.add(prefix + tone);
  return node;
}

// ---- Renderers ---------------------------------------------------------------

function renderBadge(doc, badge) {
  const node = toneClass(make(doc, 'span', 'vp-badge'), badge.tone);
  node.append(make(doc, 'span', 'vp-badge-text', badge.text));
  return node;
}

function renderActionButtons(doc, actions) {
  const group = make(doc, 'div', 'vp-actions');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'Actions');
  for (const action of actions) {
    const button = make(doc, 'button', 'vp-btn' + (action.primary ? ' vp-btn-primary' : ''), action.label);
    button.type = 'button';
    button.dataset.vpAction = action.id;
    group.append(button);
  }
  return group;
}

function renderHead(doc, data, uid) {
  const head = make(doc, 'header', 'vp-head');
  const main = make(doc, 'div', 'vp-head-main');
  const title = make(doc, 'h3', 'vp-title', data.title);
  title.id = `${uid}-title`;
  main.append(title);
  if (data.subtitle) main.append(make(doc, 'p', 'vp-subtitle', data.subtitle));
  head.append(main);

  const side = make(doc, 'div', 'vp-head-side');
  if (data.badge) side.append(renderBadge(doc, data.badge));
  if (data.actions.length > 0) side.append(renderActionButtons(doc, data.actions));
  if (side.childNodes.length > 0) head.append(side);
  return head;
}

function renderMetrics(doc, metrics) {
  const list = make(doc, 'dl', 'vp-metrics');
  list.setAttribute('aria-label', 'Key metrics');
  for (const metric of metrics) {
    const card = make(doc, 'div', 'vp-metric' + (metric.tone ? ' vp-tone-' + metric.tone : ''));
    card.append(make(doc, 'dt', 'vp-metric-label', metric.label));
    card.append(make(doc, 'dd', 'vp-metric-value', metric.value));
    if (metric.delta) {
      const delta = make(doc, 'dd', 'vp-metric-delta');
      delta.append(make(doc, 'span', 'vp-metric-dot'));
      delta.append(make(doc, 'span', 'vp-metric-delta-text', metric.delta));
      card.append(delta);
    }
    list.append(card);
  }
  return list;
}

function panelShell(doc, type, title, headingId) {
  const section = make(doc, 'section', `vp-panel vp-panel-${type}`);
  section.setAttribute('aria-labelledby', headingId);
  const heading = make(doc, 'h4', 'vp-panel-title', title);
  heading.id = headingId;
  section.append(heading);
  return section;
}

function renderChecklist(doc, panel, section, headingId) {
  if (panel.items.length === 0) {
    section.append(make(doc, 'p', 'vp-empty', 'No checklist items.'));
    return;
  }
  const list = make(doc, 'ul', 'vp-checklist');
  for (const item of panel.items) {
    const row = toneClass(make(doc, 'li', 'vp-check'), item.status);
    const icon = make(doc, 'span', 'vp-check-icon', TONE_GLYPHS[item.status] || TONE_GLYPHS.neutral);
    icon.setAttribute('aria-hidden', 'true');
    row.append(icon);
    const body = make(doc, 'div', 'vp-check-body');
    const label = make(doc, 'span', 'vp-check-label');
    label.append(make(doc, 'span', 'vp-sr-only', `${TONE_LABELS[item.status] || 'Note'}: `));
    label.append(make(doc, 'span', '', item.label));
    body.append(label);
    if (item.detail) body.append(make(doc, 'span', 'vp-check-detail', item.detail));
    row.append(body);
    list.append(row);
  }
  section.append(list);
}

function renderBars(doc, panel, section) {
  if (panel.pairs.length === 0) {
    section.append(make(doc, 'p', 'vp-empty', 'No data to chart.'));
    return;
  }
  const max = panel.pairs.reduce((best, pair) => Math.max(best, pair.value), 0);
  const list = make(doc, 'ul', 'vp-bars');
  list.setAttribute('aria-label', panel.title);
  for (const pair of panel.pairs) {
    const unitSuffix = panel.unit ? ` ${panel.unit}` : '';
    const valueText = `${pair.value}${unitSuffix}`;
    const row = make(doc, 'li', 'vp-bar-row');
    const label = make(doc, 'span', 'vp-bar-label', pair.label);
    const track = make(doc, 'span', 'vp-bar-track');
    const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'vp-bar-fill' + (pair.value === max && max > 0 ? ' vp-bar-max' : ''));
    svg.setAttribute('viewBox', '0 0 100 10');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `${pair.label}: ${valueText}`);
    svg.setAttribute('focusable', 'false');
    const rect = doc.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rect.setAttribute('x', '0');
    rect.setAttribute('y', '0');
    rect.setAttribute('height', '10');
    const width = max > 0 ? (pair.value / max) * 100 : 0;
    rect.setAttribute('width', String(Math.max(0, Math.min(100, width))));
    svg.append(rect);
    track.append(svg);
    const value = make(doc, 'span', 'vp-bar-value', valueText);
    row.append(label, value, track);
    list.append(row);
  }
  section.append(list);
}

function renderTable(doc, panel, section) {
  if (panel.rows.length === 0) {
    section.append(make(doc, 'p', 'vp-empty', 'No rows to show.'));
    return;
  }
  const wrap = make(doc, 'div', 'vp-table-wrap');
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', `${panel.title} table`);
  wrap.tabIndex = 0;
  const table = make(doc, 'table', 'vp-table');
  const caption = make(doc, 'caption', 'vp-sr-only', panel.title);
  table.append(caption);

  const thead = make(doc, 'thead');
  const headRow = make(doc, 'tr');
  panel.columns.forEach((column, index) => {
    const th = make(doc, 'th', panel.numericColumns[index] ? 'vp-num' : '', column);
    th.scope = 'col';
    headRow.append(th);
  });
  thead.append(headRow);
  table.append(thead);

  const tbody = make(doc, 'tbody');
  for (const row of panel.rows) {
    const tr = make(doc, 'tr');
    row.forEach((cell, index) => {
      const td = make(doc, 'td', panel.numericColumns[index] ? 'vp-num' : '', cell.text);
      if (index === 0) td.classList.add('vp-cell-first');
      tr.append(td);
    });
    tbody.append(tr);
  }
  table.append(tbody);
  wrap.append(table);
  section.append(wrap);
}

function renderForm(doc, panel, section, headingId, uid, panelIndex) {
  const form = make(doc, 'div', 'vp-form');
  form.setAttribute('role', 'group');
  form.setAttribute('aria-labelledby', headingId);
  if (panel.fields.length === 0) {
    form.append(make(doc, 'p', 'vp-empty', 'No fields in this form.'));
  }

  panel.fields.forEach((field, fieldIndex) => {
    const fieldId = `${uid}-p${panelIndex}-f${fieldIndex}`;
    const hintId = field.hint ? `${fieldId}-hint` : '';
    const wrap = make(doc, 'div', 'vp-field vp-field-' + field.type);

    if (field.type === 'toggle') {
      const label = make(doc, 'label', 'vp-toggle');
      label.htmlFor = fieldId;
      const input = make(doc, 'input', 'vp-toggle-input');
      input.type = 'checkbox';
      input.id = fieldId;
      input.checked = field.value;
      input.dataset.vpField = field.id;
      input.dataset.vpFieldType = 'toggle';
      if (hintId) input.setAttribute('aria-describedby', hintId);
      label.append(input);
      const track = make(doc, 'span', 'vp-toggle-track');
      track.setAttribute('aria-hidden', 'true');
      label.append(track);
      label.append(make(doc, 'span', 'vp-toggle-label', field.label));
      wrap.append(label);
    } else if (field.type === 'select') {
      const label = make(doc, 'label', 'vp-field-label', field.label);
      label.htmlFor = fieldId;
      const select = make(doc, 'select', 'vp-select');
      select.id = fieldId;
      select.dataset.vpField = field.id;
      select.dataset.vpFieldType = 'select';
      if (hintId) select.setAttribute('aria-describedby', hintId);
      for (const optionText of field.options) {
        const option = make(doc, 'option', '', optionText);
        option.value = optionText;
        select.append(option);
      }
      select.value = field.value;
      wrap.append(label, select);
    } else {
      const label = make(doc, 'label', 'vp-field-label', field.label);
      label.htmlFor = fieldId;
      const input = make(doc, 'input', 'vp-input');
      input.type = 'text';
      input.id = fieldId;
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.dataset.vpField = field.id;
      input.dataset.vpFieldType = 'text';
      if (hintId) input.setAttribute('aria-describedby', hintId);
      input.value = field.value;
      wrap.append(label, input);
    }

    if (field.hint) {
      const hint = make(doc, 'p', 'vp-field-hint', field.hint);
      hint.id = hintId;
      wrap.append(hint);
    }
    form.append(wrap);
  });

  if (panel.actions.length > 0) {
    const actions = make(doc, 'div', 'vp-form-actions');
    for (const action of panel.actions) {
      const button = make(doc, 'button', 'vp-btn' + (action.primary ? ' vp-btn-primary' : ''), action.label);
      button.type = 'button';
      button.dataset.vpAction = action.id;
      actions.append(button);
    }
    form.append(actions);
  }
  section.append(form);
}

function renderTimeline(doc, panel, section) {
  if (panel.items.length === 0) {
    section.append(make(doc, 'p', 'vp-empty', 'No timeline events.'));
    return;
  }
  const list = make(doc, 'ol', 'vp-timeline');
  for (const item of panel.items) {
    const row = toneClass(make(doc, 'li', 'vp-event'), item.tone);
    row.append(make(doc, 'span', 'vp-event-time', item.time));
    const marker = make(doc, 'span', 'vp-event-marker');
    marker.setAttribute('aria-hidden', 'true');
    row.append(marker);
    const body = make(doc, 'div', 'vp-event-body');
    body.append(make(doc, 'p', 'vp-event-title', item.title));
    if (item.detail) body.append(make(doc, 'p', 'vp-event-detail', item.detail));
    row.append(body);
    list.append(row);
  }
  section.append(list);
}

function renderLog(doc, panel, section) {
  if (panel.lines.length === 0) {
    section.append(make(doc, 'p', 'vp-empty', 'No log output.'));
    return;
  }
  const log = make(doc, 'div', 'vp-log');
  log.setAttribute('role', 'log');
  log.setAttribute('aria-label', panel.title);
  log.tabIndex = 0;
  for (const line of panel.lines) {
    log.append(make(doc, 'p', 'vp-log-line', line));
  }
  section.append(log);
}

function renderPanel(doc, panel, index, uid) {
  const headingId = `${uid}-p${index}-title`;
  const section = panelShell(doc, panel.type, panel.title, headingId);
  switch (panel.type) {
    case 'checklist':
      renderChecklist(doc, panel, section);
      break;
    case 'bars':
      renderBars(doc, panel, section);
      break;
    case 'table':
      renderTable(doc, panel, section);
      break;
    case 'form':
      renderForm(doc, panel, section, headingId, uid, index);
      break;
    case 'timeline':
      renderTimeline(doc, panel, section);
      break;
    case 'log':
      renderLog(doc, panel, section);
      break;
    default:
      break;
  }
  return section;
}

function renderFallback(doc, title, message) {
  const root = make(doc, 'div', 'vp-root vp-fallback');
  root.setAttribute('role', 'status');
  root.append(make(doc, 'p', 'vp-fallback-title', title));
  root.append(make(doc, 'p', 'vp-fallback-text', message));
  return root;
}

function ensureStyles(doc) {
  if (!doc || !doc.head) return;
  if (doc.querySelector('link[data-vp-styles], link[href*="visual-preview.css"]')) return;
  const link = doc.createElement('link');
  link.rel = 'stylesheet';
  link.href = STYLE_HREF;
  link.setAttribute('data-vp-styles', '');
  doc.head.append(link);
}

// ---- Public API --------------------------------------------------------------

/**
 * Render a visual document into `container`, replacing its current content.
 *
 * @param {Element} container
 * @param {object|string} doc - visual document object or its JSON text
 * @param {{onAction?: (actionId: string, fields: Record<string, string|boolean>) => void}} [handlers]
 */
export function renderVisual(container, doc, handlers = {}) {
  if (!container || typeof container.appendChild !== 'function') {
    throw new TypeError('renderVisual: container must be a DOM element');
  }
  const ownerDoc = container.ownerDocument || document;
  ensureStyles(ownerDoc);

  const callbacks = isObject(handlers) ? handlers : {};
  const data = normalizeDoc(doc);

  if (!data) {
    const fallback = renderFallback(
      ownerDoc,
      'Visual preview unavailable',
      'The program result is not a visual document. Return JSON with a title, panels and optional metrics.'
    );
    if (typeof container.replaceChildren === 'function') container.replaceChildren(fallback);
    else {
      while (container.firstChild) container.removeChild(container.firstChild);
      container.appendChild(fallback);
    }
    return;
  }

  instanceCounter += 1;
  const uid = `vp-${instanceCounter}`;

  const root = make(ownerDoc, 'section', 'vp-root');
  root.setAttribute('aria-labelledby', `${uid}-title`);

  root.append(renderHead(ownerDoc, data, uid));
  if (data.metrics.length > 0) root.append(renderMetrics(ownerDoc, data.metrics));

  const panels = make(ownerDoc, 'div', 'vp-panels');
  data.panels.forEach((panel, index) => {
    panels.append(renderPanel(ownerDoc, panel, index, uid));
  });
  if (data.panels.length === 0) {
    panels.append(make(ownerDoc, 'p', 'vp-empty', 'No panels to display.'));
  }
  root.append(panels);

  // Wire every action button (top-level and form-level) to the callback.
  const buttons = root.querySelectorAll('button[data-vp-action]');
  buttons.forEach((button) => {
    button.addEventListener('click', () => {
      const actionId = button.dataset.vpAction;
      if (typeof callbacks.onAction !== 'function') return;
      const fields = collectFields(container);
      try {
        const result = callbacks.onAction(actionId, fields);
        if (result && typeof result.catch === 'function') {
          result.catch((error) => console.error('visual-preview action failed', error));
        }
      } catch (error) {
        console.error('visual-preview action failed', error);
      }
    });
  });

  if (typeof container.replaceChildren === 'function') container.replaceChildren(root);
  else {
    while (container.firstChild) container.removeChild(container.firstChild);
    container.appendChild(root);
  }
}

/**
 * Read the current visual form values from a rendered container.
 * Text and select controls return strings; toggles return booleans.
 *
 * @param {Element} container
 * @returns {Record<string, string|boolean>}
 */
export function collectFields(container) {
  const fields = {};
  if (!container || typeof container.querySelectorAll !== 'function') return fields;
  const nodes = container.querySelectorAll('[data-vp-field]');
  nodes.forEach((node) => {
    const id = node.getAttribute('data-vp-field');
    if (!id) return;
    const type = node.getAttribute('data-vp-field-type');
    let value;
    if (type === 'toggle') value = Boolean(node.checked);
    else value = typeof node.value === 'string' ? node.value : '';
    Object.defineProperty(fields, id, {
      value,
      enumerable: true,
      writable: true,
      configurable: true
    });
  });
  return fields;
}
