import {stage} from './stage.js?v=3110'
const $=id=>document.getElementById(id)
const names=['番茄酱罐','芝士罐','果汁盒','牛奶盒','黑杯','水壶']
const reasons={role:'主手未完成',partner:'另一目标未完成',async:'缺少同步抬升',travel:'搬运不足或偏离',tilt:'倾角未达标',collateral:'扰动邻物',guard:"保护退出",ok:'通过',fall:'整机倒地',grip:'未持续对夹',missing:'起点偏离，未抓住',lift:'未有效抬起',release:'未松手',support:'未在目标上放稳',motion:'仍在运动',position:'落点偏离',angle:'姿态偏差'}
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
 const [meta,parts,mesh,checks,worlds]=await Promise.all(['results.json','../g1.json','../g1.bin','../g1lab/depth.json','../loop/refs.bin'].map(load))
 const [rack,sweep]=await Promise.all(['rack.json','sweep.json'].map(load))
 meta.rack=rack
 const refs=new Float32Array(worlds)
 const {modes,events,rgbFrames,stride}=meta
 const s=stage($('view'),meta,parts,mesh),v=$('rgb'),seek=$('seek')
 const params=new URLSearchParams(location.search)
 const retimed=()=>mode!=='single'
 const beforeKey=()=>mode
 const side=h=>h?'右':'左'
 const itemFor=(r,h)=>r.peer!=null&&r.role!==h?events[r.peer][0]:r.i
 const required=r=>r.peer==null?side(r.role)+'手 · '+names[r.i]:'左 '+names[itemFor(r,0)]+'　右 '+names[itemFor(r,1)]
 const labels={single:'独立分段',expand:'扩展连续',serial:'基础连续',safe:'支撑复核',recover:'复位连续'}
 function preview(enabled){
   $('preview').hidden=!enabled
   $('rgbToggle').setAttribute('aria-pressed',enabled)
 }
 preview(params.get('rgb')!=='0')
 let mode,D,record,frame=0,chapter=0,lo=0,hi=0,offset=0,playing=false,rate=1,epoch=0,base=0,version=0,loading=true,cam=0
 let pinned=-1,autoWide=false,heartbeat=null,pending=null
 const ctx=v.getContext('2d',{alpha:false})
 const cacheRGB=new Map()
 const hasRGB=()=>!$('preview').hidden
 function resetClock(){base=frame;epoch=performance.now()}
 // An image completion can only populate its own slot. Only the transport
 // below can publish a frame, including after a seek or a mode change.
 function sheet(id){
   if(cacheRGB.has(id))return cacheRGB.get(id)
   const img=new Image(),slot={img,ready:false,failed:false}
   cacheRGB.set(id,slot)
   img.onload=()=>{slot.ready=true}
   img.onerror=()=>{slot.failed=true}
   img.src='../sync/rgb/'+String(id).padStart(3,'0')+'.webp'
   return slot
 }
 function available(n){
   if(!hasRGB())return true
   const src=rgbAt(n),id=Math.floor(src/16)
   for(const [k,v] of cacheRGB){
     if((k<id-1||k>id+2)&&k!==Math.floor(rgbAt(frame)/16)){
       cacheRGB.delete(k)
       if(!v.ready)v.img.removeAttribute('src')
     }
   }
   const slot=sheet(id)
   if(playing){
     for(const delta of [16,32]){
       const future=Math.floor(rgbAt(Math.min(hi,n+delta))/16)
       if(future>id&&future<=id+2)sheet(future)
     }
   }
   if(slot.ready)return true
   text('sync',slot.failed?'轻触重试':'同步中…')
   if(slot.failed&&playing){pending=null;play(false)}
   return false
 }
 function paint(n){
   const rgb=rgbAt(n),i=rgb%16
   ctx.drawImage(sheet(Math.floor(rgb/16)).img,i%4*448,Math.floor(i/4)*448,448,448,0,0,448,448)
   text('sync',(n>=rgbFrames&&!retimed()?'尾帧 ':rgbAt(n+1)===rgb?'停帧 ':'RGB ')+clock(rgb))
 }
 const chapterAt=n=>(record?.rows??modes.single.rows).reduce((r,e,i)=>e.ref<=n?i:r,0)
 const why=r=>r.guard?'保护退出':r.success&&!r.strict?'主手通过 · 换手未复现':reasons[r.reason]
 // Delayed mode uses a continuous physics clock. Hold the RGB reference during added transitions.
 function rgbAt(n){
   if(!retimed())return Math.min(Math.max(record.rows[record.rows[chapter].group].a-12,n),rgbFrames-1)
   const j=chapterAt(n),r=record.rows[j],next=record.rows[j+1]
   if(n<r.ref)return Math.max(0,r.a-12,r.a+n-r.ref)
   if(n<=r.finish||!next)return Math.min(n-r.ref+r.a,rgbFrames-1)
   return Math.min(r.b+n-r.finish,Math.max(r.b,next.a))
 }
 function markChapter(j){
   chapter=j
   const shelf=modes.single.rows[j].parents
   const cartons=[3,2].filter(i=>shelf[i]===-2).map(i=>names[i])
   const r=record.rows[j]
   text('support',r.peer!=null?'双手同步 · '+[j+1,r.peer+1].sort((a,b)=>a-b).join(' / '):mode!=='single'?labels[mode]+' · RGB 估计':cartons.length?'段首 · '+cartons.join('、')+'在中层架':'段首 · '+names[r.i]+'在'+supportName(shelf[r.i]))
   text('number',pad(j+1)+' / 43')
   text('title',r.peer!=null?'双手 · '+names[r.i]:names[r.i]+' · '+side(r.role)+'手')
   for(const id of ['bands','list'])Array.from($(id).children).forEach((a,i)=>a.classList.toggle('active',i===j))
 }
 function show(n,force=false){
   if(!D)return
   n=clamp(n,lo,hi)
   if(!force&&frame===n)return
   frame=n
   if(mode!=='single'){
     if(pinned>=0&&(n<(record.rows[pinned].vision?.start??record.rows[pinned].ref-12)||n>record.rows[pinned].finish+18||n>=record.rows[pinned+1]?.ref))pinned=-1
     const j=pinned>=0?pinned:retimed()?record.rows.reduce((best,x,k)=>(x.group===k?x.vision.start:x.ref)<=n?k:best,0):chapterAt(n)
     if(j!==chapter||force)markChapter(j)
   }
   const k=(n+offset)*stride
   const pen=D.subarray(k+357,k+360),depth=Math.max(...pen)
   s.draw(D,k,depth>5)
   const row=record.rows[chapter],i=events[chapter][0]
   if(hasRGB()&&pending===null)paint(n)
   s.overlay(refs,rgbAt(n),D,n,offset,row)
   const fall=record.fall!=null&&n>=record.fall
   const falling=record.fall!=null&&n>=record.fall-20
   if(falling&&cam===0){view(7);autoWide=true}
   if(!falling&&autoWide){view(0);autoWide=false}
   const a=row.pinchStart??row.ref,b=row.pinchEnd??row.finish
   const t=k+363+i*4+2*row.role,loadN=Math.min(D[t],D[t+1])
   const preparing=retimed()&&n<a&&row.vision?.recovered&&n<row.vision.start+row.vision.recovered.frames
   const phase=preparing?(row.vision.recovered.scan?'抬手复测':row.vision.recovered.stage?'搬回再抓':'空抓后重试'):fall?'失衡':row.guard?'保护退出 · 计失败':loadN>.2?(n>=b-4?'卸力':row.peer==null&&D[k+387]>.5?'对向接触':'持续对夹'):n<a?'接近':n>=b-4?'撤手':n<a+4?'闭合':'未对夹'
   text('phase',phase+(loadN>.2?' · '+loadN.toFixed(1)+' N':'')+'  ›')
   $('phase').className=row.guard?'stop':loadN>.2?'active':''
   const status=fall?'已倒地 · '+clock(record.fall):'本段结果 · '+why(row)
   text('status',status+'  ›')
   $('status').className=row.success?'ok':'fail'
   text('depth',depth>.05?['桌架 / 地面','物体','自碰'][pen.indexOf(depth)]+' · 穿透 '+depth.toFixed(1)+' mm':'未见明显穿透')
   $('depth').className=depth>5?'warn':''
   for(let h=0;h<2;h++){
     const t=k+363+itemFor(row,h)*4+h*2,a=D[t],b=D[t+1]
     text(h?'right':'left',(row.peer==null?'':names[itemFor(row,h)]+' ')+(Math.min(a,b)>.2?'对夹 '+Math.min(a,b).toFixed(1)+' N':Math.max(a,b)>.2?'单侧接触' :'无对夹'))
   }
   seek.value=n;seek.style.setProperty('--v',100*(n-lo)/(hi-lo)+'%')
   text('stamp',clock(n))
   s.render()
 }
 function play(on){
   if(on&&loading)return
   if(on&&frame>=hi)jump(lo)
   playing=on;resetClock()
   if(heartbeat!==null){clearInterval(heartbeat);heartbeat=null}
   if(on)heartbeat=setInterval(advance,80)
   else if(pending!==null&&pending!==frame){pending=null;if(hasRGB())paint(frame)}
   $('play').setAttribute('aria-label',on?'暂停':'播放')
   $('symbol').setAttribute('d',on?'M7 5h3v14H7ZM14 5h3v14h-3Z':'M7 4 20 12 7 20Z')
 }
 function jump(n){
   if(loading||!Number.isFinite(n))return
   const target=clamp(n,lo,hi)
   pending=null
   if(!available(target)){
     pending=target
     ctx.clearRect(0,0,448,448)
   }
   show(target,true);resetClock()
 }
 function advance(){
   if(loading)return
   if(pending!==null){
     const target=pending
     if(!available(target)){pending=target;return}
     pending=null;show(target,true);resetClock()
   }else if(playing){
     const n=Math.min(hi,base+Math.floor((performance.now()-epoch)*rate*.03))
     if(n<=frame)return
     // Both layers wait together when the next sheet has not arrived.
     if(!available(n)){pending=n;return}
     show(n)
   }
   if(playing&&frame>=hi)play(false)
 }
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
   jump(mode==='single'?lo:record.rows[j].ref)
 }
 function view(index){
   autoWide=false;cam=index;s.viewpoint(cam);$('cam').querySelector('span').textContent=$('cams').children[cam].textContent
   $('cams').hidden=true
 }
 function buildList(){
   $('bands').replaceChildren();$('list').replaceChildren()
   events.forEach(([i,a,b],j)=>{
     const r=record.rows[j],el=document.createElement('span'),btn=document.createElement('button')
     el.style.left=100*r.ref/record.frames+'%';el.style.width=100*(b-a)/record.frames+'%'
     if(r.guard)btn.className="guard"
     if(r?.success){el.className='win';btn.className='win'}
     $('bands').append(el)
     btn.innerHTML='<span>'+pad(j+1)+'　'+names[i]+' · '+(r.peer==null?side(r.role):'双手')+'</span><span>'+(r?why(r):clock(a))+'</span>'
     btn.onclick=()=>{select(j);$('chapters').close()}
     $('list').append(btn)
   })
 }
 const cache=new Map()
 async function switchMode(key,j,n){
   const id=++version
   pending=null;play(false);loading=true
   $('loader').hidden=false;$('mode').value=key
   try{
     if(!cache.has(key))cache.set(key,load(key+'.bin').then(b=>new Float32Array(b)))
     const buf=await cache.get(key)
     if(id!==version)return
     if(buf.length!==stride*modes[key].frames)throw Error('data')
     mode=key;D=buf;record=modes[key]
     buildList();limits(j);pinned=j
     text('swap',mode==='single'?'回到段首':'独立重试')
     text('report','主手 '+record.success+'/43\n分阶段 '+record.strict+'/43')
     text('legend','目标物体 · 较小一侧的接触力')
     loading=false;jump(n??(mode==='single'?lo:record.rows[j].ref))
     $('loader').hidden=true
   }catch(err){cache.delete(key);if(id!==version)return;console.error(err);$('loader').textContent='加载失败，请刷新后重试'}
 }
 const supportName=k=>({'-1':'桌面','-2':'中层架','-3':'顶层架'}[k]??names[k]+'上')
 $('mode').onchange=()=>switchMode($('mode').value,chapter,null)
 $('swap').onclick=()=>mode==='single'?select(chapter):switchMode('single',chapter,null)
  $('bot').onclick=()=>{s.bot.visible=!s.bot.visible;$('bot').setAttribute('aria-pressed',s.bot.visible);show(frame,true)}
 for(const id of ['bones','paths']){
   const toggle=on=>{
     s[id].visible=on;$(id).setAttribute('aria-pressed',on)
     if(id==='paths')$('key').hidden=!on
     show(frame,true)
   }
   $(id).onclick=()=>toggle(!s[id].visible)
   toggle(params.get(id)==='1')
 }
 $('explain').onclick=()=>{play(false);$('help').showModal()}
 $('cam').onclick=()=>$('cams').hidden=!$('cams').hidden
 Array.from($('cams').children).forEach((btn,i)=>btn.onclick=()=>view(i))
 $('reset').onclick=()=>view(0)
 $('view').onpointerdown=()=>$('cams').hidden=true
 $('zoom').onclick=()=>{
   if(loading)return
   const id=Math.floor(rgbAt(pending??frame)/16)
   if(cacheRGB.get(id)?.failed){cacheRGB.delete(id);jump(pending??frame);return}
   $('preview').classList.toggle('big')
 }
 $('rgbToggle').onclick=()=>{
   preview($('preview').hidden)
   jump(frame)
 }
 $('prev').onclick=()=>select((chapter+42)%43)
 $('next').onclick=()=>select((chapter+1)%43)
 $('play').onclick=()=>play(!playing)
 $('rate').onclick=()=>{
   rate=({1:1.5,1.5:2,2:.25,.25:.5,.5:1})[rate]
   text('rate',rate+'×');resetClock()
 }
 seek.oninput=()=>{pinned=-1;jump(Number(seek.value))}
 const table=(id,label,r)=>$(id).insertAdjacentHTML('beforeend','<tr><td>'+label+'</td><td>'+r.place+'</td><td>'+r.task+'</td><td>'+r.disturbed+'</td><td>'+r.success+'</td><td>'+r.strict+'</td></tr>')
 for(const key of Object.keys(modes)){
   if(key!=='expand'&&key!=='serial')table('scores','3.10 · '+(key==='safe'||key==='single'?labels[key]:'动态连续'),meta.previous[key])
   table('scores','3.11 · '+labels[key],modes[key])
 }
 const anchor=(label,j,key='single')=>'<a href="?mode='+key+'&event='+j+'">'+label+'</a>'
 function graph(r){
   const begin=r.ref,end=r.finish
   text('t0',clock(begin));text('t1',clock(end))
   let svg='<path stroke="#304344" d="M0 29H360M0 53H360"/>'
   for(let h=0;h<2;h++){
      let path=''
      for(let n=begin;n<=end;n++){
        const k=(n+offset)*stride+363+itemFor(r,h)*4+2*h
        const y=77-72*clamp(Math.min(D[k],D[k+1])/15,0,1)
        path+=(n===begin?'M':'L')+((n-begin)*360/(end-begin)).toFixed(1)+' '+y.toFixed(1)
      }
      svg+='<path stroke="'+(h?'#ffb677':'#79e2d4')+'" fill="none" stroke-width="2" d="'+path+'"/>'
   }
   const x=clamp((frame-begin)*360/(end-begin),0,360)
   $('chart').innerHTML=svg+'<path stroke="#fff" opacity=".7" d="M'+x+' 0V82"/>'
 }
 function report(){
   if(loading)return
   play(false)
   const r=record.rows[chapter]
   graph(r)
   const pair=sweep.groups[mode],hit=pair.new.rows[chapter]
   const mids=sweep.middle.map(i=>record.rows[i-1])
   text('midTotal',mids.filter(x=>x.success).length+' / '+mids.length+' 通过')
   $('midLinks').innerHTML=mids.map(x=>'<a class="'+(x.success?'pass ':'')+(x.n===r.n?'current':'')+'" href="?mode='+mode+'&event='+x.n+'&cam=8">'+x.n+'　'+(x.parent===-2?'放':'取')+names[x.i]+'<span>'+why(x)+'</span></a>').join('')
   text('sweepTitle','第 '+r.n+' 段 · '+(hit.frames?'环境接触 '+hit.frames+' 帧':'未检出架桌碰撞'))
   const parts=['机器人碰柱','碰层板','碰桌','物体碰柱']
   const count=hit.count.flatMap((n,j)=>n?[parts[j]+' '+n+' 帧']:[]).join('、')
   text('sweepNote',(count?count+'，最大穿入 '+hit.peak.toFixed(2)+' mm。':'共核对 '+hit.samples+' 帧。')+'搜索记录含 '+r.vision.tested+' 条候选试跑。')
   $('locateHit').hidden=hit.first===null
   $('locateHit').onclick=()=>{
     $('metrics').close();play(false);pinned=chapter
     jump((mode==='single'?r.start:r.vision.start)+hit.first)
   }
   $('contactStats').innerHTML=[pair.old,pair.new].map((x,j)=>'<tr><td>'+['3.10','3.11'][j]+'</td>'+x.total.map(t=>'<td>'+t+'</td>').join('')+'</tr>').join('')
   const stats=x=>x.frames+' / '+x.samples+' 帧（'+(100*x.frames/x.samples).toFixed(2)+'%）'
   const same=Object.keys(modes).filter(k=>k!==mode&&modes[k].sha256===record.sha256)
   text('contactRate','至少一类接触由 '+stats(pair.old)+' 变为 '+stats(pair.new)+'。实际尝试 '+pair.old.attempts+' → '+pair.new.attempts+' 段。'+(same.length?'本组与'+same.map(k=>labels[k]).join('、')+'选中相同计划。':''))
   text('winTitle',labels[mode]+' · 通过 '+record.success+' 段')
   $('wins').innerHTML=record.rows.filter(e=>e.success).map(e=>anchor(pad(e.n)+' '+names[e.i],e.n,mode)).join(' ')
   text('headline',pad(r.n)+'　'+names[r.i]+' · '+why(r))
   const fmt=x=>x.map(i=>names[i]).join('、')||'无'
   const tilt=r.targetTilt?'夹持悬空时最大倾角 '+r.tilt+'°，参考 '+r.targetTilt+'°。':''
   const old=meta.previous[beforeKey()].rows[chapter]
   text('timing','原片 '+clock(r.a)+' – '+clock(r.b)+'。'+(r.peer!=null?'与第 '+(r.peer+1)+' 段共用同一次仿真，力曲线分别对应两件物体。':'图中按左右手分别显示对目标物体的夹持力。'))
   text('roleTitle',required(r))
   text('roleNote',r.guard?'保护退出，本段没有完成抓取。':r.peer==null?'指定手连续夹持并抬高至少 15 mm 共 '+r.roleFrames+' 帧。'+(r.matched?'主手动作达标。':'未完成主手动作。'):'双手同时夹起各自目标 '+r.syncFrames+' 帧。'+[r,record.rows[r.peer]].sort((a,b)=>a.role-b.role).map(x=>side(x.role)+'手'+(x.individual?'达标':why(x))).join('，')+'。两个目标都达标才通过。')
   const phaseText=r.phases.map(([a,b,h,v])=>side(h)+'手 '+v+' / '+(b-a)+' 帧').join('、')
   text('phaseNote','分阶段用手 · '+(r.phaseOK?'达标':'未达标')+'。'+phaseText+'。每个单手阶段至少连续对夹 3 帧。全组加上这项要求后通过 '+record.strict+'/43，旧版 '+meta.previous[mode].strict+'/43。')
   $('duets').innerHTML=record.rows.filter(x=>x.peer!=null&&x.group===x.n-1).map(x=>'<a class="'+(x.success?'pass':'')+'" href="?mode='+mode+'&event='+x.n+'">'+x.n+' / '+(x.peer+1)+' '+(x.success?'通过':'未过')+'</a>').join('')
   text('detail','对夹 '+r.gripMs+' ms，抬升 '+r.liftMm+' mm。沿目标方向移动 '+r.travel+' / '+r.distance+' mm。'+tilt+'落点偏差 '+r.errorMm+' mm。'+('V3.10 复评同段'+(old.success?'通过':'未通过')+'。'))
   text('other','手碰到的邻物：'+fmt(r.touched)+'。明显扰动：'+fmt(r.disturbed)+'。邻物最大位移 '+r.neighborMm+' mm，最大倾斜变化 '+r.neighborDeg+'°。')
   text('overview','本组 43 段中，保护退出 '+record.guard+' 段，手碰到邻物 '+record.touched+' 段，邻物倾斜变化达到 45° 的有 '+record.tipped+' 段。'+(record.fall==null?'':'整机在 '+clock(record.fall)+' 倒地。'))
   const u=r.vision
   const method={ik:'腰部与双臂联合求解',route:u?.shape>=1000?'沿开口进出 · 重算双臂姿态':'重算避障与倾斜路径',rebuild:'按观测重建抓取与搬运路径',fit:'多视角重新定位',shift:'多视角接近修正',base:'常规接近',clear:'非操作臂外展',back:'非操作臂后让',wide:'非操作臂让行',low:'降低抓点',deep:'降低抓点',both:'降低抓点并让行',retry:'接触确认与延后释放',recover:'RGB 重新定位',hold:'保持上段指令',withdraw:'张手撤回'}
   const prev=meta.previous[beforeKey()]
   $('delta').hidden=false
   text('comparison',labels[mode]+' · 主手与双目标复评（旧分 '+prev.raw+'/43）')
   text('change','V3.10　'+prev.success+'/43　→　V3.11　'+record.success+'/43')
   text('costs','扰动邻物 '+prev.disturbed+' → '+record.disturbed+' 段　保护退出 '+prev.guard+' → '+record.guard+' 段　分阶段用手 '+prev.strict+' → '+record.strict+' 段')
   const gains=record.rows.filter((x,i)=>x.success&&!prev.rows[i].success)
   const losses=record.rows.filter((x,i)=>!x.success&&prev.rows[i].success)
   const jumpers=xs=>xs.map(x=>anchor(pad(x.n),x.n,mode)).join(' ')||'无'
   $('changes').innerHTML='新增通过　'+jumpers(gains)+'<br>退步片段　'+jumpers(losses)
   const profile=u?.profile?.split('/').at(-1)
   const clearance=u?.profile?.startsWith('lift/')?'抬腕避让 · ':u?.profile?.startsWith('rest/')?'先撤回双手 · ':u?.profile?.startsWith('stage/')?'先复位再抓 · ':u?.profile?.startsWith('arc/')?'调整搬运弧线 · ':''
   const missed=meta.unobserved[mode]?.includes(r.n)
   text('strategy',r.guard?(missed?'视觉定位不满足原动作条件，撤手。':'规划选择保护退出。')+'此段计失败。':
       clearance+(method[profile]||'抓取')+' · '+(r.roleFrames>=3?'已确认双指受力':'未确认双指受力')+(u.retry?' · 补夹 '+u.retry+' 帧':'')+(u.wait?' · 等待支撑 '+u.wait+' 帧':'')+(u.abort?' · 撤回':'')+'。')
   const dynamic=retimed(), group=dynamic||mode==='free'
   $('budget').hidden=!group
   const seconds=f=>(f/30).toFixed(1)+' 秒'
   $('restored').innerHTML=record.rows.filter(x=>x.vision.recovered&&x.n===x.group+1).map(x=>'<a href="?mode='+mode+'&event='+x.n+'&prep=1">'+(x.vision.recovered.scan?'复测':x.vision.recovered.stage?'搬回再抓':'空抓再试')+' · '+x.n+' →</a>').join(' ')
   text('duration',Object.keys(modes).filter(k=>k!=='single').map(k=>labels[k]+' '+seconds(modes[k].frames)).join('，')+'。含保护退出。')
   if(group){
     const wait=u.approach, carry=r.pinchEnd-r.pinchStart
     const release=r.window[1]-r.finish
     const adjust=chapter?r.ref-record.rows[chapter-1].finish-(r.a-record.rows[chapter-1].b):0
     const delta=dynamic?(adjust>0?'多用 '+seconds(adjust):adjust<0?'节省 '+seconds(-adjust):'和原片同长'):'沿用原时长'
     text('budgetTitle',labels[mode]+' · 共 '+seconds(record.frames))
     text('allocation','本段准备 '+seconds(wait)+'，'+(r.guard?'跳过抓取':'操作 '+seconds(carry))+'。'+(dynamic?'相对原片过渡'+delta+'。':'沿用旧版时间窗。')+(u.gap!=null?'观测起点偏差 '+u.gap+' mm。':'目标位置不确定。')+(u.recovered?'先用 '+seconds(u.recovered.frames)+' '+(u.recovered.scan?'抬手换视角':u.recovered.stage?'复位再抓':'空抓后张手再试')+'，复测偏差 '+(u.recovered.gap==null?'未知':u.recovered.gap+' mm')+'。':''))
     $('blocks').innerHTML=[wait,carry,release].map(x=>'<i style="flex:'+x+'"></i>').join('')
     text('fromStart','从准备阶段播放 · '+clock(u.start))
     $('fromStart').onclick=()=>{$('metrics').close();pinned=chapter;jump(u.start);play(true)}
   }
   const late=record.rows.slice(12),lateWins=late.filter(x=>x.success)
   const num=late.filter(x=>!x.guard).length
   text('late','后 31 段中实际尝试 '+num+' 段，通过 '+lateWins.length+' 段。其余 '+(31-num)+' 段保护退出。下方可跳转到通过的片段。')
   $('lateLinks').innerHTML=jumpers(lateWins)
   $('mapPanel').setAttribute('aria-label','RGB 场景重建')
   $('openMap').hidden=!u
   $('eyes').hidden=!u
   if(u)$('eyes').src='eyes/'+mode+r.n+'.jpg'
   text('feedback',!u?'旧基线没有相机纠偏。':r.guard?'保护退出，本段未启动抓取。':((u.extra?'已加拍 '+u.extra+' 个斜视角。':'')+'段首识别 '+u.scene.filter(x=>x.views>0).length+' / 6 件。'+((u.gap??u.error)==null?'目标定位不可靠，沿用参考。':'段首目标偏差 '+(u.gap??u.error)+' mm。')+(u.refine?'已采纳闭合前复测。':'')+(u.tactile?(r.peer==null?'指力反馈开启。':'两手记录指力，先开始的一侧启用闭环补力。'):'沿用原始指令，指力反馈关闭。')))
   $('shortcuts').innerHTML=Object.keys(modes).map(k=>anchor(labels[k],r.n,k)).join(' ')+' <a href="../v310/?mode='+(mode==='expand'||mode==='recover'?'serial':mode)+'&event='+r.n+'">V3.10 同段</a>'
   $('metrics').showModal();$('metrics').scrollTop=0
 }
 function audit(){
   if(loading)return
   play(false)
   const r=modes.single.rows[chapter],d=checks[chapter]
   text('auditTitle',pad(r.n)+'　独立段首 · '+clock(r.start))
   $('pair').src='../g1lab/depth/'+r.n+'.jpg'
   text('summary',(mode!=='single'?'此处展示独立初始状态，连续执行会继承前段结果。':'')+'5 帧相机估计 · '+(d.scale?'桌面尺度通过检查':'桌面尺度不可靠')+' · 相对旋转中位差 '+d.rotation+'°')
   const notes=[]
   $('positions').innerHTML=names.map((name,i)=>{
     const u=d.items[i],star=r.snap[i]!==r.start
     if(star)notes.push(name+'采用 '+clock(r.snap[i])+' 的稳定位置。')
     const percent=u.kept?Math.round(100*u.kept/u.area)+'%':'—'
     return '<tr class="'+(i===r.i?'focus':'')+'"><td>'+name+(star?' *':'')+'</td><td>'+supportName(r.parents[i])+'</td><td>'+percent+'</td><td>'+r.drift[i].toFixed(1)+'</td></tr>'
   }).join('')
   text('substitutions',notes.join('')+'预备动作最大位移，V3.10 为 '+Math.max(...r.oldDrift).toFixed(1)+'，新版 '+Math.max(...r.drift).toFixed(1)+' mm。')
   $('restart').href='?event='+r.n
   $('older').href='../v310/?mode=single&event='+r.n
   $('audit').showModal();$('audit').scrollTop=0
 }
 function displayMap(){
   const r=record.rows[chapter],u=r.vision
   if(!u)return
   const src=146*r.a+126+3*r.i,dst=146*r.b+126+3*r.i
   const xy=([x,y])=>[216+286*y,194-286*x]
   const [sx,sy]=xy(refs.slice(src,src+2)),[dx,dy]=xy(refs.slice(dst,dst+2))
   let svg='<rect x="113" y="42" width="206" height="104" rx="4" fill="#273634" stroke="#53726c"/><g font-size="11" fill="#a7bcb9"><text x="114" y="33">桌面</text><text x="29" y="127">层架</text><text x="216" y="206" text-anchor="middle">机器人</text></g>'
   for(const deck of meta.rack.solids.filter(p=>p.kind==='deck').reverse()){
     svg+='<polygon points="'+deck.outline.map(p=>xy(p).join(',')).join(' ')+'" fill="#42362c" stroke="#c09976"/>'
   }
   for(const p of meta.rack.solids.filter(p=>p.kind==='post')){
     const [x,y]=xy(p.axis[1])
     svg+='<circle cx="'+x+'" cy="'+y+'" r="3.5" fill="#e8c097"/>'
   }
   const colors=['#ff7469','#b7e976','#ffae59','#fa8cbe','#a0adcc','#61d7d3']
   const rows=[]
   for(const [i,v] of u.scene.entries()){
     const color=colors[i],isTarget=r.i===i
     const seen=v.views?v.views+' 个':v.age?'前 '+v.age+' 段':'未知'
     const parent=v.support==null?'未确认':supportName(v.support)
     rows.push('<tr class="'+(isTarget?'focus':'')+'"><td><span style="color:'+color+'">● </span>'+names[i]+'</td><td>'+seen+'</td><td>'+parent+'</td><td>'+(!v.xyz?'—':v.side?'横放':'直立')+'</td></tr>')
     if(!v.xyz)continue
     const [x,y]=xy(v.xyz),w=286*meta.size[i][0],h=286*meta.size[i][v.side?2:0]
     if(isTarget)svg+='<path d="M'+sx+' '+sy+'L'+x+' '+y+'" stroke="#ffbf75" stroke-dasharray="4 3"/><circle cx="'+x+'" cy="'+y+'" r="'+(w/2+5)+'" stroke="#fff" fill="none"/>'
     svg+='<rect x="'+(x-h/2)+'" y="'+(y-w/2)+'" width="'+h+'" height="'+w+'" rx="'+(i===2||i===3?2:w/2)+'" fill="'+color+'" stroke="#0b1614" opacity="'+(v.views?1:.42)+'"/>'
   }
   $('sceneMap').innerHTML=svg+'<circle cx="'+sx+'" cy="'+sy+'" r="7" stroke="#ffc183" stroke-width="2" fill="none"/><path transform="translate('+dx+' '+dy+')" d="M0 -7L7 0L0 7L-7 0Z" stroke="#a6e9d8" stroke-width="2" fill="#11251c88"/>'
   text('mapTitle',labels[mode]+' · RGB 场景重建')
   text('mapIndex',pad(r.n)+' / 43　'+names[r.i]+' · '+why(r))
   $('mapItems').innerHTML=rows.join('')
   $('mapEye').src='eyes/'+mode+r.n+'.jpg'
   const target=u.scene[r.i],gap=target.xyz?Math.hypot(...target.xyz.map((x,j)=>x-refs[src+j]))*1000:null
   const profile=u.profile.split('/').at(-1)
   const note=u.recovered?'已撤手复测并重新接近。':r.guard?'本段保护退出。':(profile==='rebuild'||profile==='route')?'按当前场景重求抓取和搬运路径。':profile==='fit'||profile==='recover'?'按视觉定位修正手臂路径。':'使用参考动作及传感反馈。'
   text('mapText',(gap==null?'本段未定位到目标。':(target.age?'记忆中的':'观测到的')+names[r.i]+'中心距原片抓取点 '+gap.toFixed(1)+' mm。')+note+'该步搜索记录含 '+u.tested+' 条候选试跑。')
   $('mapPrev').disabled=chapter===0;$('mapNext').disabled=chapter===record.rows.length-1
   $('mapPanel').scrollTop=0
 }
 function openMap(){
   if(loading)return
   if(!record.rows[chapter].vision)return audit()
   play(false);displayMap();$('mapPanel').showModal()
 }
 $('scan').onclick=$('support').onclick=openMap
 $('openMap').onclick=()=>{$('metrics').close();openMap()}
 $('sourceAudit').onclick=()=>{$('mapPanel').close();audit()}
 $('mapPrev').onclick=()=>{if(chapter>0){select(chapter-1);displayMap()}}
 $('mapNext').onclick=()=>{if(chapter<record.rows.length-1){select(chapter+1);displayMap()}}
 $('phase').onclick=$('report').onclick=$('status').onclick=$('depth').onclick=report
  $('jump').onclick=()=>{if(!loading){play(false);$('chapters').showModal();$('list').children[chapter].scrollIntoView({block:'center'})}}
 for(const id of ['metrics','chapters','audit','help','mapPanel']){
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
 const key=Object.keys(modes).includes(params.get('mode'))?params.get('mode'):'single'
 const n=params.has('frame')?Number(params.get('frame')):null
 const j=events[Number(params.get('event'))-1]?Number(params.get('event'))-1:chapterAt(n??0)
 await switchMode(key,j,key==='single'?null:Number.isSafeInteger(n)?n:params.has('event')?null:0)
 if(params.has('prep')&&retimed()){pinned=j;jump(record.rows[j].vision.start)}
 async function showRack(){
   play(false)
   const {openRack}=await import('./rack.js?v=3110')
   openRack(meta.rack,params.get('rack'),i=>view(i))
 }
 $('rackInfo').onclick=showRack
 if(params.has('rack'))await showRack()
 else if(params.has('map'))openMap();else if(params.has('report'))report()
 const angle=Number(params.get('cam'))
 if(params.has('cam')&&$('cams').children[angle])view(angle)
 requestAnimationFrame(tick)
}
init().catch(err=>{console.error(err);$('loader').textContent='加载失败，请检查网络和 WebGL 支持后刷新'})
