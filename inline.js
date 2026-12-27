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
  document.querySelectorAll('.sample').forEach((box,i)=>{
    const pre=box.querySelector('pre')
    const type=pre.classList[0]
    const original=pre.textContent
    const simple=page==='wiki-learn.html' && ['scheme','fres'].includes(type)
    const workspace=page==='wiki-workspace.html' && /^\(define \(amounts|\(define amounts/.test(original)
    if(!Object.hasOwn(samples,type) && !simple && !workspace) return
    const label=Object.hasOwn(samples,type)?type:'example-'+(i+1)+'.fres'
    const initial=Object.hasOwn(samples,type)?samples[type]:(/batches-needed/.test(original)?'25 6':(/\bargs\b/.test(original)?'1250 300 75':''))
    const edit=document.createElement('button')
    edit.type='button'
    edit.className='edit-live'
    edit.textContent='Edit and run'
    edit.setAttribute('aria-expanded','false')
    const bar=box.querySelector('.bar')
    const copy=bar.querySelector('button')
    bar.insertBefore(edit,copy)
    const panel=document.createElement('div')
    panel.className='repl'
    panel.hidden=true
    panel.innerHTML='<label>Source<textarea spellcheck="false" autocapitalize="off"></textarea></label><label>Arguments<input spellcheck="false" placeholder="Optional inputs"></label><button type="button" class="run">Run</button><button type="button" class="reset">Reset</button><button type="button" class="save">Save .fres</button><output aria-live="polite">Run to see the result.</output>'
    box.append(panel)
    const source=panel.querySelector('textarea'), args=panel.querySelector('input')
    const result=panel.querySelector('output'), run=panel.querySelector('.run')
    source.value=original
    args.value=initial
    source.rows=Math.min(17,Math.max(3,original.split('\n').length+1))
    let stop
    edit.onclick=()=>{
      panel.hidden=!panel.hidden
      edit.setAttribute('aria-expanded',String(!panel.hidden))
      edit.textContent=panel.hidden?'Edit and run':'View original'
      copy.hidden=!panel.hidden
      if(panel.hidden)stop?.()
    }
    run.onclick=()=>{
      if(stop)return stop()
      if(args.value.split('"').length%2===0){result.textContent='Close the quoted input.';return}
      const inputs=Array.from(args.value.matchAll(/"([^"]*)"|(\S+)/g),m=>m[1]??m[2])
      run.textContent='Stop'
      stop=launch(source.value,inputs,result,()=>{stop=null;run.textContent='Run'})
    }
    panel.onkeydown=e=>{
      if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();run.click()}
    }
    panel.querySelector('.reset').onclick=()=>{stop?.();source.value=original;args.value=initial;result.textContent='Original restored.'}
    panel.querySelector('.save').onclick=()=>save(source.value,label)
  })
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
