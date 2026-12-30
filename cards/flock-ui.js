import {deck,illustration} from './flock.js'
import {canDraw,drawRemaining,formatRemaining,readDraw,recordDraw} from './flock-cooldown.js'

const $=id=>document.getElementById(id)
const dialog=$('flock'), grid=$('flockGrid'), reading=$('flockReading'), drawButton=$('flockDraw')
let current=-1, ticker=null
const drawn=new Set()

function plate(card,large=false){
  const b=document.createElement('button')
  b.type='button'
  b.className='plate'+(large?' large':'')+(card.index===current?' chosen':'')
  b.dataset.index=card.index
  b.setAttribute('aria-label',card.family+' · '+card.name)
  if(card.index===current)b.setAttribute('aria-pressed','true')
  b.innerHTML=illustration(card)+'<span><small>'+String(card.index+1).padStart(2,'0')+' · '+card.family+'</small>'+card.name+'</span>'
  b.onclick=()=>select(card.index)
  return b
}

function renderReading(card){
  reading.replaceChildren()
  const art=document.createElement('div')
  art.className='flockArt'
  art.innerHTML=illustration(card)
  const copy=document.createElement('div')
  const eyebrow=document.createElement('small')
  eyebrow.textContent='Card '+String(card.index+1).padStart(2,'0')+' · '+card.family
  const heading=document.createElement('h3')
  heading.textContent=card.name
  const prompt=document.createElement('p')
  prompt.textContent=card.prompt
  const actions=document.createElement('div')
  actions.className='row'
  const copyButton=document.createElement('button')
  copyButton.type='button'
  copyButton.textContent='Copy prompt'
  copyButton.onclick=async()=>{
    try{await navigator.clipboard.writeText(card.prompt)}catch{}
    copyButton.textContent='Copied'
    setTimeout(()=>copyButton.textContent='Copy prompt',1400)
  }
  const writeButton=document.createElement('button')
  writeButton.type='button'
  writeButton.className='primary'
  writeButton.textContent='Back to the draft'
  writeButton.onclick=()=>dialog.close()
  actions.append(copyButton,writeButton)
  copy.append(eyebrow,heading,prompt,actions)
  reading.append(art,copy)
}

function select(index){
  current=index
  const card=deck[index]
  for(const b of grid.querySelectorAll('.plate')){
    const on=Number(b.dataset.index)===index
    b.classList.toggle('chosen',on)
    if(on)b.setAttribute('aria-pressed','true')
    else b.removeAttribute('aria-pressed')
  }
  renderReading(card)
}

function renderGrid(family='all'){
  const cards=family==='all'?deck:deck.filter(c=>c.family===family)
  grid.replaceChildren(...cards.map(c=>plate(c)))
}

function updateDrawButton(){
  if(!drawButton)return
  const wait=drawRemaining()
  drawButton.disabled=wait>0
  drawButton.textContent=wait>0?'Next card in '+formatRemaining(wait):'Draw a card'
  drawButton.title=wait>0?'You can draw one Flock card every five minutes.':'Draw a fresh editorial prompt.'
}

function refreshTicker(){
  clearInterval(ticker)
  ticker=setInterval(updateDrawButton,500)
}

function open(){
  if(!grid.children.length)renderGrid()
  if(current<0){
    const last=readDraw()
    if(last && deck[last.index]){
      select(last.index)
      drawn.add(last.index)
    } else if(canDraw()){
      select(0)
      drawn.add(0)
      recordDraw(0)
    }
  }
  updateDrawButton()
  refreshTicker()
  if(!dialog.open)dialog.showModal()
}

function drawCard(){
  const wait=drawRemaining()
  if(wait>0){updateDrawButton();return}
  let next=Math.floor(Math.random()*deck.length)
  while(deck.length>1 && next===current)next=Math.floor(Math.random()*deck.length)
  recordDraw(next)
  drawn.add(next)
  select(next)
  const target=grid.querySelector('[data-index="'+next+'"]')
  if(target && !target.offsetParent){
    for(const b of dialog.querySelectorAll('.flockFilters button'))b.classList.toggle('active',b.dataset.family==='all')
    grid.dataset.family='all'
    renderGrid()
    select(next)
    grid.querySelector('[data-index="'+next+'"]')?.scrollIntoView({block:'nearest'})
  }
  updateDrawButton()
}

$('deck').onclick=open
$('flockClose').onclick=()=>dialog.close()
$('flockDraw').onclick=drawCard
dialog.addEventListener('close',()=>{clearInterval(ticker);ticker=null})
grid.dataset.family='all'
for(const b of dialog.querySelectorAll('.flockFilters button')){
  b.onclick=()=>{
    for(const other of dialog.querySelectorAll('.flockFilters button'))other.classList.toggle('active',other===b)
    renderGrid(b.dataset.family)
    if(current>=0 && b.dataset.family!=='all' && deck[current].family!==b.dataset.family){
      const first=deck.findIndex(c=>c.family===b.dataset.family)
      if(first>=0)select(first)
    }
  }
}
