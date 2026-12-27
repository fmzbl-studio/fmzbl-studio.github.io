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
  fillByCoverage(rows,Math.min(required,boxes),size,'need')
  return {rows,required}
}

// Export only numeric inputs. Names never enter executable code.
export function receipt(input,rows){
  const {size,days,boxes}=input
  // Each site's successive boxes have strictly increasing pre-delivery
  // coverage. The latest selected box separates all chosen and unused boxes.
  let pivot
  rows.forEach(({stock,daily,send},i)=>{
    if (!send) return
    const units=stock+(send-1)*size
    const diff=pivot && units*pivot.daily-pivot.units*daily
    if (!pivot || diff>0 || (diff===0 && daily>=pivot.daily)) pivot={units,daily,i}
  })
  const records=rows.map(({stock,daily,need,send})=>
    `  (${stock} ${daily} ${need} ${send})`)
  return `; Pantry | ${days} days | ${size} units per box | ${boxes} available
; Verify the stated priority rule and quantities. Check input counts separately.
; Compare pre-delivery days by cross multiplication, then daily use and row.
; With no shipments the cutoff is below every site's starting coverage.
(define (selected units daily row)
  (let ((left (* units ${pivot?.daily ?? 1})) (right (* daily ${pivot?.units ?? -1})))
    (or (< left right)
        (and (= left right)
             (or (< daily ${pivot?.daily ?? 1})
                 (and (= daily ${pivot?.daily ?? 1}) (<= row ${pivot?.i ?? 0})))))))
; The last shipped box must qualify and the next eligible box must not.
(define (check gap needed sent stock daily row)
  (and (integer? sent) (integer? needed) (>= needed 0) (>= (* needed ${size}) gap)
       (or (= needed 0) (< (* (- needed 1) ${size}) gap))
       (>= sent 0) (<= sent needed)
       (or (= sent 0) (selected (+ stock (* ${size} (- sent 1))) daily row))
       (or (= sent needed) (not (selected (+ stock (* ${size} sent)) daily row)))))
; Recheck Orbit's inverse by evaluating the original supply inequality.
; Columns in delivery order: stock, daily use, needed, sent.
(define deliveries '(
${records.join('\n')}))
(define (audit pending row required shipped)
  (if (null? pending)
      (= shipped (min ${boxes} required))
      (let* ((entry (car pending))
             (stock (list-ref entry 0)) (daily (list-ref entry 1))
             (needed (list-ref entry 2)) (sent (list-ref entry 3)))
        (and (check (- (* daily ${days}) stock) needed sent stock daily row)
             (audit (cdr pending) (+ row 1) (+ required needed) (+ shipped sent))))))
(audit deliveries 0 0 0)
`
}

export function fillByCoverage(rows,count,size,limit){
  // Compare coverage as fractions. At equal coverage maximize the next gain.
  for (let i=0;i<count;i++) {
    let first
    for (const s of rows) {
      if (s.send === s[limit]) continue
      const diff = first && s.units*first.daily-first.units*s.daily
      if (!first || diff<0 || (diff===0 && s.daily<first.daily)) first=s
    }
    first.send++
    first.units+=size
  }
}
