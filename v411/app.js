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
const code=v=>'V4.'+v.slice(1)
const allVersions=['410','411']
let variant=new URLSearchParams(location.search).get('v')
if(!allVersions.includes(variant))variant='411'
let saved=variant==='410'?'411':variant
const clips=Array.from($('clip').options).filter(x=>!x.disabled).map(x=>x.value)
const unseen=k=>k==='jade'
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
const reason=mask=>['身份','位置','方向'].filter((_,i)=>mask&(1<<i)).join('、')
const score=x=>Math.round(x*100)
$('trust').onclick=()=>{
 if(!doc)return
 const j=Math.min(doc.frames.length-1,Math.round(t*doc.rate)),fresh=variant==='411'
 const rows=doc.items.map((o,i)=>{
   const tag=!o.valid[j]?sourceNames[o.state[j]]:o.reject?.[j]?'拒绝 · '+reason(o.reject[j]):fresh?'保留':'基线'
   const split=o.valid[j]?[o.identity,o.position,o.direction].map(x=>score(x[j])).join(' / '):'—'
   return '<tr><td><i style="background:'+color(i)+'"></i>'+title(o)+(o.keyframe?.[j]?' ◆':'')+'</td><td>'+split+'</td><td>'+(o.valid[j]?score(o.confidence[j]):'—')+'</td><td>'+tag+'</td></tr>'
 }).join('')
 const keys=doc.items.map(o=>{
   if(!o.keyframe)return ''
   const stamps=o.keyframe.flatMap((v,i)=>v?[i]:[])
   const k=stamps.find(i=>i>j)??stamps[0]
   return k===undefined?'':'<button data-jump="'+k+'">'+title(o)+' · '+fmt(k/doc.rate)+'</button>'
 }).join('')
 show('<h2>方向与置信度 · '+fmt(t)+'</h2><table><tr><th>物体</th><th>身份 / 位置 / 方向</th><th>总分</th><th>判定</th></tr>'+rows+'</table>'+
 (fresh?hypPanel(j)+'<p>0–100 分。◆ 表示主动选中的关键帧。三个分量反映关联、空间位置和方向的证据强度。总分还考虑旧版路径分和插值。低分仍可能保留，拒绝的原始估计可供复核。</p><button id="dim">'+(dim?'正常显示全部候选':'淡化被拒绝的候选')+'</button><h3>跳到下一个关键帧</h3><div id="inspect">'+keys+'</div><p>按物体沿时间查找，末尾返回第一个关键帧。点击主解可查看竞争方向。</p>':'<p>V4.10 为冻结基线。切到 V4.11 可逐帧检查六个方向的权重、验证视角和位置修正。</p>'))
 if(fresh){
   wireModes(j)
   $('dim').onclick=()=>{dim=!dim;dialog.close()}
   for(const el of panel.querySelectorAll('[data-jump]'))el.onclick=()=>{dialog.close();seek(+el.dataset.jump/doc.rate)}
 }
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
   if(dim&&o.reject?.[f<.5?a:b])mesh.material.opacity*=.22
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
    if(obj.reject?.[j])label.lastChild.textContent+=' · 拒绝'
    if(obj.keyframe?.[j])label.lastChild.textContent+=' ◆'
    const pts=[]
    if($('trails').classList.contains('on')){
      for(let k=Math.max(1,j-23);k<=j;k++)if(obj.valid[k-1]&&obj.valid[k])pts.push(obj.p[k-1],obj.p[k])
    }
    drawLine(tr.trail,pts)
 }
 const counts=sourceNames.map((_,k)=>doc.items.filter(o=>o.state[j]===k).length)
 $('states').textContent='检测 '+counts[1]+'   跟踪 '+counts[2]+'   保持 '+counts[4]+(variant==='411'?'   拒绝 '+doc.items.filter(o=>o.reject[j]).length+'   ◆ '+doc.items.filter(o=>o.keyframe[j]).length:'')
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
 const path=unseen(key)?'':key==='iris'?'../v410/':['dawn','dusk'].includes(key)?'../v49/':'../v44/'
 $('variant').value=variant
 $('clip').value=key
 $('swap').textContent='对照 '+code(variant==='410'?saved:'410').slice(1)
 document.querySelector('.brand small').textContent='RGB / '+code(variant)
 solution=0;$('mode').textContent='主解';$('mode').classList.remove('on')

 const id=++seq
 play(false);doc=null;clean();t=0;prevFrame=-1;selected=-1
 $('caption').textContent='载入预测数据…'
 const base=requested==='410'&&!unseen(key)?'../v410/':''
 const data=await load(base+requested+'-'+key+'.json')
 const worldPath=data.series.geometryCheck?.restored?base+requested+'-':path
 const [points,image]=await Promise.all([load(worldPath+key+'-world.bin',true),picture(path+key+'-depth.jpg')])
 if(id!==seq)return
 const assets=await Promise.all(data.items.map(x=>asset(base+x.asset)))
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
 $('lensInfo').textContent=(data.series.geometryCheck?.flags.length?'几何存疑':doc.calibration.uncertain?'校验存疑':doc.calibration.flag?'重新标定':'自标定')+' · '+doc.lens[0].toFixed(1)+' px  ›'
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
 if(v!=='410')saved=v
 variant=v
 start(current,t)
}
$('variant').onchange=e=>change(e.target.value)
$('swap').onclick=()=>change(variant==='410'?saved:'410')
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
let dim=false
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
 try{scores??=await load('comparison.json')}catch{scores=null}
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
const row=(k,v)=>'<tr><td>'+k+'</td><td>'+v+'</td></tr>'
const pct=(x,n)=>n?(100*x/n).toFixed(2)+'%':'—'
const compareURL='https://github.com/miracleyoo/hot3d-recon/blob/main/docs/results/rgb-v411.md'
$('lensInfo').onclick=()=>{
 if(!doc)return
 const c=doc.calibration,g=doc.series.geometryCheck
 const issues={single:'尺度锚点模型不足',scale:'多视角尺度证据弱',map:'重投影或配准不足',lens:'焦距先验不稳定',conflict:'自由与约束解冲突'}
 const detail=g?'<section class="primary">'+(g.flags.map(s=>issues[s]).join(' · ')||'未触发几何警报')+'<p>'+(g.restored?'约束解误差更大，已退回自由镜头重建，并重新运行关联与位姿求解。':'沿用原相机重建。')+'</p></section>':''
 const metrics=x=>x?x.lens[0].toFixed(1)+' px / '+x.px.toFixed(2)+' px':'未生成'
 show('<h2>相机与尺度</h2>'+adjustment(doc.series.ba)+detail+'<table>'+row('自由解 · 焦距 / 残差',metrics(c.original))+row('约束解 · 焦距 / 残差',metrics(c.constrained))+row('当前采用',c.selected==='original'?'自由解':'约束解')+row('VGGT 焦距离散度',c.spread.toFixed(3))+row('尺度模型 / 观测组',doc.geometry.models+' / '+doc.geometry.bundles)+row('尺度倍率',(g?.factor??doc.series.pixelScale).toFixed(3))+'</table><p>重投影残差来自预留的图像区域。较小的像素误差也可能伴随错误深度。尺度锚点较少或焦距不稳会降低位置分数。</p>')
}
$('method').onclick=()=>show('<h2>V4.11 · 多视角联合优化</h2><table>'+
 row('输入','单目 RGB 与官方 CAD')+row('前端','SAM2 · CoTracker3 · VGGT')+row('候选','FoundationPose 与轮廓拟合')+row('评分','身份 × 位置 × 方向证据及路径权重')+'</table><p>相机位姿、地图尺度和静止物体位姿由背景点与模型投影联合约束。每四帧留一帧作新增阶段的验证，旧前端仍共享。六种方向跨帧传递权重，再用留出视角检查换向。权重反映相对支持，不代表正确率。</p><p>点「多假设」看拒绝原因，跳转关键帧或淡化被拒绝的估计。底部操作区间取未过滤的轨迹。点相机标签查看几何风险。</p><p>五赫兹离线重建。原片保留 RGB，其余仅展示派生结果。评测在冻结后进行，采用相机刚体对齐，不拟合尺度、不扣除对称性。新片 J 是已见参与者的另一段录像。</p><a href="'+compareURL+'">完整报告 ↗</a>　<a href="../v410/">旧版对照 ↗</a>')
