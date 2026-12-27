import {prepare,snapshot,restore,score} from './pantry-trial.mjs'

const el=id=>document.getElementById(id)
function save(id,name,data){
  el(id).onclick=()=>{
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([data],{type:name.endsWith('.csv')?'text/csv':'text/plain'}))
    a.download=name
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
}
function table(target,labels,rows){
  const wrap=document.createElement('div')
  wrap.className='scroll'
  wrap.tabIndex=0
  const grid=document.createElement('table')
  const head=grid.createTHead().insertRow()
  for(const label of labels){
    const field=document.createElement('th')
    field.textContent=label
    head.append(field)
  }
  const body=grid.createTBody()
  for(const values of rows){
    const row=body.insertRow()
    for(const value of values)row.insertCell().textContent=value
  }
  wrap.append(grid)
  el(target).append(wrap)
}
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
  el('export-result').hidden=true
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
    table('outcome',['Plan','Units uncovered','Sites short'],[
      ['Usual',result.usualGap,result.usualShort],['Pantry',result.planGap,result.planShort]])
    table('outcome',['Site','Requested','Usual gap','Pantry gap'],
      result.rows.map(r=>[r.name,r.requested,r.usualGap,r.planGap]))
    save('export-result','comparison.csv',result.csv)
    el('export-result').hidden=false
  }catch(e){if(current===revision)output.textContent=e.message}
}
