// All quantities are whole units. Only validated integers enter the program.
export function program({sites, days, size, boxes}) {
  if (!sites.length || sites.length > 50) throw Error('Use 1 to 50 sites.')
  function check(n, min=1, max=100000) {
    if (!Number.isSafeInteger(n) || n < min || n > max) throw Error(`Enter whole numbers from ${min} to ${max}.`)
  }
  check(days,1,365)
  check(size)
  check(boxes,0)
  const names = new Set()
  return '(list\n' + sites.map(({name,stock,daily})=>{
    const key = name.trim().toLowerCase()
    if (!key || names.has(key)) throw Error('Give each location a distinct name.')
    names.add(key)
    check(stock,0)
    check(daily)
    return `  o[(-> x (* ${size}) (+ ${stock}))]o[(<- ${daily*days})]o`
  }).join('\n') + ')'
}

export function allocate({sites, days, size, boxes}, result) {
  const values = result.trim().slice(1,-1).split(/\s+/)
  if (values.length !== sites.length) throw Error('Incomplete Orbit result.')
  const rows = sites.map((s,i)=>{
    const [n,d=1] = values[i].split('/').map(Number)
    const need = Math.max(0, Math.ceil(n/d))
    const gap = s.daily*days-s.stock
    if (!Number.isSafeInteger(need) || need*size < gap || (need && (need-1)*size >= gap))
      throw Error('Could not verify the minimum shipment.')
    return {...s,need,send:0,units:s.stock}
  })
  const required = rows.reduce((sum,s)=>sum+s.need,0)
  // Compare coverage as fractions. At equal coverage maximize the next gain.
  for (let i=0;i<Math.min(required,boxes);i++) {
    let first
    for (const s of rows) {
      if (s.send === s.need) continue
      const diff = first && s.units*first.daily-first.units*s.daily
      if (!first || diff<0 || (diff===0 && s.daily<first.daily)) first=s
    }
    first.send++
    first.units+=size
  }
  return {rows,required}
}

// Export only numeric inputs. Names never enter executable code.
export function receipt(input,rows){
  const {size,days,boxes}=input
  const checks=rows.map(({stock,daily,need,send},i)=>
    `  ; Row ${i+1}: stock ${stock}, daily use ${daily}
  (define needed${i} ${need})
  (define sent${i} ${send})
  (define valid${i} (check o[(-> x (* ${size}) (+ ${stock}))]o[(<- ${daily*days}) ]o needed${i} sent${i}))`)
  return `; Pantry | ${days} days | ${size} units per box | ${boxes} available
; Check minimum whole boxes, shipment bounds and total utilization.
; A passing receipt does not certify priorities or the input counts.
(define (check exact needed sent)
  (and (integer? sent) (integer? needed) (>= needed 0) (>= needed exact)
       (or (= needed 0) (< (- needed 1) exact))
       (>= sent 0) (<= sent needed)))
${checks.join('\n')}
(and ${rows.map((_,i)=>"valid"+i).join(" ")}
  (= (+ ${rows.map((_,i)=>"sent"+i).join(' ')}) (min ${boxes} (+ ${rows.map((_,i)=>"needed"+i).join(' ')}))))
`
}
