import {stage} from './stage.js?v=2'
const $=id=>document.getElementById(id)
const names=['番茄酱罐','芝士罐','果汁盒','牛奶盒','黑杯','水壶']
const pad=n=>String(n).padStart(2,'0')
const clock=t=>pad(Math.floor(t/60))+':'+pad(Math.floor(t%60))+'.'+Math.floor(t*10%10)
async function get(name,bin=false){
 const r=await fetch(name)
 if(!r.ok)throw Error(name)
 return bin?r.arrayBuffer():r.json()
}
async function init(){
 const [meta,parts,mesh,buf,data]=await Promise.all([get('meta.json'),get('../g1.json'),get('../g1.bin',true),get('motion.bin',true),get('placement.json')])
 const D=new Float32Array(buf)
 if(D.length!==meta.frames*meta.stride)throw Error('motion')
 const s=stage($('view'),meta,parts,mesh,D),v=$('rgb'),seek=$('seek')
 const events=meta.events
 let frame=-1,chapter=-1,playing=false,rate=1,base=0,start=0,seekVersion=0
 const furniture={'-1':'桌面','-2':'下层板','-3':'上层板'}
 function chain(i,n){
   const parts=[names[i]]
   for(let k=0;k<6;k++){
     const r=data.placements.findLast(r=>r.obj===i&&events[r.event-1][1]<=n)
     if(r&&n<r.release){parts.push('搬运中');break}
     i=r?r.parent:-1
     if(i<0){parts.push(furniture[i]);break}
     parts.push(names[i])
   }
   return parts.join(' → ')
 }
 function show(n,force=false){
   n=Math.min(meta.frames-1,Math.max(0,n))
   if(n===frame&&!force)return
   frame=n;s.draw(n)
   if(Number(seek.value)!==n)seek.value=n
   seek.style.setProperty('--v',100*n/(meta.frames-1)+'%')
   $('stamp').textContent=clock(n/meta.fps)
   let j=0
   while(j+1<events.length&&events[j+1][1]<=n)j++
   if(j!==chapter){
     chapter=j
     $('physics').href=$('simulate').href='physics.html?event='+(j+1)
     $('lab').href='../grasp/?event='+(j+1)
     $('number').textContent=pad(j+1)+' / '+events.length
     $('title').textContent=names[events[j][0]]
     for(const id of ['bands','list'])Array.from($(id).children).forEach((a,i)=>a.classList.toggle('active',j===i))
   }
   const label=chain(events[j][0],n)
   if($('chain').textContent!==label)$('chain').textContent=label
   for(let h=0;h<2;h++){
     const k=meta.stride*n+465+h,c=D[k]
     $(h?'rm':'lm').value=c;$(h?'rc':'lc').textContent=Math.round(c*100)+'%'
     $(h?'right':'left').textContent=names[D[k+2]]||'空闲'
   }
 }
 function setFrame(n){
   seekVersion++
   show(n,true)
   base=frame/meta.fps;start=performance.now()
   if(!v.error){v.currentTime=base;if(!v.readyState)v.onloadedmetadata=()=>{if(!playing)v.currentTime=base}}
   s.render()
 }
 function play(enabled){
   if(enabled&&frame>=meta.frames-1)setFrame(0)
   playing=enabled;base=frame/meta.fps;start=performance.now()
   $('symbol').setAttribute('d',playing?'M7 5h3v14H7ZM14 5h3v14h-3Z':'M7 4 20 12 7 20Z')
   $('play').setAttribute('aria-label',playing?'暂停':'播放')
   if(!playing)v.pause()
   else if(!v.error){v.muted=true;v.playbackRate=rate;v.play().catch(()=>{})}
 }
 function finish(){
   if(!playing)return
   show(meta.frames-1)
   s.render()
   play(false)
 }
 function advance(t){
   if(!playing||!Number.isFinite(t))return
   if(v.ended||t>=meta.frames/meta.fps){finish();return}
   // Only an explicit seek can go backwards. Media callbacks can arrive out of order.
   const n=Math.floor(t*meta.fps+.0001)
   if(n>frame){show(n);s.render()}
 }
 function watchFrame(){
   const version=seekVersion
   v.requestVideoFrameCallback((_,info)=>{
     watchFrame()
     if(version===seekVersion&&!v.seeking)advance(info.mediaTime)
   })
 }
 function syncVideo(){
   if(playing&&!v.error&&!v.seeking&&!v.paused)advance(v.currentTime)
 }
 function tick(now){
   requestAnimationFrame(tick)
   if(playing){
     if(v.ended)finish()
     else if(v.error||v.paused)advance(base+(now-start)/1000*rate)
     else syncVideo()
   }
   s.render()
 }
 // Some embedded browsers throttle animation frames during inline video playback.
 v.addEventListener('timeupdate',syncVideo)
 v.addEventListener('seeked',syncVideo)
 v.addEventListener('ended',finish)
 for(const [j,[i,a,b]] of events.entries()){
   let band=document.createElement('span')
   band.style.left=a/36.39+'%';band.style.width=(b-a)/36.39+'%';$('bands').append(band)
   let button=document.createElement('button')
   button.innerHTML='<span>'+pad(j+1)+'　'+names[i]+'</span><span>'+clock(a/30)+' — '+clock(b/30)+'</span>'
   button.onclick=()=>{setFrame(a);$('chapters').close()}
   $('list').append(button)
 }
 $('play').onclick=()=>play(!playing)
 $('next').onclick=()=>setFrame(events[(chapter+1)%events.length][1])
 $('prev').onclick=()=>setFrame(chapter===0?0:events[chapter-1][1])
 $('rate').onclick=()=>{
   rate=({1:1.5,1.5:2,2:.25,.25:.5,.5:1})[rate]
   v.playbackRate=rate;$('rate').textContent=rate+'×'
   base=frame/meta.fps;start=performance.now()
 }
 // Each input is a complete seek. Never wait for change/blur to resume playback.
 seek.oninput=()=>setFrame(Number(seek.value))
 for(const [id,a] of [['human',s.bones],['path',s.paths],['bot',s.bot]]){
   $(id).onclick=()=>{a.visible=!a.visible;$(id).setAttribute('aria-pressed',a.visible);show(frame,true)}
 }
 $('cam').onclick=()=>$('cams').hidden=!$('cams').hidden
 Array.from($('cams').children).forEach((b,i)=>b.onclick=()=>{
   s.viewpoint(i);$('cam').querySelector('span').textContent=b.textContent;$('cams').hidden=true
 })
 $('view').onpointerdown=()=>$('cams').hidden=true
 $('reset').onclick=()=>s.viewpoint()
 $('zoom').onclick=()=>$('preview').classList.toggle('big')
 $('rgbToggle').onclick=()=>{
   $('preview').hidden=!$('preview').hidden
   $('rgbToggle').setAttribute('aria-pressed',!$('preview').hidden)
 }
 for(const [id,d] of [['jump','chapters'],['report','metrics']]){
   const dialog=$(d)
   $(id).onclick=()=>{play(false);dialog.showModal();if(id==='jump')$('list').children[chapter].scrollIntoView({block:'center'})}
   dialog.querySelector('button').onclick=()=>dialog.close()
   dialog.onclick=e=>{if(e.target===dialog)dialog.close()}
 }
 $('chain').onclick=$('report').onclick=()=>{
   play(false)
   $('instant').textContent=clock(frame/meta.fps)+'　当前支撑关系'
   $('supportList').innerHTML=names.map((_,i)=>chain(i,frame)).join('<br>')
   $('metrics').showModal();$('metrics').scrollTop=0
 }
 $('gap').textContent=Math.max(...data.placements.map(r=>r.afterMax)).toFixed(1)+' mm'
 $('ik').textContent=meta.ik[0]
 for(const n of [24,32]){
   const r=data.placements[n-1]
   $('values').insertAdjacentHTML('beforeend','<tr><td>'+names[r.obj]+'</td><td>'+r.before+' mm</td><td>'+r.afterMax+' mm</td></tr>')
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)play(false)})
 document.addEventListener('keydown',e=>{
   if(document.querySelector('dialog[open]'))return
   if(e.code==='Space'){e.preventDefault();play(!playing)}
   if(['ArrowRight','ArrowLeft'].includes(e.code)){e.preventDefault();play(false);setFrame(frame+(e.code==='ArrowRight'?1:-1))}
 })
 const segment=Number(new URLSearchParams(location.search).get('event'))-1
 const params=new URLSearchParams(location.search)
 const sec=Number(params.get('t'))
 if(params.has('t')&&Number.isFinite(sec)){
   setFrame(Math.round(sec*meta.fps))
   if(sec===75.3||sec===94.7){s.viewpoint(5);$('cam').querySelector('span').textContent='壶盖'}
 }else if(events[segment])setFrame(events[segment][1])
 else show(0)
 if(typeof v.requestVideoFrameCallback==='function')watchFrame()
 s.render();$('loader').hidden=true;requestAnimationFrame(tick)
}
init().catch(err=>{
 console.error(err);$('loader').textContent='加载失败，请检查网络和 WebGL 支持后刷新'
})
