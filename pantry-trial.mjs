import {allocate,program,receipt} from './pantry.mjs'
import {review} from './pantry-review.mjs'

const columns='site,daily,stock,usual'
const saved=columns+',pantry,days,units_per_box,delivery'
function integer(value){
  if(!/^(0|[1-9]\d{0,8})$/.test(value))throw Error('Use whole counts without separators. Leave no cells empty.')
  return Number(value)
}
function read(text,header){
  const tagged=header.endsWith(',delivery')
  let delivery
  if(text.length>32768)throw Error('Use a file smaller than 32 KB.')
  const [first,...lines]=text.trim().split(/\r?\n/)
  const delimiter=first.includes('\t')?'\t':','
  if(first.split(delimiter).join(',')!==header)throw Error('Expected columns in this order — '+header+'.')
  if(!lines.length||lines.length>50)throw Error('Include 1 to 50 sites.')
  const ids=new Set()
  return lines.map((line,i)=>{
    const [id,...values]=line.split(delimiter).map(s=>s.trim())
    if(!/^[A-Za-z][A-Za-z0-9_-]{0,23}$/.test(id))throw Error('Use a short site code starting with a letter in row '+(i+2)+'.')
    if(ids.has(id.toUpperCase()))throw Error('Repeated site code in row '+(i+2)+'.')
    ids.add(id.toUpperCase())
    if(values.length!==header.split(',').length-1)throw Error('Wrong column count in row '+(i+2)+'.')
    if(tagged){
      const tag=values.pop()
      if(!/^D[0-9a-f]{16}$/.test(tag)||delivery&&delivery!==tag)throw Error('Invalid or mixed delivery IDs.')
      delivery=tag
    }
    return [id,...values.map(integer),delivery]
  })
}

export function prepare(text,days,size){
  const sites=read(text,columns).map(([name,daily,stock,usual])=>({name,daily,stock,usual}))
  const input={days,size,sites,boxes:sites.reduce((n,s)=>n+s.usual,0)}
  return {input,source:program(input)}
}

export function snapshot(input,answer){
  const {rows}=allocate(input,answer)
  const check=receipt(input,rows)
  if(review(check).issues.length)throw Error('Could not verify this allocation.')
  const lines=rows.map(s=>[s.name,s.daily,s.stock,s.usual,s.send,input.days,input.size].join(','))
  const delivery='D'+crypto.randomUUID().replaceAll('-','').slice(0,16)
  const csv=[saved,...lines.map(line=>line+','+delivery),''].join('\n')
  const template=['site,requested,delivery',...rows.map(s=>s.name+',,'+delivery),''].join('\n')
  return {csv,template,check,rows}
}

export function restore(text){
  const data=read(text,saved)
  const [, , , , ,days,size,delivery]=data[0]
  const sites=data.map(([name,daily,stock,usual,send,d,b])=>{
    if(d!==days||b!==size)throw Error('All rows must use the same period and box size.')
    return {name,daily,stock,usual,send,need:Math.max(0,Math.ceil((daily*days-stock)/size))}
  })
  const boxes=sites.reduce((n,s)=>n+s.usual,0)
  const input={sites,days,size,boxes,delivery}
  program(input)
  if(sites.some(s=>s.send>boxes)||review(receipt(input,sites)).issues.length)
    throw Error('The Pantry shipments fail the allocation check. Use the original saved file.')
  return input
}

export function score(input,text){
  const records=read(text,'site,requested,delivery')
  if(records[0][2]!==input.delivery)throw Error('These files belong to different deliveries.')
  const requests=new Map(records)
  const {sites,size,boxes}=input
  if(requests.size!==sites.length||sites.some(s=>!requests.has(s.name)))
    throw Error('Use each saved site code exactly once, including capitalization.')
  const rows=sites.map(({name,stock,usual,send})=>{
    const requested=requests.get(name)
    const gap=n=>Math.max(0,requested-stock-n*size)
    return {name,requested,usual,send,usualGap:gap(usual),planGap:gap(send)}
  })
  const total=k=>rows.reduce((n,r)=>n+r[k],0)
  const short=k=>rows.filter(r=>r[k]>0).length
  const csv=['site,requested,usual_boxes,pantry_boxes,usual_gap,pantry_gap,delivery',
    ...rows.map(r=>[r.name,r.requested,r.usual,r.send,r.usualGap,r.planGap,input.delivery].join(',')),''].join('\n')
  return {rows,csv,usualGap:total('usualGap'),planGap:total('planGap'),
    usualShort:short('usualGap'),planShort:short('planGap'),reserve:boxes-total('send')}
}
