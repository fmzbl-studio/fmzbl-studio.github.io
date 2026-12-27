import init, {run, tree} from './runtime.js'

self.onmessage = async ({data}) => {
  try {
    let module = data.module
    if (!module) {
      const response = await fetch(new URL('./runtime_bg.wasm', import.meta.url))
      if (!response.ok) throw new Error('Could not load Fresco Script. Please try again.')
      module = WebAssembly.compileStreaming && response.headers.get('content-type') === 'application/wasm'
        ? await WebAssembly.compileStreaming(response)
        : await WebAssembly.compile(await response.arrayBuffer())
    }
    await init({module_or_path: module})
    self.postMessage({ready: true, module})
    const value = data.inspect ? tree(data.source) : run(data.source, data.args)
    self.postMessage({value: value.length > 32768 ? value.slice(0, 32768) + '\n… Output truncated' : value})
  } catch (error) {
    self.postMessage({error: String(error).slice(0, 4096)})
  }
}
