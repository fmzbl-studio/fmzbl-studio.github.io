const supply=document.querySelector('#supply')
const results=document.querySelector('#results')
const number=n=>n.toLocaleString('en-US')
function render(data){
  const rows=data.filter(r=>r.supply===Number(supply.value))
  const sum=k=>number(rows.reduce((n,r)=>n+r[k],0))
  results.replaceChildren()
  function line(tag,text){
    const node=document.createElement(tag)
    node.textContent=text
    results.append(node)
  }
  line('h2',sum('boxes')+' boxes across '+rows.length+' groups')
  const wrap=document.createElement('div')
  wrap.className='scroll'
  wrap.tabIndex=0
  const table=document.createElement('table')
  const header=table.createTHead().insertRow()
  for(const title of ['Rule','Lunches uncovered','Sites short']){
    const cell=document.createElement('th')
    cell.textContent=title
    header.append(cell)
  }
  const body=table.createTBody()
  for(const key of ['pantry','equal','proportional']){
    const row=body.insertRow()
    for(const text of [key[0].toUpperCase()+key.slice(1),sum(key),sum(key+'Sites')])
      row.insertCell().textContent=text
  }
  wrap.append(table)
  results.append(wrap)
  for(const key of ['equal','proportional']){
    const [less,same,more]=[-1,0,1].map(sign=>rows.filter(r=>Math.sign(r.pantry-r[key])===sign).length)
    line('p',`Compared with ${key} distribution, Pantry left fewer lunches uncovered in ${less} groups, the same number in ${same} and more in ${more}.`)
  }
  line('h2','What if some requests went unrecorded?')
  line('p','Treat the lunches served at each site as the lowest possible request count. Allow any number of additional requests at each site. Either distribution can come out ahead.')
  for(const key of ['equal','proportional']){
    const lower=rows.reduce((n,r)=>n+r[key+'_low'],0)
    const upper=rows.reduce((n,r)=>n+r[key+'_high'],0)
    const reversible=rows.filter(r=>r[key+'_low']<0&&r[key+'_high']>0).length
    line('p',`Against ${key} distribution, Pantry could cover anywhere from ${number(-lower)} fewer units to ${number(upper)} more. Either plan can win in ${reversible} of the ${rows.length} groups.`)
  }
  line('p','These are mathematical limits under the assumptions. They assign no probability to missing requests. Once requests exceed both shipments at every site, both plans use all their boxes and tie on total units covered.')
}

try{
  const response=await fetch('pantry-results.csv')
  if(!response.ok)throw Error()
  // Generated CSV contains only unquoted identifiers and whole numbers.
  const [header,...lines]=(await response.text()).trim().split(/\r?\n/)
  const keys=header.split(',')
  const data=lines.map(line=>Object.fromEntries(line.split(',').map((v,i)=>[keys[i],Number(v)])))
  if(data.length!==458||!keys.includes('proportional_high'))throw Error()
  const button=document.querySelector('#run-replay')
  button.disabled=false
  button.onclick=()=>verifyTotals(button,data,keys.slice(5))
  supply.onchange=()=>render(data)
  render(data)
}catch{
  results.textContent='Could not load the results. Reload this page or download the group results below.'
}

// The worker receives only the standalone program with raw public counts.
// Compare its output with the published figures after it finishes.
async function verifyTotals(button,data,columns){
  const status=document.querySelector('#replay-status')
  button.disabled=true
  status.textContent='Recalculating 458 scenarios…'
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),30000)
  let worker
  try{
    const response=await fetch('pantry-texas.cedr',{signal:controller.signal})
    if(!response.ok)throw Error()
    const source=await response.text()
    controller.signal.throwIfAborted()
    const output=await new Promise((resolve,reject)=>{
      worker=new Worker('assets/play/worker.js',{type:'module'})
      controller.signal.onabort=()=>reject(Error())
      worker.onerror=()=>reject(Error())
      worker.onmessage=({data})=>{
        if(!data.ready)data.error?reject(Error()):resolve(data.value)
      }
      worker.postMessage({source,args:[]})
    })
    const expected=[75,100].map(percent=>{
      const group=data.filter(r=>r.supply===percent)
      return '('+columns.map(k=>group.reduce((n,r)=>n+r[k],0)).join(' ')+')'
    })
    status.textContent=output==='('+expected.join(' ')+')'
      ? 'All 32 totals match the published results across both supply levels.'
      : 'The recalculated totals differ from the spreadsheet. Check the downloaded files before using these figures.'
  }catch{
    status.textContent='Could not finish the calculation. Try again or run the download in Cedron Lab.'
  }finally{
    clearTimeout(timer)
    worker?.terminate()
    button.disabled=false
  }
}
