import {stage} from './stage.js?v=2'
import * as T from 'three'
const $=id=>document.getElementById(id)
const names=['番茄酱罐','芝士罐','果汁盒','牛奶盒','黑杯','水壶']
const supports={'-1':'桌面','-2':'下层板','-3':'上层板'}
const steps=['接近','闭合','抬升','悬停','转运','下降','松爪','撤离','静置']
const pad=n=>String(n).padStart(2,'0')
const clock=t=>pad(Math.floor(t/60))+':'+pad(Math.floor(t%60))+'.'+Math.floor(t*10%10)
async function load(path){
 const r=await fetch(path)
 if(!r.ok)throw Error(path)
 return path.endsWith('.bin')?new Float32Array(await r.arrayBuffer()):r.json()
}
async function init(){
 const [meta,{events,fps,stride},D,control,nominal]=await Promise.all(['meta.json','physics.json','physics.bin','baseline.json','nominal.json'].map(load))
 const count=D.length/stride
 if(count!==events.at(-1).end+1)throw Error('Incorrect frame count')
 const s=stage($('view'),meta,[])
 s.bot.visible=false
 const claw=new T.Group()
 s.scene.add(claw)
 s.box(claw,0x253339,.164,.044,.035,0,0,.118)
 s.box(claw,0x54676e,.072,.058,.041,0,0,.149)
 s.box(claw,0xa4f1c5,.044,.003,.006,0,.023,.119)
 const fingers=[-1,1].map(sign=>{
   const mount=new T.Group();claw.add(mount)
   s.box(mount,0x536269,.006,.024,.087,sign*.003,0,.060)
   s.box(mount,0x95a5a7,.023,.037,.019,sign*.004,0,.096)
   const pad=s.box(mount,0x334345,.005,.034,.036)
   return {mount,pad,sign}
 })
 let frame=-1,chapter=-1,base=0,time=0,playing=false,rate=1,near=false
 const seek=$('seek')
 seek.max=count-1
 $('duration').textContent=clock(count/fps)
 function show(n){
   n=Math.min(count-1,Math.max(0,n))
   if(frame===n)return
   frame=n
   const j=events.findIndex(e=>e.end>=n),e=events[j],k=n*stride
   if(j!==chapter){
     chapter=j
     $('physics').href='./?event='+e.event
     $('trial').href='../grasp/?event='+e.event
     $('number').textContent=pad(e.event)+' / '+events.length
     $('title').textContent=names[e.obj]
     $('summary').textContent='第 '+e.event+' 段 · '+(e.success?'通过':'未通过')
     $('detail').textContent=names[e.obj]+' → '+(names[e.parent]||supports[e.parent])+'。抬升 '+e.lift+' mm，抬升至转运期间双侧接触 '+e.bilateral+' 秒，落点中心偏差 '+e.error+' mm。'
     for(const id of ['bands','list'])Array.from($(id).children).forEach((a,i)=>a.classList.toggle('active',j===i))
   }
   s.props.forEach((a,i)=>{
     const t=k+6+i*7
     a.position.fromArray(D,t);a.quaternion.set(D[t+4],D[t+5],D[t+6],D[t+3])
   })
   claw.position.fromArray(D,k);claw.rotation.x=D[k+3]
   fingers.forEach(({mount,pad,sign},h)=>{
     mount.position.x=sign*(D[k+4+h]+.0025)
     pad.material.color.setHex(D[k+48+h]>.2?0x15ce90:0x334345)
   })
   const phase=D[k+50],both=Math.min(D[k+48],D[k+49])>.2
   $('phase').textContent=steps[phase]+'　·　'+(both?'双侧接触':D[k+51]>.2?(names[e.parent]||supports[e.parent])+'支撑':'未形成对夹')
   $('force').textContent='每指额外夹力上限　'+e.boost+' N'
   for(const [id,t] of [['L',48],['R',49],['S',51]])$(id).textContent=D[k+t].toFixed(1)+' N'
   seek.value=n;seek.style.setProperty('--v',100*n/(count-1)+'%')
   $('stamp').textContent=clock(n/fps)
   s.invalidate();s.render()
 }
 function jump(n){show(n);base=frame;time=performance.now()}
 function release(e){
   let n=e.start
   while(n<e.end&&D[n*stride+50]<6)n++
   jump(n)
 }
 function play(on){
   playing=on;jump(on&&frame===count-1?0:frame)
   $('play').setAttribute('aria-label',on?'暂停':'播放')
   $('symbol').setAttribute('d',on?'M7 5h3v14H7ZM14 5h3v14h-3Z':'M7 4 20 12 7 20Z')
 }
 function tick(now){
   if(playing){
     show(base+Math.floor(Math.max(0,now-time)*fps*rate/1000))
     if(frame===count-1)play(false)
   }
   s.render();requestAnimationFrame(tick)
 }
 for(const [i,e] of events.entries()){
   const band=document.createElement('span')
   band.style.left=100*e.start/count+'%';band.style.width=100*(e.end-e.start)/count+'%';$('bands').append(band)
   const b=document.createElement('button')
   b.innerHTML='<span>'+pad(i+1)+'　'+names[e.obj]+' → '+(names[e.parent]||supports[e.parent])+'</span><span>'+(e.success?'通过':'未通过')+' · '+e.error+' mm</span>'
   b.onclick=()=>{jump(e.start);$('chapters').close()}
   $('list').append(b)
 }
 for(const [title,err,rows] of [['位置控制','0 mm',nominal],['位置控制','4 mm',control],['闭合加力','4 mm',events]]){
   $('conditions').insertAdjacentHTML('beforeend','<tr><td>'+title+'</td><td>'+err+'</td><td>'+rows.filter(e=>e.success).length+' / '+rows.length+'</td></tr>')
 }
 for(const [id,d] of [['jump','chapters'],['report','metrics']]){
   const dialog=$(d)
   $(id).onclick=()=>{play(false);dialog.showModal();dialog.scrollTop=0;if(id==='jump')$('list').children[chapter].scrollIntoView({block:'center'})}
   dialog.querySelector('button').onclick=()=>dialog.close()
   dialog.onclick=e=>{if(e.target===dialog)dialog.close()}
 }
 $('prev').onclick=()=>jump(events[Math.max(chapter-1,0)].start)
 $('next').onclick=()=>jump(events[(chapter+1)%events.length].start)
 $('play').onclick=()=>play(!playing)
 $('rgbToggle').onclick=()=>release(events[chapter])
 function setNear(on){
   near=on;s.viewpoint(near?(events[chapter].parent===5?5:1):6)
   $('angle').textContent=near?'全景':'切换近景'
 }
 $('angle').onclick=()=>setNear(!near)
 $('rate').onclick=()=>{rate=({1:2,2:4,4:.25,.25:.5,.5:1})[rate];jump(frame);$('rate').textContent=rate+'×'}
 seek.oninput=()=>jump(Number(seek.value))
 document.addEventListener('visibilitychange',()=>{if(document.hidden)play(false)})
 const params=new URLSearchParams(location.search)
 const e=events[Number(params.get('release')||params.get('event'))-1]||events[0]
 if(params.has('release'))release(e)
 else jump(e.start)
 setNear(params.has('release')&&e.parent===5);$('loader').hidden=true;requestAnimationFrame(tick)
}
init().catch(err=>{console.error(err);$('loader').textContent='加载失败，请检查网络和 WebGL 支持后刷新'})
