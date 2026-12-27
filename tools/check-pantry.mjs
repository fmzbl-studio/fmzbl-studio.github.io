// Run with node tools/check-pantry.mjs from the site root.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import init,{run} from '../assets/play/runtime.js'
import {program,allocate,receipt} from '../pantry.mjs'
await init({module_or_path:readFileSync('assets/play/runtime_bg.wasm')})
const site=(name,daily,stock)=>({name,daily,stock})
const base={sites:[site('North',40,24),site('Market',32,36),site('Harbor',36,12)],size:12,days:3,boxes:18}
function verify(input){
  const raw=run(program(input),[])
  const {rows,required}=allocate(input,raw)
  let used=0
  for(const s of rows){
    assert.equal(s.need,Math.max(0,Math.ceil((input.days*s.daily-s.stock)/input.size)))
    assert(s.send>=0 && s.send<=s.need)
    assert.equal(s.units,s.stock+s.send*input.size)
    used+=s.send
  }
  assert.equal(used,Math.min(input.boxes,required))
  return rows.map(s=>s.send)
}
assert.deepEqual(verify({...base,boxes:21}),[8,5,8])
assert.deepEqual(verify({...base,boxes:1}),[0,0,1])
assert.deepEqual(verify({...base,boxes:1,sites:[site('A',4,0),site('B',2,0),site('C',2,0)]}),[0,1,0])
assert.throws(()=>program({...base,size:0}))
assert.throws(()=>program({...base,sites:[site('a',2,1),site(' A',2,1)]}))
assert.throws(()=>allocate(base,'(8 4 8)'))
for(let i=0;i<60;i++){
  verify({...base,boxes:i,size:i+1,days:i%8+1})
}
verify({boxes:100000,days:365,size:1,sites:Array.from({length:50},(_,i)=>site(String(i),100000,0))})

const audit=receipt(base,allocate(base,run(program(base),[])).rows)
assert.equal(run(audit,[]),'#t')
assert.equal(run(audit.replace('needed0 8','needed0 7'),[]),'#f')
assert.equal(run(audit.replace(/sent0 [0-9]+/, 'sent0 0'),[]),'#f')
// Keep totals and bounds valid while diverting one shipment.
assert.equal(run(audit.replace('sent0 7','sent0 6').replace('sent1 4','sent1 5'),[]),'#f')
for(const boxes of [0,1,2,3,100]){
  const input={...base,boxes,sites:[site('A',4,0),site('B',2,0),site('C',2,0)]}
  const proof=receipt(input,allocate(input,run(program(input),[])).rows)
  assert.equal(run(proof,[]),'#t')
  if(boxes===1){
    for(const row of [0,2]){
      assert.equal(run(proof.replace('sent1 1','sent1 0').replace('sent'+row+' 0','sent'+row+' 1'),[]),'#f')
    }
  }
}
console.log('Pantry runtime, allocation and priority checks passed')
