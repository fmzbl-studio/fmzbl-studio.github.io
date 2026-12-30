import {makeDocument,makeProject,makeStarterCard,openWorkspace,readProjects,commit,importProjects,deleteProject,restore,restoreProjects} from './storage.js'
import {callEngine} from './engine.js'
import {initAgentChat} from './agent-chat.js'
import {showAgentProposal} from './studio.js'

initAgentChat({ getState: exportAgentState, applyState: applyAgentState, openPanel: openAgentPanel })

const $ = id => document.getElementById(id)
const label = p => p.name.trim() || p.docs[0].title.trim() || 'Untitled project'
const cardKind = kind => kind === 'note' ? 'card' : (kind === 'draft' ? 'draft' : 'card')
const title = d => d.title.trim() || (cardKind(d.kind) === 'card' ? 'Untitled card' : 'Untitled draft')
const capitalize = text => text[0].toUpperCase() + text.slice(1)
function element(tag, text, className) {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  if (className) node.className = className
  return node
}
function button(text,action,aria) {
  const b = element('button',text)
  b.type = 'button'
  b.onclick = action
  if (aria) b.setAttribute('aria-label',aria)
  return b
}

let db, projects = [], project, doc, worker, timer, generation = 0
let saving = false, starterData = null, renderSerial = 0, lastRender = null
let lastAgentProposal = { proposal: '', meta: '', alt: '', mode: 'auto' }
const dirty = new Set()
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('cards.workspace') : null
const status = text => { $('status').textContent = text }
const unavailable = () => status('Unsaved · back up before leaving')
window.addEventListener('beforeunload',event=>{
  if (dirty.size || saving) {
    event.preventDefault()
    event.returnValue = true
  }
})

async function flush() {
  if (saving || !dirty.size) return
  if (!db) return unavailable()
  saving = true
  status('Saving…')
  let forked = false
  try {
    while (dirty.size) {
      const p = dirty.values().next().value
      dirty.delete(p)
      try {
        const {saved,fork} = await commit(db,p)
        p.revision = saved.revision
        if (fork) {
          forked = true
          const originalId = p.id
          p.id = saved.id
          p.name = saved.name
          if (p === project) bookmark()
          const other = (await readProjects(db)).find(x=>x.id === originalId)
          if (other) projects.push(other)
          renderProjects()
        }
        channel?.postMessage(p.id)
      } catch (error) {
        dirty.add(p)
        throw error
      }
    }
    status(forked ? 'Concurrent edit · saved a conflict copy' : 'Saved locally')
  } catch (error) {
    console.error(error)
    unavailable()
  } finally {
    saving = false
  }
}

function save() {
  project.updated = Date.now()
  dirty.add(project)
  flush()
  plan()
}

if (channel) channel.onmessage = async ({data:id}) => {
  if (!db || !project) return
  if (project.id === id) {
    status('Edited elsewhere · reload or keep editing a copy')
    return
  }
  const incoming = (await readProjects(db)).find(p=>p.id === id)
  const index = projects.findIndex(p=>p.id === id)
  if (!incoming || project.id === id || dirty.has(projects[index])) return
  if (index < 0) projects.push(incoming)
  else projects[index] = incoming
  renderProjects()
}

const checklist = p => p.tasks.map(t =>
  '- ['+(t.done?'x':' ')+'] '+t.text+(t.due?' · due '+t.due:'')+
  (t.priority==='normal'?'':' · '+t.priority+' priority')).join('\n')

function plan() {
  clearTimeout(timer)
  const id = ++generation
  timer = setTimeout(()=>{
    const manuscript = project.docs.filter(d=>!d.trash && d.kind==='draft').map(d=>d.draft).join('\n\n')
    const words = manuscript.match(/\S+/gu)?.length || 0
    $('count').textContent = words.toLocaleString()+' draft words'
    $('progress').max = Math.max(1,Number(project.goal)||1)
    $('progress').value = words
    if (![project.goal,project.sessions].every(v=>/^\d+$/.test(v) && Number(v)>0) ||
        +project.goal>1000000 || +project.sessions>365) {
      $('pace').textContent='Set 1–1,000,000 words and 1–365 sessions.'
      return
    }
    if (!worker) {
      $('pace').textContent='Session planner unavailable'
      return
    }
    worker.postMessage({id,args:[label(project),manuscript,checklist(project),project.goal,project.sessions]})
  },160)
}
function startPlanner() {
  try {
    worker = new Worker('worker.js',{type:'module'})
    worker.onmessage = ({data:{id,result,error}})=>{
      if (id !== generation) return
      if (error) {
        $('pace').textContent='Session planner unavailable'
        return
      }
      $('progress').max = result.target
      $('progress').value = result.words
      $('count').textContent = result.words.toLocaleString()+' of '+result.target.toLocaleString()+' draft words'
      $('pace').textContent = result.remaining ?
        result.plan[0].toLocaleString()+(result.plan[0]===1?' word':' words')+' this session' : 'Word goal reached'
      $('pace').title = 'Session targets · '+result.plan.join(' / ')
    }
    worker.onerror = () => {
      worker = null
      $('pace').textContent='Session planner unavailable'
    }
  } catch { worker = null }
}

