// Shared client for the pure-Cedron Geometry Lab engine worker.
// Usage: callEngine('catalog'), callEngine('solve', JSON.stringify(scene)),
// callEngine('agent', JSON.stringify(payload)), callEngine('lesson', id).
let worker, serial = 0
const pending = new Map()

function start() {
  if (worker) return worker
  worker = new Worker('worker.js', { type: 'module' })
  worker.onmessage = ({ data }) => {
    const job = pending.get(data.id)
    if (!job) return
    pending.delete(data.id)
    if (data.error) job.reject(Error('Geometry engine failed: ' + data.error))
    else job.resolve(data.result)
  }
  worker.onerror = () => {
    for (const job of pending.values()) job.reject(Error('Geometry engine unavailable'))
    pending.clear()
    try { worker.terminate() } catch {}
    worker = null
  }
  return worker
}

export function callEngine(command, ...args) {
  if (typeof Worker === 'undefined') return Promise.reject(Error('Geometry engine unavailable'))
  return new Promise((resolve, reject) => {
    const id = ++serial
    pending.set(id, { resolve, reject })
    try {
      start().postMessage({ id, command: String(command), args: args.map(String) })
    } catch (error) {
      pending.delete(id)
      reject(error)
    }
  })
}
