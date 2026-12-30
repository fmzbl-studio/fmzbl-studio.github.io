import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import init,{run} from '../assets/play/runtime.js'
import {coverage,coverageProof} from '../pantry-coverage.mjs'
import {allocate,program} from '../pantry.mjs'
await init({module_or_path:readFileSync('assets/play/runtime_bg.wasm')})
let tested=0
for(const size of [1,2,3]){
  for(const daily of [1,2,3]){
    for(const stock of [0,1,4]){
      const sites=[{stock,daily},{stock:0,daily:2},{stock:1,daily:2}]
      const raw='('+sites.map(s=>(s.daily*2-s.stock)+'/'+size).join(' ')+')'
      for(let boxes=0;boxes<=15;boxes++){
        const input={sites,size,boxes,days:2}
        const {rows}=allocate(input,raw)
        for(let floor=0;floor<=2;floor++){
          const costs=[Infinity,Infinity,Infinity,Infinity]
          for(let a=0;a<=rows[0].need;a++)
            for(let b=0;b<=rows[1].need;b++)
              for(let c=0;c<=rows[2].need;c++){
                const counts=[a,b,c]
                if(rows.some((s,i)=>s.stock+counts[i]*size<s.daily*floor))continue
                const full=rows.filter((s,i)=>counts[i]===s.need).length
                costs[full]=Math.min(costs[full],a+b+c)
              }
          const option=coverage(input,rows,floor)
          const max=costs.findLastIndex(n=>n<=boxes)
          if(max===-1)assert.equal(option.missing,Math.min(...costs)-boxes)
          else{
            assert.equal(option.completed,max)
            assert.equal(option.extra,max===3?0:costs[max+1]-boxes)
            assert(option.sites.every(s=>s.stock+s.send*size>=s.daily*floor))
            assert.equal(option.sites.reduce((n,s)=>n+s.send,0),Math.min(boxes,rows.reduce((n,s)=>n+s.need,0)))
          }
          tested++
        }
      }
    }
  }
}
console.log(tested+' comparisons checked by exhaustive enumeration')
const sample={boxes:18,size:12,days:3,sites:[[24,40],[36,32],[12,36]].map(([stock,daily],i)=>({stock,daily,name:String(i)}))}
const {rows}=allocate(sample,run(program(sample),[]))
const option=coverage(sample,rows,2)
const proof=coverageProof(sample,2,option)
assert.equal(run(proof,[]),'#t')
assert.equal(run(proof.replace('(define completed 2)','(define completed 3)'),[]),'#f')
assert.equal(run(proof.replace('(define additional 3)','(define additional 2)'),[]),'#f')
console.log('Receipt passed and altered claims failed')
const large={days:365,size:1,boxes:100000,sites:Array.from({length:50},(_,i)=>({name:String(i),stock:0,daily:100000}))}
const many=allocate(large,run(program(large),[])).rows
for(const input of [large,{...sample,boxes:21},{...sample,boxes:0}]){
  const result=coverage(input,input===large?many:rows,0)
  assert.equal(run(coverageProof(input,0,result),[]),'#t')
}
