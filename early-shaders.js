// The first scene's shaders, on their way before the game's own script is here. Making
// them is the longest single wait on a phone, and it happens in another part of the
// phone while this page downloads and builds. The words of each shader were written down
// by tools-opening/shaders.cjs (first-shaders.br). When the game asks for the same words
// it is handed the finished shader. If a word differs it makes its own, as it always did.
globalThis.acEarly=(()=>{
 if(navigator.webdriver||window.acControlled||window.acNoEarly||/[?&]old=[^&]*(early-shaders|all)/.test(location.search)||typeof DecompressionStream!=='function'||!window.acFiles?.['shaders.bin'])return null
 const KEEP='aircourt.opening.shaders',ready=new Map(),own=new Set(),early={gl:null,canvas:null,asked:0,given:0,missed:0,at:[],sent:null,later,settled}
 const step=what=>early.at.push([what,Math.round(performance.now())])
 let gl,all=null,used=[],after=[],stamp=acFiles['shaders.bin']
 async function fetched(){
  let name='shaders.bin',how='gzip'
  try{new DecompressionStream('brotli');if(acFiles['shaders.b.bin']){name='shaders.b.bin';how='brotli'}}catch{}
  const file=await fetch(name+'?v='+acFiles[name],{credentials:'same-origin',priority:'high'})
  if(!file.ok)throw Error(name)
  return JSON.parse(await new Response(file.body.pipeThrough(new DecompressionStream(how))).text())
 }
 const words=list=>list.map(i=>all.lines[i]).join('\n'),keyOf=(v,f,a)=>v+'\0'+f+'\0'+a
 // Asked for and left alone. Nothing here waits for an answer.
 function make(v,f,a){
  // By their own names: once the game has the context these are slips of paper (lend).
  const real=gl.real,p=real.createProgram.call(gl)
  for(const [type,text] of [[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){
   const s=real.createShader.call(gl,type)
   real.shaderSource.call(gl,s,text);real.compileShader.call(gl,s);real.attachShader.call(gl,p,s)
  }
  for(const [at,name] of a)real.bindAttribLocation.call(gl,p,at,name)
  real.linkProgram.call(gl,p);return p
 }
 function ask(i){
  const [v,f,a]=all.list[i],V=words(v),F=words(f),key=keyOf(V,F,JSON.stringify(a))
  // The game got there first. Asking again made some forty shaders during play that nobody used.
  if(own.has(key)){used.push(i);return false}
  ready.set(key,[make(V,F,a),i]);early.asked++;return true
 }
 // The game's shaders and programs are slips of paper until the moment one is joined up.
 function lend(){
  const real=gl.real={},slip=x=>x&&x.slip?x.real:x
  for(const k of ['createShader','shaderSource','compileShader','createProgram','attachShader','bindAttribLocation','linkProgram','deleteShader','detachShader','deleteProgram'])real[k]=gl[k]
  early.lend=()=>{
   gl.createShader=type=>({slip:true,type,text:'',real:null})
   gl.shaderSource=(s,text)=>{s.text=text}
   gl.compileShader=gl.detachShader=()=>{}
   gl.createProgram=()=>({slip:true,parts:[],names:[],real:null})
   gl.attachShader=(p,s)=>{p.parts.push(s)}
   gl.bindAttribLocation=(p,at,name)=>{p.names.push([at,name])}
   gl.deleteShader=s=>{if(s?.real)real.deleteShader.call(gl,s.real)}
   gl.deleteProgram=p=>{const x=slip(p);if(x)real.deleteProgram.call(gl,x)}
   gl.linkProgram=p=>{
    const [v,f]=[gl.VERTEX_SHADER,gl.FRAGMENT_SHADER].map(t=>p.parts.find(s=>s.type===t)?.text||''),key=keyOf(v,f,JSON.stringify(p.names)),had=ready.get(key)
    if(had){ready.delete(key);p.real=had[0];used.push(had[1]);early.given++}
    else{
     early.missed++;own.add(key);if(early.others.length<40)early.others.push((f.match(/SHADER_NAME (\S+)/)||[])[1]||'plain')
     // Its own two halves are kept on it, so an error can still be read back.
     p.real=real.createProgram.call(gl)
     for(const s of p.parts){s.real=real.createShader.call(gl,s.type);real.shaderSource.call(gl,s.real,s.text);real.compileShader.call(gl,s.real);real.attachShader.call(gl,p.real,s.real)}
     for(const [at,name] of p.names)real.bindAttribLocation.call(gl,p.real,at,name)
     real.linkProgram.call(gl,p.real)
    }
    p.parts=p.names=[]
   }
   for(const k of ['useProgram','getProgramParameter','getProgramInfoLog','getActiveUniform','getActiveAttrib','getUniformLocation','getAttribLocation','getUniformBlockIndex','uniformBlockBinding','getActiveUniformBlockParameter','getActiveUniformBlockName','getActiveUniforms','validateProgram','isProgram','getAttachedShaders','getUniform']){
    const was=gl[k];gl[k]=function(p,...a){return was.call(this,slip(p),...a)}
   }
   for(const k of ['getShaderParameter','getShaderInfoLog','getShaderSource']){const was=gl[k];gl[k]=function(s,...a){const x=slip(s);return x?was.call(this,x,...a):k==='getShaderParameter'?true:''}}
   return gl
  }
 }
 early.others=[]
 let askedAt=-Infinity
 // The graphics chip has shaders to make beside the picture, so the picture looks slower than it is.
 early.making=()=>after.length>0&&!!early.drawnAt&&performance.now()-early.drawnAt<15000||performance.now()-askedAt<600
 // Until every one asked for is made. Looking at the next one only, a few times a second:
 // a question to the graphics side is itself a wait.
 async function settled(most){
  const until=performance.now()+most,done=gl.getExtension('KHR_parallel_shader_compile')?.COMPLETION_STATUS_KHR
  if(!done){
   // Most Android phones can not be asked whether a shader is made. A flag put in the queue
   // behind them all can: when it comes up, they are.
   if(!gl.fenceSync||!ready.size||gl.isContextLost())return
   const flag=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush()
   while(flag&&performance.now()<until&&!gl.isContextLost()&&gl.getSyncParameter(flag,gl.SYNC_STATUS)!==gl.SIGNALED)await new Promise(ok=>setTimeout(ok,16))
   if(flag)gl.deleteSync(flag)
   step('made');return
  }
  for(const [p] of [...ready.values()]){
   while(!gl.isContextLost()&&!gl.getProgramParameter(p,done)){if(performance.now()>until)return;await new Promise(ok=>setTimeout(ok,16))}
  }
  step('made')
 }
 // What comes a little after the first picture. One at a time, so play is not held up.
 function later(){
  // The first lesson wants most of these ten seconds in: at three a second they came too late.
  early.drawnAt=performance.now()
  try{localStorage.setItem(KEEP,JSON.stringify([stamp,used]))}catch{}
  const next=()=>{if(!after.length||gl.isContextLost()){after=[];return}while(after.length&&!ask(after.shift()));askedAt=performance.now();setTimeout(next,200)}
  setTimeout(next,400)
 }
 async function start(){
  await new Promise(ok=>requestAnimationFrame(ok))
  if(early.closed)return
  const file=fetched();file.catch(()=>{})
  const canvas=document.createElement('canvas')
  // Exactly what the game asks for (court.ts), or it would have to begin again.
  gl=canvas.getContext('webgl2',{alpha:true,depth:true,stencil:false,antialias:false,premultipliedAlpha:true,preserveDrawingBuffer:false,powerPreference:'high-performance',failIfMajorPerformanceCaveat:false})
  if(!gl||!(gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float'))){gl=null;return}
  gl.getExtension('KHR_parallel_shader_compile')
  early.canvas=canvas;early.gl=gl;lend();step('canvas')
  all=await file;step('here')
  // What this phone used last time, or what a first visit uses.
  // Some are wanted only by somebody who has been here before.
  let first=all.first,more=all.soon;try{const [mark,list]=JSON.parse(localStorage.getItem(KEEP));more=more.concat(all.again||[]);if(mark===stamp&&list.length>20)first=list}catch{}
  // A battle draws its own things: those first, whoever is playing.
  if(/[?&]mode=battle/.test(location.search))more=((all.battle||[])[/[?&]court=/.test(location.search)?1:0]||[]).concat(more)
  after=[...new Set(more)].filter(i=>!first.includes(i))
  let from=performance.now()
  for(const i of first){ask(i);if(performance.now()-from>10){await new Promise(ok=>setTimeout(ok));from=performance.now()}}
  step('asked')
 }
 early.sent=start().catch(e=>{console.warn('Shaders will be made in turn',e)})
 return early
})()
