import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import init,{run} from '../assets/play/runtime.js'
import {verifyAudit} from '../pantry-reversal.mjs'
await init({module_or_path:readFileSync('assets/play/runtime_bg.wasm')})
const src=readFileSync('pantry-reversal.cedr','utf8')
const cases=[]
// Enumerate every meaningful request count at each site. Above both
// shipments the difference is constant, so no larger count can help.
for(let a=0;a<5;a++)for(let b=0;b<5;b++)for(let n=0;n<6;n++)for(let m=0;m<6;m++){
  const rows=[[1,n,a,b],[2,m,5-a,5-b],[3,2,3,1],[4,2,1,3]]
  let best=Infinity
  function visit(i,cost,diff){
    if(i===rows.length){
      if(diff>0)best=Math.min(best,cost)
      return
    }
    const [,r,x,y]=rows[i]
    for(let k=r;k<=Math.max(r,x,y);k++)
      visit(i+1,cost+k-r,diff+Math.min(k,x)-Math.min(k,y))
  }
  const gap=rows.reduce((s,[,r,x,y])=>s+Math.min(r,y)-Math.min(r,x),0)
  if(gap<0)continue
  visit(0,0,0)
  cases.push({rows,gap,best})
}
const input=cases.map(c=>'('+c.rows.map(r=>'('+r.join(' ')+')').join(' ')+')').join('\n')
const result=run(src+"\n(map audit-comparison '(\n"+input+'))',[])
const answers=JSON.parse(result.replaceAll('(','[').replaceAll(')',']').replaceAll('#f','null').replaceAll(' ',','))
assert.equal(answers.length,cases.length)
answers.forEach((a,i)=>{
  const raw=JSON.stringify(a).replaceAll('null','#f').replaceAll('[','(').replaceAll(']',')').replaceAll(',',' ')
  const {answer,checks,noLoss,strict}=verifyAudit(cases[i],raw)
  assert.equal(answer?.count??Infinity,cases[i].best)
  // Search every subset, allowing requests to reach the larger shipment
  // wherever doing so helps the challenger and a limit was not assumed.
  let tieMin=Infinity,strictMin=Infinity
  for(let mask=0;mask<2**checks.length;mask++){
    const selected=new Map(checks.filter((r,k)=>mask&(1<<k)))
    let max=0
    for(const [id,n,x,y] of cases[i].rows){
      const high=selected.get(id)??Math.max(n,x,y)
      max+=Math.max(Math.min(n,x)-Math.min(n,y),Math.min(high,x)-Math.min(high,y))
    }
    if(max<=0)tieMin=Math.min(tieMin,selected.size)
    if(max<0)strictMin=Math.min(strictMin,selected.size)
  }
  assert.equal(noLoss,tieMin)
  assert.equal(strict??Infinity,strictMin)
})
console.log('Minimum changes verified by exhaustive enumeration for',cases.length,'cases')