function board(data){
 const a=data['410'],b=data['411']
 const line=(label,fn)=>'<tr><td>'+label+'</td><td>'+fn(a)+'</td><td>'+fn(b)+'</td></tr>'
 return '<table class="board"><thead><tr><th>指标</th><th>V4.10</th><th>V4.11</th></tr></thead><tbody>'+
   line('双达标',x=>x.hit+' / '+x.possible)+line('双达标率',x=>pct(x.hit,x.possible))+line('已定位',x=>x.n)+(a.mm!=null?line('位置中位误差 mm',x=>x.mm?.toFixed(1)??'—')+line('旋转中位误差 °',x=>x.deg?.toFixed(1)??'—'):'')+line('位置达标',x=>x.pos)+line('大角错',x=>x.flip)+
   line('高分错向 / 高分',x=>x.high.flip+' / '+x.high.n)+line('高分双达标',x=>pct(x.high.hit,x.high.n))+
   line('前 '+a.top.n+' 帧大角错',x=>x.top.flip)+line('前 '+a.top.n+' 帧双达标',x=>x.top.hit)+line('校准误差 ECE',x=>x.ece.toFixed(3))+line('Brier',x=>x.brier?.toFixed(3)??'—')+
   line('通过筛选',x=>x.accepted.n)+line('筛选后双达标',x=>x.accepted.hit)+line('筛选后大角错',x=>x.accepted.flip)+'</tbody></table>'
}
$('report').onclick=async()=>{
 if(!doc)return
 play(false)
 const active=doc
 try{
   scores??=await load('comparison.json')
   if(active!==doc)return
   const a=scores['410'][current],b=scores['411'][current]
   const pack=d=>({...d.metrics,possible:d.possible,mm:d.raw?.median,deg:d.rotation?.median})
   const x=pack(a),y=pack(b),r=scores.review[current],pair=r.pair
   const tags={fixed:'退出大角错',gain:'新增达标',loss:'失去达标',risk:'高分仍错向',lower:'降分仍错向'}
   let body='<h2>'+$('clip').selectedOptions[0].textContent+' · 双版本</h2><small>'+a.sequence+'　'+(unseen(current)?'冻结后盲测':'回归集')+'</small>'
   if(a.withheld)body+='<p>本片未公开位姿，跳过位姿评测。</p>'
   else{
     body+='<section class="primary"><small>位置 &lt; 50 mm 且完整旋转 &lt; 15°</small><h2>'+pct(x.hit,x.possible)+' → '+pct(y.hit,y.possible)+'</h2>高分大角错　'+x.high.flip+' / '+x.high.n+' → '+y.high.flip+' / '+y.high.n+'</section>'
     body+='<div id="inspect"><button data-v="410">看 V4.10</button><button data-v="411">看 V4.11</button></div>'
     if(r.examples.length)body+='<h3>同帧复查</h3><div id="review">'+r.examples.map(e=>'<button data-review="'+e.frame+'" class="'+(['lower','risk','loss'].includes(e.kind)?'loss':'gain')+'"><span>'+tags[e.kind]+' · '+title(e)+'</span><small>'+fmt(e.frame/doc.rate)+'　'+e.length+' 帧 ›</small></button>').join('')+'</div>'
     body+='<p>两版共同定位 '+pair.common+' 帧。'+pair.fixed+' 帧退出大角错范围，新增 '+pair.introduced+' 帧大角错。旧版高分错向中有 '+pair.downgraded+' 帧仅降分，方向仍错。退出大角错不保证双达标。</p>'+board({'410':x,'411':y})
     body+='<p>拒绝 '+(y.n-y.accepted.n)+' 帧，其中 '+(y.hit-y.accepted.hit)+' 帧原本双达标。物体身份误认产生的高分帧另有 '+a.falseHigh+' → '+b.falseHigh+' 帧。</p>'
     body+=diagnosticPanel(b,r)
     body+='<h3>本片 · 双达标 / 大角错</h3><table><tr><th>物体</th><th>V4.10</th><th>V4.11</th></tr>'+b.objects.rows.map(o=>{
       const f=d=>d.per[o.name]?d.per[o.name].hit+' / '+d.per[o.name].flip:'未定位'
       return '<tr><td>'+title(o)+'</td><td>'+f(a)+'</td><td>'+f(b)+'</td></tr>'
     }).join('')+'</table>'
   }
   body+='<h3>十条旧片合计</h3>'+board(scores.dev)+(scores.blind?'<h3>新片 J · 盲测</h3>'+board(scores.blind):'')
   body+='<p>高分为 ≥ 0.60，大角错为完整角误差 &gt; 150°。0 / 0 表示没有高分输出。固定数量排名取两版各自最高分，数量按旧版高分帧数设定。排名和校准只计算能匹配参考位姿的预测。双达标率分母含漏检。ECE 使用十个等宽区间，越小表示分值和实际达标频率越接近。</p><a href="'+compareURL+'">报告与失败分析 ↗</a>　<a href="comparison.json">数据 ↗</a>'
   show(body)
   for(const e of panel.querySelectorAll('[data-v]'))e.onclick=()=>{dialog.close();change(e.dataset.v)}
   for(const e of panel.querySelectorAll('[data-review]'))e.onclick=()=>{
     const at=Number(e.dataset.review)/doc.rate
     dialog.close();solution=0;$('mode').textContent='主解';$('mode').classList.remove('on')
     $('rotation').classList.add('on');$('rotation').textContent='姿态开'
     if(variant==='411')seek(at)
     else{variant=saved='411';start(current,at)}
   }
 }catch(e){console.error(e);show('<p>评测加载失败，请重试。</p>')}
}

