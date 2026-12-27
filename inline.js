(() => {
  const page = location.pathname.split('/').pop()
  let module
  function launch(source, args, output, done) {
    const worker = new Worker('assets/play/worker.js',{type:'module'})
    let finished = false
    function finish(message) {
      if (finished) return
      finished = true
      clearTimeout(timer)
      worker.terminate()
      output.textContent = message
      done()
    }
    output.textContent='Loading Fresco Script…'
    let timer = setTimeout(()=>finish('Load timed out. Check your connection and try again.'),30000)
    worker.onerror=()=>finish('Unable to start the browser runtime.')
    worker.onmessage=({data})=>{
      if(data.ready) {
        module=data.module
        clearTimeout(timer)
        timer=setTimeout(()=>finish('Stopped after five seconds.'),5000)
        output.textContent='Running…'
      } else if (data.error) finish(data.error)
      else {
        let value=data.value
        if(value.startsWith('"')&&value.endsWith('"')) {
          try {value=JSON.parse(value)} catch {}
        }
        finish(value || 'No output')
      }
    }
    worker.postMessage({module,source,args})
    return ()=>finish('Stopped')
  }
  function save(source,name) {
    const link=document.createElement('a')
    link.download=name
    link.href=URL.createObjectURL(new Blob([source+'\n'],{type:'text/plain'}))
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),1000)
  }
  const samples={
    'invoice-check.fres':'1250 300 pending','invoice-batch.fres':'1250 300 pending',
    'total.fres':'1250 300 75','csv_summary.fres':'','release-ai-gate.fres':'40',
    'commit-title.fres':'APP-142 add invoice','dispatch.fres':'A17 B03 C21 / A17 A17 D09',
    'forecast.fres':'2'
  }
  const host=document.getElementById('route-builder')
  if(!host) return
  host.className='sample'
  host.innerHTML=`<div class="repl">
  <label>Folder prefix<input maxlength="100" value="release/"></label>
  <label>Review task<input maxlength="180" value="Verify the release checklist and rollback plan"></label>
  <label>Changed paths, one per line<textarea rows="3" spellcheck="false">release/invoice-batch.fres
docs/release-notes.md</textarea></label>
  <button class="run" type="button">Preview tasks</button><button type="button" class="save">Save my-review.fres</button>
  <output aria-live="polite">Preview the rule before installing.</output>
  <details><summary>Generated source</summary><pre><code></code></pre></details></div>`
  const [folder,task]=host.querySelectorAll('input'), paths=host.querySelector('textarea')
  const code=host.querySelector('code'), out=host.querySelector('output')
  const run=host.querySelector('.run'), download=host.querySelector('.save')
  let expr,stop
  function refresh() {
    stop?.()
    const f=folder.value.trim(), t=task.value.trim()
    download.disabled=run.disabled=!f||!t
    expr=`(let ((prefix ${JSON.stringify(f)}))
      (let ((n (string-length prefix)))
        (string-append "- [ ] "
          (if (and (>= (string-length path) n)
                   (string=? prefix (substring path 0 n)))
              ${JSON.stringify(t)}
              "Assign a reviewer")
          " — " path)))`
    code.textContent=`(plugin "my-review"
  (version "0.1.0")
  (hook run (path)
    ${expr}))`
    out.textContent=run.disabled?'Enter both a prefix and a task.':'Preview the rule before installing.'
  }
  host.oninput=refresh
  refresh()
  run.onclick=()=>{
    if(stop)return stop()
    const inputs=paths.value.split(/\r?\n/).filter(Boolean)
    if(!inputs.length){out.textContent='Enter a path.';return}
    run.textContent='Stop'
    stop=launch('(string-join (map (lambda (path) '+expr+') args) "\\n")',inputs,out,()=>{stop=null;run.textContent='Preview tasks'})
  }
  download.onclick=()=>save(code.textContent,'my-review.fres')
})()
