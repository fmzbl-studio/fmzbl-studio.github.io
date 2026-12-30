import {fillByCoverage} from './pantry.mjs'

// Input codes never enter the executable program or the Cedron receipt.
export function prepareBatch(text,boxes,size){
  const check=(n,min,max,label)=>{
    if(!Number.isSafeInteger(n)||n<min||n>max)throw Error(`${label} debe ser un entero entre ${min} y ${max}.`)
  }
  check(boxes,1,100000,'La cantidad de cajas')
  check(size,1,100000,'La cantidad de unidades por caja')
  if(text.length>32768)throw Error('La planilla es demasiado grande.')
  const [header,...lines]=text.trim().split(/\r?\n/)
  const delimiter=header.includes('\t')?'\t':header.includes(';')?';':','
  if(header.split(delimiter).map(v=>v.trim().toLowerCase()).join(',')!=='centro,consumo,dias,stock,tope')
    throw Error('Revisá la primera fila. Usá centro,consumo,dias,stock,tope en ese orden.')
  check(lines.length,1,50,'La cantidad de centros')
  const names=new Set()
  const sites=lines.map((line,i)=>{
    const [code,...values]=line.split(delimiter).map(v=>v.trim())
    const row='Fila '+(i+2)
    if(!/^[a-z][a-z0-9_-]{0,23}$/i.test(code)||names.has(code.toLowerCase()))
      throw Error(row+'. Usá un código único que empiece con una letra, sin espacios ni tildes.')
    names.add(code.toLowerCase())
    if(values.length!==4||values.some(s=>!/^\d+$/.test(s)))
      throw Error(row+'. Completá los cuatro valores con números enteros sin separadores.')
    const [daily,days,stock,limit]=values.map(Number)
    check(daily,0,100000,row+'. El consumo')
    check(days,0,365,row+'. La cantidad de días')
    check(stock,0,100000,row+'. El stock')
    check(limit,0,100000,row+'. El tope')
    return {code,daily,days,stock,limit}
  })
  const source='(list\n'+sites.map(s=>
    `  o[(-> x (* ${size}) (+ ${s.stock}))]o[(<- ${s.daily*s.days})]o`).join('\n')+')'
  return {sites,size,boxes,source}
}

export function distribute({sites,size,boxes},answer){
  const error=()=>{throw Error('No se pudo comprobar la capacidad de cada centro.')}
  const values=answer.trim().slice(1,-1).split(/\s+/)
  if(values.length!==sites.length)error()
  let capacity=0
  const rows=sites.map((s,i)=>{
    const [n,d=1]=values[i].split('/').map(Number)
    const gap=s.daily*s.days-s.stock
    if(!Number.isSafeInteger(n)||!Number.isSafeInteger(d)||d<1||d>size||n*size!==gap*d)error()
    const max=Math.max(0,Math.min(s.limit,Math.floor(n/d)))
    capacity+=max
    return {...s,max,send:0,units:s.stock}
  })
  fillByCoverage(rows,Math.min(boxes,capacity),size,'max')
  const left=Math.max(0,boxes-capacity)
  const csv=['centro,consumo,dias,stock,tope,capacidad,cajas',
    ...rows.map(s=>[s.code,s.daily,s.days,s.stock,s.limit,s.max,s.send].join(',')),''].join('\n')
  return {rows,left,capacity,csv}
}

export function capacityProof({size,boxes},{rows,left}){
  return `; Pantry | consumo, dias, stock, tope, capacidad, cajas
; Comprueba cada capacidad y el minimo de cajas sin destino.
(define centros '(
${rows.map(s=>'  ('+[s.daily,s.days,s.stock,s.limit,s.max,s.send].join(' ')+')').join('\n')}))
(define (revisar filas capacidad asignadas)
  (if (null? filas)
      (and (= asignadas (min ${boxes} capacidad)) (= (- ${boxes} asignadas) ${left}))
      (let* ((fila (car filas))
             (saldo (- (* (list-ref fila 0) (list-ref fila 1)) (list-ref fila 2)))
             (tope (list-ref fila 3)) (cupo (list-ref fila 4)) (envio (list-ref fila 5)))
        (and (integer? cupo) (integer? envio) (>= envio 0) (<= envio cupo) (<= cupo tope)
             (or (= cupo 0) (>= saldo (* cupo ${size})))
             (or (= cupo tope) (< saldo (* (+ cupo 1) ${size})))
             (revisar (cdr filas) (+ capacidad cupo) (+ asignadas envio))))))
(revisar centros 0 0)
`
}
