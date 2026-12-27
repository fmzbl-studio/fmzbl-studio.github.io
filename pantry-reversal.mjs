// Convert a public comparison into a numeric Cedron input. Keep labels and
// other free text out of executable source.
export function question(result,size){
  const pantryBehind=result.gap>=result.shareGap
  const trailing=pantryBehind?'Pantry':'Proportional distribution'
  const leading=pantryBehind?'proportional distribution':'Pantry'
  const rows=result.entries.map(e=>{
    const a=e.planned*size,b=e.share*size
    const row=[Number(e.id),e.july,pantryBehind?a:b,pantryBehind?b:a]
    if(!row.every(v=>Number.isSafeInteger(v)&&v>=0))throw Error('Invalid count')
    return row
  })
  const gap=Math.abs(result.gap-result.shareGap)
  const code="(minimum-change '(\n"+rows.map(row=>'  ('+row.join(' ')+')').join('\n')+'))\n'
  return {gap,rows,trailing,leading,code}
}

export function verifyAnswer({rows,gap},value){
  const fail=()=>{throw Error('Invalid reversal')}
  if(value==='#f'){
    const possible=rows.reduce((t,[,n,a,b])=>t+Math.max(0,a-Math.max(n,b)),0)
    if(possible>gap)fail()
    return null
  }
  const [initial,count,changes]=JSON.parse(value.replaceAll('(','[').replaceAll(')',']').replaceAll(' ',','))
  const extra=new Map(changes)
  if(initial!==gap||extra.size!==changes.length||!Number.isSafeInteger(count))fail()
  let total=0,margin=0
  const details=[]
  for(const [id,recorded,a,b] of rows){
    const added=extra.get(id)??0
    if(!Number.isSafeInteger(added)||added<0)fail()
    const n=recorded+added
    margin+=Math.min(n,a)-Math.min(n,b)
    total+=added
    if(added)details.push([id,recorded,added,n])
  }
  if(margin!==1||total!==count||details.length!==extra.size)fail()
  return {count,details}
}
