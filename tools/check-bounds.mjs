import {bounds} from '../pantry-trial.mjs'
import assert from 'node:assert/strict'

let checked=0
for(let usual=0;usual<20;usual++){
  for(let plan=0;plan<20;plan++){
    for(let count=0;count<22;count++){
      for(const minimum of [true,false]){
        const units=[],sites=[]
        for(let n=count;n<=(minimum?23:count);n++){
          units.push(Math.min(plan,n)-Math.min(usual,n))
          sites.push(Number(n<=plan)-Number(n<=usual))
        }
        assert.deepEqual(bounds(usual,plan,count,minimum),{
          low:Math.min(...units),high:Math.max(...units),
          siteLow:Math.min(...sites),siteHigh:Math.max(...sites)})
        checked++
      }
    }
  }
}
console.log(checked+' exact and lower-bound comparisons passed')
