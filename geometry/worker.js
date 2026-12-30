// Geometry Lab pure-Cedron browser worker. The single bundle contains the
// catalog, solve, agent, lesson, theorems and symbolic command bridge.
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

const source = (async () => {
  await init()
  return loadBundle('engine.bundle.txt')
})()

// Bridge plumbing: the standalone UI sends only {action, message, context, scene}
// to the agent. Remember session and workspace between calls so pending edits
// and the 12-message window persist while explicit session/workspace payload
// fields remain supported for other callers.
let agentSession = null
let agentWorkspace = null

function parseAgentArgs(args) {
  const text = (args && args.length ? String(args[0]) : '').trim()
  if (!text) return { action: 'send', message: '' }
  if (text[0] === '{' || text[0] === '[') {
    try {
      const parsed = JSON.parse(text)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
    } catch {}
  }
  return { action: 'send', message: text }
}

async function runAgent(program, args) {
  const payload = parseAgentArgs(args)
  if (!payload.session && agentSession) payload.session = agentSession
  if (!payload.workspace && agentWorkspace) payload.workspace = agentWorkspace
  const result = JSON.parse(JSON.parse(run(program, ['agent', JSON.stringify(payload)])))
  if (result && typeof result === 'object') {
    if (result.session) agentSession = result.session
    if (result.workspace) agentWorkspace = result.workspace
  }
  return result
}

self.onmessage = async ({ data: { id, command, args } }) => {
  try {
    const program = await source
    const list = [String(command), ...(args || []).map(String)]
    const result = String(command) === 'agent'
      ? await runAgent(program, (args || []).map(String))
      : JSON.parse(JSON.parse(run(program, list)))
    postMessage({ id, result })
  } catch (error) {
    postMessage({ id, error: String(error) })
  }
}
