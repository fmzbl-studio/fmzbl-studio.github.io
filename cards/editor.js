import {createWllamaModel,modelById} from '/assets/play/cedron-lite.js'
import {deck,illustration} from './flock.js'
import {requestAnalysis,renderAnalysis,clearAnalysis} from './studio.js'

const $=id=>document.getElementById(id)
const draft=$('draft'), preferences=$('preferences')
const settingsKey='cards.editor.v1'
const status=text=>{
  const node=$('editorStatus')
  if(!node)return
  node.textContent=text
  const busy=/^(Checking|Loading|Reading|Thinking|Model ·)/.test(text)
  node.dataset.busy=String(busy)
  node.setAttribute('aria-busy',String(busy))
}
const defaultConfig={engine:'off',mode:'proofread',idle:2500,notes:false,autoSuggest:false}
let settings, paused=false, note=false, revision=0, timer, model, loading, download, generation
let suggestion, undo, queued, running=false, worker, serial=0
const cache=new Map(), requests=new Map()
try{settings=JSON.parse(localStorage.getItem(settingsKey))}catch{}
const first=!settings
settings={...defaultConfig,...settings}
const active=()=>!paused && settings.engine!=='off'
const neural=()=>['lite','balanced'].includes(settings.engine)

function describe(){
  const engine=$('engine').value
  const ai=['lite','balanced'].includes(engine)
  const spec=modelById(engine)
  $('privacy').textContent=ai?
    'Downloads '+spec.short+' ('+spec.sizeMB+' MB) from Hugging Face and a runtime from jsDelivr. Inference runs on this device. The Cedron writing engine also checks grammar, style, readability and structure locally. Review suggestions for mistakes. Best for short English passages.':
    engine==='rules'?'Check repeated words, spacing and writing-engine feedback locally. No AI download.':'Suggestions are off. Cedron writing-engine analysis is still available from Ask for recommendation and Analyze.'
  $('styleMode').disabled=!ai
  $('idle').disabled=$('notesAI').disabled=engine==='off'
  $('saveAI').textContent=ai && engine!==settings.engine?'Enable · '+spec.sizeMB+' MB':'Save settings'
}
function configure(){
  if($('prefTheme'))$('prefTheme').value=document.body.classList.contains('dark')?'dark':'light'
  $('engine').value=first && !settings.engineConfigured?'lite':settings.engine
  $('styleMode').value=settings.mode
  $('idle').value=settings.idle
  $('notesAI').checked=settings.notes
  if($('autoSuggest'))$('autoSuggest').checked=!!settings.autoSuggest
  describe()
  preferences.showModal()
}
function cancel(){
  clearTimeout(timer)
  revision++
  generation?.abort()
  queued=null
  suggestion=null
  $('suggestion').hidden=true
}
function ready(){
  $('pauseAI').hidden=settings.engine==='off'
  $('pauseAI').textContent=paused?'Resume':'Pause'
  status(paused?'Paused':settings.engine==='off'?'Off':loading?'Loading model…':
    settings.engine==='rules'?'Cedron checks':model?model.spec.short+' · Local':'Local AI')
}
function release(){
  download?.abort()
  download=null
  loading=null
  const previous=model
  model=null
  if(previous)previous.unload().catch(()=>{})
}
function apply(engine){
  cancel()
  if(engine!==settings.engine)release()
  cache.clear()
  settings={engine,engineConfigured:true,mode:$('styleMode').value,idle:Number($('idle').value),notes:$('notesAI').checked,autoSuggest:!!$('autoSuggest')?.checked}
  const nextTheme=$('prefTheme')?.value
  if(nextTheme && typeof window.cardsApplyTheme==='function')window.cardsApplyTheme(nextTheme)
  try{localStorage.setItem(settingsKey,JSON.stringify(settings))}catch{}
  paused=false
  preferences.close()
  ready()
  if(neural())load().catch(()=>{})
}
$('configure').onclick=configure
$('settings')?.addEventListener('click',configure)
$('settingsMenu')?.addEventListener('click',()=>{ $('fileMenu').close(); configure() })
$('closeSettings')?.addEventListener('click',()=>preferences.close())
$('engine').onchange=describe
$('noAI').onclick=()=>apply('off')
$('prefForm').onsubmit=e=>{e.preventDefault();apply($('engine').value)}
$('pauseAI').onclick=()=>{
  cancel()
  paused=!paused
  if(paused && loading)release()
  ready()
}
function load(){
  if(model)return Promise.resolve(model)
  if(loading)return loading
  const controller=new AbortController()
  download=controller
  status('Loading local model…')
  loading=createWllamaModel({
    model:settings.engine,signal:controller.signal,
    onProgress:({loaded,total})=>{
      if(!controller.signal.aborted && total)status('Model · '+Math.round(100*loaded/total)+'%')
    }
  }).then(loaded=>{
    if(controller.signal.aborted){loaded.unload().catch(()=>{});throw Error('Canceled')}
    model=loaded
    return model
  }).catch(error=>{
    if(!controller.signal.aborted){
      paused=true
      ready()
      status('Model unavailable · Resume to retry or choose Cedron checks')
    }
    throw error
  }).finally(()=>{
    if(download===controller){
      loading=null
      download=null
      if(model)ready()
    }
  })
  return loading
}

