import {question,verifyAudit} from './pantry-reversal.mjs'
import {save,table} from './pantry-files.mjs'
const el=id=>document.getElementById(id)
let operation
export function clearReversal(){
  operation?.abort()
  operation=null
  el('reversal').hidden=true
  el('change-check').hidden=true
  el('change-result').replaceChildren()
}
export function offerReversal(result,size){
  const request=question(result,size)
  const {gap,trailing,leading}=request
  const button=el('change-run')
  button.disabled=false
  el('reversal').hidden=false
  el('change-question').textContent=gap===0?
    'The two plans tie. How many unrecorded lunch requests would put Pantry ahead?':
    `${trailing} trails ${leading} by ${gap} lunches. How many unrecorded requests would reverse the result?`
  button.onclick=async()=>{
    const controller=operation=new AbortController()
    const {signal}=controller
    const output=el('change-result')
    output.textContent='Solving with Orbit…'
    button.disabled=true
    let worker
    const timer=setTimeout(()=>controller.abort(),30000)
    try{
      const response=await fetch('pantry-reversal.cedr',{signal})
      if(!response.ok)throw Error()
      const source=(await response.text())+'\n'+request.code
      signal.throwIfAborted()
      const value=await new Promise((resolve,reject)=>{
        worker=new Worker('assets/play/worker.js',{type:'module'})
        signal.onabort=()=>reject(Error())
        worker.onerror=()=>reject(Error())
        worker.onmessage=({data})=>{
          if(!data.ready)data.error?reject(Error()):resolve(data.value)
        }
        worker.postMessage({source,args:[]})
      })
      if(operation!==controller)return
      const {answer,checks,noLoss,strict}=verifyAudit(request,value)
      if(!answer){
        output.textContent=`${trailing} cannot pull ahead by increasing requests alone with these shipments.`
      }else{
        const shared=answer.count-gap-1
        const label=trailing==='Pantry'?'Pantry':'proportional distribution'
        output.textContent=`It would take at least ${answer.count} additional ${answer.count===1?'request':'requests'}. Here is one way to put ${label} ahead by one lunch.`
        table('change-result',['Site','Recorded','Added','Hypothetical total'],answer.details)
        if(shared){
          const explanation=document.createElement('p')
          explanation.textContent=`Both plans can cover ${shared} of the extra requests. Only ${label} can cover the remaining ${gap+1}.`
          output.append(explanation)
        }
      }
      if(checks.length)offerChecks(output,request,checks,noLoss,strict)
      save('change-check','reversal.cedr',source)
      el('change-check').hidden=false
    }catch{
      if(operation===controller){
        output.textContent='Could not finish the calculation. Try again.'
        button.disabled=false
      }
    }finally{
      clearTimeout(timer)
      worker?.terminate()
    }
  }
}

function offerChecks(output,{gap,trailing},checks,noLoss,strict){
  const panel=document.createElement('details')
  panel.id='check-sites'
  const summary=document.createElement('summary')
  summary.textContent='Which records could settle this?'
  const intro=document.createElement('p')
  intro.textContent='Try assuming that requests stayed within the limits below. Leave a site unchecked to allow any number of extra requests there. These are hypothetical limits, not measured totals.'
  const minimum=document.createElement('p')
  const countText=n=>n===1?'The first limit':`The first ${n} limits`
  minimum.textContent=(noLoss===0?`${trailing} already cannot pull ahead.`:
    `${countText(noLoss)} would rule out a win for ${trailing==='Pantry'?'Pantry':'proportional distribution'}.`)+
    (strict===null?' The starting totals are tied, so these checks cannot establish a strict winner.':
      ` ${strict===0?'The original lead already holds.':countText(strict)+' would preserve a strict lead.'} Each count is the minimum if the chosen limits hold.`)
  const controls=document.createElement('div')
  const result=document.createElement('p')
  result.setAttribute('role','status')
  const controlsBySite=checks.map(([id,limit,gain])=>{
    const input=document.createElement('input')
    input.type='checkbox'
    const label=document.createElement('label')
    label.append(input,`Site ${id} received at most ${limit} requests`)
    controls.append(label)
    return {input,gain}
  })
  function update(){
    const max=controlsBySite.reduce((n,s)=>s.input.checked?n:n+s.gain,-gap)
    const units=Math.abs(max)===1?'lunch':'lunches'
    result.textContent=max>0?`${trailing} could still lead by up to ${max} ${units}.`:
      max===0?`${trailing} could tie but cannot pull ahead.`:
      `${trailing} would trail by at least ${-max} ${units}.`
  }
  controls.onchange=update
  update()
  panel.append(summary,intro,controls,result,minimum)
  output.append(panel)
}