function bookmark(push=false) {
  const hash = '#'+project.id+(doc?'/'+doc.id:'')
  if (location.hash !== hash) history[push?'pushState':'replaceState'](null,'',hash)
}

function renderProjects() {
  const visible = projects.filter(p=>!p.archived || $('archived').checked || p===project)
  $('projects').replaceChildren(...visible.map(p =>
    new Option((p.archived?'Archived · ':'')+label(p),p.id)))
  $('projects').value = project.id
  $('archive').textContent = project.archived?'Restore project':'Archive project'
  document.title = (doc?title(doc)+' · ':'')+label(project)+' · Cards'
}

function renderDocs() {
  const q = $('search').value.trim().toLowerCase()
  const visible = project.docs.filter(d=> d.trash === $('trash').checked &&
    (!q || [d.title,d.tags,d.draft].some(t=>t.toLowerCase().includes(q))))
  const nodes = visible.map(d=>{
    const b = button('',()=>openDoc(d,true))
    b.className = 'doc'+(d===doc?' active':'')
    if (d===doc) b.setAttribute('aria-current','page')
    b.append(element('span',title(d)),element('small',capitalize(d.kind)+' · '+
      (d.tags.trim() || new Date(d.updated).toLocaleDateString(undefined,{month:'short',day:'numeric'}))))
    return b
  })
  if (!nodes.length) nodes.push(element('p',q?'No matches':$('trash').checked?'Trash is empty':'No documents'))
  $('documents').replaceChildren(...nodes)
}

function openDoc(d,push=false) {
  doc = d
  $('editor').hidden = !doc
  $('empty').hidden = !!doc
  $('empty').textContent = $('trash').checked?'Trash is empty.':'Create a draft or note to get started.'
  if (doc) {
    $('trash').checked = doc.trash
    $('kind').textContent = capitalize(cardKind(doc.kind))
    for (const field of ['title','draft','tags']) {
      $(field).value = doc[field]
      $(field).readOnly = doc.trash
    }
    $('draft').scrollTop = 0
    $('remove').textContent = doc.trash?'Restore':'Move to trash'
    $('snapshot').disabled = doc.trash
  }
  renderDocs()
  renderProjects()
  bookmark(push)
  document.dispatchEvent(new CustomEvent('cards:open',{detail:doc}))
}

function openProject(p,docId,push=false) {
  project = p
  if (p.archived) $('archived').checked = true
  $('search').value = ''
  $('trash').checked = false
  $('goal').value = p.goal
  $('sessions').value = p.sessions
  if ($('agentContext')) $('agentContext').value = p.context || ''
  $('taskForm').reset()
  $('taskFilter').value = 'all'
  renderTasks()
  openDoc(p.docs.find(d=>d.id===docId) || p.docs.find(d=>!d.trash),push)
  plan()
}

function route() {
  const [pid,did] = location.hash.slice(1).split('/')
  const target = projects.find(p=>p.id===pid)
  openProject(target || projects.find(p=>!p.archived) || projects[0],did)
  if (pid && !target) status('Bookmark unavailable in this browser')
}

function newDocument(d) {
  project.docs.push(d)
  $('search').value = ''
  openDoc(d,true)
  save()
  $('title').focus()
}

function snapshot() {
  const {title,draft,tags} = doc
  doc.versions.unshift({title,draft,tags,updated:Date.now()})
  save()
}

function versions() {
  const entries = doc.versions.map(v=>{
    const row = element('article')
    const copy = button('Open copy',()=>{
      $('versions').close()
      newDocument({...makeDocument(doc.kind,v.title,v.draft),tags:v.tags})
    })
    const revert = button('Restore',()=>{
      snapshot()
      Object.assign(doc,{title:v.title,draft:v.draft,tags:v.tags,updated:Date.now()})
      $('versions').close()
      openDoc(doc)
      save()
    })
    revert.disabled = doc.trash
    row.append(element('time',new Date(v.updated).toLocaleString()),element('h3',title({...v,kind:doc.kind})),
      element('p',v.draft.slice(0,180)),copy,revert)
    return row
  })
  $('versionList').replaceChildren(...(entries.length?entries:[element('p','Save a snapshot to revisit this document later.')]))
  $('versions').showModal()
}

function editTask(row,t) {
  const form = element('form',undefined,'taskEdit')
  const controls = ['task','due','priority'].map(id=>{
    const input = $(id).cloneNode(true)
    input.removeAttribute('id')
    input.setAttribute('aria-label','Edit '+id)
    return input
  })
  const [text,due,priority] = controls
  text.required = true
  text.value = t.text
  due.value = t.due
  priority.value = t.priority
  form.append(...controls,element('button','Save'),button('Cancel',renderTasks))
  form.onsubmit = event=>{
    event.preventDefault()
    if (!text.value.trim()) return
    Object.assign(t,{text:text.value.trim(),due:due.value,priority:priority.value})
    renderTasks()
    save()
  }
  row.replaceWith(form)
  text.focus()
}

