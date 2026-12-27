(() => {
const figure=document.querySelector('.stage'), tiles=[...figure.querySelectorAll('.turn')], center=document.getElementById('eclipse'), control=document.getElementById('pause'),reduce=matchMedia('(prefers-reduced-motion: reduce)'),discs=[document.getElementById('black'),document.getElementById('cut')]
let clock=0,old=0,frame,paused=false,visible=true,shift=0,target=0
const ease=x=>(1-Math.cos(Math.PI*Math.min(1,Math.max(0,x))))/2
function paint(){
 const phase=clock/16,beat=phase%1,eclipse=Math.sin(Math.PI*beat)**2,twist=360*ease((beat-.23)/.58),delta=36*Math.sin(2*Math.PI*beat)
 for(const disc of discs) disc.setAttribute('cx',133+delta)
 center.setAttribute('transform','translate(120 120) rotate('+twist+') scale('+(1-.17*eclipse)+') translate(-120 -120)')
 tiles.forEach((tile,i)=>{
  const tick=Math.max(0,phase*4-(i%4)*.1),t=Math.floor(tick)+ease((tick-Math.floor(tick)-.27)/.7)
  const angle=(i%2?-90:90)*(t+shift*(1+i%3)),scale=1-.29*Math.abs(Math.sin(angle*Math.PI/90))
  tile.setAttribute('transform','translate(60 60) rotate('+angle+') scale('+scale+') translate(-60 -60)')
 })
}
function animate(now){clock+=old?Math.min(60,now-old)/1000:0;old=now;shift+=(target-shift)*.066;paint();frame=requestAnimationFrame(animate)}
function sync(){cancelAnimationFrame(frame);old=0;if(!paused&&visible&&!document.hidden&&!reduce.matches)frame=requestAnimationFrame(animate)}
control.onclick=()=>{paused=!paused;figure.classList.toggle('paused',paused);control.textContent=paused?'▶':'Ⅱ';control.setAttribute('aria-pressed',String(paused));control.setAttribute('aria-label',paused?'Play animation':'Pause animation');sync()}
document.getElementById('remix').onclick=()=>{target++;if(paused||reduce.matches){shift=target;paint()}}
reduce.addEventListener('change',sync)
document.addEventListener('visibilitychange',sync)
new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync()}).observe(figure)
})()
