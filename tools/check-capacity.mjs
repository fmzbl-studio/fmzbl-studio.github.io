import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import init,{run} from '../assets/play/runtime.js'
import {prepareBatch,distribute,capacityProof} from '../pantry-capacity.mjs'
await init({module_or_path:readFileSync('assets/play/runtime_bg.wasm')})
const sheet='centro,consumo,dias,stock,tope\nA,40,3,24,8\nB,32,3,39,6\nC,36,2,12,4'
function test(text,boxes,size,counts){
  const batch=prepareBatch(text,boxes,size)
  const raw=run(batch.source,[])
  const result=distribute(batch,raw)
  assert.deepEqual(result.rows.map(s=>s.send),counts)
  assert.equal(result.left,boxes-counts.reduce((a,b)=>a+b))
  const proof=capacityProof(batch,result)
  assert.equal(run(proof,[]),'#t')
  return proof
}
const proof=test(sheet,18,12,[8,4,4])
assert.equal(run(proof.replace('39 6 4 4','39 6 5 5'),[]),'#f')
assert.equal(run(proof.replace('12 4 4 4','12 4 4 3'),[]),'#f')
test(sheet.replaceAll(',',';'),1,12,[0,0,1])
test(sheet.replaceAll(',','\t'),16,12,[8,4,4])
test('centro,consumo,dias,stock,tope\nA,0,0,0,4\nB,4,3,20,8\nC,12,4,0,0\nD,11,1,0,1',50,12,[0,0,0,0])
test('centro,consumo,dias,stock,tope\nA,100000,365,0,100000',100000,1,[100000])
assert.throws(()=>prepareBatch(sheet.replace('B,','a,'),18,12))
assert.throws(()=>prepareBatch(sheet.replace('B,32','B,-32'),18,12))
assert.throws(()=>distribute(prepareBatch(sheet,18,12),'(8 5 5)'))
console.log('Capacity, priority, invalid values and Cedron certificates passed')
