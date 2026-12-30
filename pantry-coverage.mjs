// After the common minimum is covered, each completed site is worth one.
// Filling the least expensive outstanding targets first maximizes that count.
export function coverage({boxes,size,days},rows,floor){
  if(!Number.isInteger(floor)||floor<0||floor>days)throw Error('Invalid minimum')
  const sites=rows.map(({name,daily,stock,need,send})=>{
    const base=Math.max(0,Math.ceil((floor*daily-stock)/size))
    return {name,daily,stock,need,original:send,base,cost:need-base,send:base}
  })
  const minimum=sites.reduce((sum,s)=>sum+s.base,0)
  if(minimum>boxes)return {minimum,missing:minimum-boxes}
  let remaining=boxes-minimum,completed=0,cutoff=0,extra=0
  for(const s of [...sites].sort((a,b)=>a.cost-b.cost)){
    const add=Math.min(s.cost,remaining)
    s.send+=add
    remaining-=add
    if(s.send===s.need)completed++
    else if(!cutoff){
      cutoff=s.cost
      extra=s.need-s.send
    }
  }
  return {sites,minimum,completed,extra,cutoff,remaining}
}

// For any k sites, total upgrade cost is at least
// k * cutoff - sum(max(0, cutoff - cost_i)). At the first unfilled cost
// this is tight for k = completed + 1, including equal-cost ties.
export function coverageProof({days,size,boxes},floor,{sites,completed,extra,cutoff}){
  return `; Pantry coverage | ${days} days | ${floor} minimum | ${size} units per box
; Recheck both inverse calculations using integer supply bounds.
; Rows in input order: stock, daily use, minimum boxes, target boxes, sent.
(define shipments '(
${sites.map(s=>'  ('+[s.stock,s.daily,s.base,s.need,s.send].join(' ')+')').join('\n')}))
(define available ${boxes})
(define completed ${completed})
(define next-cost ${cutoff})
(define additional ${extra})
(define (least n gap)
  (and (integer? n) (>= n 0) (>= (* n ${size}) gap)
       (or (= n 0) (< (* (- n 1) ${size}) gap))))
; Any k upgrades cost at least k times next-cost minus all discounts.
; Use strict comparison with negation for large integer thresholds.
(define (audit rows count reserved used discounts cheaper affordable)
  (if (null? rows)
      (and (= count completed) (<= used available)
           (if (= count (length shipments))
               (= additional 0)
               (and (> additional 0) (<= cheaper count) (> affordable count)
                    (= (+ available additional)
                       (- (+ reserved (* (+ 1 count) next-cost)) discounts)))))
      (let* ((site (car rows))
             (stock (list-ref site 0)) (daily (list-ref site 1))
             (base (list-ref site 2)) (target (list-ref site 3))
             (sent (list-ref site 4)) (cost (- target base)))
        (and (least base (- (* daily ${floor}) stock))
             (least target (- (* daily ${days}) stock))
             (integer? sent) (>= sent base) (<= sent target)
             (audit (cdr rows) (+ count (if (= sent target) 1 0))
                    (+ reserved base) (+ used sent)
                    (+ discounts (max 0 (- next-cost cost)))
                    (+ cheaper (if (< cost next-cost) 1 0))
                    (+ affordable (if (not (> cost next-cost)) 1 0)))))))
(audit shipments 0 0 0 0 0 0)
`
}
