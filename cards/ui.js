const $=id=>document.getElementById(id)
const draft=$('draft')
const body=document.body.classList
function panel(name){
  const show=!body.contains(name)
  body.remove('writing','browsing','planning')
  if(show)body.add(name)
  $('focus').textContent=body.contains('writing')?'Exit focus':'Focus'
}
$('focus').onclick=()=>panel('writing')
$('plan').onclick=()=>panel('planning')
$('library').onclick=()=>panel('browsing')
$('files').onclick=()=>$('fileMenu').showModal()
$('documents').onclick=e=>{if(e.target.closest('.doc'))body.remove('browsing')}
for(const id of ['newDraft','newCard','create'])$(id)?.addEventListener('click',()=>body.remove('browsing'))
document.onkeydown=e=>{
  if(e.key==='Escape'&&body.contains('writing'))panel('writing')
  if(e.target!==draft||!(e.ctrlKey||e.metaKey))return
  const token={b:'**',i:'*'}[e.key.toLowerCase()]
  if(token){e.preventDefault();format(token,true)}
}
function format(token,wrap){
  if(draft.readOnly||draft.hidden)return
  draft.focus()
  const start=wrap?draft.selectionStart:draft.value.lastIndexOf('\n',draft.selectionStart-1)+1
  const end=draft.selectionEnd
  const selected=draft.value.slice(start,end)
  const insert=wrap?token+(selected||'text')+token:selected.split('\n').map(l=>token+l).join('\n')
  draft.setSelectionRange(start,end)
  if(!document.execCommand('insertText',false,insert)){
    draft.setRangeText(insert,start,end,'end')
    draft.dispatchEvent(new Event('input'))
  }
  draft.setSelectionRange(start+token.length,start+insert.length-(wrap?token.length:0))
}
for(const b of document.querySelectorAll('[data-format],[data-line]')){
  b.onclick=()=>format(b.dataset.format||b.dataset.line,!!b.dataset.format)
}
function render(){
  const view=$('reading')
  view.replaceChildren()
  for(const line of draft.value.split('\n')){
    const block=document.createElement(/^#{1,3} /.test(line)?'h2':line.startsWith('> ')?'blockquote':'div')
    const text=line.replace(/^(#{1,3}|>) /,'').replace(/^- /,'• ')||'\u00a0'
    for(const part of text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/)){
      if(/^\*.+\*$/.test(part)){
        const span=document.createElement(part.startsWith('**')?'strong':'em')
        span.textContent=part.replace(/^\*+|\*+$/g,'')
        block.append(span)
      }else block.append(part)
    }
    view.append(block)
  }
}
function preview(on){
  if(on)render()
  draft.hidden=on
  $('reading').hidden=!on
  $('preview').textContent=on?'Edit':'Preview'
  for(const b of document.querySelectorAll('[data-format],[data-line]'))b.disabled=on||draft.readOnly
}
$('preview').onclick=()=>preview(!draft.hidden)
window.onbeforeprint=render
function count(){
  $('words').textContent=(draft.value.match(/\S+/g)||[]).length.toLocaleString()+' words'
}
draft.addEventListener('input',count)
document.addEventListener('cards:open',()=>{preview(false);count()})
let promptInstall
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();promptInstall=event})
$('install').onclick=async()=>{
  if(promptInstall){await promptInstall.prompt();promptInstall=null}
  else $('instructions').hidden=false
}
if('serviceWorker' in navigator){
  navigator.serviceWorker.register('./sw.js?v=14', {updateViaCache: 'none'}).then(()=>navigator.serviceWorker.ready)
    .then(()=>$('offline').textContent='Offline workspace ready on this device.')
    .catch(()=>$('offline').textContent='Offline installation unavailable.')
}


// Field paper is the default; night mode is one click away.
const themeKey = 'cards.theme.v1'
let cardsTheme = 'light'
try { cardsTheme = localStorage.getItem(themeKey) === 'dark' ? 'dark' : 'light' } catch {}
function applyCardsTheme(next) {
  cardsTheme = next
  try { localStorage.setItem(themeKey, next) } catch {}
  document.body.classList.toggle('dark', next === 'dark')
  const button = $('theme')
  if (button) {
    button.textContent = next === 'dark' ? 'Day' : 'Night'
    button.setAttribute('aria-pressed', String(next === 'dark'))
  }
}
applyCardsTheme(cardsTheme)
window.cardsApplyTheme = applyCardsTheme
if ($('theme')) $('theme').onclick = () => {
  const next = cardsTheme === 'dark' ? 'light' : 'dark'
  try { localStorage.setItem(themeKey, next) } catch {}
  applyCardsTheme(next)
}
