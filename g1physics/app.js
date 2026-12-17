import {stage} from './stage.js?v=321'
const $=id=>document.getElementById(id)
const names=['番茄酱罐','芝士罐','果汁盒','牛奶盒','黑杯','水壶']
const labels={free:'连续执行',single:'逐段重试',fixed:'双脚固定',raw:'旧轨迹直驱',before:'原版轨迹',after:'避障规划'}
const reasons={ok:'通过',fall:'整机倒地',grip:'未持续对夹',missing:'起点偏离，未抓住',lift:'未有效抬起',release:'未松手',support:'未在目标上放稳',motion:'仍在运动',position:'落点偏离',angle:'姿态偏差'}
const pad=n=>String(n).padStart(2,'0')
const clock=n=>pad(Math.floor(n/1800))+':'+pad(Math.floor(n/30)%60)+'.'+Math.floor(n/3)%10
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n))
const text=(id,msg)=>{if($(id).textContent!==msg)$(id).textContent=msg}
async function load(path){
 const r=await fetch(path)
 if(!r.ok)throw Error(path)
 return path.endsWith('bin')?r.arrayBuffer():r.json()
}
async function init(){
 const [meta,parts,mesh]=await Promise.all(['results.json','../g1.json','../g1.bin'].map(load))
 const {modes,events,rgbFrames,stride}=meta
 const s=stage($('view'),meta,parts,mesh),v=$('rgb'),seek=$('seek')
 const params=new URLSearchParams(location.search)
 function preview(enabled){
   $('preview').hidden=!enabled
   $('rgbToggle').setAttribute('aria-pressed',enabled)
   if(enabled&&!v.src)v.src=v.dataset.src
 }
 preview(params.get('rgb')!=='0')
 let mode,D,record,frame=0,chapter=0,lo=0,hi=0,offset=0,playing=false,rate=1,epoch=0,base=0,version=0,loading=true,cam=0
 let pinned=-1,autoWide=false
 let generation=0,videoCallback=null,heartbeat=null,buffering=false
 const hasRGB=()=>!$('preview').hidden&&!v.error
 function resetClock(){
   base=frame;epoch=performance.now()
 }
 // Reject queued frames from before a seek, a pause or a change of data set.
 function watchVideo(){
   const token=generation
   if(!playing||!hasRGB()||!v.requestVideoFrameCallback||videoCallback!==null)return
   videoCallback=v.requestVideoFrameCallback((_,info)=>{
     videoCallback=null
     watchVideo()
     if(token===generation)advance(info.mediaTime)
   })
 }
 function restartClock(){
   generation++;buffering=false;resetClock()
   if(videoCallback!==null&&v.cancelVideoFrameCallback){
     v.cancelVideoFrameCallback(videoCallback);videoCallback=null
   }
   watchVideo()
 }
 const geometric=()=>mode==='before'||mode==='after'
 const chapterAt=n=>events.reduce((r,e,i)=>e[1]<=n?i:r,0)
 function markChapter(j){
   chapter=j
   text('number',pad(j+1)+' / 43')
   text('title',names[events[j][0]])
   for(const id of ['bands','list'])Array.from($(id).children).forEach((a,i)=>a.classList.toggle('active',i===j))
 }
 function show(n,force=false){
   if(!D)return
   n=clamp(n,lo,hi)
   if(!force&&frame===n)return
   frame=n
   if(mode!=='single'){
     if(pinned>=0&&(n<events[pinned][1]-12||n>events[pinned][2]+18))pinned=-1
     const j=pinned>=0?pinned:chapterAt(n)
     if(j!==chapter||force)markChapter(j)
   }
   const k=(n+offset)*stride
   const pen=D.subarray(k+357,k+360),depth=Math.max(...pen)
   s.draw(D,k,depth>5)
   const row=record.rows[chapter],i=events[chapter][0]
   const fall=record.fall!=null&&n>=record.fall
   const falling=record.fall!=null&&n>=record.fall-20
   if(falling&&cam===0){view(7);autoWide=true}
   if(!falling&&autoWide){view(0);autoWide=false}
   const status=geometric()?'几何检查 · 不计成绩':fall?'已倒地 · '+clock(record.fall):'本段结果 · '+reasons[row.reason]
   text('status',status+'  ›')
   $('status').className=geometric()?'':row.success?'ok':'fail'
   text('depth',depth>.05?['桌架 / 地面','物体','自碰'][pen.indexOf(depth)]+' · 穿透 '+depth.toFixed(1)+' mm':'未见明显穿透')
   $('depth').className=depth>5?'warn':''
   for(let h=0;h<2;h++){
     const t=k+363+i*4+h*2,a=D[t],b=D[t+1]
     text(h?'right':'left',geometric()?'几何回放':Math.min(a,b)>.2?'对夹 '+Math.min(a,b).toFixed(1)+' N':Math.max(a,b)>.2?'单侧接触':'无对夹')
   }
   seek.value=n;seek.style.setProperty('--v',100*(n-lo)/(hi-lo)+'%')
   text('stamp',clock(n))
   s.render()
 }
 function play(on){
   if(on&&loading)return
   if(on&&frame>=hi)jump(lo)
   playing=on;restartClock()
   if(heartbeat!==null){clearInterval(heartbeat);heartbeat=null}
   // Inline video can keep playing while the host throttles animation frames.
   if(on)heartbeat=setInterval(advance,80)
   $('play').setAttribute('aria-label',on?'暂停':'播放')
   $('symbol').setAttribute('d',on?'M7 5h3v14H7ZM14 5h3v14h-3Z':'M7 4 20 12 7 20Z')
   if(!on)v.pause()
   else if(hasRGB()&&frame<rgbFrames-1){v.muted=true;v.playbackRate=rate;v.play().catch(()=>{})}
 }
 function jump(n){
   show(n,true)
   restartClock()
   if(hasRGB()){
     v.currentTime=Math.min(frame,rgbFrames-1)/30
     if(!v.readyState)v.onloadedmetadata=()=>{if(hasRGB())v.currentTime=Math.min(frame,rgbFrames-1)/30}
     if(playing&&v.paused&&frame<rgbFrames-1)v.play().catch(()=>{})
   }
 }
 function advance(mediaTime){
   if(!playing||loading)return
   const now=performance.now()
   const predicted=base+Math.floor((now-epoch)*rate*.03)
   let n=predicted
   if(hasRGB()&&!v.ended&&!v.paused){
     const seconds=Number.isFinite(mediaTime)?mediaTime:v.currentTime
     const sample=Math.floor(seconds*30+.0001)
     // A lagging seeking flag must not block real, advancing video frames.
     // Discard timestamps still at the old position after a backward seek.
     if(sample>frame&&(!v.seeking||sample<=predicted+15)){
       n=sample;base=n;epoch=now;buffering=false
     }else if(buffering||v.readyState<2||now-epoch<450)return
     // No new timestamp despite playable video: let the 3D clock continue.
   }
   if(n>frame)show(n)
   if(frame>=hi)play(false)
 }
 v.addEventListener('waiting',()=>{if(playing&&hasRGB())buffering=true})
 v.addEventListener('playing',()=>{if(buffering){buffering=false;resetClock()}})
 for(const ev of ['timeupdate','seeked','ended'])v.addEventListener(ev,()=>advance())
 function tick(){requestAnimationFrame(tick);advance();s.render()}
 function limits(j){
   const r=record.rows[j]
   if(mode==='single'){lo=r.start;hi=r.until;offset=r.offset-lo}
   else{lo=0;hi=record.frames-1;offset=0}
   seek.min=lo;seek.max=hi;text('end',clock(hi))
   $('bands').hidden=mode==='single'
   markChapter(j)
 }
 function select(j){
   if(loading)return
   play(false);pinned=j;limits(j)
   jump(mode==='single'?lo:events[j][1])
 }
 function view(index){
   autoWide=false;cam=index;s.viewpoint(cam);$('cam').querySelector('span').textContent=$('cams').children[cam].textContent
   $('cams').hidden=true
 }
 function buildList(){
   $('bands').replaceChildren();$('list').replaceChildren()
   events.forEach(([i,a,b],j)=>{
     const r=record.rows[j],el=document.createElement('span'),btn=document.createElement('button')
     el.style.left=100*a/record.frames+'%';el.style.width=100*(b-a)/record.frames+'%'
     if(r?.success){el.className='win';btn.className='win'}
     $('bands').append(el)
     btn.innerHTML='<span>'+pad(j+1)+'　'+names[i]+'</span><span>'+(r?reasons[r.reason]:clock(a))+'</span>'
     btn.onclick=()=>{select(j);$('chapters').close()}
     $('list').append(btn)
   })
 }
 const cache=new Map()
 async function switchMode(key,j,n){
   const id=++version
   play(false);loading=true
   $('loader').hidden=false;$('mode').value=key
   try{
     if(!cache.has(key))cache.set(key,load(key+'.bin').then(b=>new Float32Array(b)))
     const buf=await cache.get(key)
     if(id!==version)return
     if(buf.length!==stride*modes[key].frames)throw Error('data')
     mode=key;D=buf;record=modes[key]
     buildList();limits(j);pinned=j
     text('swap',geometric()?(mode==='before'?'看避障规划':'看原版轨迹'):mode==='single'?'看连续执行':'逐段重试')
     text('scan',geometric()?'返回物理':'穿模对比')
     text('report',geometric()?'穿透统计':'结果 '+record.success+'/43')
     text('legend',geometric()?'碰撞几何检查':'目标物体 · 较小一侧的接触力')
     loading=false;jump(n??(mode==='single'?lo:events[j][1]))
     $('loader').hidden=true
   }catch(err){cache.delete(key);console.error(err);$('loader').textContent='加载失败，请刷新后重试'}
 }
 const change=key=>switchMode(key,chapter,frame)
 $('mode').onchange=()=>change($('mode').value)
 $('swap').onclick=()=>change(geometric()?(mode==='before'?'after':'before'):mode==='single'?'free':'single')
 $('scan').onclick=()=>change(geometric()?'free':'before')
 $('bot').onclick=()=>{s.bot.visible=!s.bot.visible;$('bot').setAttribute('aria-pressed',s.bot.visible);show(frame,true)}
 $('cam').onclick=()=>$('cams').hidden=!$('cams').hidden
 Array.from($('cams').children).forEach((btn,i)=>btn.onclick=()=>view(i))
 $('reset').onclick=()=>view(0)
 $('view').onpointerdown=()=>$('cams').hidden=true
 $('zoom').onclick=()=>$('preview').classList.toggle('big')
 $('rgbToggle').onclick=()=>{
   preview($('preview').hidden)
   if($('preview').hidden){v.pause();restartClock()}
   else jump(frame)
 }
 $('prev').onclick=()=>select((chapter+42)%43)
 $('next').onclick=()=>select((chapter+1)%43)
 $('play').onclick=()=>play(!playing)
 $('rate').onclick=()=>{
   rate=({1:1.5,1.5:2,2:.25,.25:.5,.5:1})[rate]
   v.playbackRate=rate;text('rate',rate+'×');resetClock()
 }
 seek.oninput=()=>{pinned=-1;jump(Number(seek.value))}
 for(const k of ['free','single','fixed','raw']){
   const r=modes[k]
   $('scores').insertAdjacentHTML('beforeend','<tr><td>'+labels[k]+'</td><td>'+r.paired+'</td><td>'+r.lifted+'</td><td>'+r.success+'</td></tr>')
 }
 for(const k of ['before','after','free','fixed']){
   $('collisions').insertAdjacentHTML('beforeend','<tr><td>'+labels[k]+'</td><td>'+modes[k].over5.join('</td><td>')+'</td></tr>')
 }
 const anchor=(label,key,j,t,angle=0)=>'<a href="?mode='+key+'&event='+(j+1)+'&frame='+t+'&cam='+angle+'">'+label+'</a>'
 text('failure','连续执行在 '+clock(modes.free.fall)+' 时骨盆低于 55 cm，记为倒地。逐段重试中通过的操作如下。')
 $('wins').innerHTML=modes.single.rows.filter(r=>r.success).map(r=>anchor(pad(r.n)+' '+names[r.i],'single',r.n-1,r.start,1)).join(' ')
 $('conflicts').innerHTML=modes.after.conflict.map(t=>anchor(clock(t),'after',chapterAt(t),t,t<1600?8:1)).join(' ')
 function report(){
   if(loading)return
   play(false)
   const j=chapter,r=record.rows[j]
   text('headline',pad(j+1)+'　'+names[events[j][0]]+' · '+(r?reasons[r.reason]:labels[mode]))
   text('detail',r?'起点偏差 '+r.startMm+' mm，最长对夹 '+r.gripMs+' ms，对夹中最大抬升 '+r.liftMm+' mm。判定窗口内最大落点误差 '+r.errorMm+' mm，最大倾角误差 '+r.angle+'°，最大速度 '+r.speed+' mm/s，最小支撑力 '+r.supportN+' N。':'此模式按关节位置显示。切换原版和避障规划可在同一时刻对照。')
   $('shortcuts').innerHTML=anchor('本段起点',mode,j,mode==='single'?r.start:events[j][1],cam)+' '+anchor('查看倒地','free',chapterAt(modes.free.fall),modes.free.fall-45,7)+' '+anchor('旧版最大穿透','before',chapterAt(modes.before.worst[1]),modes.before.worst[1],1)
   $('metrics').showModal();$('metrics').scrollTop=0
 }
 $('report').onclick=$('status').onclick=report
 $('depth').onclick=()=>{report();$('collisions').scrollIntoView({block:'center'})}
 $('jump').onclick=()=>{if(!loading){play(false);$('chapters').showModal();$('list').children[chapter].scrollIntoView({block:'center'})}}
 for(const id of ['metrics','chapters']){
   const d=$(id)
   d.querySelector('button').onclick=()=>d.close()
   d.onclick=e=>{if(e.target===d)d.close()}
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)play(false)})
 document.addEventListener('keydown',e=>{
   if(document.querySelector('dialog[open]')||loading||e.target.tagName==='SELECT')return
   if(e.code==='Space'){e.preventDefault();play(!playing)}
   if(['ArrowRight','ArrowLeft'].includes(e.code)){e.preventDefault();play(false);jump(frame+(e.code==='ArrowRight'?1:-1))}
 })
 const key=Object.keys(modes).includes(params.get('mode'))?params.get('mode'):'free'
 const n=params.has('frame')?Number(params.get('frame')):null
 const j=events[Number(params.get('event'))-1]?Number(params.get('event'))-1:chapterAt(n??0)
 await switchMode(key,j,Number.isSafeInteger(n)?n:params.has('event')?null:0)
 const angle=Number(params.get('cam'))
 if(params.has('cam')&&$('cams').children[angle])view(angle)
 requestAnimationFrame(tick)
}
init().catch(err=>{console.error(err);$('loader').textContent='加载失败，请检查网络和 WebGL 支持后刷新'})
