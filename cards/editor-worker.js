import init,{run} from '/assets/play/runtime.js'
const source=Promise.all([init(),fetch('editor.cedr').then(r=>{
  if(!r.ok)throw Error('Missing editor program')
  return r.text()
})])
self.onmessage=async({data:{id,args}})=>{
  try{
    const result=JSON.parse(JSON.parse(run((await source)[1],args)))
    postMessage({id,result})
  }catch{postMessage({id,error:true})}
}
