// Launch helpers shared by every app page on the site.
window.openCedron = (key, title, source, args) => {
  try {
    const ref = 'cedron.link.' + key
    const id = localStorage.getItem(ref) || crypto.randomUUID()
    localStorage.setItem('cedron.app.' + id, JSON.stringify({title,source,args}))
    localStorage.setItem(ref,id)
    window.open("/run/#" + id, "_blank", "noopener")
  } catch { alert('Enable browser storage to save a local app link.') }
}
// A bookmarkable app-only page preserves the editor, files and undo stack.
document.addEventListener('DOMContentLoaded', () => {
  const full = document.querySelector('#fullscreen')
  const isolated = () => new URL(location.href).searchParams.get('full') === '1'
  const routes = {'/lite.html':'agent.html?full=1#workspace','/script.html':'cedron.html?full=1#play'}
  function apply(){
    const active = isolated()
    if(active && routes[location.pathname])return location.replace(routes[location.pathname])
    if(full)full.textContent=active?'Exit full screen':'Full screen'
    document.body.classList.toggle('is-focused',active)
    document.body.classList.toggle('focus',active)
  }
  function toggle(){
    if(routes[location.pathname])return location.assign(routes[location.pathname])
    const url = new URL(location.href)
    if(isolated())url.searchParams.delete('full')
    else url.searchParams.set('full','1')
    history.pushState(history.state,'',url)
    apply()
    if(isolated())window.scrollTo(0,0)
  }
  window.toggleFullscreen=toggle
  if(full){
    full.onclick=toggle
    if(document.body.hasAttribute('data-app')){
      const exit=document.createElement('button')
      exit.className='app-exit'
      exit.textContent='Exit full screen'
      exit.onclick=toggle
      document.body.append(exit)
    }
    window.addEventListener('popstate',apply)
    document.addEventListener('keydown',e=>{
      if(e.key==='Escape' && isolated() && !document.querySelector('dialog[open]'))toggle()
    })
    apply()
  }
  const copy = document.querySelector('#copy')
  if (copy) copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(location.href)
      copy.textContent = 'Copied · local link'
      setTimeout(() => copy.textContent = 'Copy link',2000)
    } catch { prompt('Local bookmark',location.href) }
  }
})
