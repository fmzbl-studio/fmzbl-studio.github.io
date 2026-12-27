(() => {
  const page = location.pathname.split('/').pop() || 'index.html'
  const name = document.querySelector('h1')?.textContent.trim()
  const store = 'fmzbl.desk.v2'
  const desk = document.getElementById('desk')
  const history = () => {
    try {
      const data = JSON.parse(localStorage.getItem(store) || '[]')
      return data.filter(x=>/^[a-z0-9-]+\.html$/.test(x.path) && typeof x.name === 'string').slice(0,5)
    } catch {return []}
  }
  function link(path, title, hint) {
    const a = document.createElement('a')
    a.href = path
    a.textContent = title
    if (hint) {
      const small = document.createElement('small')
      small.textContent = hint
      a.append(small)
    }
    return a
  }
  if (desk) {
    const render = () => {
      const items = history()
      desk.hidden = !items.length
      document.getElementById('recent').replaceChildren(...items.map(item=>link(item.path,item.name)))
    }
    render()
    window.addEventListener('storage',render)
    document.getElementById('clear-desk').onclick=()=>{
      try {localStorage.removeItem(store)} catch {}
      render()
    }
  } else if (name && page !== 'index.html') {
    try {
      const next = [{name,path:page}, ...history().filter(x=>x.path!==page)].slice(0,5)
      localStorage.setItem(store,JSON.stringify(next))
    } catch {}
  }
  const dialog = document.createElement('dialog')
  dialog.className = 'lab-finder'
  dialog.setAttribute('aria-label','Search the lab')
  dialog.innerHTML = '<div><input type="search" placeholder="Search projects, examples and commands" aria-label="Search the lab" autocomplete="off"><button type="button" aria-label="Close search">Esc</button></div><div class="lab-hits" aria-live="polite"></div>'
  document.body.append(dialog)
  const input = dialog.querySelector('input'), results = dialog.querySelector('.lab-hits')
  const top = [
    ['index.html#workbench','Workbench','Scripts, AI workflows, visual apps and local chat'],
    ['wiki-recipes.html','Live examples','Edit a working program'],
    ['wiki-review-route.html#make-it-yours','Plugin builder','Customize a review rule and export my-review.fres'],
    ['fresco-start.html','Fresco','Release readiness workshop'],
    ['fresco-script.html#play','Fresco Script playground','Ten programs with editable inputs'],
    ['wiki-catalog.html','Plugin library','30 examples with source'],
    ['learn.html','Learning path','Eight stages and browser challenges'],
    ['inspect.html','Plugin inspector','Review a file on your computer'],
    ['museum.html','Debugging room','Repair a failing program'],
    ['proofs.html','Test bench','Verify outputs'],
    ['multiverse.html','Local multiverse','Optional browser chat with three agents'],
    ['versions.html','Downloads','Platforms and releases'],
    ['handbook.html','Command handbook','Troubleshooting and installation']
  ]
  let corpus, load
  async function search() {
    const query=input.value.trim().toLowerCase()
    if (!query) {results.replaceChildren(...top.slice(0,6).map(args=>link(...args)));return}
    if (!corpus) {
      load ||= fetch('wiki-index.json').then(r=>r.json())
      try {corpus=await load} catch {load=null;results.textContent='Could not load the index. Try again.';return}
    }
    if (query!==input.value.trim().toLowerCase()) return
    const matches=[]
    for(const [url,title,desc,body=''] of [...top,...corpus]) {
      const heading=title.toLowerCase()
      const text=(heading+' '+desc+' '+body).toLowerCase()
      const words=query.split(/\s+/)
      if(!words.every(w=>text.includes(w)))continue
      matches.push({url,title,desc,score:(heading===query?100:heading.includes(query)?30:0)+words.filter(w=>heading.includes(w)).length*8+Number(text.includes(query))})
    }
    results.replaceChildren(...matches.sort((a,b)=>b.score-a.score).slice(0,20).map(m=>link(m.url,m.title,m.desc)))
    if (!matches.length) results.textContent='No matches. Try a command, filename or shorter phrase.'
    results.scrollTop=0
  }
  function show() {
    dialog.showModal()
    input.focus()
    input.select()
    search()
  }
  dialog.querySelector('button').onclick=()=>dialog.close()
  dialog.onclick=e=>{if(e.target===dialog)dialog.close()}
  input.oninput=search
  dialog.onkeydown=e=>{
    if(e.key==='Enter'&& e.target===input) {e.preventDefault();results.querySelector('a')?.click()}
    if(e.key==='ArrowDown'||e.key==='ArrowUp') {
      e.preventDefault()
      if(e.key==='ArrowUp')(e.target===input?input:e.target.previousElementSibling||input).focus()
      else (e.target===input?results.firstElementChild:e.target.nextElementSibling)?.focus()
    }
  }
  const finder=document.querySelector('.finder')
  if(finder) finder.onclick=show
  document.addEventListener('keydown',e=>{
    if(dialog.open || e.target.matches('textarea, input, select, [contenteditable]'))return
    if(((e.ctrlKey||e.metaKey) && e.key==='k') || (e.key==='/' && !document.querySelector('.wiki'))) {
      e.preventDefault()
      show()
    }
  })
})()
