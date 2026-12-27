// Enumerate every bounded shipment for small deliveries. Exactly one must
// pass the recipient's independent review, including in tie cases.
import assert from 'node:assert/strict'
import {allocate,receipt} from '../pantry.mjs'
import {review} from '../pantry-review.mjs'
let tested=0
for(const size of [1,2,3]){
  for(const daily of [1,2,3]){
    for(const stock of [0,1,4]){
      const sites=[{stock,daily},{stock:0,daily:2},{stock:1,daily:2}]
      const raw='('+sites.map(s=>(s.daily*2-s.stock)+'/'+size).join(' ')+')'
      for(let boxes=0;boxes<=15;boxes++){
        const input={sites,size,boxes,days:2}
        const {rows}=allocate(input,raw)
        const target=rows.map(s=>s.send)
        for(let a=0;a<=rows[0].need;a++)
          for(let b=0;b<=rows[1].need;b++)
            for(let c=0;c<=rows[2].need;c++){
              const counts=[a,b,c]
              const alternative=rows.map((s,i)=>({...s,send:counts[i]}))
              const result=review(receipt(input,alternative))
              assert.equal(result.issues.length===0,counts.every((n,i)=>n===target[i]))
              tested++
            }
      }
    }
  }
}
console.log(tested+' candidate shipments checked')
