import {program,allocate,receipt} from './pantry.mjs'
const el=id=>document.getElementById(id)
const form=el('delivery'), sites=el('sites')
function add(name='',daily='',stock=''){
  const row=document.createElement('div')
  row.innerHTML=`<label>Pantry<input maxlength="48" required></label>
    <label>Units / day<input required type="number" min="1" max="100000"></label>
    <label>In stock<input required type="number" min="0" max="100000"></label>
    <button type="button">Remove</button>`
  const inputs=row.querySelectorAll('input')
  ;[name,daily,stock].forEach((v,i)=>inputs[i].value=v)
  row.querySelector('button').onclick=()=>{row.remove();update()}
  sites.append(row)
  return inputs[0]
}
add('North',40,24)
add('Market',32,36)
add('Harbor',36,12)
el('add').onclick=()=>{add().focus();update()}
el('print').onclick=()=>window.print()
form.onsubmit=e=>e.preventDefault()
form.oninput=update
let worker, module, timer
function update(){
  worker?.terminate()
  clearTimeout(timer)
  el('print').disabled=true
  el('save').disabled=true
  el('plan').replaceChildren()
  el('next').textContent=''
  el('source').textContent=el('answer').textContent=''
  el('add').disabled=sites.childElementCount>=50
  const summary=el('summary')
  if(!form.checkValidity()){
    summary.textContent='Complete the highlighted fields to see the loading list.'
    return
  }
  const input={boxes:el('boxes').valueAsNumber,size:el('size').valueAsNumber,days:el('days').valueAsNumber,
    sites:Array.from(sites.children,row=>{
      const [name,daily,stock]=row.querySelectorAll('input')
      return {name:name.value.trim(),daily:daily.valueAsNumber,stock:stock.valueAsNumber}
    })}
  let source
  try { source=program(input) } catch(e){summary.textContent=e.message;return}
  el('source').textContent=source
  summary.textContent='Calculating…'
  const job=worker=new Worker('assets/play/worker.js',{type:'module'})
  function finish(error){
    clearTimeout(timer)
    job.terminate()
    if(error)summary.textContent=error
  }
  job.onerror=()=>finish('Could not load Orbit. Reload to retry.')
  timer=setTimeout(()=>finish('Calculation timed out. Reload to retry.'),15000)
  job.onmessage=({data})=>{
    if(job!==worker)return
    if(data.ready){module=data.module;return}
    finish(data.error)
    if(data.error)return
    try {
      const {required,rows}=allocate(input,data.value)
      el('answer').textContent=data.value
      const gap=required-input.boxes
      const count=n=>n+' box'+(n===1?'':'es')
      summary.textContent=gap>0?`Short by ${count(gap)}. ${required} needed in total.`:
        `Target met. ${count(-gap)} in reserve.`
      if(gap>0){
        const extra=allocate({...input,boxes:input.boxes+1},data.value)
        const i=extra.rows.findIndex((s,i)=>s.send>rows[i].send)
        const s=rows[i]
        el('next').textContent=`The next box would go to ${s.name}, bringing it from ${s.units} to ${extra.rows[i].units} units.`
      }
      for(const s of rows){
        const row=document.createElement('article')
        row.innerHTML='<strong></strong><b></b><div><i></i></div><p></p>'
        row.querySelector('strong').textContent=(el('plan').childElementCount+1)+' · '+s.name
        row.querySelector('b').textContent='Send '+count(s.send)
        row.querySelector('i').style.width=Math.min(100,100*s.units/(s.daily*input.days))+'%'
        row.querySelector('p').textContent=`${s.units} units after delivery · ${Math.floor(100*s.units/s.daily)/100} days · `+
          (s.need>s.send?count(s.need-s.send)+' short':'Target met')
        el('plan').append(row)
      }
      el('print').disabled=false
      el('save').disabled=false
      el('save').onclick=()=>{
        const a=document.createElement('a')
        a.href=URL.createObjectURL(new Blob([receipt(input,rows)],{type:'text/plain'}))
        a.download='pantry.cedr'
        a.click()
        setTimeout(()=>URL.revokeObjectURL(a.href),30000)
      }
    } catch(e){summary.textContent=e.message}
  }
  job.postMessage({source,module,args:[]})
}
update()

import {review} from './pantry-review.mjs'
const upload=el('review-file'), report=el('report')
let revision=0
upload.onchange=async()=>{
  const current=++revision
  report.replaceChildren()
  const file=upload.files[0]
  if(!file)return
  try{
    if(file.size>16384)throw Error('This file is too large for a Pantry calculation.')
    const result=review(await file.text())
    if(current!==revision)return
    const {issues,boxes,size,days,shipped,sites}=result
    function line(tag,message){
      const node=document.createElement(tag)
      node.textContent=message
      report.append(node)
    }
    line('h3',issues.length?'Check this delivery':'Counts and priorities match')
    for(const issue of issues)line('p',issue)
    line('p',shipped+' of '+boxes+' boxes assigned · '+size+' units per box · '+days+' days')
    for(const s of sites)line('p',s.name+' · '+s.stock+' in stock · '+s.daily+' per day · '+s.send+' boxes assigned')
    line('p','Confirm your row and inventory with the sender. This check cannot establish who created the file or whether the counts are accurate.')
  }catch(error){
    if(current===revision)report.textContent=error.message
  }
}
