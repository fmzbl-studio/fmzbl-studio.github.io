// One hypothetical box supplies 12 lunches. Match the actual July schedule.
// Only June observations enter the estimate. July totals score it afterward.
export function scenario(records,increase=0){
  const days=22,size=12
  const sites=records.map(([id,total,daysOpen])=>({
    name:'Site '+id,stock:0,daily:Math.ceil(total*(100+increase)/(100*daysOpen))
  }))
  const boxes=sites.reduce((n,s)=>n+Math.ceil(s.daily*days/size),0)
  return {days,size,boxes,sites}
}

export function compare(records,rows,{size}){
  const boxes=rows.reduce((n,s)=>n+s.send,0)
  const equal=Math.floor(boxes/records.length)
  const entries=records.map(([id,total,daysOpen,july],i)=>{
    const planned=rows[i].send
    const even=equal+Number(i<boxes%records.length)
    return {id,total,daysOpen,july,planned,even,
      gap:Math.max(0,july-planned*size),
      evenGap:Math.max(0,july-even*size),
      needed:Math.ceil(july/size)}
  })
  const sum=key=>entries.reduce((n,e)=>n+e[key],0)
  return {entries,boxes,short:entries.filter(e=>e.gap>0).length,
    gap:sum('gap'),evenGap:sum('evenGap'),july:sum('july'),needed:sum('needed')}
}
