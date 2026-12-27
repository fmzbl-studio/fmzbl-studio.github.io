import {clearReversal,offerReversal} from './pantry-reversal-ui.mjs'
import {coverage,coverageProof} from './pantry-coverage.mjs'
import {program,allocate,receipt} from './pantry.mjs'
import {scenario,compare} from './pantry-history.mjs'
let records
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

el('add').onclick=()=>{add().focus();update()}
el('print').onclick=()=>window.print()
form.onsubmit=e=>e.preventDefault()
form.oninput=update
let worker, module, timer
function update(){
  clearReversal()
  worker?.terminate()
  clearTimeout(timer)
  el('print').disabled=true
  el('save').disabled=true
  el('comparison').replaceChildren()
  el('observations').replaceChildren()
  el('alternatives').hidden=el('original').hidden=true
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
      if(records)showComparison(rows,input)
      el('answer').textContent=data.value
      const gap=required-input.boxes
      const count=n=>n+' box'+(n===1?'':'es')
      summary.textContent=gap>0?`Short by ${count(gap)}. ${required} needed in total.`:
        `Estimate covered. ${count(-gap)} in reserve.`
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
          (s.need>s.send?count(s.need-s.send)+' short':'Estimate covered')
        el('plan').append(row)
      }
      if(gap>0)compareCoverage(input,rows)
      el('print').disabled=false
      el('save').disabled=false
      el('save').onclick=()=>download('pantry.cedr',receipt(input,rows))
    } catch(e){summary.textContent=e.message}
  }
  job.postMessage({source,module,args:[]})
}
function download(filename,text){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([text],{type:'text/plain'}))
  a.download=filename
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function compareCoverage(input,rows){
  const slider=el('floor'), output=el('tradeoff'), panel=el('alternatives')
  panel.hidden=false
  panel.ontoggle=()=>{el('original').hidden=panel.hidden||!panel.open}
  el('original').hidden=!panel.open
  slider.max=input.days
  if(!slider.dataset.chosen){
    slider.value=Math.min(...rows.map(s=>Math.floor(s.units/s.daily)))
  }
  slider.oninput=()=>{slider.dataset.chosen='yes';render()}
  function render(){
    const floor=slider.valueAsNumber
    el('floor-label').textContent=floor
    const option=coverage(input,rows,floor)
    output.replaceChildren()
    function line(text){
      const p=document.createElement('p')
      p.textContent=text
      output.append(p)
    }
    el('proof').hidden=el('proof-help').hidden=Boolean(option.missing)
    if(option.missing){
      line(`The minimum alone needs ${option.minimum} boxes. You are short by ${option.missing}.`)
      return
    }
    const full=rows.filter(s=>s.send===s.need).length
    line(`At most ${option.completed} of ${rows.length} sites can reach the ${input.days}-day target, compared with ${full} in the original plan. Covering one more site requires ${option.extra} additional ${option.extra===1?'box':'boxes'}.`)
    const changed=option.sites.filter(s=>s.send!==s.original)
    if(!changed.length)line('Shipments stay the same.')
    else{
      line('Only changed shipments appear below. The loading list stays unchanged.')
      for(const s of changed){
        const days=Math.floor(100*(s.stock+s.send*input.size)/s.daily)/100
        line(`${s.name} · ${s.original} to ${s.send} boxes · ${days} days of supply`)
      }
    }
    el('proof').onclick=()=>download('coverage.cedr',coverageProof(input,floor,option))
  }
  render()
}
function showComparison(rows,input){
  const result=compare(records,rows,input)
  offerReversal(result,input.size)
  const number=n=>n.toLocaleString('en-US')
  const heading=document.createElement('h2')
  heading.textContent=`The plan falls short at ${result.short} of ${records.length} sites`
  const text=document.createElement('p')
  text.textContent=`The sites served ${number(result.july)} lunches in July. The simulated plan leaves ${number(result.gap)} uncovered. An equal split of the same ${number(result.boxes)} shipped boxes leaves ${number(result.evenGap)} uncovered. Splitting boxes in proportion to June daily averages leaves ${number(result.shareGap)} uncovered. With July counts known in advance, covering every site would require ${number(result.needed)} boxes.`
  el('comparison').append(heading,text)
  for(const e of result.entries){
    const row=el('observations').insertRow()
    for(const value of [e.id,e.total,e.daysOpen,e.july,e.planned,e.gap,e.evenGap,e.shareGap])
      row.insertCell().textContent=value
  }
}

async function start(){
  if(new URLSearchParams(location.search).get('case')==='texas'){
    el('history-link').hidden=el('start').hidden=el('add').hidden=true
    el('history').hidden=false
    el('summary').textContent='Loading historical records…'
    try{
      const response=await fetch('pantry-history.json')
      if(!response.ok)throw Error()
      records=await response.json()
      const input=scenario(records)
      for(const key of ['days','size','boxes'])el(key).value=input[key]
      function populate(){
        sites.replaceChildren()
        const adjusted=scenario(records,Number(el('buffer').value))
        for(const s of adjusted.sites)add(s.name,s.daily,s.stock)
        for(const field of form.querySelectorAll('input:not(#boxes)'))field.readOnly=true
        for(const button of sites.querySelectorAll('button'))button.hidden=true
      }
      populate()
      el('buffer').onchange=()=>{populate();update()}
    }catch{
      el('summary').textContent='Could not load the public records. Reload to retry.'
      return
    }
  }else{
    add('North',40,24)
    add('Market',32,36)
    add('Harbor',36,12)
  }
  update()
}
start()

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
