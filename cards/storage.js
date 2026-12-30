// All project data, including snapshots, is committed in the same transaction.
export const CARD_KINDS = ['card', 'draft']
const normalizeKind = kind => kind === 'note' ? 'card' : (CARD_KINDS.includes(kind) ? kind : 'card')

export const STARTER_TITLE = 'Welcome to Cards'
export const STARTER_BODY = [
  '# Welcome to Cards',
  '',
  'Cards is a quiet writing desk for projects, drafts, notes and ideas. Everything stays on this device, so you can write offline without an account.',
  '',
  '## A place for every piece of writing',
  '',
  '- **Card** is a flexible page for a scene, note, source, idea or short piece.',
  '- **Draft** is a longer piece that counts toward your word goal.',
  '- Use **＋ Card**, **＋ Draft** or **＋ Template** to begin. Templates give you a ready-made starting point, including this Welcome page.',
  '',
  '## Make the desk yours',
  '',
  '- Write in the large page below. The toolbar adds emphasis, headings, lists and quotes; **Preview** shows the finished page.',
  '- **Snapshot** saves a copy you can return to from **History**.',
  '- **Library** holds your projects, cards and search. **Plan** sets a word goal, writing sessions and tasks.',
  '- **Night** and **Day** change the light. **Full screen** and **Focus** give you more room.',
  '',
  '## Company while you write',
  '',
  '- **Flock · 78** offers an illustrated prompt for a fresh angle. You can draw one card every five minutes.',
  '- **Editor** checks your sentence gently, and **Predict next** suggests what might come next.',
  '- **Analyze** and **Review** point out places to strengthen grammar, rhythm, clarity and structure.',
  '',
  '## Saving and sharing',
  '',
  'Open **File ↓** for files, help and installation:',
  '',
  '- **Render & export** saves a Card or project as a Cards file, Markdown, plain text, or a printable page for PDF.',
  '- **Back up workspace** keeps every project, card, draft, task, snapshot and trashed item in one Cards backup file. You can bring it back later, or copy it to another device.',
  '- **Import** opens Markdown, text or Cards files. **Help** always has this page; **Open starter card** adds a fresh copy.',
  '',
  'Everything here is yours. Change it, remove it, or begin a new page whenever you like.'
].join('\n')

export function makeDocument(kind = 'card', title = '', draft = '') {
  return { id: crypto.randomUUID(), kind: normalizeKind(kind), title, draft, tags: '', trash: false,
    updated: Date.now(), versions: [] }
}

export function makeStarterCard(data = {}) {
  const doc = makeDocument('card', data.title || STARTER_TITLE, data.body || STARTER_BODY)
  if (data.tags) doc.tags = data.tags
  return doc
}

export function makeProject(name = '', starter = null) {
  const first = starter ? makeDocument('card', starter.title || STARTER_TITLE, starter.body || STARTER_BODY)
    : makeStarterCard()
  if (starter?.tags) first.tags = starter.tags
  return { id: crypto.randomUUID(), name, archived: false, updated: Date.now(),
    docs: [first], tasks: [], goal: '3000', sessions: '5', context: '' }
}

const validText = s => typeof s === 'string'
const validTime = t => Number.isSafeInteger(t) && t >= 0 && t <= 8640000000000000
const validTask = t => validText(t.text) && typeof t.done === 'boolean' &&
  ['low','normal','high'].includes(t.priority) && validText(t.due) &&
  (!t.due || /^\d{4,}-\d\d-\d\d$/.test(t.due))
const validVersion = v => validText(v.title) && validText(v.draft) && validText(v.tags) && validTime(v.updated)
const validDoc = d => validVersion(d) && ['draft','card','note'].includes(d.kind) &&
  typeof d.trash === 'boolean' && Array.isArray(d.versions) && d.versions.every(validVersion)

// Restore parsed Cards backup projects as fresh, independent copies.
export function restoreProjects(projects) {
  if (!Array.isArray(projects) || !projects.length) {
    throw Error('Expected a Cards backup.')
  }
  return projects.map(p => {
    if (!(p && validText(p.name) && typeof p.archived === 'boolean' &&
      validText(p.goal) && validText(p.sessions) &&
      Array.isArray(p.docs) && p.docs.length && p.docs.every(validDoc) &&
      Array.isArray(p.tasks) && p.tasks.every(validTask))) {
      throw Error('Invalid project in backup.')
    }
    const tasks = p.tasks.map(({text,done,priority,due})=>({text,done,priority,due}))
    const docs = p.docs.map(({kind,title,draft,tags,trash,updated,versions})=>({
      ...makeDocument(normalizeKind(kind),title,draft), tags, trash,
      updated: Number.isSafeInteger(updated) && updated >= 0 ? updated : Date.now(),
      versions: (versions || []).map(({title,draft,tags,updated})=>({title,draft,tags,updated}))
    }))
    return {...makeProject('', {title: docs[0].title, body: docs[0].draft}),
      name: (p.name || docs[0].title || 'Untitled') + ' (restored)',
      docs, tasks, goal:String(p.goal), sessions:String(p.sessions),
      context: validText(p.context) ? p.context : '', archived:p.archived}
  })
}

