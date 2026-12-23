// Opens the game with no signal. Big files are kept by start.js on its own shelf
// ('freestyle'); this keeps the page itself, its styles, script, letters and small parts.
// The page is always asked for first, so nobody is left on an old game. To switch this
// off for everyone, put acNoWorker=1 in index.html (start.js then takes it away).
const SHELL='freestyle-shell'
const mine=url=>url.origin===location.origin&&url.href.startsWith(registration.scope)
// What the game fetches for itself by name it also keeps for itself.
const own=(q,url)=>/\.mp4$/.test(url.pathname)||q.destination===''&&/[?&]v=/.test(url.search)&&!/shaders/.test(url.pathname)
self.addEventListener('install',()=>skipWaiting())
self.addEventListener('activate',e=>e.waitUntil(clients.claim()))
const keep=async(key,answer)=>{
 const shelf=await caches.open(SHELL),url=new URL(key)
 await shelf.put(key,answer)
 // One copy of each file: the ones from earlier games go.
 if(url.search)for(const k of await shelf.keys()){const u=new URL(k.url);if(u.pathname===url.pathname&&u.href!==url.href)await shelf.delete(k)}
}
self.addEventListener('fetch',e=>{
 const q=e.request,url=new URL(q.url)
 if(q.method!=='GET'||q.headers.has('range')||!mine(url)||own(q,url))return
 const page=q.mode==='navigate',stamped=/[?&]v=[\w-]+$/.test(url.search),key=page?registration.scope:url.href
 e.respondWith((async()=>{
  const shelf=await caches.open(SHELL),kept=await shelf.match(key,{ignoreVary:true})
  // Named by its content, so a kept copy is exactly right.
  if(stamped&&kept)return kept
  const fresh=fetch(q).then(a=>{if(a.ok&&a.type==='basic'&&!a.redirected)e.waitUntil(keep(key,a.clone()).catch(()=>{}));return a})
  if(!kept)return fresh
  fresh.catch(()=>{})
  // A line that is there but does not answer.
  return Promise.race([fresh,new Promise(ok=>setTimeout(ok,4000,kept))]).then(a=>a.ok?a:kept,()=>kept)
 })())
})
