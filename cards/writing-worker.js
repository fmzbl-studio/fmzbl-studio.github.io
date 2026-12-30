import init, { run } from '/assets/play/runtime.js'

async function loadBundle(name) {
  const response = await fetch(name)
  if (!response.ok) throw Error('Missing ' + name)
  const encoded = (await response.text()).trim()
  const binary = atob(encoded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).text()
}

const sources = (async () => {
  await init()
  const [writing, agent, ca] = await Promise.all([loadBundle('engine.bundle.txt'), loadBundle('agent.bundle.txt'), loadBundle('ca.bundle.txt')])
  return { writing, agent, ca }
})()

function readJson(source, args) {
  return JSON.parse(JSON.parse(run(source, args.map(String))))
}

function writingContext(message, stateText) {
  let state = {}
  try { state = JSON.parse(stateText || '{}') } catch {}
  const projects = Array.isArray(state.projects) ? state.projects : []
  const project = projects.find(p => p && p.id === state['current-project']) || projects[0] || {}
  const docs = Array.isArray(project.docs) ? project.docs : []
  const doc = docs.find(d => d && d.id === state['current-doc']) || docs[0] || {}
  return {
    message: String(message || ''),
    docTitle: String(doc.title || ''),
    docTags: String(doc.tags || ''),
    projectName: String(project.name || ''),
    projectContext: String(project.context || ''),
    docBody: String(doc.body || ''),
    mode: String(state.mode || 'auto')
  }
}

async function runAgent(programs, text) {
  let payload
  try { payload = JSON.parse(text) } catch { payload = { action: 'send', message: text } }
  const message = String(payload.message || '')
  const prepared = readJson(programs.writing,
    ['agent-prepare', JSON.stringify(writingContext(message, payload.appState || ''))])
  let state = {}
  try { state = JSON.parse(payload.appState || '{}') } catch {}
  if (!state || typeof state !== 'object' || Array.isArray(state)) state = {}
  state['writing-answer'] = prepared && typeof prepared.answer === 'string' ? prepared.answer : ''
  state['writing-prediction'] = prepared && prepared.prediction ? prepared.prediction : false
  state['writing-analysis'] = prepared && prepared.analysis ? prepared.analysis : false
  payload.appState = JSON.stringify(state)
  return readJson(programs.agent, ['agent', JSON.stringify(payload)])
}

self.onmessage = async ({ data: { id, command, args } }) => {
  try {
    const programs = await sources
    const list = (args || []).map(String)
    const result = command === 'agent' && list[0]
      ? await runAgent(programs, list[0])
      : command === 'ca-view'
        ? readJson(programs.ca, ['ca-view', ...list])
        : readJson(programs.writing, [command, ...list])
    postMessage({ id, result })
  } catch (error) {
    postMessage({ id, error: String(error) })
  }
}
