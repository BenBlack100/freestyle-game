// Reverses pack.mjs, which reads this block to prove that every number
// survives. Values come back as the same doubles JSON would give.
const packed=(()=>{
 const whole=(data,at,count,columns,order,wide)=>{
  const out=new Int32Array(count),rows=count/columns
  for(let i=0;i<count;i++){let v=0;for(let k=0;k<wide;k++)v|=data[at+k*count+i]<<8*k;out[i]=v&1?~(v>>>1):v>>>1}
  if(order===3){for(let i=0,top=0;i<count;i++){const v=out[i]=top-out[i];if(v>=top)top=v+1}return out}
  if(columns===1){for(let i=0,a=0,b=0;i<count;i++){const v=out[i]+(order===2?2*a-b:order?a:0);out[i]=v;b=a;a=v}return out}
  const turned=new Int32Array(count)
  for(let c=0;c<columns;c++)for(let r=0,a=0,b=0;r<rows;r++){
   const v=out[c*rows+r]+(order===2?2*a-b:order?a:0)
   turned[r*columns+c]=v;b=a;a=v
  }
  return turned
 }
 function tree(buffer){
  const data=new Uint8Array(buffer),size=new DataView(buffer).getUint32(0,true),from=4+size
  const open=v=>{
   if(!v||typeof v!=='object')return v
   if(v.$b)return buffer.slice(from+v.$b[0],from+v.$b[0]+v.$b[1])
   if(v.$n){
    const [at,count,columns,order,wide,d]=v.$n,n=whole(data,from+at,count,columns,order,wide),k=10**d,out=new Array(count)
    for(let i=0;i<count;i++)out[i]=n[i]/k
    return out
   }
   if(v.$r){
    const [at,count,columns,order,wide,scales]=v.$r,n=whole(data,from+at,count,columns,order,wide),k=scales.map(d=>10**d),out=[]
    for(let i=0;i<count;i+=columns){const row=new Array(columns);for(let c=0;c<columns;c++)row[c]=n[i+c]/k[c];out.push(row)}
    return out
   }
   if(Array.isArray(v))return v.map(open)
   for(const k in v)v[k]=open(v[k])
   return v
  }
  return open(JSON.parse(new TextDecoder().decode(data.subarray(4,from))))
 }
 // A head comes back byte for byte, so its own reader needs no change.
 function head(buffer){
  if(buffer.byteLength<64)return null
  let made=null;try{made=tree(buffer)}catch{}
  // A head that was never packed is already in its final form.
  if(!made?.parts)return buffer
  const {size,gaps,parts}=made,out=new ArrayBuffer(size),bytes=new Uint8Array(out)
  for(const [at,b] of gaps)bytes.set(new Uint8Array(b),at)
  for(const [at,w,count,columns,order,wide,b] of parts){
   const n=whole(new Uint8Array(b),0,count,columns,order,wide)
   for(let k=0;k<w;k++)for(let i=0;i<count;i++)bytes[at+w*i+k]=n[i]>>8*k
  }
  return out
 }
 // The same, a part at a time, resting between them: for files that arrive in play.
 async function headSoon(buffer,rest){
  if(buffer.byteLength<64)return null
  let made=null;try{made=tree(buffer)}catch{}
  if(!made?.parts)return buffer
  await rest()
  const {size,gaps,parts}=made,out=new ArrayBuffer(size),bytes=new Uint8Array(out)
  for(const [at,b] of gaps)bytes.set(new Uint8Array(b),at)
  for(const [at,w,count,columns,order,wide,b] of parts){
   const n=whole(new Uint8Array(b),0,count,columns,order,wide);await rest()
   for(let k=0;k<w;k++){for(let i=0;i<count;i++)bytes[at+w*i+k]=n[i]>>8*k;await rest()}
  }
  return out
 }
 return {tree,head,headSoon}
})()
// End of the unpacker.
let D,BEN=null,MEN=null
// Every download goes through here. index.html lists the smaller copies (download.mjs)
// and names each file by its content, so a copy kept on the phone from the last visit
// is either exactly right or not asked for. Nothing here can show an old game.
// A test drives the plain files, by their plain names.
const net=(()=>{
 const files=globalThis.acFiles||null,plain=!files||!!(globalThis.navigator&&navigator.webdriver)||!!window.acControlled
 const has=name=>!plain&&!!files[name],stamped=name=>has(name)?name+'?v='+files[name]:name
 let brotli=false,first=false,shelf=null,avif=Promise.resolve(false)
 // Somebody saving data, on a very slow line or on a phone with little memory: the half
 // width pictures stay (index.html decides, before the film is asked for).
 const lean=!!globalThis.acLean
 if(!plain){
  try{new DecompressionStream('brotli');brotli=true}catch{}
  try{first=!Object.keys(localStorage).some(k=>k.startsWith('aircourt.')&&!k.startsWith('aircourt.opening'))}catch{}
  // Kept by name and content. Where a phone has no such shelf its own cache does the work.
  try{shelf=caches.open('freestyle').catch(()=>null)}catch{}
  // One white dot. A phone that shows it can open the rest.
  if(typeof Image==='function')avif=new Promise(ok=>{const dot=new Image();dot.onload=()=>ok(dot.width===2);dot.onerror=()=>ok(false);dot.src=globalThis.acDot||'';setTimeout(ok,1500,false)})
 }
 // A shelf that does not answer is left alone.
 const kept=url=>!shelf?null:Promise.race([shelf.then(s=>s&&s.match(url,{ignoreVary:true})),new Promise(ok=>setTimeout(ok,400))]).catch(()=>null)
 // A line that breaks or goes quiet half way through a file: ask for the rest of it, not
 // for all of it again. Each file is named by its content, so the rest always fits.
 async function dependable(url,options){
  const signal=options.signal,pause=ms=>new Promise(ok=>setTimeout(ok,ms))
  let at=0,goes=0,cut,answer,reader
  const ask=async()=>{
   cut=new AbortController();const stop=()=>cut.abort();signal?.addEventListener('abort',stop,{once:true})
   const slow=setTimeout(stop,12000)
   try{return await fetch(url,{credentials:'same-origin',...options,signal:cut.signal,...(at?{headers:{Range:`bytes=${at}-`}}:{})})}finally{clearTimeout(slow)}
  }
  const again=async error=>{
   if(signal?.aborted||++goes>5)throw error
   if(navigator.onLine===false)await Promise.race([new Promise(ok=>addEventListener('online',ok,{once:true})),pause(8000)])
   await pause(Math.min(4000,500*2**goes))
  }
  for(;;)try{answer=await ask();break}catch(error){
   // Somebody who has been here before has most of it already, so do not keep them waiting.
   if(navigator.serviceWorker?.controller&&(goes||navigator.onLine===false))throw error
   await again(error)
  }
  if(!answer.ok||!answer.body)return answer
  reader=answer.body.getReader()
  const body=new ReadableStream({
   async pull(out){
    for(;;)try{
     let quiet
     const {done,value}=await Promise.race([reader.read(),new Promise((_,no)=>{quiet=setTimeout(()=>no(Error(url+' went quiet')),10000)})]).finally(()=>clearTimeout(quiet))
     if(done){out.close();return}
     at+=value.byteLength;goes=0;out.enqueue(value);return
    }catch(error){
     cut.abort()
     try{
      for(;;){
       await again(error)
       try{
        const more=await ask()
        if(more.status===206&&Number(/bytes (\d+)/.exec(more.headers.get('content-range'))?.[1])===at){reader=more.body.getReader();net.resumed++;break}
        // This host does not send the rest of a file. Read past what is here already.
        if(!more.ok)throw Error(url+' '+more.status)
        reader=more.body.getReader();let skip=at
        while(skip>0){const {done,value}=await reader.read();if(done)throw Error(url+' is shorter now');if(value.byteLength>skip){at+=value.byteLength-skip;out.enqueue(value.subarray(skip));skip=0;return}skip-=value.byteLength}
        break
       }catch(next){error=next}
      }
     }catch(last){out.error(last);return}
    }
   },
   cancel(){cut.abort()}
  })
  return new Response(body,{status:200,headers:answer.headers})
 }
 async function raw(name,options={}){
  const url=stamped(name)
  // A worker is only there after a first game has opened, so there is something to find.
  if(has(name)&&(!first||navigator.serviceWorker?.controller)){const found=await kept(url);if(found)return found}
  const file=has(name)?await dependable(url,options):await fetch(url,{credentials:'same-origin',...options})
  if(!file.ok||!file.body)throw Error(name+' '+file.status)
  if(has(name)&&shelf){const copy=file.clone();shelf.then(s=>s?s.put(url,copy):copy.body.cancel()).catch(()=>{})}
  return file
 }
 const forget=name=>{if(shelf&&has(name))shelf.then(s=>s&&s.delete(stamped(name))).catch(()=>{})}
 const squeezed=name=>{const small=name.replace(/\.bin$/,'.b.bin');return brotli&&has(small)?small:name}
 const asked=new Map()
 // A browser unpacks whatever it is handed in one go, on the page's own time: a big file
 // held a picture back for a tenth of a second. While somebody plays it gets small bites.
 const crumbs=()=>new TransformStream({async transform(bytes,out){for(let i=0;i<bytes.length;i+=16384){out.enqueue(bytes.subarray(i,i+16384));await new Promise(ok=>setTimeout(ok,4))}}})
 // A packed file, opened. through: lets the caller watch it arrive.
 async function open(name,options,through){
  if(asked.has(name)){const p=asked.get(name);asked.delete(name);return p}
  const packedName=squeezed(name)
  try{
   const file=await raw(packedName,options),whole=through?through(file):file.body,body=net.gentle?whole.pipeThrough(crumbs()):whole
   return await new Response(body.pipeThrough(new DecompressionStream(packedName===name?'gzip':'brotli'))).arrayBuffer()
  }catch(error){
   forget(packedName)
   if(packedName===name||options?.signal?.aborted)throw error
   brotli=false;return open(name,options,through)
  }
 }
 // Pictures: the smallest copy this phone opens. On a first visit a few come at half
 // width, and the full ones follow once the first scene is on screen (opening.ts).
 const halves=new Set(),whole=new Set()
 const pictureName=async(name,full)=>{
  if(!/\.webp$/.test(name)||plain||!await avif)return name
  const half=name.replace('.webp','.first.avif'),small=name.replace('.webp','.avif')
  if(full)whole.add(name)
  if((first||lean)&&!whole.has(name)&&has(half)){halves.add(name);return half}
  return has(small)?small:name
 }
 async function fetchPicture(name,options,full){
  const chosen=await pictureName(name,full)
  try{return {chosen,blob:await(await raw(chosen,options)).blob()}}catch(error){
   // No signal, and the full picture never got here last time: the half one did.
   const half=name.replace('.webp','.first.avif'),found=has(half)&&chosen!==half&&await kept(stamped(half))
   if(!found)throw error
   halves.add(name);return {chosen:half,blob:await found.blob()}
  }
 }
 return {
  lean,resumed:0,plain,open,raw,forget,halves,stamped,has,brotli:()=>brotli,first:()=>first,
  // Asked for early, so it is on its way while the court is being built.
  // On its way to the shelf, so the swap itself is quick.
  warm:name=>pictureName(name,true).then(raw).then(file=>file.blob()).catch(()=>{}),
  early(name){const p=/\.bin$/.test(name)?open(name,{priority:'low'}):fetchPicture(name,{priority:'low'});p.catch(()=>{});asked.set(name,p)},
  slow:false,
  picture(name,full){
   const waiting=asked.get(name);asked.delete(name)
   return waiting&&!full?waiting:fetchPicture(name,undefined,full)
  },
  // Anything kept for a game that has since changed.
  sweep(){if(shelf)shelf.then(async s=>{if(!s)return;const good=new Set(Object.keys(files).map(n=>new URL(stamped(n),location.href).href));for(const k of await s.keys())if(!good.has(k.url))await s.delete(k)}).catch(()=>{})}
 }
})()
const loading=document.querySelector('#loading'),say=document.querySelector('#loadSay')
// The film that plays meanwhile. The game opens just the same without it.
const film=globalThis.firstFilm
let failedLoad=false,standing=0
// One more try, and only one, until a game has opened. No storage, no second try.
function again(set){
 if(net.plain||!navigator.onLine)return false
 try{const had=sessionStorage.getItem('freestyle.again');if(set==='yes'){if(had)return false;sessionStorage.setItem('freestyle.again','1');return true}sessionStorage.removeItem('freestyle.again')}catch{}
 return false
}
const download=new AbortController()
let timeout
function armTimeout(){
 clearTimeout(timeout)
 timeout=setTimeout(()=>courtError('The court took too long to load.'),45000)
}
function courtError(message,why){
 if(failedLoad)return
 failedLoad=true
 clearInterval(standing)
 // Once in a while a phone drops a game half built. It nearly always opens the second
 // time, with every file already here, so try that before saying anything.
 if(again('yes')){film?.tell('again',why||message);location.reload();return}
 window.ready=false
 clearTimeout(timeout)
 download.abort()
 loading.hidden=false
 film?.fail(why||message)
 say.textContent=message
 const retry=document.createElement('button')
 retry.className='action hot'
 retry.textContent='Reload court'
 retry.onclick=()=>location.reload()
 loading.appendChild(retry)
}
function courtReady(){
 if(failedLoad)return
 clearTimeout(timeout);clearInterval(standing);again('no')
 window.removeEventListener('error',startupError)
 // Geometry now lives in BufferAttributes. Wristwear still needs the bind
 // surface and its triangles. Retain motion, scoring, wardrobe and audio.
 const skin=D.meshes.find(m=>m[0]==='skin')
 if(skin)D.meshes=[skin.slice(0,3)]
 delete D.kit
 delete D.cheap
 delete D.offsets
 delete D.guests
 BEN=MEN=null
 // The film stays until the first scene is drawn, then melts into it.
 if(!film?.hold())loading.hidden=true
 window.ready=true
 offline()
}
// The next visit opens without a signal. After the first lesson is under way, so it never
// shares the line with what is being waited for.
function offline(){
 const sw=navigator.serviceWorker;if(!sw)return
 if(globalThis.acNoWorker){sw.getRegistrations().then(all=>all.forEach(w=>w.unregister())).catch(()=>{});return}
 if(net.plain&&!globalThis.acTryWorker||location.protocol!=='https:'&&!/^(localhost|127\.)/.test(location.hostname))return
 setTimeout(async()=>{
  try{
   await sw.register('sw.js',{updateViaCache:'none'});await sw.ready
   // What the page was made of came before there was anybody to keep it.
   const shelf=await caches.open('freestyle-shell'),base=new URL('./',location.href).href
   const names=performance.getEntriesByType('resource').filter(e=>e.name.startsWith(base)&&!/\.mp4(\?|$)/.test(e.name)&&(e.initiatorType!=='fetch'||!/\?v=/.test(e.name)||/shaders/.test(e.name))).map(e=>e.name)
   for(const n of new Set([base,...names]))if(!await shelf.match(n)){const a=await fetch(n,{credentials:'same-origin',priority:'low'}).catch(()=>null);if(a?.ok)await shelf.put(n,a)}
   globalThis.acOffline=true
  }catch{}
 },globalThis.acTryWorker?0:20000)
}
function startupError(e){const err=e?.error;courtError('Couldn’t start the game. Try Safari or Chrome.',String(e?.message||err?.message||'script')+' '+String(err?.stack||'').slice(0,500))}
window.addEventListener('error',startupError)
// Pictures are fetched as bytes and unpacked off the main thread, so hint them
// the same way or the browser downloads each one twice.
function hint(as,href){
 const link=document.createElement('link')
 link.rel='preload';link.as=as;link.href=href
 if(as!=='script'){link.crossOrigin='anonymous';link.fetchPriority='low'}
 document.head.append(link)
}
// Other freestylers' heads. They follow the court, unless one is already the
// player or the rival. Without them their painted sculpts are worn.
async function fetchGuests(signal,rest){
 const data=await net.open('men.bin',{signal})
 return data.byteLength<64?null:rest?packed.headSoon(data,rest):packed.head(data)
}
// Names and builds only, in the shape of the full file. See late-guests.ts.
function guestNames(info){
 const text=new TextEncoder().encode(JSON.stringify(info)),file=new Uint8Array(Math.max(64,4+text.length)).fill(32)
 new DataView(file.buffer).setUint32(0,file.length-4,true);file.set(text,4)
 return file.buffer
}
function guestsChosen(){
 try{
  const saved=Object.values(localStorage).join()
  return Object.keys(D.guests.people).some(id=>saved.includes(id))
 }catch{return false}
}
// A phone's browser may open the page twice, once out of sight to have it ready. Two games
// being built at once is more than a phone can take, and the one on screen lost. A page
// nobody can see is given no picture to draw, so everything waits for the first one.
const seen=net.plain?Promise.resolve():new Promise(ok=>requestAnimationFrame(ok))
;(async()=>{
 await seen;armTimeout()
 try{
  // Fetch gameplay in parallel with the packed scene, but defer execution
  // until the scene is inflated and complete. Same URL and credentials.
  // How far along the two largest files are, and whether the line is still alive.
  const parts=new Map(),began=Date.now();let percent=0,nextWatchdog=0
  const watched=name=>file=>{
   const part={size:Number(file.headers.get('content-length')),bytes:0};parts.set(name,part)
   return file.body.pipeThrough(new TransformStream({
    transform(chunk,out){
     part.bytes+=chunk.byteLength
     const all=[...parts.values()].reduce((sum,p)=>sum+p.bytes,0)
     if(all>=nextWatchdog){
      // Permit steady low-bandwidth downloads without extending a dead one.
      armTimeout();nextWatchdog=all+65536
     }
     // The slower of the two is what the player is waiting for.
     const next=Math.min(100,...[...parts.values()].map(p=>p.size>0?Math.floor(p.bytes*100/p.size):0))
     if(!failedLoad&&next>percent){
      percent=next
      say.textContent='Loading court · '+percent+'%';film?.progress(percent/100)
     }
     out.enqueue(chunk)
    }
   }))
  }
  const code=net.has('play.bin')?net.open('play.bin',{signal:download.signal},watched('play')).catch(()=>null):null
  if(!code)hint('script','play.js')
  // The player's own head travels beside the court. Kai plays without it.
  let hisPictures=false
  const player=net.open('ben.bin',{signal:download.signal}).then(data=>{
   if(data.byteLength<64)return null
   hisPictures=true
   return packed.head(data)
  }).catch(()=>null)
  const packedCourt=await net.open('court.bin',{signal:download.signal},watched('court'))
  film?.step?.('court opened')
  D=packed.tree(packedCourt);film?.step?.('court read')
  // Under some 6 Mbit a second what is not needed yet waits its turn. See inTurn in opening.ts.
  net.slow=(parts.get('court')?.bytes||0)*8/Math.max(1,Date.now()-began)<2300
  if(failedLoad)return
  // The rest of the first view downloads while the court is being built, when the
  // line is quiet. Before this it would only share it with the court and the film.
  // Named exactly as the game will ask for them.
  const soon=name=>net.plain?hint('fetch',name+'.webp'):net.early(name+'.webp')
  hint('image',net.stamped('face.webp'))
  for(const name of ['sky','ground','faceN','skinN','norm','bump','shoe'])soon(name)
  const guests=!D.guests?null:guestsChosen()?fetchGuests(download.signal).catch(()=>null):guestNames(D.guests)
  ;[BEN,MEN]=await Promise.all([player,guests].map(head=>Promise.race([head,new Promise(ok=>setTimeout(()=>ok(null),12000))])))
  if(failedLoad)return
  // The people of the first scene. The game asks for them the moment it runs, but it
  // takes a while to start running, and the line would stand idle.
  // A new player walks in on film, so they have time.
  if(!net.plain&&!film?.walks()){for(const name of ['people.pack.bin',...net.first()?[]:['women.pack.bin']])net.early(name);for(const name of ['skin','mask','hair','normal'])net.early('people-'+name+'.webp')}
  if(hisPictures)for(const part of ['color','normal','rough','eye'])soon('ben-'+part)
  film?.step?.('heads')
  const game=code&&await code
  film?.step?.('script opened')
  if(failedLoad)return
  armTimeout()
  say.textContent='Warming up…'
  // Built in small pieces, so one that takes this long is not coming back.
  let still=0
  standing=setInterval(()=>{still=!document.hidden&&film?.still()>1500?still+1:0;if(still>=12)courtError('Couldn’t start the game. Try Safari or Chrome.','stood still at '+film.where())},1000)
  // From here the page is busy, so what still moves was handed to the phone first.
  if(film?.warming())await new Promise(ok=>{requestAnimationFrame(()=>setTimeout(ok));setTimeout(ok,60)})
  // Every early shader is asked for first: once the game runs nothing else gets a turn.
  if(globalThis.acEarly)await Promise.race([acEarly.sent,new Promise(ok=>setTimeout(ok,1500))])
  film?.step?.('script given')
  if(failedLoad)return
  const run=(src,failed)=>{const app=document.createElement('script');app.src=src;app.onerror=failed;document.body.append(app)}
  const ordinary=()=>{net.forget('play.bin');run('play.js',startupError)}
  if(game)run(URL.createObjectURL(new Blob([game],{type:'text/javascript'})),ordinary)
  else run('play.js',startupError)
 }catch(error){
  if(failedLoad)return
  courtError('Couldn’t open court. Check your connection or open in Safari.')
  console.error(error)
 }
})()
