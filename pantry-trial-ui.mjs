import {prepare,snapshot,restore,score,boundsProof} from './pantry-trial.mjs'

import {save,table} from './pantry-files.mjs'
const el=id=>document.getElementById(id)
let worker,timer
function reset(){
  worker?.terminate()
  worker=null
  clearTimeout(timer)
  el('exports').hidden=true
  el('preview').replaceChildren()
}
el('delivery').oninput=reset
el('delivery').onsubmit=event=>{
  event.preventDefault()
  reset()
  const preview=el('preview')
  try{
    const {source,input}=prepare(el('sheet').value,el('days').valueAsNumber,el('size').valueAsNumber)
    const job=worker=new Worker('assets/play/worker.js',{type:'module'})
    preview.textContent='Solving with Orbit…'
    function fail(message){
      if(job!==worker)return
      reset()
      preview.textContent=message
    }
    job.onerror=()=>fail('Could not load Orbit. Try again.')
    timer=setTimeout(()=>fail('Calculation timed out. Try again.'),30000)
    job.onmessage=({data})=>{
      if(job!==worker||data.ready)return
      if(data.error)return fail(data.error)
      try{
        const {csv,template,check,rows}=snapshot(input,data.value)
        reset()
        const reserve=input.boxes-rows.reduce((n,s)=>n+s.send,0)
        preview.textContent=`${input.boxes} boxes available. Pantry holds ${reserve} in reserve.`
        table('preview',['Site','Usual boxes','Pantry boxes'],rows.map(s=>[s.name,s.usual,s.send]))
        save('plans','plans.csv',csv)
        save('template','requests.csv',template)
        save('audit','pantry.cedr',check)
        el('exports').hidden=false
      }catch(e){fail(e.message)}
    }
    job.postMessage({source,args:[]})
  }catch(e){reset();preview.textContent=e.message}
}
let revision=0
function clearScore(){
  revision++
  el('outcome').replaceChildren()
  el('export-result').hidden=el('bounds').hidden=true
}
el('scoring').onchange=clearScore
el('scoring').onsubmit=async event=>{
  event.preventDefault()
  clearScore()
  const current=revision
  const output=el('outcome')
  try{
    const files=[el('saved').files[0],el('requests').files[0]]
    if(files.some(f=>f.size>32768))throw Error('Use files up to 32 KB each.')
    const [plans,requests]=await Promise.all(files.map(f=>f.text()))
    if(current!==revision)return
    const input=restore(plans)
    const result=score(input,requests)
    output.textContent=`Over ${input.days} days with ${input.boxes} boxes of ${input.size} units, Pantry would keep ${result.reserve} boxes in reserve.`
    if(result.partial){
      const {low,high,siteLow,siteHigh}=result
      const verdict=document.createElement('h2')
      verdict.textContent=low>0?'Pantry covers more units across the full range':
        high<0?'The usual plan covers more units across the full range':
        low===high?'Both plans cover the same number of units':'The counts do not establish a winner'
      const key=document.createElement('p')
      key.textContent='Positive values favor Pantry. Negative values favor the usual plan. Zero means a tie.'
      output.append(verdict,key)
      table('outcome',['Pantry advantage','Lowest','Highest'],[
        ['Extra units covered',low,high],['Fewer sites short',siteLow,siteHigh]])
      table('outcome',['Site','Requested','Low (units)','High (units)'],
        result.rows.map(r=>[r.name,String(r.requested)+(r.minimum?'+':''),r.low,r.high]))
    }else{
      table('outcome',['Plan','Units uncovered','Sites short'],[
        ['Usual',result.usualGap,result.usualShort],['Pantry',result.planGap,result.planShort]])
      table('outcome',['Site','Requested','Usual gap','Pantry gap'],
        result.rows.map(r=>[r.name,r.requested,r.usualGap,r.planGap]))
    }
    save('export-result','comparison.csv',result.csv)
    save('bounds','outcome.cedr',boundsProof(input,result))
    el('export-result').hidden=el('bounds').hidden=false
  }catch(e){if(current===revision)output.textContent=e.message}
}
