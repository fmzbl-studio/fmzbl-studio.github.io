import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import init,{run} from '../assets/play/runtime.js'

const records=JSON.parse(readFileSync('pantry-cohorts.json'))
const sample=readFileSync('pantry-replay.cedr','utf8')
const source=sample.split('; Example data')[0]
const cases=records.map(({sponsor,days,records})=>
  '  ; Sponsor '+sponsor+'\n  ('+days+' 12 ('+records.map(r=>'('+r.slice(1).join(' ')+')').join(' ')+'))')
const batch=source+"(define groups '(\n"+cases.join('\n')+"))\n"+
  "(define results (map (lambda (args) (apply replay args)) groups))\n"
const code=batch+`(define (aggregate idx)
  (let loop ((rest results) (out (list-ref (car results) idx)))
    (let ((remaining (cdr rest)))
      (if (null? remaining) out
          (loop remaining (map + out (list-ref (car remaining) idx)))))))
(list (aggregate 0) (aggregate 1))
`
const csv=readFileSync('pantry-results.csv','utf8').trim().split('\n').slice(1).map(r=>r.split(','))
const expected=csv.map(row=>row.slice(5).map(Number))
const totals=[75,100].map((_,i)=>expected.filter((r,j)=>j%2===i).reduce((a,b)=>a.map((n,k)=>n+b[k])))
const parse=raw=>JSON.parse(raw.replaceAll('(','[').replaceAll(')',']').replaceAll(' ',','))
await init({module_or_path:readFileSync('assets/play/runtime_bg.wasm')})
const actual=parse(run(batch+'results',[])).flat()
assert.equal(actual.length,expected.length)
for(const [i,row] of actual.entries()){
  assert.equal(records[Math.floor(i/2)].sponsor,csv[i][0])
  assert.deepEqual(row,expected[i], 'Mismatch at '+i+' '+row+' expected '+expected[i])
}
assert.deepEqual(parse(run(sample,[])),expected.filter((_,i)=>csv[i][0]==='01530'&&csv[i][2]==='22'))
assert.deepEqual(parse(run(code,[])),totals)
if(process.argv.includes('--write'))writeFileSync('pantry-texas.cedr',code)
else assert.equal(readFileSync('pantry-texas.cedr','utf8'),code)
console.log('Verified',actual.length,'scenarios and both totals',totals)
