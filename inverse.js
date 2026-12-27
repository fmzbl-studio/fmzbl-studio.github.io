const form = document.querySelector('#inverse')
const goal = form.querySelector('input')
const result = form.querySelector('output')
const preview = form.querySelector('#target')
let job, timer
function stop() {
  clearTimeout(timer)
  job?.terminate()
  job=null
}
goal.oninput=()=>{
  stop()
  preview.textContent=goal.validity.valid? String(goal.valueAsNumber):'?'
  result.textContent=''
}
form.onsubmit=event=>{
  event.preventDefault()
  stop()
  const value=goal.valueAsNumber
  if (!Number.isSafeInteger(value)) return
  result.textContent='Solving…'
  const worker=new Worker('assets/play/worker.js',{type:'module'})
  job=worker
  function finish(text){
    if(job!==worker) return
    result.textContent=text
    stop()
  }
  worker.onerror=()=>finish('Could not load the runtime.')
  worker.onmessage=({data})=>{
    if(!data.ready)finish(data.error || 'x = '+data.value)
  }
  timer=setTimeout(()=>finish('Timed out. Try again.'),15000)
  worker.postMessage({source:`o[(-> x (+ 2) (* 3))]o[(<- ${value})]o`,args:[]})
}
