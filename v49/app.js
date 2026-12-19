import * as T from '../three.module.min.js'
import {OrbitControls} from '../OrbitControls.js'
const $=id=>document.getElementById(id),video=document.querySelector('video'),dialog=document.querySelector('dialog')
const renderer=new T.WebGLRenderer({canvas:$('stage'),antialias:true,alpha:true})
renderer.setPixelRatio(Math.min(devicePixelRatio,2))
const camera=new T.PerspectiveCamera(50,1,.008,25),controls=new OrbitControls(camera,$('stage'))
camera.up.set(0,0,1)
const scene=new T.Scene(),ctx=$('overlay').getContext('2d')
const colors=['#ffcb69','#44e8d2','#fd81ae','#72b6ff','#c2f087','#e890ff','#ff815c','#998eff']
const color=i=>colors[i%colors.length]
// Display translations of the full catalog, downstream of the frozen predictions.
const cn={bottle_bbq:'烧烤酱',puzzle_toy:'拼图',aria_small:'眼镜',mug_patterned:'花纹杯',carton_milk:'牛奶盒',holder_gray:'灰杯',vase:'花瓶',can_parmesan:'芝士罐',can_tomato_sauce:'番茄酱罐',bowl:'碗',birdhouse_toy:'鸟屋玩具',carton_oj:'果汁盒',dino_toy:'恐龙玩具',mug_white:'白杯',spoon_wooden:'木勺',coffee_pot:'咖啡壶',holder_black:'黑杯',whiteboard_marker:'白板笔',plate_bamboo:'竹盘',dvd_remote:'遥控器',food_waffles:'华夫饼',whiteboard_eraser:'板擦',bottle_mustard:'芥末酱',mouse:'鼠标',spatula_red:'红锅铲',dumbbell_5lb:'哑铃',keyboard:'键盘',flask:'水壶',cellphone:'手机',bottle_ranch:'沙拉酱',potato_masher:'压泥器',food_vegetables:'蔬菜',can_soup:'汤罐'}
const title=o=>cn[o.name]||o.name
const links=[[0,1],[0,5],[5,9],[9,13],[13,17],[17,0],...[1,5,9,13,17].flatMap(i=>[0,1,2].map(k=>[i+k,i+k+1]))]
const valid=p=>p&&p[0]>-90
const fmt=v=>String(Math.floor(v/60)).padStart(2,'0')+':'+(v%60).toFixed(1).padStart(4,'0')
const side=h=>({L:'左手',R:'右手',LR:'双手'})[h]
let current,doc,world,cloud,tracks,hands,depth,mode,playing=false,t=0,seq=0,last=0,speed=1,focus,radius,prevFrame=-1
let scores,selected=-1
// Readers occasionally get a cached 503 from Pages. Retry on a fresh URL.
async function retry(path,read){
 const owner=seq
 for(let n=0;n<3;n++){
   const url=n?path+(path.includes('?')?'&':'?')+'retry='+Date.now():path
   try{return await read(url)}catch(e){
     if(n===2||owner!==seq||e.permanent)throw e
     await new Promise(done=>setTimeout(done,450*2**n))
   }
 }
}
function load(path,binary=false){
 return retry(path,async url=>{
   const controller=new AbortController()
   const timeout=setTimeout(()=>controller.abort(),16000)
   try{
     const r=await fetch(url,{signal:controller.signal})
     if(!r.ok||r.status===204){
       const err=Error(path+' '+r.status)
       err.permanent=r.status>=400&&r.status<500&&![408,429].includes(r.status)
       throw err
     }
     if(binary==='mesh')return await r.arrayBuffer()
     return binary?new Float32Array(await r.arrayBuffer()):await r.json()
   }finally{clearTimeout(timeout)}
 })
}
function picture(path){
 return retry(path,async url=>{
   const image=new Image();image.src=url;await image.decode();return image
 })
}
function dots(a,sz,opacity=1){
 const pos=[],rgb=[]
 for(let j=0;j<a.length;j+=6){
   pos.push(a[j],a[j+1],a[j+2])
   rgb.push(a[j+3]/255,a[j+4]/255,a[j+5]/255)
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
 geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
 return new T.Points(geo,new T.PointsMaterial({size:sz,vertexColors:true,opacity,transparent:opacity<1,depthWrite:opacity===1}))
}
async function asset(uid){
 const [r,image]=await Promise.all([load(uid+'.bin','mesh'),picture(uid+'.webp')])
 const map=new T.Texture(image);map.needsUpdate=true
 const view=new DataView(r)
 const n=view.getUint32(0,true),count=view.getUint32(4,true)
 const xyz=new Float32Array(n*3),uv=new Float32Array(n*2),faces=new Uint32Array(count)
 for(let i=0;i<n;i++){
   for(let k=0;k<3;k++)xyz[3*i+k]=view.getInt16(8+10*i+2*k,true)/1e4
   for(let k=0;k<2;k++)uv[2*i+k]=view.getInt16(14+10*i+2*k,true)/3e4
 }
 for(let i=0;i<count;i++)faces[i]=view.getUint32(8+10*n+4*i,true)
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.BufferAttribute(xyz,3))
 g.setAttribute('uv',new T.BufferAttribute(uv,2))
 g.setIndex(new T.BufferAttribute(faces,1))
 map.colorSpace=T.SRGBColorSpace
 return new T.Mesh(g,new T.MeshBasicMaterial({map,transparent:true,side:T.DoubleSide}))
}
function line(hex){
 const obj=new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({color:hex,depthTest:false,transparent:true}))
 obj.renderOrder=5;scene.add(obj);return obj
}
function drawLine(obj,pts){
 obj.geometry.dispose()
 obj.geometry=new T.BufferGeometry()
 obj.geometry.setAttribute('position',new T.Float32BufferAttribute(pts.flat(),3))
 obj.visible=!!pts.length
}
function resize(){
 const w=$('world').clientWidth,h=$('world').clientHeight
 renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()
}
new ResizeObserver(resize).observe($('world'))
function home(){
 if(!focus)return
 controls.target.copy(focus)
 const dir=new T.Vector3(...doc.cam[Math.floor(doc.cam.length/2)]).sub(focus)
 if(dir.length()<.01)dir.set(.25,-1,.6)
 dir.normalize();dir.z=Math.max(.38,dir.z);dir.x+=.23
 camera.position.copy(focus).addScaledVector(dir.normalize(),radius*Math.max(1,1.055/camera.aspect))
 controls.update()
}
function quantile(a,f){return [...a].sort((x,y)=>x-y)[Math.floor(a.length*f)]}
function clean(){
 scene.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose()})
 scene.clear()
}
function timeline(){
 const cv=$('bands');cv.width=cv.clientWidth*2
 const b=cv.getContext('2d'),e=doc.events
 b.fillStyle='#324246';b.fillRect(0,7,cv.width,3)
 for(let j=0;j<e.length;j++){
   const x=e[j],u=cv.width/doc.frames.length
   b.fillStyle=color(x.i);b.fillRect(x.a*u,x.hand==='L'?0:x.hand==='R'?10:4,Math.max(2,(x.b-x.a+1)*u),7)
 }
}
function eventIndex(){
 const j=Math.round(t*doc.rate)
 if(selected>=0&&doc.events[selected]?.a===j)return selected
 for(let i=doc.events.length-1;i>=0;i--)if(doc.events[i].a<=j)return i
 return -1
}
function go(j){
 if(!doc?.events.length)return
 selected=Math.max(0,Math.min(doc.events.length-1,j))
 const e=doc.events[selected]
 seek(e.a/doc.rate)
}
function play(v){
 playing=v
 $('play').textContent=v?'Ⅱ':'▶'
 $('play').setAttribute('aria-label',v?'暂停':'播放')
 if(!v)video.pause()
 else if(mode==='rgb'){video.currentTime=t;video.playbackRate=speed;video.play().catch(()=>{})}
}
video.addEventListener('loadedmetadata',()=>{
 if(doc&&mode==='rgb')video.currentTime=t
})
function seek(x){
 if(!doc)return
 t=Math.min(Math.max(x,0),Number($('seek').max));prevFrame=-1
 if(mode==='rgb')video.currentTime=t
}
function layer(v){
 mode=v
 video.hidden=v!=='rgb'
 $('source').textContent=v==='rgb'?'第一视角':v==='depth'?'VGGT 深度':'手与检测框'
 if(v==='rgb'){video.currentTime=t;play(playing)}else video.pause()
 prevFrame=-1
}
const sourceNames=['未出现','检测','跟踪','插值','保持']
const stateAlpha=[0,1,.87,.6,.26]
const vec=new T.Vector3(),targetQ=new T.Quaternion()
const enabled=k=>$(k).classList.contains('on')
function displayState(x){return x===4&&!enabled('memory')?0:x}
// Cross-fade after a long occlusion. Never draw a high-speed invented path
// from the last-known pose to a distant reacquisition.
function priorPose(obj,active,f){
 if(active&&!obj.prior){
   const prev=obj.clone()
   prev.material=obj.material.clone()
   prev.material.transparent=true
   prev.material.depthWrite=false
   if(obj.isLineSegments)prev.geometry=obj.geometry.clone()
   obj.prior=prev
   scene.add(prev)
 }
 if(obj.prior){
   obj.prior.visible=active
   obj.prior.material.opacity=stateAlpha[4]*(1-f)
 }
 return obj.prior
}
function skeleton(obj,first,last,f){
 const attr=obj.geometry.getAttribute('position')
 let j=0
 for(const edge of links)for(const index of edge){
    const x=first[index],y=last[index]
    attr.setXYZ(j++,x[0]+(y[0]-x[0])*f,x[1]+(y[1]-x[1])*f,x[2]+(y[2]-x[2])*f)
 }
 attr.needsUpdate=true
}
let solution=0
const solutions=['主解','备选方向']
const code=v=>'V4.'+v[1]
const allVersions=['44','45','46','47','48','49']
let variant=new URLSearchParams(location.search).get('v')
if(!allVersions.includes(variant))variant='49'
let saved=variant==='44'?'49':variant
const clips=Array.from($('clip').options).filter(x=>!x.disabled).map(x=>x.value)
const unseen=k=>['dawn','dusk'].includes(k)
function poseAt(o,j){
 return solution===1&&[1,2].includes(o.state[j])?o.runner[j]:o.q[j]
}
$('mode').onclick=()=>{
 solution=(solution+1)%2
 $('mode').textContent=solutions[solution]
 $('mode').classList.toggle('on',solution!==0)
 $('rotation').classList.add('on')
 $('rotation').textContent='姿态开'
 if(solution===1)play(false)
 prevFrame=-1
}
$('trust').onclick=()=>{
 if(!doc)return
 const j=Math.min(doc.frames.length-1,Math.round(t*doc.rate))
 play(false)
 const rows=doc.items.map((o,i)=>{
   const c=Math.round(100*o.confidence[j])
   const diff=[1,2].includes(o.state[j])?Math.round(2*Math.acos(Math.min(1,Math.abs(o.q[j].reduce((s,x,k)=>s+x*o.runner[j][k],0))))*180/Math.PI)+'°':'—'
   return '<tr><td><i style="background:'+color(i)+'"></i> '+title(o)+'</td><td>'+sourceNames[o.state[j]]+(o.fp.includes(j)?' · FP':'')+'</td><td>'+(o.valid[j]?'<meter min="0" max="100" value="'+c+'"></meter> '+c:'—')+'</td><td>'+diff+'</td></tr>'
 }).join('')
 show('<h2>主解置信度</h2><small>'+fmt(t)+' · '+solutions[solution]+'</small><table><tr><th>对象</th><th>来源</th><th>分值</th><th>备选夹角</th></tr>'+rows+'</table><p>分值为 0–100，综合轨迹代价差、相邻帧支持、轮廓与深度残差。分数越高，主解证据越强。分值未经概率校准，方向仍可能错。插值降权，保持不评分。</p><p>FP 标记运行 FoundationPose 的关键帧。点「主解」检查原始候选方向。备选显示另一条候选路径在当前观测帧的方向，未单独平滑，缺少观测时沿用主解。夹角与平滑后的主解比较。</p>')
}
function motion(){
 const u=Math.min(t*doc.rate,doc.frames.length-1)
 const a=Math.floor(u),b=Math.min(a+1,doc.frames.length-1),f=u-a
 const blend=(x,y)=>x+(y-x)*f
 for(let i=0;i<tracks.length;i++){
   const o=doc.items[i],mesh=tracks[i].mesh
   const left=displayState(o.state[a]),right=displayState(o.state[b])
   mesh.visible=!!(left||right)
   const returning=left===4&&right>0&&right!==4
   const prior=priorPose(mesh,returning,f)
   if(returning){
     prior.position.fromArray(o.p[a])
     if(enabled('rotation'))prior.quaternion.fromArray(poseAt(o,a)).normalize()
     else prior.quaternion.identity()
   }
   if(!mesh.visible)continue
   const start=left&&!returning?a:b,end=right?b:a
   mesh.position.fromArray(o.p[start]).lerp(vec.fromArray(o.p[end]),f)
   if(enabled('rotation'))mesh.quaternion.fromArray(poseAt(o,start)).normalize().slerp(targetQ.fromArray(poseAt(o,end)).normalize(),f)
   else mesh.quaternion.identity()
   mesh.material.opacity=blend(returning?0:stateAlpha[left],stateAlpha[right])
   mesh.material.depthWrite=mesh.material.opacity>.4
   mesh.material.transparent=mesh.material.opacity<.999
 }
 for(let s=0;s<2;s++){
   const obj=hands[s],left=displayState(doc.handState[a][s]),right=displayState(doc.handState[b][s])
   obj.visible=!!(left||right)&&enabled('skeleton')
   const returning=obj.visible&&left===4&&right>0&&right!==4
   const prior=priorPose(obj,returning,f)
   if(!obj.visible)continue
   const first=doc.hands[left?a:b][s],last=doc.hands[right?b:a][s]
   if(returning)skeleton(prior,first,first,0)
   skeleton(obj,returning?last:first,last,f)
   obj.material.opacity=blend(returning?0:stateAlpha[left],stateAlpha[right])
 }
}
function update(j){
 const active=doc.events.filter(e=>e.a<=j&&e.b>=j)
 $('event').value=String(eventIndex())
 let count=0
 for(let i=0;i<tracks.length;i++){
    const obj=doc.items[i],tr=tracks[i]
    if(obj.valid[j])count++
    const label=$('legend').children[i]
    label.lastChild.textContent=(obj.reid.includes(j)?'再检索':sourceNames[obj.state[j]])+(obj.valid[j]?' · '+Math.round(obj.confidence[j]*100):'')
    label.dataset.state=obj.state[j]
    const pts=[]
    if($('trails').classList.contains('on')){
      for(let k=Math.max(1,j-23);k<=j;k++)if(obj.valid[k-1]&&obj.valid[k])pts.push(obj.p[k-1],obj.p[k])
    }
    drawLine(tr.trail,pts)
 }
 const counts=sourceNames.map((_,k)=>doc.items.filter(o=>o.state[j]===k).length)
 $('states').textContent='检测 '+counts[1]+'   跟踪 '+counts[2]+'   插值 '+counts[3]+'   保持 '+counts[4]
 $('handLabel').textContent='左手 · '+sourceNames[doc.handState[j][0]]+'　右手 · '+sourceNames[doc.handState[j][1]]
 $('caption').textContent=(active.map(e=>side(e.hand)+' · '+title(doc.items[e.i])).join(' / ')||'未提取到操作')+'　定位 '+count+'/'+tracks.length+' ›'
 ctx.clearRect(0,0,512,512)
 if(mode==='depth')ctx.drawImage(depth,j%20*128,Math.floor(j/20)*128,128,128,0,0,512,512)
 if(mode==='pose'){ctx.fillStyle='#12212a';ctx.fillRect(0,0,512,512)}
 ctx.setLineDash([]);ctx.lineWidth=3;ctx.font='bold 16px system-ui'
 doc.items.forEach((o,i)=>{
   if(![1,2].includes(o.state[j]))return
   ctx.setLineDash(o.state[j]===2?[8,6]:[])
   const [x,y,w,b]=o.boxes[j].map(u=>u*2)
   ctx.strokeStyle=color(i);ctx.strokeRect(x,y,w,b)
   ctx.font='bold 20px system-ui'
   ctx.fillStyle=color(i);ctx.fillText(title(o),x,Math.max(22,y-5))
 })
 if($('skeleton').classList.contains('on'))doc.uv[j].forEach((h,s)=>{
   if(!valid(h[0]))return
   ctx.setLineDash(doc.handState[j][s]===1?[]:[8,5]);ctx.strokeStyle=s?'#ffba76':'#76ffda';ctx.beginPath()
   for(const [a,b] of links){ctx.moveTo(h[a][0]*512,h[a][1]*512);ctx.lineTo(h[b][0]*512,h[b][1]*512)}
   ctx.stroke()
 })
}
async function openRun(key,at=null){
 const cameraPose=at!==null?{pos:camera.position.clone(),target:controls.target.clone()}:null
 const requested=variant
 const path=unseen(key)?'':'../v44/'
 $('variant').value=variant
 $('clip').value=key
 $('swap').textContent='对照 '+code(variant==='44'?saved:'44').slice(1)
 document.querySelector('.brand small').textContent='RGB / '+code(variant)
 solution=0;$('mode').textContent='主解';$('mode').classList.remove('on')

 const id=++seq
 play(false);doc=null;clean();t=0;prevFrame=-1;selected=-1
 $('caption').textContent='载入预测数据…'
 const [data,points,image]=await Promise.all([load(requested+'-'+key+'.json'),load(path+key+'-world.bin',true),picture(path+key+'-depth.jpg')])
 if(id!==seq)return
 const assets=await Promise.all(data.items.map(x=>asset(x.asset)))
 if(id!==seq){assets.forEach(o=>{o.geometry.dispose();o.material.map.dispose();o.material.dispose()});return}
 current=key;doc=data;depth=image
 const loc=data.items.flatMap(o=>o.p.filter((_,j)=>o.valid[j]))
 if(!loc.length)loc.push([0,0,0])
 focus=new T.Vector3(...[0,1,2].map(i=>quantile(loc.map(p=>p[i]),.5)))
 radius=Math.min(3.3,Math.max(.68,quantile(loc.map(p=>new T.Vector3(...p).distanceTo(focus)),.80)*2.58))
 cloud=dots(points,.004,.19);cloud.scale.setScalar(doc.mapRatio);scene.add(cloud);cloud.visible=$('env').classList.contains('on')
 const grid=new T.GridHelper(2.4,24,0x42605e,0x2a4447)
 grid.position.z=quantile(loc.map(p=>p[2]),.1)-.1;grid.rotation.x=Math.PI/2;grid.material.transparent=true;grid.material.opacity=.45;scene.add(grid)
 tracks=assets.map((mesh,i)=>{
    scene.add(mesh)
    return {mesh,trail:line(color(i))}
 })
 hands=[line('#76ffda'),line('#ffba76')]
 for(const obj of hands){obj.frustumCulled=false;obj.geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(links.length*6),3))}
 $('uid').textContent=doc.freeze.sequence
 $('lensInfo').textContent=(doc.calibration.uncertain?'校验存疑':doc.calibration.flag?'重新标定':'自标定')+' · '+doc.lens[0].toFixed(1)+' px  ›'
 $('legend').replaceChildren(...data.items.map((o,i)=>{
   const s=document.createElement('span'),dot=document.createElement('i');dot.style.background=color(i);s.append(dot,title(o),document.createElement('small'));return s
 }))
 $('event').replaceChildren(new Option('全片 · '+doc.events.length+' 个候选','-1'),...doc.events.map((e,j)=>new Option((j+1)+' / '+doc.events.length+'　'+side(e.hand)+' · '+title(doc.items[e.i])+' · '+(e.kind==='move'?'移位':'往返'),j)))
 $('seek').max=String(data.total/data.fps)
 if(key==='dev'){video.src='../aria.mp4';video.load()}
 else{video.removeAttribute('src');video.load()}
 layer(key==='dev'?'rgb':'depth')
 resize();home();timeline()
 const params=new URLSearchParams(location.search)
 if(cameraPose){
   camera.position.copy(cameraPose.pos)
   controls.target.copy(cameraPose.target)
   controls.update()
 }
 if(at!==null)seek(at)
 else if((params.get('run')||'dev')===key){
   if(params.has('event'))go(Number(params.get('event'))-1)
   else if(params.has('t')&&Number.isFinite(+params.get('t')))seek(+params.get('t'))
 }
 history.replaceState(null,'','?run='+key+'&v='+variant+'&t='+t.toFixed(2))
}
let retryOpen
function start(k,at=null){
 retryOpen=null
 const expected=seq+1
 openRun(k,at).catch(e=>{
   if(seq!==expected)return
   $('caption').textContent='加载失败 · 点此重试'
   retryOpen=()=>start(k,at)
   console.error(e)
 })
}
function change(v){
 if(!doc||!allVersions.includes(v))return
 if(v!=='44')saved=v
 variant=v
 start(current,t)
}
$('variant').onchange=e=>change(e.target.value)
$('swap').onclick=()=>change(variant==='44'?saved:'44')
$('clip').onchange=e=>start(e.target.value)
$('home').onclick=home
$('memory').onclick=()=>{
 const on=$('memory').classList.toggle('on')
 $('memory').textContent=on?'保持开':'保持关'
 prevFrame=-1
}
$('rotation').onclick=()=>{
 const on=$('rotation').classList.toggle('on')
 $('rotation').textContent=on?'姿态开':'姿态关'
 prevFrame=-1
}
$('layer').onclick=()=>layer(mode==='depth'?(current==='dev'?'rgb':'pose'):'depth')
$('event').onchange=e=>Number(e.target.value)<0?seek(0):go(Number(e.target.value))
$('play').onclick=()=>{if(!doc)return;if(t>=Number($('seek').max)-.02)seek(0);play(!playing)}
$('prev').onclick=()=>{if(doc)go(eventIndex()-1)}
$('next').onclick=()=>{if(doc)go(eventIndex()+1)}
$('seek').oninput=e=>seek(Number(e.target.value))
$('bands').onclick=e=>seek(e.offsetX/$('bands').clientWidth*Number($('seek').max))
$('speed').onclick=()=>{speed=speed===1?2:speed===2?.5:1;video.playbackRate=speed;$('speed').textContent=speed+'×'}
for(const k of ['trails','skeleton','env'])$(k).onclick=()=>{
 $(k).classList.toggle('on');prevFrame=-1
 if(cloud)cloud.visible=$('env').classList.contains('on')
}
function tick(now){
 requestAnimationFrame(tick)
 const dt=Math.min(.2,(now-last)/1000);last=now
 if(!doc)return
 if(playing){
   t+=dt*speed
   if(mode==='rgb'&&video.readyState>=2&&!video.seeking&&Math.abs(video.currentTime-t)>.25)video.currentTime=t
   if(t>=Number($('seek').max)){t=Number($('seek').max);play(false)}
 }
 const j=Math.min(doc.frames.length-1,Math.round(t*doc.rate))
 if(j!==prevFrame){update(j);prevFrame=j}
 $('time').textContent=fmt(t)+' / '+fmt(Number($('seek').max))
 $('seek').value=t
 motion();controls.update();renderer.render(scene,camera)
}
requestAnimationFrame(tick)
const query=new URLSearchParams(location.search).get('run')
start(clips.includes(query)?query:'dev')
const panel=document.querySelector('article')
$('view').onclick=()=>document.querySelector('aside').classList.toggle('large')
$('view').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('view').click()}}
$('close').onclick=()=>dialog.close()
function show(html){
 play(false)
 panel.innerHTML=html
 dialog.showModal();dialog.scrollTop=0
}
$('caption').onclick=async()=>{
 if(retryOpen)return retryOpen()
 if(!doc)return
 const run=doc,j=Math.min(doc.frames.length-1,Math.round(t*doc.rate))
 play(false)
 try{scores??=await load('comparison.json?rev=blind2')}catch{scores=null}
 if(run!==doc)return
 const rows=doc.items.map((o,i)=>{
   const axis=new T.Vector3(0,0,1).applyQuaternion(new T.Quaternion(...poseAt(o,j)).normalize())
   const angle=Math.round(Math.acos(Math.min(1,Math.max(-1,axis.z)))*180/Math.PI)
   const state=o.reid.includes(j)?'再检索':sourceNames[o.state[j]]
   return '<tr><td><i style="background:'+color(i)+'"></i> '+title(o)+'</td><td>'+state+'</td><td>'+(o.valid[j]?o.p[j].map(k=>Math.round(k*100)).join(' / '):'—')+'</td><td>'+(o.valid[j]?angle+'°':'—')+'</td></tr>'
 })
 const details=doc.events.map((e,i)=>{
   if(e.a>j||e.b<j)return ''
   const pair=scores?.[variant][current].iou30?.matches.find(m=>m[0]===i)
   return '<section><strong>#'+(i+1)+'　'+title(doc.items[e.i])+' · '+side(e.hand)+'</strong><br>'+fmt(e.a/doc.rate)+' – '+fmt(e.b/doc.rate)+'　'+(e.kind==='move'?'移位':'往返')+'<br>离起点最远 '+Math.round(e.reach*100)+' cm，净位移 '+Math.round(e.travel*100)+' cm<br>'+(!scores?'对比数据加载失败':scores[variant][current].withheld?'官方未公开运动轨迹':pair?'与运动区间匹配，时间 IoU '+pair[2]:'未匹配同物体运动区间（IoU ≥ 0.3）')+'</section>'
 }).join('')
 const choices=[]
 for(const [name,ok] of [['低置信度',k=>doc.items.some(o=>o.valid[k]&&o.confidence[k]<.3)],['下一次再检索',k=>doc.items.some(o=>o.reid.includes(k))],['遮挡后恢复',k=>doc.items.some(o=>k>0&&o.state[k-1]===4&&o.valid[k])],['下一次视频补全',k=>doc.items.some(o=>o.state[k]===2)],['下一次物体失联',k=>doc.items.some(o=>o.state[k]===4)],['下一次手部补全',k=>doc.handState[k].some(s=>s===2||s===3)]]){
   const frames=doc.frames.map((_,i)=>i).filter(i=>ok(i)&&(!i||!ok(i-1)))
   const target=frames.find(i=>i>j)??frames[0]
   if(target!==undefined)choices.push('<button data-frame="'+target+'">'+name+' · '+fmt(target/doc.rate)+'</button>')
 }
 const focusButtons=doc.items.map((o,i)=>o.valid[j]?'<button data-inspect="'+i+'">'+title(o)+'</button>':'').join('')
 const previous='<p><a href="?run='+current+'&v='+variant+'&t='+t.toFixed(2)+'">本时刻链接 ↗</a> · 切换版本保留当前时间与相机视角。</p>'
 show('<h2>当前状态</h2><small>'+fmt(t)+' · 原片帧 '+doc.frames[j]+'</small>'+details+
 '<p>左手 '+sourceNames[doc.handState[j][0]]+'　右手 '+sourceNames[doc.handState[j][1]]+'</p><h3>物体中心 · 厘米</h3><table><tr><th>对象</th><th>状态</th><th>X / Y / Z</th><th>倾角</th></tr>'+rows.join('')+'</table><div id="inspect">'+focusButtons+'</div><p>点物体名称可近看，复位可回到全景。“保持”仅显示最后可信位置，不给出新坐标，不计入定位。坐标原点取观测中心的中位数。倾角是模型 +Y 轴与估计竖直方向的夹角，关闭姿态只影响显示。模型可能向错误方向倾斜，角度不代表倾倒任务成功。匹配信息在预测冻结后计算，不参与轨迹、物体或手别预测。</p><div id="moments">'+choices.join('')+'</div>'+previous)
 $('inspect').onclick=$('moments').onclick=e=>{if(e.target.dataset.inspect!==undefined){
   const o=doc.items[+e.target.dataset.inspect]
   const dir=camera.position.clone().sub(controls.target).normalize()
   controls.target.fromArray(o.p[j])
   camera.position.copy(controls.target).addScaledVector(dir,Math.max(.36,Math.max(...o.size)*2.1))
   controls.update()
   dialog.close()
 }else if(e.target.dataset.frame!==undefined){dialog.close();seek(Number(e.target.dataset.frame)/doc.rate)}}
}

