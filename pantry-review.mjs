import {program,receipt} from './pantry.mjs'

// The file is untrusted text. Read only bounded decimal fields and compare
// against a fresh local export. Never send file contents to the interpreter.
export function review(text){
  const invalid=()=>{throw Error('Choose an unedited Pantry calculation from the current version.')}
  if(text.length>16384)invalid()
  text=text.replaceAll('\r\n','\n')
  const header=/^; Pantry \| (\d+) days \| (\d+) units per box \| (\d+) available\n/.exec(text)
  const table=/\(define deliveries '\(\n([\s\S]*?)\)\)\n/.exec(text)
  if(!header||!table)invalid()
  const [,days,size,boxes]=header.map(Number)
  const sites=table[1].split('\n').map((line,i)=>{
    const fields=/^  \((\d+) (\d+) (\d+) (\d+)\)$/.exec(line)
    if(!fields)invalid()
    const [,stock,daily,need,send]=fields.map(Number)
    if(need>36500000||send>100000)invalid()
    return {name:'Row '+(i+1),stock,daily,need,send}
  })
  const input={sites,days,size,boxes}
  program(input) // Validate the same input limits as the planner.
  const issues=[]
  let required=0,shipped=0
  for(const s of sites){
    const minimum=Math.max(0,Math.ceil((s.daily*days-s.stock)/size))
    if(s.need!==minimum)issues.push(s.name+' needs '+minimum+' boxes to reach the target.')
    if(s.send>minimum)issues.push(s.name+' receives more than it needs.')
    required+=minimum
    shipped+=s.send
    s.minimum=minimum
  }
  if(shipped!==Math.min(required,boxes))issues.push('The shipment total should be '+Math.min(required,boxes)+'.')
  // Independent pairwise check. No destination's last box can come after
  // another destination's first unfilled request in the priority ordering.
  for(const s of sites){
    if(!s.send)continue
    const before=s.stock+(s.send-1)*size
    const missed=sites.find(t=>{
      if(t.send>=t.minimum)return false
      const diff=(t.stock+t.send*size)*s.daily-before*t.daily
      return diff<0 || (diff===0 && (t.daily<s.daily ||
        (t.daily===s.daily && sites.indexOf(t)<sites.indexOf(s))))
    })
    if(missed)issues.push(missed.name+' has priority over the last box assigned to '+s.name+'.')
  }
  if(text!==receipt(input,sites))issues.push('The calculation differs from the standard export. Do not run this file.')
  return {...input,issues,shipped}
}
