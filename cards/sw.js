const cacheName='cards-v14'
const paths=['./','./index.html','./desk.css','./desk.js','./storage.js','./ui.js','./worker.js','./cards.cedr','./engine.bundle.txt','./agent.bundle.txt','./ca.bundle.txt','./writing-worker.js','./engine.js','./studio.js','./agent-chat.js','./ca.js','./cedron-ui.js','./editor.js','./editor-worker.js','./editor.cedr','./flock.js','./flock-ui.js','./flock-cooldown.js','./mark.svg','./app.webmanifest','./icon-192.png','./icon-512.png','/launch.js','/assets/fonts/inter-tight-medium.woff2','/assets/play/cedron-lite.js','/assets/play/runtime.js','/assets/play/runtime_bg.wasm']
const files=new Set(paths.map(path=>new URL(path,self.location).href))
self.addEventListener('install',event=>event.waitUntil(
  caches.open(cacheName).then(cache=>cache.addAll(paths.map(path=>new Request(path,{cache:'reload'}))))
))
self.addEventListener('activate',event=>event.waitUntil(
  caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('cards-v')&&key!==cacheName).map(key=>caches.delete(key)))).then(()=>clients.claim())
))
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return
  const url=new URL(event.request.url)
  url.search=''; url.hash=''
  if(files.has(url.href))event.respondWith(caches.open(cacheName).then(cache=>cache.match(url.href)).then(hit=>hit||fetch(event.request)))
})