const labels=['原向','Y +90°','Y 180°','Y −90°','X 180°','Z 180°']
function hypPanel(j){
 const opts=doc.items.map((o,i)=>'<option value="'+i+'">'+title(o)+(o.valid[j]?'':' · 无定位')+'</option>').join('')
 return '<section id="hypothesis"><div class="modeHead"><b>方向权重</b><select aria-label="选择物体" id="inspectMode">'+opts+'</select></div><div id="rank"></div><div id="modeNote"></div></section>'
}
function wireModes(j){
 const sel=$('inspectMode')
 const initial=doc.items.findIndex(o=>o.valid[j]&&o.proposal[j])
 sel.selectedIndex=Math.max(0,initial<0?doc.items.findIndex(o=>o.valid[j]):initial)
 function draw(){
   const o=doc.items[+sel.value]
   if(!o)return
   $('rank').innerHTML=labels.map((name,i)=>{
     const n=o.valid[j]?100*o.belief[j][i]:0
     const cls=i===o.changed[j]?'chosen':i===o.alternate[j]?'runner':''
     return '<div class="'+cls+'"><span>'+name+'</span><div><b style="width:'+n.toFixed(2)+'%"></b></div><span>'+(o.valid[j]?n.toFixed(1)+'%':'—')+'</span></div>'
   }).join('')
   const note=o.proposal[j]?('建议转向 '+labels[o.proposal[j]]+' · '+o.verifiedViews[j]+' 个可用验证视角 · '+(o.changed[j]?'通过':'保留原向')):'本段未提出换向'
   const state=[o.keyframe[j]?'选向帧':'',o.validation[j]?'留出复核帧':'',o.ba[j]?'中心已调整':''].filter(Boolean).join(' · ')
   const buttons=[['validation','下个复核帧'],['proposal','下次换向建议'],['ba','下次位置修正']].map(([name,label])=>{
     const a=o[name].flatMap((x,i)=>x&&(!i||!o[name][i])?[i]:[])
     const next=a.find(x=>x>j)??a[0]
     return next===undefined?'':'<button data-stop="'+next+'">'+label+' '+fmt(next/doc.rate)+'</button>'
   }).join('')
   $('modeNote').innerHTML=(o.valid[j]?'<small>绿色为主解，紫色为备选。权重是相对支持度。</small><p>'+note+'<br>'+state+'</p>':'<p>这一帧没有有效定位</p>')+'<div>'+buttons+'</div>'
   for(const button of $('modeNote').querySelectorAll('button'))button.onclick=()=>{dialog.close();seek(+button.dataset.stop/doc.rate)}
 }
 draw()
 sel.onchange=draw
}
function adjustment(ba){
 if(!ba)return ''
 const flag=ba.accepted?'已采用':ba.reason==='parallax'?'几何支持不足':'未通过验证'
 const fmt=v=>Number.isFinite(v)?v.toFixed(2):'—'
 return '<section id="baInfo"><small>物体与相机联合优化 · '+flag+'</small><h2>× '+ba.factor.toFixed(4)+'</h2><table>'+
 row('拟合尺度倍率',ba.proposed.toFixed(4))+row('静止片段 / 相机帧',ba.blocks+' / '+ba.views)+row('拟合 / 留出观测',ba.trained+' / '+ba.validation)+
 row('轮廓残差 mm',fmt(ba.beforeMM)+' → '+fmt(ba.afterMM))+row('修正物体中心',ba.centerUpdates+' 帧')+'</table><p>倍率相对联合优化前的地图。残差来自留出帧的模型轮廓，不等同于真实位置误差。</p></section>'
}
function diagnosticPanel(b,r){
 const diag=r.diagnostic
 if(!diag?.primary)return ''
 const s=b.series
 return '<section id="compareBA"><h3>几何与换向 · 本片</h3><table>'+
 row('BA 尺度倍率','× '+s.ba.factor.toFixed(4))+row('双达标 · 撤去 BA → 正式',diag.withoutAdjustment.hit+' → '+diag.primary.hit)+
 row('建议 / 采用换向',s.proposals+' / '+s.reoriented+' 帧')+row('主备任一达标上限',diag.eitherHit+' 帧')+
 '</table><p>只在评测阶段撤去几何调整，保留新版方向。上限假设每帧都能选对主解或备选，不能作为实际成绩。</p></section>'
}