function renderTasks() {
  const filter = $('taskFilter').value
  const done = project.tasks.filter(t=>t.done).length
  $('taskCount').textContent = done+' / '+project.tasks.length
  const today = new Date()
  const date = [today.getFullYear(),today.getMonth()+1,today.getDate()].map(v=>String(v).padStart(2,'0')).join('-')
  const rank = {high:0,normal:1,low:2}
  const visible = project.tasks.filter(t=> filter==='all' || t.done===(filter==='done'))
  visible.sort((a,b)=> Number(a.done)-Number(b.done) ||
    (a.due||'z').localeCompare(b.due||'z') || rank[a.priority]-rank[b.priority])
  const rows = visible.map(t=>{
    const row = element('div',undefined,'item'+(t.done?' done':''))
    const check = element('input')
    check.type = 'checkbox'
    check.checked = t.done
    check.setAttribute('aria-label',t.text)
    check.onchange = ()=>{
      t.done = check.checked
      renderTasks()
      save()
    }
    const body = element('div',undefined,'taskBody')
    body.append(element('span',t.text))
    const meta = []
    if (t.priority!=='normal') meta.push(capitalize(t.priority)+' priority')
    const overdue = t.due && t.due<date && !t.done
    if (t.due) meta.push((overdue?'Overdue · ':t.due===date?'Today · ':'')+t.due)
    if (meta.length) body.append(element('small',meta.join(' · '),overdue?'overdue':t.priority))
    row.append(check,body,button('Edit',()=>editTask(row,t),'Edit '+t.text),
      button('×',()=>{
        if (!confirm('Remove this task?')) return
        project.tasks.splice(project.tasks.indexOf(t),1)
        renderTasks()
        save()
      },'Remove '+t.text))
    return row
  })
  $('tasks').replaceChildren(...(rows.length?rows:[element('p',filter==='all'?'No tasks yet':'No '+filter+' tasks')]))
}

function download(name,text,type) {
  const a = element('a')
  a.href = URL.createObjectURL(new Blob([text],{type}))
  a.download = name
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}

