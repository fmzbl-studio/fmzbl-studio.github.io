import {question,verifyAnswer} from './pantry-reversal.mjs'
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
      const answer=verifyAnswer(request,value)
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
