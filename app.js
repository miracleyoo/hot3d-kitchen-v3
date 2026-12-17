import {stage} from './stage.js'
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
 const [meta,parts,mesh,buf,data]=await Promise.all([get('meta.json'),get('g1.json'),get('g1.bin',true),get('motion.bin',true),get('report.json')])
 const D=new Float32Array(buf)
 if(D.length!==meta.frames*meta.stride)throw Error('motion')
 const s=stage($('view'),meta,parts,mesh,D),v=$('rgb'),seek=$('seek')
 const events=meta.events
 let frame=-1,chapter=-1,playing=false,rate=1,base=0,start=0,scrubbing=false
 function show(n,force=false){
   n=Math.min(meta.frames-1,Math.max(0,n))
   if(n===frame&&!force)return
   frame=n;s.draw(n)
   seek.value=n;seek.style.setProperty('--v',100*n/(meta.frames-1)+'%')
   $('stamp').textContent=clock(n/30)
   let j=0
   while(j+1<events.length&&events[j+1][1]<=n)j++
   if(j!==chapter){
     chapter=j
     $('physics').href='grasp/?event='+(j+1)
     $('number').textContent=pad(j+1)+' / '+events.length
     $('title').textContent=names[events[j][0]]
     for(const id of ['bands','list'])Array.from($(id).children).forEach((a,i)=>a.classList.toggle('active',j===i))
   }
   for(let h=0;h<2;h++){
     const k=meta.stride*n+465+h,c=D[k]
     $(h?'rm':'lm').value=c;$(h?'rc':'lc').textContent=Math.round(c*100)+'%'
     $(h?'right':'left').textContent=names[D[k+2]]||'空闲'
   }
 }
 function setFrame(n){
   show(n,true)
   if(!v.error)v.currentTime=frame/30
   base=frame/30;start=performance.now()
 }
 function play(enabled){
   if(enabled&&frame>=meta.frames-1)setFrame(0)
   playing=enabled;base=frame/30;start=performance.now()
   $('symbol').setAttribute('d',playing?'M7 5h3v14H7ZM14 5h3v14h-3Z':'M7 4 20 12 7 20Z')
   $('play').setAttribute('aria-label',playing?'暂停':'播放')
   if(!playing)v.pause()
   else if(!v.error){v.muted=true;v.playbackRate=rate;v.play().catch(()=>{})}
 }
 function tick(now){
   if(playing&&!scrubbing){
     const t=v.error||v.paused&&!v.ended?base+(now-start)/1000*rate:v.currentTime
     show(Math.floor(t*30+.0001))
     if(t>=121.299||v.ended)play(false)
   }
   s.render()
   requestAnimationFrame(tick)
 }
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
   base=frame/30;start=performance.now()
 }
 seek.oninput=()=>{scrubbing=true;setFrame(Number(seek.value))}
 seek.onchange=seek.onpointercancel=seek.onblur=()=>{scrubbing=false}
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
 for(const [name,val] of [['相机中心',data.official.camera_mm],['物体中心',data.official.objects_mm],['物体 · 抓取期',data.official.moving_mm],['人手腕部',data.official.wrist_mm],['人手指尖',data.official.tips_mm]]){
   $('values').insertAdjacentHTML('beforeend','<tr><td>'+name+'</td><td>'+val.median.toFixed(2)+'</td><td>'+val.p95.toFixed(2)+'</td></tr>')
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)play(false)})
 document.addEventListener('keydown',e=>{
   if(document.querySelector('dialog[open]'))return
   if(e.code==='Space'){e.preventDefault();play(!playing)}
   if(['ArrowRight','ArrowLeft'].includes(e.code)){e.preventDefault();play(false);setFrame(frame+(e.code==='ArrowRight'?1:-1))}
 })
 const segment=Number(new URLSearchParams(location.search).get('event'))-1
 if(events[segment])setFrame(events[segment][1])
 else show(0)
 s.render();$('loader').hidden=true;requestAnimationFrame(tick)
}
init().catch(err=>{
 console.error(err);$('loader').textContent='加载失败，请检查网络和 WebGL 支持后刷新'
})