const repo='https://github.com/miracleyoo/hot3d-recon/tree/main/rgb_series'
const notes={
 '44':'基线 · FoundationPose 精修与评分，结合纹理、轮廓和 CoTracker 表面点选择连续姿态。',
 '45':'纹理复核 · 对相反的朝向分别渲染 CAD，比较局部颜色相关性和轮廓误差。跨帧选择主方向。',
 '46':'多视角 · 邻近时刻分两组投票，检查是否一致支持反向。允许小角度修正并平滑静止姿态。',
 '47':'米制尺度 · 沿用 4.5 朝向，扣除掩膜像素外沿的宽度，重新计算物体、手与相机的位置尺度。',
 '48':'接触约束 · 在 4.7 基础上平滑掌心位置。手靠近物体且相对运动较小时，鼓励双方速度接近。接触为视觉推断。',
 '49':'综合 · 用模型几何不对称性否决部分翻转，重新审核物体身份。只在位置跳变较大时引入平滑，低置信度的修正更强。'
}
const pct=(x,n)=>n?(100*x/n).toFixed(1)+'%':'—'
const fmtM=x=>x?.median!=null?x.median.toFixed(1):'—'
const row=(k,v)=>'<tr><td>'+k+'</td><td>'+v+'</td></tr>'
function diagnostic(){
 const a=doc.audit,c=doc.calibration
 return '<h3>几何与证据</h3><table>'+
 row('相机成功定位',doc.registered+' / '+doc.frames.length)+
 row('VGGT 参考焦距',c.prior.toFixed(1)+' px')+
 row('采用焦距',doc.lens[0].toFixed(1)+' px')+
 row('相对 V4.4 的米制尺度',doc.mapRatio.toFixed(4)+' ×')+
 row('FoundationPose 候选',a.fpCandidates)+
 row('速度约束数',doc.series?.contactEdges??'—')+
 row('否决的半转帧',doc.series?.vetoed??'—')+
 row('移除 / 恢复的身份',doc.series?((doc.series.removed??0)+' / '+(doc.series.recovered??0)):'—')+
 '</table><p>帧宽按 672 像素计。相机注册成功只表示找到相机位姿，不能保证尺度和位置准确。网格间隔 10 厘米。</p>'
}
$('lensInfo').onclick=()=>{if(doc)show('<h2>相机与轨迹</h2><small>'+doc.freeze.sequence+'</small>'+diagnostic())}
$('method').onclick=()=>{
 if(!doc)return
 show('<h2>'+code(variant)+' · 回放说明</h2><p>'+notes[variant]+'</p>'+
 '<h3>怎么对照</h3><p>顶部切换视频和版本。「对照」可在选中版本与 V4.4 之间来回切换，保留时间、相机位置和观察方向。点下方操作名称查看手物状态、聚焦目标或复制当前时刻链接。</p>'+
 '<p>点云和轨迹都是离线估计。薄荷色是左手，橙色是右手。实线框为检测，虚线为跟踪。短时失联做插值，长时失联用淡色保持上次位置。保持不算定位成功。备选方向仅供诊断，分值未经概率校准。</p>'+
 '<h3>从 RGB 到 6DoF</h3><p>每秒约 5 帧。MediaPipe、SAM 2.1、DINOv2、VGGT 与 CoTracker3 提供图像证据。用鱼眼 SfM、CAD 尺寸和估计深度生成多种姿态，再由 FoundationPose 网络与跨帧约束参与求解。输入含官方物体模型。评测在预测冻结后进行。未输入 GT 位姿或手工指定每段目标。此页面不运行机器人控制。</p>'+
 '<p>原片可看 RGB，其他视频仅展示派生深度、手和预测。七条旧片用于开发，盲测 G 和 H 为共同留出视频。按开发集的同时达标数选定 V4.9。</p>'+
 diagnostic()+'<p><a href="'+repo+'">源码与冻结记录 ↗</a> · <a href="../v44/">V4.4 原站 ↗</a></p>'+
 '<small>HOT3D © Meta Platforms Technologies, LLC. 来源 <a href="https://www.projectaria.com/datasets/hot3d/">Project Aria</a>。视频、点云依 CC BY-SA 4.0 分享。居中、量化并缩放纹理的网格适用禁止出售的修订版 CC BY-SA 4.0。<a href="HOT3D-LICENSE.txt">许可</a> · <a href="../THREE.txt">Three.js</a></small>')
}
function table(key){
 const entries=allVersions.map(j=>{
   const x=scores[j][key],tot=x.objects??x
   return '<tr class="'+(j===variant?'chosen':'')+'"><td><button data-v="'+j+'">'+code(j)+'</button></td><td>'+pct(x.hit,x.possible)+'</td><td>'+(x.hit??'—')+'</td><td>'+(x.flip??'—')+'</td><td>'+tot.tp+' / '+tot.fp+'</td></tr>'
 })
 return '<table class="board"><thead><tr><th>版本</th><th>双达标</th><th>帧数</th><th>大角错</th><th>命中 / 误认</th></tr></thead><tbody>'+entries.join('')+'</tbody></table>'
}
$('report').onclick=async()=>{
 if(!doc)return
 play(false)
 const active=doc
 try{
   scores??=await load('comparison.json?rev=blind2')
   if(doc!==active)return
   const d=scores[variant][current],b=scores['44'][current]
   const pair=(key,fn=x=>x??'—')=>fn(b[key])+' → '+fn(d[key])
   const titleText=code(variant)+' · '+$('clip').selectedOptions[0].textContent
   let body='<h2>'+titleText+'</h2><small>'+d.sequence+'　'+(unseen(current)?'冻结后盲测':'回归集')+'</small>'
   if(!d.withheld){
     body+='<section class="primary"><small>位置 &lt; 5 cm 且旋转 &lt; 15°</small><h2>'+pct(b.hit,b.possible)+' → '+pct(d.hit,d.possible)+'</h2>V4.4 → '+code(variant)+'　'+d.hit+' / '+d.possible+' 个物体帧</section>'
   }else body+='<p>此片未公开位姿 GT，仅核对官方物体清单和连续性。</p>'
   body+='<h3>本片 · 点击版本切换</h3>'+table(current)+'<p>大角错为旋转误差超过 150° 的物体帧数。命中和误认按视频内物体身份计数。双达标分母为全部有效 GT 物体帧，失联、保持和漏检均未达标。</p>'
   if(!d.withheld){
     const {examples,paired}=scores['49'][current]
     const kinds={gain:'新增达标',loss:'失去达标',persistent:'两版大角错'}
     const buttons=Object.entries(examples||{}).flatMap(([kind,list])=>list.map(x=>'<button class="'+kind+'" data-review="'+x.frame+'"><span>'+kinds[kind]+' · '+title(x)+'</span><small>'+fmt(x.frame/doc.rate)+'　'+x.length+' 帧 ›</small></button>'))
     if(buttons.length)body+='<h3>配对复查 · V4.4 → V4.9</h3><p>两版都有定位的 '+paired.common+' 帧里，新增达标 '+paired.gained+' 帧，失去达标 '+paired.lost+' 帧。下方按连续长度选取例子，每组最多两段。点击跳至中间帧，再点顶部「对照」比较。</p><div id="review">'+buttons.join('')+'</div>'
   }
   body+='<p>'+notes[variant]+'</p><h3>V4.4 → '+code(variant)+'</h3><table>'
   if(!d.withheld){
     body+=row('覆盖率',pair('n',x=>pct(x,d.possible)))+row('位置中位误差 mm',pair('raw',fmtM))+row('旋转中位误差 °',pair('rotation',fmtM))+
       row('手框 IoU ≥ 0.3',pair('handBox')+' / '+d.handN)+row('运动 F1 · 原始',pair('iou30',x=>pct(x.f1,1)))+
       row('运动 F1 · 同口径',pair('sameRule',x=>pct(x.f1,1)))
   }
   body+=row('手部中断',pair('handGaps'))+row('手腕跳变 > 15 cm',pair('handJumps'))+row('物体中断',pair('gaps'))+row('物体跳变 > 15 cm',pair('jumps'))+row('相邻旋转 > 60°',pair('spins'))+'</table>'
   if(!d.withheld){
     body+='<p>运动区间以 IoU 0.3 评测。原始结果中，V4.5 起要求两次直接检测。同口径复算沿用 V4.4，检测和跟踪均计入两次观测。位姿不变。</p>'
     body+='<h3>逐物体表现</h3><table><tr><th>物体</th><th>已定位</th><th>双达标</th><th>大角错</th></tr>'+d.objects.rows.map(o=>{
       const a=d.per[o.name]??{n:0,hit:0,flip:0}
       return '<tr><td>'+title(o)+'</td><td>'+a.n+' / '+o.samples+'</td><td>'+a.hit+'</td><td>'+a.flip+'</td></tr>'
     }).join('')+'</table><p>只用相机中心做刚体对齐，不拟合尺度。中位数取各自有定位的帧，角度未消除对称性。快速移动也可能触发跳变统计。</p>'
   }
   body+='<p>误认物体　'+(d.objects.false.map(name=>title({name})).join('、')||'无')+'</p>'
   body+='<h3>七条旧片汇总</h3>'+table('devTotal')
   if(scores[variant].testTotal)body+='<h3>两条新盲测汇总</h3>'+table('testTotal')+'<p>V4.9 的 69 个达标帧全部来自 H。G 没有达标帧。高置信分数仍可能对应错误方向。</p>'
   body+='<p>按物体帧加权。回归 A 不参加位姿统计。五轮使用相同的两条盲测视频，等预测和版本选择都冻结后才下载新参考数据。</p><a href="comparison.json?rev=blind2">下载汇总数据 ↗</a>'
   show(body)
   for(const el of panel.querySelectorAll('[data-review]'))el.onclick=()=>{
     dialog.close()
     const frame=Number(el.dataset.review)
     const at=frame/doc.rate
     solution=0;$('mode').textContent='主解';$('mode').classList.remove('on')
     $('rotation').classList.add('on');$('rotation').textContent='姿态开'
     if(variant==='49')seek(at)
     else{saved=variant='49';start(current,at)}
   }
   for(const el of panel.querySelectorAll('[data-v]'))el.onclick=()=>{dialog.close();change(el.dataset.v)}
 }catch(e){console.error(e);show('<p>无法载入结果，请刷新后重试。</p>')}
}
