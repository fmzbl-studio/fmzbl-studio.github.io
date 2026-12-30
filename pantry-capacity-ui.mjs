import {prepareBatch,distribute,capacityProof} from './pantry-capacity.mjs'
import {save,table} from './pantry-files.mjs'

const el=id=>document.getElementById(id)
let job,timer,module
function clear(){
  job?.terminate()
  job=null
  clearTimeout(timer)
  el('preview').replaceChildren()
  el('exports').hidden=true
}
el('delivery').oninput=clear
el('delivery').onsubmit=e=>{
  e.preventDefault()
  clear()
  const preview=el('preview')
  try{
    const batch=prepareBatch(el('sheet').value,el('boxes').valueAsNumber,el('size').valueAsNumber)
    preview.textContent='Calculando…'
    const worker=job=new Worker('assets/play/worker.js',{type:'module'})
    function fail(){
      if(worker!==job)return
      clear()
      preview.textContent='No se pudo completar el cálculo. Volvé a intentarlo.'
    }
    worker.onerror=fail
    timer=setTimeout(fail,30000)
    worker.onmessage=({data})=>{
      if(worker!==job)return
      if(data.ready){module=data.module;return}
      if(data.error)return fail()
      try{
        const result=distribute(batch,data.value)
        const {rows,left,capacity,csv}=result
        const heading=document.createElement('h2')
        heading.textContent=left===0?'Todas las cajas tienen destino':
          left===1?'Queda una caja sin destino':`Quedan ${left} cajas sin destino`
        const note=document.createElement('p')
        note.textContent=`Se asignan ${batch.boxes-left} de las ${batch.boxes} cajas del lote. Los centros tienen capacidad para ${capacity} cajas en total.`
        preview.replaceChildren(heading,note)
        table('preview',['Centro','Capacidad en cajas','Cajas a enviar','Unidades a enviar'],
          rows.map(s=>[s.code,s.max,s.send,s.send*batch.size]))
        el('source').textContent=batch.source+'\n'+data.value
        save('csv','reparto.csv',csv)
        save('proof','reparto.cedr',capacityProof(batch,result))
        el('exports').hidden=false
        worker.terminate()
        clearTimeout(timer)
        job=null
      }catch{fail()}
    }
    worker.postMessage({source:batch.source,args:[],module})
  }catch(error){clear();preview.textContent=error.message}
}