// Legacy JSON backups can still be imported, but new backups use Cards format.
export function restore(raw) {
  const {format,projects} = JSON.parse(raw)
  if (!['cards/1','cards/2','folio/1'].includes(format) || !Array.isArray(projects) || !projects.length) {
    throw Error('Expected a legacy Cards backup.')
  }
  return restoreProjects(projects)
}

function migrate(store) {
  const prefixes = ['cards.project.', 'folio.project.']
  const seen = new Set()
  let skipped = 0
  for (const prefix of prefixes) {
    for (const key of Object.keys(localStorage).filter(k=>k.startsWith(prefix))) {
      try {
        const id = key.slice(prefix.length)
        if (seen.has(id)) continue
        const {title,draft,tasks,goal,sessions} = JSON.parse(localStorage.getItem(key))
        if (!/^[\w-]+$/.test(id) || !validText(title) || !validText(draft) || !Array.isArray(tasks)) {
          throw Error('Invalid legacy project')
        }
        const project = {...makeProject(title), id, docs:[makeDocument('draft', title, draft)],
          tasks:tasks.map(({text,done})=>({text,done,priority:'normal',due:''})),
          goal:String(goal), sessions:String(sessions)}
        if (!project.tasks.every(validTask)) throw Error('Invalid legacy task')
        store.add(project)
        seen.add(id)
      } catch {
        skipped++
      }
    }
  }
  return skipped
}

function legacyWorkspaceProjects() {
  return new Promise(resolve=>{
    if (!indexedDB.databases) return resolve([])
    indexedDB.databases().then(list=>{
      if (!list.some(info=>info.name==='folio.workspace')) return resolve([])
      const req = indexedDB.open('folio.workspace')
      let missing = false
      req.onupgradeneeded = () => {
        missing = true
        try { req.transaction.abort() } catch {}
      }
      req.onerror = () => resolve([])
      req.onblocked = () => resolve([])
      req.onsuccess = () => {
        const legacy = req.result
        if (missing || !legacy.objectStoreNames.contains('projects')) {
          legacy.close()
          return resolve([])
        }
        const tx = legacy.transaction('projects')
        const all = tx.objectStore('projects').getAll()
        tx.oncomplete = () => { legacy.close(); resolve(all.result || []) }
        tx.onabort = () => { legacy.close(); resolve([]) }
      }
    }).catch(()=>resolve([]))
  })
}

async function copyLegacyWorkspace(db) {
  try {
    if (localStorage.getItem('cards.legacyWorkspaceMigrated')) return
    const legacy = await legacyWorkspaceProjects()
    if (legacy.length) {
      await new Promise((resolve,reject)=>{
        const tx = db.transaction('projects', 'readwrite')
        const store = tx.objectStore('projects')
        const current = store.getAll()
        current.onsuccess = () => {
          const existing = new Set(current.result.map(p=>p.id))
          for (const project of legacy) if (!existing.has(project.id)) store.put(project)
        }
        tx.oncomplete = resolve
        tx.onabort = () => reject(tx.error)
      })
    }
    localStorage.setItem('cards.legacyWorkspaceMigrated', '1')
  } catch {}
}

export function openWorkspace() {
  return new Promise((resolve,reject)=>{
    const req = indexedDB.open('cards.workspace', 1)
    let skipped = 0
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore('projects', {keyPath:'id'})
      skipped = migrate(store)
    }
    req.onerror = () => reject(req.error)
    req.onsuccess = async () => {
      const db = req.result
      db.onversionchange = () => db.close()
      await copyLegacyWorkspace(db)
      resolve({db,skipped})
    }
  })
}

export function readProjects(db) {
  return new Promise((resolve,reject)=>{
    const tx = db.transaction('projects')
    const request = tx.objectStore('projects').getAll()
    tx.oncomplete = () => resolve(request.result
      .map(p => ({...p, docs: p.docs.map(d => ({...d, kind: normalizeKind(d.kind)}))}))
      .sort((a,b)=>b.updated-a.updated))
    tx.onabort = () => reject(tx.error)
  })
}

// The caller serializes saves. Checking the revision in a read/write transaction
// prevents another tab from silently replacing edits made against an older copy.
export function deleteProject(db, id) {
  return new Promise((resolve,reject)=>{
    const tx = db.transaction('projects', 'readwrite')
    tx.objectStore('projects').delete(id)
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
  })
}

export function commit(db, project) {
  return new Promise((resolve,reject)=>{
    const tx = db.transaction('projects', 'readwrite')
    const store = tx.objectStore('projects')
    const read = store.get(project.id)
    let fork, saved
    read.onsuccess = () => {
      fork = read.result?.revision !== project.revision
      saved = {...project, revision:crypto.randomUUID()}
      if (fork) {
        saved.id = crypto.randomUUID()
        saved.name = (project.name || project.docs[0].title || 'Untitled') + ' (conflict copy)'
        store.add(saved)
      } else {
        store.put(saved)
      }
    }
    tx.oncomplete = () => resolve({fork, saved})
    tx.onabort = () => reject(tx.error)
  })
}

export function importProjects(db, projects) {
  return new Promise((resolve,reject)=>{
    const tx = db.transaction('projects', 'readwrite')
    const store = tx.objectStore('projects')
    for (const p of projects) store.add(p)
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
  })
}