function markdown() {
  const name = label(project)
  const sections = project.docs.filter(d=>!d.trash).map(d=>
    '## '+title(d)+(cardKind(d.kind)==='card'?' (card)':'')+'\n\n'+(d.tags?'Tags · '+d.tags+'\n\n':'')+d.draft)
  if (project.tasks.length) sections.push('## Tasks\n\n'+checklist(project))
  download(name.replace(/[\\/:*?"<>|]/g,'-').slice(0,140)+'.md',
    '# '+name+'\n\n'+sections.join('\n\n')+'\n','text/markdown')
}

function cardFromDoc(d, p) {
  const body = d.draft || ''
  const words = (body.match(/\S+/gu) || []).length
  const sentences = (body.match(/[^.!?\n]+[.!?]*/g) || []).filter(x => x.trim()).length
  const when = new Date(d.updated || Date.now()).toISOString()
  const goal = Math.max(1, Math.min(1000000, Number(p.goal) || 1500))
  return {
    id: /^[A-Za-z0-9_.:-]{1,128}$/.test(d.id || '') ? d.id : crypto.randomUUID(),
    title: title(d), type: cardKind(d.kind), tags: d.tags || '',
    created: when, updated: when, mode: 'auto', goal,
    stats: { words, sentences, readability: 0 },
    source: 'browser', links: '', body
  }
}

function tasksMarkdown(p) {
  return (p.tasks || []).map(t => '- [' + (t.done ? 'x' : ' ') + '] ' + t.text +
    (t.due ? ' · due ' + t.due : '')).join('\n')
}

function allDocs() {
  const rows = []
  for (const p of projects) for (const d of p.docs) if (!d.trash) rows.push({ p, d })
  return rows
}

function selectedDocKeys() {
  return [...document.querySelectorAll('#renderCards input[type=checkbox]:checked')].map(x => x.value)
}

function renderTitle(scope, cards) {
  if (scope === 'card') return doc ? title(doc) : 'Cards'
  if (scope === 'selected') return cards.length === 1 ? cards[0].title : 'Selected Cards'
  if (scope === 'project') return project ? label(project) : 'Cards project'
  return 'Cards workspace'
}

function renderPayload(scope, format) {
  if (scope === 'card') {
    const cards = doc ? [cardFromDoc(doc, project)] : []
    return { title: renderTitle('card'), cards, tasks: '', selection: true, format }
  }
  let cards = []
  let titleText = renderTitle(scope, [])
  let tasks = ''
  if (scope === 'project' && project) {
    cards = project.docs.filter(d => !d.trash).map(d => cardFromDoc(d, project))
    tasks = tasksMarkdown(project)
  } else if (scope === 'workspace') {
    cards = allDocs().map(({ p, d }) => cardFromDoc(d, p))
    tasks = projects.map(p => [(p.name || label(p) || 'Project'), tasksMarkdown(p)].filter(Boolean).join('\n')).join('\n\n')
    titleText = 'Cards workspace'
  } else {
    const keys = new Set(selectedDocKeys())
    for (const { p, d } of allDocs()) if (keys.has(p.id + '/' + d.id)) cards.push(cardFromDoc(d, p))
    titleText = renderTitle('selected', cards)
  }
  titleText = renderTitle(scope, cards)
  tasks = scope === 'selected' ? '' : tasks
  return { title: titleText, cards, tasks, selection: scope === 'selected',
    project: { name: titleText, goal: project ? String(project.goal || 3000) : '3000',
      sessions: project ? String(project.sessions || 5) : '5', tasks } }
}

function safeFile(name, ext) {
  const base = String(name || 'cards').replace(/[\\/:*?"<>|]+/g, '-').trim().slice(0, 80) || 'cards'
  return base + ext
}

async function buildRender(scope, format) {
  if (format === 'card') {
    const payload = renderPayload(scope, 'card')
    if (scope === 'card') {
      const card = payload.cards[0]
      if (!card) throw Error('Open a Card first')
      const r = await callEngine('card-export', JSON.stringify(card))
      return { ok: r.ok, text: r.text, issues: r.issues || [], filename: safeFile(card.title, '.card.cedr'),
        mime: 'text/plain', note: r.ok ? 'Portable Cedron Card format ready.' : 'Card validation failed.' }
    }
    const ws = { exported: new Date().toISOString(), selection: payload.selection,
      project: payload.project, cards: payload.cards }
    const r = await callEngine('cards-export', JSON.stringify(ws))
    return { ok: r.ok, text: r.text, issues: r.issues || [], filename: safeFile(payload.title, '.cards.cedr'),
      mime: 'text/plain', note: r.ok ? 'Portable Cards workspace format ready.' : 'Card validation failed.' }
  }
  const payload = renderPayload(scope, format)
  const r = await callEngine('render', format === 'pdf' ? 'pdf' : format, JSON.stringify({
    title: payload.title, cards: payload.cards, tasks: payload.tasks }))
  return { ok: r.ok, text: r.text, issues: r.issues || [], filename: r.filename || safeFile(payload.title, '.md'),
    mime: r.mime || 'text/plain', note: r.note || '', pdf: format === 'pdf' || r.pdf }
}

function populateRenderCards() {
  const box = $('renderCards')
  if (!box) return
  const rows = allDocs()
  box.replaceChildren(...rows.map(({ p, d }) => {
    const wrap = element('label', undefined, 'renderPickRow')
    const input = element('input')
    input.type = 'checkbox'
    input.value = p.id + '/' + d.id
    input.checked = d === doc
    wrap.append(input, element('span', label(p) + ' · ' + title(d)))
    return wrap
  }))
  if (!rows.length) box.append(element('small', 'No Cards available.'))
}

async function previewRender() {
  const scope = $('renderScope').value
  const format = $('renderFormat').value
  $('renderPick').hidden = scope !== 'selected'
  const serial = ++renderSerial
  $('renderNote').textContent = 'Rendering with the Cedron engine…'
  try {
    const result = await buildRender(scope, format)
    if (serial !== renderSerial) return null
    lastRender = result
    if ($('renderPreview')) {
      $('renderPreview').hidden = false
      $('renderPreview').textContent = String(result.text || '').slice(0, 12000) + (String(result.text || '').length > 12000 ? '\n…' : '')
    }
    $('renderNote').textContent = !result.ok ? (result.issues.join('; ') || 'Render failed.')
      : (format === 'card' ? result.note : (result.note || '') + ' · ' + result.filename)
    return result
  } catch {
    if (serial !== renderSerial) return null
    $('renderNote').textContent = 'Writing engine unavailable'
    if ($('renderPreview')) $('renderPreview').hidden = true
    return null
  }
}

async function exportRender() {
  const format = $('renderFormat').value
  if (format === 'pdf') return printRender()
  const result = await previewRender()
  if (!result || !result.ok) return
  download(result.filename, result.text, result.mime)
  $('renderNote').textContent = 'Exported ' + result.filename + '. ' + (result.note || '')
}

async function printRender() {
  const scope = $('renderScope').value
  $('renderNote').textContent = 'Preparing print view…'
  let result
  try {
    result = await buildRender(scope, 'pdf')
  } catch {
    $('renderNote').textContent = 'Writing engine unavailable'
    return
  }
  if (!result || !result.ok) {
    $('renderNote').textContent = (result && result.issues && result.issues.join('; ')) || 'Print render failed.'
    return
  }
  const win = window.open('', '_blank')
  if (!win) {
    $('renderNote').textContent = 'Allow pop-ups to open the print view, then choose Save as PDF.'
    return
  }
  win.document.open()
  win.document.write(result.text)
  win.document.close()
  win.focus()
  setTimeout(() => { try { win.print() } catch {} }, 300)
  $('renderNote').textContent = 'Print view opened. Choose Save as PDF in the browser print dialog (browser print-to-PDF, not an embedded PDF writer).'
}

function openRenderDialog() {
  $('fileMenu').close()
  populateRenderCards()
  $('renderScope').value = 'project'
  $('renderFormat').value = 'card'
  $('renderPick').hidden = true
  if ($('renderPreview')) $('renderPreview').hidden = true
  $('renderNote').textContent = ''
  $('renderDialog').showModal()
  previewRender()
}

async function loadStarter() {
  if (starterData) return starterData
  try {
    const r = await callEngine('card-starter')
    if (r && r.ok && r.card) starterData = r.card
  } catch {}
  return starterData
}

function parseTaskLines(text) {
  const tasks = []
  for (const line of String(text || '').split('\n')) {
    const m = line.match(/^\s*-\s*\[([ xX])\]\s+(.*)$/)
    if (m) tasks.push({ text: m[2].trim(), done: m[1].toLowerCase() === 'x', priority: 'normal', due: '' })
  }
  return tasks
}

function docFromCard(card) {
  const kind = cardKind(card.type || card.kind)
  const d = makeDocument(kind, card.title || 'Untitled card', card.body || '')
  d.tags = card.tags || ''
  d.trash = false
  d.versions = []
  const t = Date.parse(card.updated || card.created || '')
  d.updated = Number.isFinite(t) ? t : Date.now()
  return d
}

async function importCardText(raw, name, strict) {
  const cleanName = name.replace(/\.[^.]+$/,'').replace(/\.card$/,'')
  if (/\.cards\.cedr$/i.test(name)) {
    const r = await callEngine('cards-parse', raw)
    if (!r || !r.ok) throw Error((r?.issues || ['Invalid Cards workspace.']).join('; '))
    const cards = (r.cards || []).map(docFromCard)
    if (!cards.length) throw Error('Cards workspace contains no Cards.')
    const base = (r.project?.name || cleanName || 'Imported workspace').trim() || 'Imported workspace'
    const tasks = parseTaskLines(r.project?.tasks || '')
    if (r.selection) {
      if (!project) throw Error('Open a project first.')
      for (const d of cards) project.docs.push(d)
      for (const t of tasks) project.tasks.push(t)
      openDoc(cards[0], true)
      save()
      status('Imported ' + cards.length + ' selected Card(s) into this project')
      return
    }
    const p = makeProject(base + ' (imported)', starterData || {})
    p.docs = cards
    p.tasks = tasks
    if (r.project?.goal && /^\d+$/.test(String(r.project.goal))) p.goal = String(r.project.goal)
    if (r.project?.sessions && /^\d+$/.test(String(r.project.sessions))) p.sessions = String(r.project.sessions)
    if (db) await importProjects(db, [p])
    else dirty.add(p)
    projects.unshift(p)
    openProject(p, cards[0].id, true)
    if (db && !dirty.size) status('Card workspace imported as a new project')
    else unavailable()
    return
  }
  if (/\.card\.cedr$/i.test(name)) {
    const r = await callEngine('card-parse', raw)
    if (strict && (!r || !r.ok)) throw Error((r?.issues || ['Invalid Card file.']).join('; '))
    if (r && r.ok && project) { newDocument(docFromCard(r.card)); status('Imported Card · ' + r.card.title); return }
    if (strict) throw Error((r?.issues || ['Invalid Card file.']).join('; '))
  }
  if (/\.cedr$/i.test(name)) {
    const r = await callEngine('card-import', raw, cleanName || 'Imported card')
    if (!r || !r.ok) throw Error((r?.issues || ['Invalid Card file.']).join('; '))
    if (!project) throw Error('Open a project first.')
    newDocument(docFromCard(r.card))
    status('Imported Card · ' + r.card.title)
    return
  }
  if (project !== activeImportProject) { status('Project changed · please import again'); return }
  newDocument(makeDocument('draft', cleanName, raw))
}

let activeImportProject = null

async function importFile() {
  const file = $('import').files[0]
  if (!file) return
  $('import').value = ''
  if (!/\.(md|markdown|txt|json|cedr)$/i.test(file.name)) return status('Choose Markdown, text or Cards files')
  const current = project
  activeImportProject = current
  $('fileMenu').close()
  try {
    const raw = await file.text()
    if (/\.json$/i.test(file.name)) {
      const copies = restore(raw)
      if (!confirm('Import '+copies.length+' legacy project(s) as separate copies?')) return
      if (db) await importProjects(db,copies)
      else copies.forEach(p=>dirty.add(p))
      projects.push(...copies)
      openProject(copies[0],null,true)
      if (db && !dirty.size) status('Legacy backup restored as copies')
      else unavailable()
    } else if (/\.cards\.cedr$/i.test(file.name) && /\(cards-backup\b/.test(raw)) {
      const parsed = await callEngine('cards-backup-parse', raw)
      if (!parsed || !parsed.ok) throw Error((parsed?.issues || ['Invalid Cards backup.']).join('; '))
      const copies = restoreProjects(parsed.projects)
      if (!confirm('Import '+copies.length+' project(s) as separate copies?')) return
      if (db) await importProjects(db,copies)
      else copies.forEach(p=>dirty.add(p))
      projects.push(...copies)
      openProject(copies[0],null,true)
      if (db && !dirty.size) status('Cards backup restored as copies')
      else unavailable()
    } else if (/\.(card\.cedr|cards\.cedr|cedr)$/i.test(file.name)) {
      await importCardText(raw, file.name, /\.card\.cedr$/i.test(file.name))
    } else if (project===current) {
      newDocument(makeDocument('draft',file.name.replace(/\.[^.]+$/,''),raw))
    } else status('Project changed · please import again')
  } catch (error) {
    console.error(error)
    status('Import failed · ' + (error.message || 'check the format'))
  }
}

async function openAbout() {
  const data = await loadStarter()
  $('aboutBody').textContent = data
    ? (data.about || '') + '\n\n' + (data.format || '')
    : 'Cards is a local writing studio. Open the starter card from Help for the full guide.'
  $('fileMenu').close()
  $('aboutDialog').showModal()
}

async function openStarterCard() {
  $('fileMenu').close()
  if (!project) return
  const data = await loadStarter()
  const starter = makeStarterCard(data || {})
  newDocument(starter)
  status('Starter Card opened')
}

let templateData = null
async function loadTemplates() {
  if (templateData) return templateData
  try {
    const result = await callEngine('card-templates')
    if (Array.isArray(result)) templateData = result
  } catch {}
  return templateData || []
}

async function openTemplates() {
  const dialog = $('templates'), list = $('templateList')
  list.replaceChildren(element('p', 'Loading templates…'))
  if (!dialog.open) dialog.showModal()
  const templates = await loadTemplates()
  if (!templates.length) {
    list.replaceChildren(element('p', 'Templates are unavailable right now.'))
    return
  }
  list.replaceChildren(...templates.map(t => {
    const b = button('', () => {
      dialog.close()
      const d = makeDocument('card', t.title || 'Untitled', t.body || '')
      if (t.tags) d.tags = t.tags
      newDocument(d)
      if (t.mode && $('predictMode') && [...$('predictMode').options].some(o => o.value === t.mode)) $('predictMode').value = t.mode
      status('Started from ' + (t.title || 'template'))
    }, 'Start from ' + (t.title || 'template'))
    b.className = 'templateItem'
    b.append(element('span', t.title || 'Untitled'), element('small', t.tags || ''))
    return b
  }))
}

// ── Chat with the Cards agent: real state adapter ─────────────────────────

function exportAgentState() {
  const mode = $('predictMode') && [...$('predictMode').options].some(o => o.value === $('predictMode').value)
    ? $('predictMode').value : 'auto'
  const theme = document.body.classList.contains('dark') ? 'dark' : 'light'
  return JSON.stringify({
    'app-name': 'Cards', version: 1, view: 'write', panel: '',
    theme, mode,
    'current-project': project ? project.id : '',
    'current-doc': doc ? doc.id : '',
    proposal: lastAgentProposal.proposal || '',
    'proposal-meta': lastAgentProposal.meta || '',
    'proposal-alt': lastAgentProposal.alt || '',
    'proposal-mode': lastAgentProposal.mode || mode,
    projects: projects.map(p => ({
      id: p.id, name: p.name || '', goal: String(p.goal || '1500'),
      sessions: String(p.sessions || '5'), context: p.context || '', archived: !!p.archived, updated: p.updated || 0,
      docs: p.docs.map(d => ({
        id: d.id, kind: cardKind(d.kind), title: d.title || '', tags: d.tags || '',
        body: d.draft || '', trash: !!d.trash, updated: d.updated || 0
      })),
      tasks: (p.tasks || []).map((t, i) => ({
        id: t.id || ('task-' + (i + 1)), text: t.text || '', done: !!t.done,
        priority: t.priority || 'normal', due: t.due || ''
      }))
    }))
  })
}

function openAgentPanel(panel, view) {
  const target = String(panel || view || '').toLowerCase()
  if (target === 'export') {
    if (!$('renderDialog').open) openRenderDialog()
    return
  }
  if (target === 'import') {
    if (!$('fileMenu').open) $('fileMenu').showModal()
    status('Choose a Card, workspace, Markdown, text or Cards file to import')
    return
  }
  if (target === 'help' || target === 'about') {
    openAbout()
    return
  }
  if (target === 'library') {
    $('library')?.click()
    return
  }
  if (target === 'plan') {
    $('plan')?.click()
    return
  }
  if (target === 'studio' || target === 'techniques') {
    $('predict')?.focus()
    return
  }
  if (target === 'chat') {
    const chat = $('agentChat')
    if (chat && chat.tagName === 'DIALOG') {
      if (!chat.open) chat.showModal()
    } else if (chat) chat.open = true
    $('agentInput')?.focus()
    return
  }
  if (target === 'write' || target === 'editor') {
    $('draft')?.focus()
  }
}

async function applyAgentState(state) {
  if (!state || !Array.isArray(state.projects) || !state.projects.length) return
  const oldDoc = doc
  const existingProjects = new Map(projects.map(p => [p.id, p]))
  const existingDocs = new Map()
  for (const p of projects) for (const d of p.docs) existingDocs.set(d.id, d)
  const nextProjects = state.projects.map(sp => {
    const oldP = existingProjects.get(sp.id)
    const docs = (sp.docs || []).map(sd => {
      const oldD = existingDocs.get(sd.id)
      return {
        ...(oldD || {}), id: sd.id, kind: cardKind(sd.kind), title: sd.title || '',
        draft: sd.body || '', tags: sd.tags || '', trash: !!sd.trash,
        updated: sd.updated || oldD?.updated || Date.now(),
        versions: oldD?.versions || []
      }
    })
    if (!docs.length) docs.push(makeDocument('card', 'Untitled card', ''))
    const tasks = (sp.tasks || []).map(t => ({
      text: t.text || '', done: !!t.done,
      priority: ['low', 'normal', 'high'].includes(t.priority) ? t.priority : 'normal',
      due: t.due || ''
    }))
    return {
      ...(oldP || {}), id: sp.id, name: sp.name || '', goal: String(sp.goal || '1500'),
      sessions: String(sp.sessions || '5'), context: typeof sp.context === 'string' ? sp.context : (oldP?.context || ''), archived: !!sp.archived,
      updated: sp.updated || oldP?.updated || Date.now(),
      docs, tasks
    }
  })
  const previousProjects = projects
  projects = nextProjects
  if (db) {
    for (const old of previousProjects) {
      if (!projects.some(p => p.id === old.id)) await deleteProject(db, old.id)
    }
  }
  project = projects.find(p => p.id === state['current-project']) || projects[0]
  doc = project.docs.find(d => d.id === state['current-doc']) ||
    project.docs.find(d => !d.trash) || project.docs[0]
  const theme = state.theme === 'dark' ? 'dark' : 'light'
  if (typeof window.cardsApplyTheme === 'function') window.cardsApplyTheme(theme)
  else {
    document.body.classList.toggle('dark', theme === 'dark')
    try { localStorage.setItem('cards.theme.v1', theme) } catch {}
    if ($('theme')) {
      $('theme').textContent = theme === 'dark' ? 'Day' : 'Night'
      $('theme').setAttribute('aria-pressed', String(theme === 'dark'))
    }
  }
  const mode = state.mode || 'auto'
  if ($('predictMode') && [...$('predictMode').options].some(o => o.value === mode)) $('predictMode').value = mode
  if ($('goal')) $('goal').value = project.goal
  if ($('sessions')) $('sessions').value = project.sessions
  if ($('agentContext') && document.activeElement !== $('agentContext')) $('agentContext').value = project.context || ''
  const docChanged = !oldDoc || oldDoc.id !== doc.id
  if (docChanged) {
    openDoc(doc)
  } else {
    if ($('title').value !== doc.title) $('title').value = doc.title
    if ($('tags').value !== doc.tags) $('tags').value = doc.tags
    if ($('draft').value !== doc.draft) {
      $('draft').value = doc.draft
      $('draft').dispatchEvent(new Event('input', { bubbles: true }))
    }
    $('title').readOnly = doc.trash
    $('draft').readOnly = doc.trash
    $('tags').readOnly = doc.trash
    $('kind').textContent = capitalize(cardKind(doc.kind))
  }
  renderProjects()
  renderDocs()
  renderTasks()
  if (state.proposal !== undefined) {
    lastAgentProposal = {
      proposal: state.proposal || '',
      meta: state['proposal-meta'] || '',
      alt: state['proposal-alt'] || '',
      mode: state['proposal-mode'] || mode
    }
    if (lastAgentProposal.proposal && state.view === 'studio') {
      const draft = $('draft')
      if (draft) {
        draft.value = doc.draft || ''
        draft.setSelectionRange(draft.value.length, draft.value.length)
      }
      showAgentProposal({
        proposal: lastAgentProposal.proposal, meta: lastAgentProposal.meta,
        alt: lastAgentProposal.alt, mode: lastAgentProposal.mode
      })
    }
  }
  const signature = p => JSON.stringify({
    name: p.name || '', goal: String(p.goal || ''), sessions: String(p.sessions || ''),
    archived: !!p.archived,
    docs: (p.docs || []).map(d => [d.id, cardKind(d.kind), d.title || '', d.draft || '', d.tags || '', !!d.trash]),
    tasks: (p.tasks || []).map(t => [t.text || '', !!t.done, t.priority || 'normal', t.due || ''])
  })
  for (const p of projects) {
    const oldP = existingProjects.get(p.id)
    if (!oldP || signature(oldP) !== signature(p)) dirty.add(p)
  }
  save()
  const targetView = state.view || ''
  if (state.panel || (targetView && !['write', 'editor'].includes(targetView))) {
    openAgentPanel(state.panel || '', targetView)
  }
}

function bind() {
  window.onhashchange = route
  $('create').onclick = ()=>{
    const p = makeProject('', starterData || {})
    projects.unshift(p)
    openProject(p,null,true)
    save()
    $('title').focus()
  }
  $('rename').onclick = ()=>{
    const name = prompt('Project name',label(project))?.trim()
    if (!name) return
    project.name = name
    renderProjects()
    save()
  }
  $('projects').onchange = ()=>openProject(projects.find(p=>p.id===$('projects').value),null,true)
  $('archived').onchange = ()=>{
    const other = projects.find(p=>!p.archived)
    if (!$('archived').checked && project.archived && other) openProject(other,null,true)
    else renderProjects()
  }
  $('archive').onclick = ()=>{
    project.archived = !project.archived
    $('archived').checked = project.archived
    renderProjects()
    save()
  }
  $('search').oninput = renderDocs
  $('newCard').onclick = ()=>newDocument(makeDocument('card'))
  $('newDraft').onclick = ()=>newDocument(makeDocument('draft'))
  $('trash').onchange = ()=>{
    $('search').value = ''
    openDoc(project.docs.find(d=>d.trash===$('trash').checked),true)
  }
  $('remove').onclick = ()=>{
    doc.trash = !doc.trash
    $('trash').checked = false
    $('search').value = ''
    openDoc(doc.trash ? project.docs.find(d=>!d.trash) : doc,true)
    save()
  }
  $('snapshot').onclick = snapshot
  $('history').onclick = versions
  for (const field of ['title','draft','tags']) {
    $(field).oninput = ()=>{
      if (!doc || doc.trash) return
      doc[field] = $(field).value
      doc.updated = Date.now()
      if (field==='title') renderProjects()
      if (field!=='draft' || $('search').value) renderDocs()
      save()
    }
  }
  if ($('agentContext')) $('agentContext').oninput = ()=>{
    project.context = $('agentContext').value
    save()
  }
  for (const field of ['goal','sessions']) {
    $(field).oninput = ()=>{
      project[field] = $(field).value
      save()
    }
  }
  $('taskFilter').onchange = renderTasks
  $('taskForm').onsubmit = event=>{
    event.preventDefault()
    const text = $('task').value.trim()
    if (!text) return
    project.tasks.push({text,done:false,due:$('due').value,priority:$('priority').value})
    $('taskForm').reset()
    if ($('taskFilter').value==='done') $('taskFilter').value='all'
    renderTasks()
    save()
    $('task').focus()
  }
  $('export').onclick = markdown
  $('backup').onclick = async ()=>{
    $('fileMenu').close()
    let result
    try { result = await callEngine('cards-backup', JSON.stringify({exported:new Date().toISOString(), projects})) }
    catch { return status('Backup engine unavailable') }
    if (!result || !result.ok) return status('Backup failed · ' + ((result && result.issues && result.issues.join('; ')) || 'check the workspace'))
    download('cards-'+new Date().toISOString().slice(0,10)+'.cards.cedr', result.text, 'text/plain')
    status('Backup saved to a Cards file')
  }
  $('newTemplate').onclick = openTemplates
  $('import').onchange = importFile
  $('renderOpen').onclick = openRenderDialog
  $('renderScope').onchange = ()=>{$('renderPick').hidden=$('renderScope').value!=='selected'; previewRender()}
  $('renderFormat').onchange = previewRender
  $('renderDownload').onclick = exportRender
  $('renderPrint').onclick = printRender
  $('aboutCards').onclick = openAbout
  $('openStarter').onclick = openStarterCard
}

async function start() {
  let skipped
  try {
    const result = await openWorkspace()
    db = result.db
    skipped = result.skipped
    projects = await readProjects(db)
  } catch (error) {
    console.error(error)
    db = null
  }
  const fresh = !projects.length
  if (fresh) await loadStarter()
  else loadStarter()
  startPlanner()
  bind()
  if (fresh) projects.push(makeProject('', starterData || {}))
  if (db) status('Saved locally')
  else unavailable()
  route()
  if (fresh) save()
  if (skipped) alert(skipped+' legacy project(s) could not be read. The originals remain in browser storage.')
}
start()
