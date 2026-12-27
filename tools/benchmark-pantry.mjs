// Run from the website root after python3 tools/pantry-history.py.
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import init,{run} from '../assets/play/runtime.js'
import {allocate,program,receipt} from '../pantry.mjs'
import {scenario,compare,proportional} from '../pantry-history.mjs'
import {bounds} from '../pantry-trial.mjs'
import {review} from '../pantry-review.mjs'

const cases=JSON.parse(readFileSync('pantry-cohorts.json'))
await init({module_or_path:readFileSync('assets/play/runtime_bg.wasm')})

const results=[]
for(const {sponsor,program:scheme,days,records} of cases){
  const input=scenario(records,0,days)
  const raw=run(program(input),[])
  for(const supply of [75,100]){
    const plan={...input,boxes:Math.floor(input.boxes*supply/100)}
    const {rows}=allocate(plan,raw)
    assert.deepEqual(review(receipt(plan,rows)).issues,[])
    const {entries,boxes,july}=compare(records,rows,plan)
    assert.equal(boxes,plan.boxes)
    const share=proportional(records,boxes)
    const result={sponsor,program:scheme,days,sites:records.length,supply,boxes,july}
    for(const [method,counts] of Object.entries({
      pantry:entries.map(e=>e.planned),equal:entries.map(e=>e.even),proportional:share
    })){
      assert.equal(counts.reduce((n,c)=>n+c,0),boxes)
      const gaps=counts.map((n,i)=>Math.max(0,records[i][3]-n*12))
      result[method]=gaps.reduce((n,g)=>n+g,0)
      result[method+'Sites']=gaps.filter(Boolean).length
      if(method==='pantry')continue
      const intervals=counts.map((n,i)=>bounds(n*12,entries[i].planned*12,records[i][3],true))
      for(const k of ['low','high','siteLow','siteHigh']){
        result[method+'_'+k]=intervals.reduce((total,b)=>total+b[k],0)
      }
      // All sites can simultaneously exceed both plans. Equal supplies
      // then give identical totals, so every interval must contain zero.
      assert(result[method+'_low']<=0&&result[method+'_high']>=0)
      assert(result[method+'_low']<=result[method]-result.pantry)
      assert(result[method+'_high']>=result[method]-result.pantry)
    }
    results.push(result)
  }
}
const columns=Object.keys(results[0])
writeFileSync('pantry-results.csv',[columns.join(','),...results.map(r=>columns.map(k=>r[k]).join(','))].join('\n')+'\n')
for(const supply of [75,100]){
  const group=results.filter(r=>r.supply===supply)
  const sums=Object.fromEntries(columns.slice(3).map(k=>[k,group.reduce((n,r)=>n+r[k],0)]))
  console.log(supply,group.length,sums)
  for(const method of ['proportional','equal']){
    console.log(method,[-1,0,1].map(sign=>group.filter(r=>Math.sign(r.pantry-r[method])===sign).length))
  }
}
