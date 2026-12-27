const el=id=>document.getElementById(id)
export function save(id,name,data){
  el(id).onclick=()=>{
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([data],{type:name.endsWith('.csv')?'text/csv':'text/plain'}))
    a.download=name
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),30000)
  }
}
export function table(target,labels,rows){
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
