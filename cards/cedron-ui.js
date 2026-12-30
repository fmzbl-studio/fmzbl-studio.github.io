// Generic Cedron UI-tree host renderer. It owns only browser painting and
// event forwarding; all Cards/CA layout, labels, colors and canvas commands
// come from pure-Cedron UI trees.
const STYLE = `
.ce-dialog{width:min(97vw,1240px);max-width:none;max-height:96dvh;padding:0;border:1px solid var(--line,#dfe5dc);border-radius:18px;background:var(--paper,#fffefa);color:var(--ink,#203f36);overflow:auto;font:14px/1.45 Tight,system-ui,sans-serif}
.ce-dialog::backdrop{background:#11251d99}
.ce-shell{position:relative;padding:18px 22px 26px}
.ce-close{position:absolute;top:12px;right:14px;border:1px solid var(--line,#dfe5dc);border-radius:20px;padding:4px 10px;background:transparent;color:inherit;cursor:pointer;font:inherit;font-size:12px}
.ce-root{display:flex;flex-direction:column;gap:10px}
.ce-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.ce-group{display:flex;flex-direction:column;gap:6px}
.ce-card{border:1px solid var(--line,#dfe5dc);border-radius:10px;padding:10px 12px;background:#f6f8f2}
body.dark .ce-card{background:#142936}
.ce-columns{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px;align-items:start}
.ce-heading{font:26px/1.2 Georgia,serif;letter-spacing:-.5px;margin:0}
.ce-strong{font-weight:650}.ce-small{font-size:12px;color:var(--muted,#586c64)}.ce-label{font-size:13px}
.ce-badge{display:inline-block;border-radius:20px;padding:2px 8px;font-size:11px;border:1px solid currentColor}
.ce-badge.success{color:#1f6b45}.ce-badge.warning{color:#8a5a00}.ce-badge.danger{color:#a13f21}.ce-badge.info{color:#245b83}.ce-badge.neutral{color:var(--muted,#586c64)}
.ce-color{display:inline-flex;align-items:center;gap:5px;font-size:11px;color:var(--muted)}
.ce-swatch{width:14px;height:14px;border-radius:3px;border:1px solid #0002;display:inline-block}
.ce-btn,.ce-select,.ce-slider{font:inherit;border:1px solid #cfd9cf;border-radius:8px;padding:5px 9px;background:var(--paper,#fffefa);color:inherit}
.ce-btn{cursor:pointer}.ce-btn:hover{background:#e5ece1}.ce-btn[aria-pressed=true]{background:#d8e7d4;border-color:#397561}
.ce-select{border-radius:8px;max-width:180px}.ce-slider{width:min(100%,420px);padding:0}
.ce-field{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--muted)}
.ce-canvas{display:block;width:100%;max-width:720px;height:auto;border-radius:10px;border:1px solid var(--line,#dfe5dc);background:#071722;cursor:pointer;outline:none}
.ce-canvas:focus-visible{outline:2px solid #dc7755}
.ce-collapsible{border:1px solid var(--line,#dfe5dc);border-radius:10px;padding:7px 10px}
.ce-collapsible>summary{cursor:pointer;font-size:13px;font-weight:600}
.ce-collapsible[open]>summary{margin-bottom:8px}
.ce-loading{font-size:13px;color:var(--muted);padding:18px}
.ce-loading::before{content:"";display:inline-block;width:11px;height:11px;margin-right:7px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;vertical-align:-1px;animation:ce-spin .7s linear infinite}
@keyframes ce-spin{to{transform:rotate(360deg)}}
body.dark .ce-dialog{background:#101f2b;color:#f5efe0;border-color:#ffffff24}
body.dark .ce-btn,body.dark .ce-select{background:#142936;color:#f5efe0;border-color:#ffffff36}
body.dark .ce-btn:hover,body.dark .ce-btn[aria-pressed=true]{background:#24483f}
body.dark .ce-small,body.dark .ce-field,body.dark .ce-color{color:#9fb3ba}
`;
let styleAdded = false;
function ensureStyle(doc) {
  if (styleAdded || !doc?.head) return;
  const style = doc.createElement('style');
  style.dataset.cedronUi = '';
  style.textContent = STYLE;
  doc.head.append(style);
  styleAdded = true;
}
const text = v => v == null ? '' : String(v);
const arr = v => Array.isArray(v) ? v : [];
function node(doc, tag, cls, value) {
  const el = doc.createElement(tag);
  if (cls) el.className = cls;
  if (value !== undefined) el.textContent = text(value);
  return el;
}
function colorAlpha(hex) { return /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(hex || '') ? hex : '#888'; }
function drawCanvas(canvas, width, height, commands, onEvent, eventName) {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  canvas.style.aspectRatio = `${width} / ${height}`;
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  const hits = [];
  let selected = null;
  for (const raw of arr(commands)) {
    if (!Array.isArray(raw)) continue;
    const [kind, ...a] = raw;
    if (kind === 'rect') { ctx.fillStyle = colorAlpha(a[4]); ctx.fillRect(+a[0], +a[1], +a[2], +a[3]); }
    else if (kind === 'path') {
      const [lineWidth, color, ...pts] = a;
      ctx.strokeStyle = colorAlpha(color); ctx.lineWidth = +lineWidth || 1;
      ctx.beginPath();
      for (let i = 0; i + 1 < pts.length; i += 2) {
        const x = +pts[i], y = +pts[i + 1];
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    } else if (kind === 'circle') {
      ctx.fillStyle = colorAlpha(a[3]); ctx.beginPath(); ctx.arc(+a[0], +a[1], +a[2], 0, Math.PI * 2); ctx.fill();
    } else if (kind === 'text') {
      ctx.fillStyle = colorAlpha(a[3]); ctx.font = `${+a[2] || 10}px Tight, system-ui, sans-serif`;
      ctx.fillText(text(a[4]), +a[0], +a[1]);
    } else if (kind === 'hit') {
      hits.push({ id: text(a[0]), x: +a[1], y: +a[2], w: +a[3], h: +a[4] });
    }
  }
  if (!eventName) return;
  const send = value => onEvent(eventName, value);
  const point = ev => {
    const rect = canvas.getBoundingClientRect();
    return { x: (ev.clientX - rect.left) * width / rect.width, y: (ev.clientY - rect.top) * height / rect.height };
  };
  const hitFor = p => [...hits].reverse().find(h => p.x >= h.x && p.x <= h.x + h.w && p.y >= h.y && p.y <= h.y + h.h)?.id;
  let dragging = false;
  canvas.tabIndex = 0;
  canvas.addEventListener('pointerdown', ev => {
    const p = point(ev); dragging = true; selected = hitFor(p); canvas.focus();
    const hit = selected ? ' ' + selected : '';
    send(`click ${Math.round(p.x)} ${Math.round(p.y)}${hit}`);
  });
  canvas.addEventListener('pointerup', ev => { if (!dragging) return; dragging = false; const p = point(ev); send(`release ${Math.round(p.x)} ${Math.round(p.y)}${selected ? ' ' + selected : ''}`); });
  canvas.addEventListener('pointermove', ev => { if (!dragging) return; const p = point(ev); send(`drag ${Math.round(p.x)} ${Math.round(p.y)}${selected ? ' ' + selected : ''}`); });
  canvas.addEventListener('keydown', ev => {
    const keys = ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','Enter','Space'];
    if (keys.includes(ev.key)) { ev.preventDefault(); send(`key ${ev.key}`); }
  });
}
function renderNode(doc, value, onEvent) {
  if (!Array.isArray(value) || !value.length) return doc.createTextNode('');
  const [tag, ...args] = value;
  switch (tag) {
    case 'desktop': { const el = node(doc, 'div', 'ce-root'); for (const child of args) el.append(renderNode(doc, child, onEvent)); return el; }
    case 'refresh': return doc.createTextNode('');
    case 'row': { const el = node(doc, 'div', 'ce-row'); for (const child of args) el.append(renderNode(doc, child, onEvent)); return el; }
    case 'group': { const el = node(doc, 'div', 'ce-group'); for (const child of args) el.append(renderNode(doc, child, onEvent)); return el; }
    case 'columns': { const el = node(doc, 'div', 'ce-columns'); for (const child of args) el.append(renderNode(doc, child, onEvent)); return el; }
    case 'card': { const el = node(doc, 'section', 'ce-card'); for (const child of args) el.append(renderNode(doc, child, onEvent)); return el; }
    case 'heading': return node(doc, 'h2', 'ce-heading', args[0]);
    case 'strong': return node(doc, 'strong', 'ce-strong', args[0]);
    case 'label': case 'markdown': case 'code-block': return node(doc, 'div', 'ce-label', args.join(' '));
    case 'small': return node(doc, 'small', 'ce-small', args[0]);
    case 'code': return node(doc, 'code', '', args[0]);
    case 'badge': { const el = node(doc, 'span', 'ce-badge ' + text(args[0]), args[1]); return el; }
    case 'color': {
      const el = node(doc, 'span', 'ce-color');
      const sw = node(doc, 'span', 'ce-swatch');
      sw.style.background = colorAlpha(text(args[0]));
      el.append(sw, node(doc, 'span', '', args[1]));
      return el;
    }
    case 'button': {
      const el = node(doc, 'button', 'ce-btn', args[1] || args[0]);
      el.type = 'button'; el.addEventListener('click', () => onEvent(text(args[0]), ''));
      return el;
    }
    case 'select': {
      const [event, label, current, ...options] = args;
      const wrap = node(doc, 'label', 'ce-field');
      wrap.append(node(doc, 'span', '', label));
      const sel = node(doc, 'select', 'ce-select');
      for (const option of options) { const o = node(doc, 'option', '', option); o.value = text(option); sel.append(o); }
      sel.value = text(current);
      sel.addEventListener('change', () => onEvent(text(event), sel.value));
      wrap.append(sel);
      return wrap;
    }
    case 'toggle': {
      const [event, label, state] = args;
      const el = node(doc, 'button', 'ce-btn', label);
      el.type = 'button'; el.setAttribute('aria-pressed', String(state === true || state === 'true'));
      el.addEventListener('click', () => onEvent(text(event), el.getAttribute('aria-pressed') === 'true' ? 'false' : 'true'));
      return el;
    }
    case 'slider': {
      const [event, label, min, max, current] = args;
      const wrap = node(doc, 'label', 'ce-field');
      wrap.append(node(doc, 'span', '', label));
      const input = node(doc, 'input', 'ce-slider'); input.type = 'range'; input.min = text(min); input.max = text(max); input.value = text(current);
      input.addEventListener('change', () => onEvent(text(event), input.value));
      wrap.append(input);
      return wrap;
    }
    case 'collapsible': {
      const [title, open, ...children] = args;
      const details = node(doc, 'details', 'ce-collapsible');
      details.open = open === true || open === 'true';
      details.append(node(doc, 'summary', '', title));
      for (const child of children) details.append(renderNode(doc, child, onEvent));
      return details;
    }
    case 'canvas': {
      const [width, height, event, ...commands] = args;
      const canvas = node(doc, 'canvas', 'ce-canvas');
      canvas.setAttribute('aria-label', 'Cellular automata visualization');
      drawCanvas(canvas, +width || 480, +height || 282, commands, onEvent, text(event));
      return canvas;
    }
    case 'image': return node(doc, 'span', 'ce-small', 'Image');
    case 'rule': return node(doc, 'hr');
    case 'link': { const a = node(doc, 'a', '', args[1] || args[0]); a.href = text(args[0]); return a; }
    case 'copy': {
      const el = node(doc, 'button', 'ce-btn', args[0]);
      el.type = 'button'; el.addEventListener('click', () => navigator.clipboard?.writeText(text(args[1] || '')));
      return el;
    }
    case 'progress': { const p = node(doc, 'progress', '', ''); p.max = 100; p.value = Math.max(0, Math.min(100, +args[0] || 0)); const wrap = node(doc, 'div', 'ce-group'); wrap.append(node(doc, 'small', 'ce-small', args[1] || ''), p); return wrap; }
    case 'input': case 'multiline': {
      const [event, hint, submit] = args;
      const form = node(doc, 'form', 'ce-row');
      const input = node(doc, tag === 'multiline' ? 'textarea' : 'input', 'ce-select'); input.placeholder = text(hint);
      const btn = node(doc, 'button', 'ce-btn', submit || 'Send'); btn.type = 'submit';
      form.append(input, btn);
      form.addEventListener('submit', ev => { ev.preventDefault(); const v = input.value; input.value = ''; onEvent(text(event), v); });
      return form;
    }
    case 'tabs': {
      const el = node(doc, 'div', 'ce-group');
      for (const tab of args) {
        if (Array.isArray(tab) && tab[0] === 'tab') {
          const details = node(doc, 'details', 'ce-collapsible'); details.open = true;
          details.append(node(doc, 'summary', '', tab[1]));
          for (const child of tab.slice(2)) details.append(renderNode(doc, child, onEvent));
          el.append(details);
        }
      }
      return el;
    }
    default: {
      const el = node(doc, 'div', 'ce-label');
      for (const child of args) el.append(typeof child === 'string' || typeof child === 'number' ? doc.createTextNode(text(child)) : renderNode(doc, child, onEvent));
      return el;
    }
  }
}
export function renderCedronTree(container, tree, { onEvent = () => {} } = {}) {
  if (!container) return { refresh: 0 };
  ensureStyle(container.ownerDocument || document);
  container.replaceChildren(renderNode(container.ownerDocument || document, tree, onEvent));
  let refresh = 0;
  if (Array.isArray(tree) && tree[0] === 'desktop') {
    for (const child of tree.slice(1)) if (Array.isArray(child) && child[0] === 'refresh') refresh = +child[1] || 0;
  }
  return { refresh };
}