// The same isolated Cedron worker plans the token limit and checks each result.
function check(text,candidate=''){
  if(!worker){
    worker=new Worker('editor-worker.js',{type:'module'})
    worker.onmessage=({data})=>{
      const request=requests.get(data.id)
      if(!request)return
      requests.delete(data.id)
      if(data.error)request.reject(Error('Editorial check failed'))
      else request.resolve(data.result)
    }
    worker.onerror=()=>{
      for(const request of requests.values())request.reject(Error('Worker unavailable'))
      requests.clear()
      worker.terminate()
      worker=null
    }
  }
  return new Promise((resolve,reject)=>{
    const id=++serial
    requests.set(id,{resolve,reject})
    worker.postMessage({id,args:[text,settings.mode,candidate]})
  })
}

// Only inspect a bounded window around the cursor, even in long manuscripts.
function passage(manual){
  let start=draft.selectionStart,end=draft.selectionEnd
  const value=draft.value
  if(start===end || !manual){
    const base=Math.max(0,end-602), limit=Math.min(value.length,end+602)
    const windowText=value.slice(base,limit)
    const segments=typeof Intl.Segmenter==='function'?
      new Intl.Segmenter(undefined,{granularity:'sentence'}).segment(windowText):
      windowText.matchAll(/[^.!?\n]+[.!?]*\s*/gu)
    for(const part of segments){
      const text=part.segment??part[0]
      if(part.index+text.length<end-base)continue
      start=base+part.index
      end=start+text.length
      break
    }
  }
  if(end-start>604)return null
  const raw=value.slice(start,end),text=raw.trim()
  start+=raw.length-raw.trimStart().length
  if(!text||text.length>600)return null
  return {start,text,rev:revision}
}
function current(job){
  return job.rev===revision && !draft.readOnly &&
    draft.value.slice(job.start,job.start+job.text.length)===job.text
}
function diff(before,after){
  const a=before.split(/(\s+)/),b=after.split(/(\s+)/)
  let i=0,j=0
  while(i<a.length && a[i]===b[i])i++
  while(j<Math.min(a.length,b.length)-i && a.at(-1-j)===b.at(-1-j))j++
  const del=document.createElement('del'),ins=document.createElement('ins')
  del.textContent=a.slice(i,a.length-j).join('')
  ins.textContent=b.slice(i,b.length-j).join('')
  $('diff').replaceChildren(a.slice(0,i).join(''),del,del.textContent&&ins.textContent?' ':'',ins,a.slice(a.length-j).join(''))
}
const families={proofread:'Seeds',clarity:'Signals',concise:'Tides'}
function cardFor(job,guide){
  if(guide.quick){
    const name=/repeated/i.test(guide.hint)?'The Echo':/space/i.test(guide.hint)?'The Gap':null
    if(name)return deck.find(card=>card.name===name)||deck[0]
  }
  const family=guide.quick?'Seeds':families[settings.mode]||'Feathers'
  const pool=deck.filter(card=>card.family===family)
  let hash=7
  for(const char of job.text)hash=(hash*31+char.codePointAt(0))>>>0
  return pool[hash%pool.length]
}
function show(job,candidate,guide){
  suggestion={...job,candidate}
  const card=cardFor(job,guide)
  diff(job.text,candidate)
  $('editCard').innerHTML=illustration(card)
  $('editTitle').textContent=card.name+' · '+(guide.quick?'Cedron quick fix':'Local AI · '+$('styleMode').selectedOptions[0].text)
  $('editCardPrompt').textContent=card.prompt
  $('explanation').textContent=guide.hint
  $('suggestion').hidden=false
  status('Card drawn · one suggestion')
}
const instructions={
  proofread:'Correct spelling, grammar, and punctuation only.',
  clarity:'Make the sentence clearer with minimal changes.',
  concise:'Make the sentence shorter by removing redundant words.'
}
function engineReview(job){
  requestAnalysis(job.text).then(result=>{
    if(result && current(job))renderAnalysis(result,'Ask for recommendation · '+job.text.slice(0,40))
  }).catch(()=>{})
}
function showSuggestion(job,candidate,guide){
  show(job,candidate,guide)
}
async function review(job){
  engineReview(job)
  const guide=await check(job.text)
  if(!current(job))return
  if(!guide.safe)return status(guide.reason)
  if(guide.quick){showSuggestion(job,guide.quick,guide);return}
  if(!neural())return status('Cedron checks · see writing analysis')
  const key=JSON.stringify([settings.engine,settings.mode,job.text])
  let candidate=cache.get(key)
  if(candidate===undefined){
    const local=await load()
    if(!current(job))return
    status('Reading locally…')
    generation=new AbortController()
    const messages=[
      {role:'system',content:'You are an English proofreader. '+instructions[settings.mode]+' Keep the meaning and voice. Return only the corrected text without explanations.'},
      {role:'user',content:job.text}
    ]
    status('Thinking with the local model…')
    const raw=await local.chat(messages,{maxTokens:guide.budget,temperature:0,signal:generation.signal})
    if(!current(job))return
    candidate=raw.trim()
    if(!job.text.startsWith('"')&&candidate.startsWith('"')&&candidate.endsWith('"'))candidate=candidate.slice(1,-1)
    if(cache.size>=24)cache.delete(cache.keys().next().value)
    cache.set(key,candidate)
  }
  if(candidate===job.text)return status('No changes suggested')
  if(!candidate||/^(?:here is|corrected text:|sure[,!]|explanation:)/i.test(candidate))return status('No usable edit')
  const guard=await check(job.text,candidate)
  if(!current(job))return
  if(!guard.safe)return status('Skipped · '+guard.reason)
  showSuggestion(job,candidate,guide)
}
async function pump(){
  if(running)return
  running=true
  try{
    while(queued){
      const job=queued
      queued=null
      try{await review(job)}
      catch{if(current(job))status('Recommendation unavailable · try again')}
      finally{generation=null}
    }
  }finally{running=false}
}
function request(manual){
  cancel()
  if(draft.readOnly)return status('Restore this document to edit')
  const job=passage(manual)
  if(!job)return status('Select up to 600 characters of prose')
  queued=job
  status('Checking…')
  pump()
}
$('review').onclick=()=>request(true)
$('skip').onclick=()=>{cancel();ready();draft.focus()}
function replace(start,before,after){
  draft.focus()
  const scroll=draft.scrollTop
  draft.setSelectionRange(start,start+before.length)
  if(!document.execCommand('insertText',false,after)){
    draft.setRangeText(after,start,start+before.length,'end')
    draft.dispatchEvent(new Event('input'))
  }
  draft.scrollTop=scroll
  cancel()
  ready()
}
$('accept').onclick=()=>{
  const job=suggestion
  if(!job||!current(job))return
  replace(job.start,job.text,job.candidate)
  undo=job
  $('undoAI').hidden=false
}
$('undoAI').onclick=()=>{
  if(undo && draft.value.slice(undo.start,undo.start+undo.candidate.length)===undo.candidate){
    replace(undo.start,undo.candidate,undo.text)
  }
  undo=null
  $('undoAI').hidden=true
}
function reset(){
  cancel()
  clearAnalysis()
  undo=null
  $('undoAI').hidden=true
  ready()
}
document.addEventListener('cards:open',({detail})=>{note=detail?.kind==='note';reset()})
draft.addEventListener('input',event=>{
  reset()
  if(!active()||!settings.autoSuggest||!settings.idle||event.isComposing||note&&!settings.notes)return
  timer=setTimeout(()=>{
    if(!document.hidden&&!draft.hidden&&document.activeElement===draft)request(false)
  },settings.idle)
})
document.addEventListener('visibilitychange',()=>{if(document.hidden){cancel();ready()}})
ready()
if(first)configure()
