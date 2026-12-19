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
async function load(path,binary=false){
 const r=await fetch(path);if(!r.ok||r.status===204)throw Error(path+' '+r.status)
 return binary?new Float32Array(await r.arrayBuffer()):r.json()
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
 const [r,map]=await Promise.all([fetch(uid+'.bin'),new T.TextureLoader().loadAsync(uid+'.webp')])
 if(!r.ok)throw Error('mesh '+uid)
 const view=new DataView(await r.arrayBuffer())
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
const solutions=['主解','半转复核','备选方向']
function poseAt(o,j){
 if(solution===2&&[1,2].includes(o.state[j]))return o.runner[j]
 if(solution===1){
   let k=j
   while(k>0&&o.state[k]===4)k--
   if(o.changed.includes(k)){
     const [x,y,z,w]=o.q[j]
     return [y,-x,w,-z]
   }
 }
 return o.q[j]
}
$('mode').onclick=()=>{
 solution=(solution+1)%3
 $('mode').textContent=solutions[solution]
 $('mode').classList.toggle('on',solution!==0)
 $('rotation').classList.add('on')
 $('rotation').textContent='姿态开'
 if(solution===2)play(false)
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
 show('<h2>主解置信度</h2><small>'+fmt(t)+' · '+solutions[solution]+'</small><table><tr><th>对象</th><th>来源</th><th>分值</th><th>备选夹角</th></tr>'+rows+'</table><p>分值为 0–100，综合轨迹代价差、相邻帧支持、轮廓与深度残差。分数越高，主解证据越强。分值未经概率校准，方向仍可能错。插值降权，保持不评分。</p><p>FP 标记运行 FoundationPose 的关键帧。点「主解」轮换显示半转复核与备选方向。复核比较沿物体自身竖轴转 180° 前后的投影纹理。备选显示另一条候选路径在当前观测帧的方向，未单独平滑，缺少观测时沿用主解。夹角与平滑后的主解比较。</p>')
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
async function openRun(key){
 const id=++seq
 play(false);doc=null;clean();t=0;prevFrame=-1;selected=-1
 $('caption').textContent='载入预测数据…'
 const image=new Image();image.src=key+'-depth.jpg'
 const [data,points]=await Promise.all([load(key+'.json'),load(key+'-world.bin',true),image.decode()])
 const assets=await Promise.all(data.items.map(x=>asset(x.uid)))
 if(id!==seq){assets.forEach(o=>{o.geometry.dispose();o.material.map.dispose();o.material.dispose()});return}
 current=key;doc=data;depth=image
 const loc=data.items.flatMap(o=>o.p.filter((_,j)=>o.valid[j]))
 if(!loc.length)loc.push([0,0,0])
 focus=new T.Vector3(...[0,1,2].map(i=>quantile(loc.map(p=>p[i]),.5)))
 radius=Math.min(3.3,Math.max(.68,quantile(loc.map(p=>new T.Vector3(...p).distanceTo(focus)),.80)*2.58))
 cloud=dots(points,.004,.19);scene.add(cloud);cloud.visible=$('env').classList.contains('on')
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
 for(const k of ['dev','blind','extra','fresh','test','new','hold'])$(k).classList.toggle('on',key===k)
 $('event').replaceChildren(new Option('全片 · '+doc.events.length+' 个候选','-1'),...doc.events.map((e,j)=>new Option((j+1)+' / '+doc.events.length+'　'+side(e.hand)+' · '+title(doc.items[e.i])+' · '+(e.kind==='move'?'移位':'往返'),j)))
 $('seek').max=String(data.total/data.fps)
 if(key==='dev'){video.src='../aria.mp4';video.load()}
 else{video.removeAttribute('src');video.load()}
 layer(key==='dev'?'rgb':'depth')
 resize();home();timeline()
 const params=new URLSearchParams(location.search)
 if(params.get('run')===key&&params.has('event'))go(Number(params.get('event'))-1)
 if((params.get('run')||'dev')===key&&params.has('t')&&Number.isFinite(+params.get('t')))seek(+params.get('t'))
}
function start(k){openRun(k).catch(e=>{$('caption').textContent='加载失败 · '+e.message;console.error(e)})}
for(const key of ['dev','blind','extra','fresh','test','new','hold'])$(key).onclick=()=>start(key)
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
start(['blind','extra','fresh','test','new','hold'].includes(query)?query:'dev')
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
   const pair=scores?.[current].iou30?.matches.find(m=>m[0]===i)
   return '<section><strong>#'+(i+1)+'　'+title(doc.items[e.i])+' · '+side(e.hand)+'</strong><br>'+fmt(e.a/doc.rate)+' – '+fmt(e.b/doc.rate)+'　'+(e.kind==='move'?'移位':'往返')+'<br>离起点最远 '+Math.round(e.reach*100)+' cm，净位移 '+Math.round(e.travel*100)+' cm<br>'+(!scores?'对比数据加载失败':scores[current].withheld?'官方未公开运动轨迹':pair?'与运动区间匹配，时间 IoU '+pair[2]:'未匹配同物体运动区间（IoU ≥ 0.3）')+'</section>'
 }).join('')
 const choices=[]
 for(const [name,ok] of [['低置信度',k=>doc.items.some(o=>o.valid[k]&&o.confidence[k]<.3)],['半转分歧',k=>doc.items.some(o=>o.changed.includes(k))],['下一次再检索',k=>doc.items.some(o=>o.reid.includes(k))],['遮挡后恢复',k=>doc.items.some(o=>k>0&&o.state[k-1]===4&&o.valid[k])],['下一次视频补全',k=>doc.items.some(o=>o.state[k]===2)],['下一次物体失联',k=>doc.items.some(o=>o.state[k]===4)],['下一次手部补全',k=>doc.handState[k].some(s=>s===2||s===3)]]){
   const frames=doc.frames.map((_,i)=>i).filter(i=>ok(i)&&(!i||!ok(i-1)))
   const target=frames.find(i=>i>j)??frames[0]
   if(target!==undefined)choices.push('<button data-frame="'+target+'">'+name+' · '+fmt(target/doc.rate)+'</button>')
 }
 const focusButtons=doc.items.map((o,i)=>o.valid[j]?'<button data-inspect="'+i+'">'+title(o)+'</button>':'').join('')
 const previous=current==='hold'?'<p>此片两版共用约束重建结果。V4.3 未发布这条新片的回放。</p>':'<p><a href="../v43/?run='+current+'&t='+t.toFixed(2)+'" target="_blank" rel="noopener">在 V4.3 打开同一时刻 ↗</a></p>'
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
function diagnostic(){
 const c=doc.calibration,g=doc.geometry,a=doc.audit
 const row=(label,v)=>'<tr><td>'+label+'</td><td>'+v+'</td></tr>'
 const lens=x=>x.toFixed(1)+' px'
 return '<h3>鱼眼相机 · '+(c.uncertain?'校验存疑':c.selected==='constrained'?'采用约束重建':current==='hold'?'约束重建恢复':'沿用初始重建')+'</h3><table>'+
 row('FoundationPose',a.fpFrames+' 个物体关键帧')+row('精修并评分',a.fpCandidates+' 个姿态候选')+row(current==='hold'?'恢复后焦距':'初始焦距',lens(c.original.lens[0]))+row('VGGT 横向估计',lens(c.prior))+
 row('采用焦距',lens(doc.lens[0]))+row('留出点误差',c.original.px+(c.constrained?' → '+c.constrained.px:'')+' px')+
 row('成功注册',doc.registered+' / '+doc.frames.length)+'</table>'+
 '<p>按 672 像素图宽计算。VGGT 与初始鱼眼解明显不一致时尝试重新建图。误差来自稀疏地图内点中未参与本次位姿重拟合的子集，不能单独证明标定准确。</p>'+
 '<h3>多视角几何与重新识别</h3><table>'+
 row('静止观测组',g.bundles+' 组 · '+g.models+' 件')+row('外观拒绝',a.drift+' 次')+row('几何拒绝',a.rejected+' 次')+
 row('再检索采用 / 提议',a.used+' / '+a.proposed)+row('过滤手部补全',a.handRejected+' 帧')+'</table>'+
 '<p>从全片高匹配掩膜建立外观库，跟踪中断或外观不符时，重新搜索当前帧的候选。再检索包括遮挡后恢复和可见时的更正。采用次数不代表身份正确。点击操作名称可跳转检查。</p>'
}
$('lensInfo').onclick=()=>{if(doc)show('<h2>重建检查</h2><small>'+doc.freeze.sequence+'</small>'+diagnostic())}
const repo='https://github.com/miracleyoo/hot3d-recon/tree/main/rgb_v44'
$('method').onclick=()=>{
 if(!doc)return
 show('<h2>这段回放怎样生成？</h2>'+
 '<small>'+doc.freeze.sequence+'　·　'+doc.frames.length+' 个采样帧</small>'+
 '<p>这是从单目 RGB 提取的<strong>物体位置、姿态和交互候选</strong>。当前页面不执行机器人控制。姿态开关可对照同一路径上估计的旋转与固定朝向。遮挡、近似对称和纹理不足会造成角度跳变或翻转，回放不能证明发生了倾倒。</p>'+
 '<h3>画面图例</h3><p>点左下角操作名称，查看物体状态，跳到下次失联或跟踪补全。拖动旋转视角，双指缩放。点右上角画面可放大。实线框表示检测，虚线框表示视频跟踪。短缺口用相邻观测插值。长时间失联时，以淡色保留最后的三维位置。关闭「保持」可隐藏失联模型和手。保持期间没有新的二维框或关键点。重新定位时，旧位置淡出、新位置淡入，不推测长遮挡期间的移动路径。点云由多帧深度叠加，可能留下移动物体的残影。网格间距 10 厘米，仅作尺度参考。</p>'+
 '<p>薄荷色和橙色骨架分别表示估计的左右手。时间轴上排标左手，下排标右手，居中标双手。不同物体可同时操作。拖动时间轴或打开下方的候选列表跳转。</p>'+
 '<p>原片提供 RGB 和深度切换。回归 A 至 E 的结果此前均已知，只有新盲测在本版首次评估。这六条视频仅展示派生深度和检测，不公开原始新录像。深度由远到近从紫变黄。</p>'+
 '<h3>姿态候选与复核</h3><p>每个关键帧把 12 个候选投影到局部透视视图，用 FoundationPose 的精修和评分网络处理原始 RGB 与估计深度。结合轮廓、纹理和跨帧跟踪选出主解。可切换检查备选方向，也可单独尝试半转复核。评测默认展示主解，复核只改变方向，不改变中心位置或覆盖率。</p>'+
 '<h3>输入与边界</h3><p>MediaPipe 检测手，SAM 2.1 自动分割，DINOv2 在全部 33 个物体模型中检索。初筛沿用 VGGT 深度、模板尺寸和掌长先验。用背景特征自标定鱼眼镜头，跨帧核对外观与位置，再用模型轮廓和多视角视差求米制尺度与姿态。SAM2 视频记忆负责传播掩膜，CoTracker3 在重叠窗口内双向跟踪，约束手部与物体表面。纹理、轮廓和跟踪点共同筛选姿态。位置和四元数在网页内连续插值。采样时相机直接定位或插值，本片成功定位 '+doc.registered+' / '+doc.frames.length+' 帧。用跨帧一致性、手指邻近和物体位移自动提取片段。全片离线处理，未使用逐帧 GT 或手写事件作为输入。</p>'+
 '<h3>各物体的图像证据</h3><table><tr><th>物体</th><th>检测</th><th>跟踪补全</th></tr>'+doc.items.map((o,i)=>'<tr><td><i style="background:'+color(i)+'"></i> '+title(o)+'</td><td>'+o.seen+' 帧</td><td>'+o.tracked+' 帧</td></tr>').join('')+'</table>'+
 '<p><a href="'+repo+'">源码与冻结记录</a> · <a href="../v43/">V4.3 历史版本</a></p>'+
 '<small>HOT3D © Meta Platforms Technologies, LLC. 来源 <a href="https://www.projectaria.com/datasets/hot3d/">Project Aria</a>。视频和派生点云依 CC BY-SA 4.0 分享。网格经居中、量化及贴图缩放，适用禁止出售的修订版 CC BY-SA 4.0。<a href="HOT3D-LICENSE.txt">许可全文</a> · <a href="../THREE.txt">Three.js</a></small>')
}
const percent=(a,b)=>b?(100*a/b).toFixed(1)+'%':'—'
const degrees=(s,k='median')=>s?s[k].toFixed(1)+'°':'—'
const mm=s=>s?s.median.toFixed(1)+' mm':'—'
$('report').onclick=async()=>{
 if(!doc)return
 try{
 scores??=await load('comparison.json')
 const d=scores[current],o=d.objects,n=o.tp+o.fn
 const gaps=d.gaps
 const gapTable='<h3>时序连续性</h3><table><tr><th>中断次数</th><th>V4.3</th><th>V4.4</th></tr>'+
 '<tr><td>物体</td><td>'+gaps.old.objectMotion.gaps+'</td><td>'+gaps.new.objectMotion.gaps+'</td></tr>'+
 '<tr><td>双手合计</td><td>'+gaps.old.hands.gaps+'</td><td>'+gaps.new.hands.gaps+'</td></tr></table>'+
 '<p>从有效位置转为失联记一次中断，不计保持。物体统计受检出数量影响。双手包含 '+gaps.new.handStates[2]+' 个跟踪手帧、'+gaps.new.handStates[3]+' 个插值手帧。连续性不能证明位置准确。</p>'
 if(d.withheld){
   show('<h2>回归 A · 身份核对</h2><small>'+d.sequence+'</small><p>冻结后发现官方未公开这条片的物体位姿，轨迹表只有表头。仅依据官方物体清单核对身份。</p>'+
   '<p>命中 <strong>'+o.tp+' / '+n+'</strong> 件，漏认 '+o.fn+' 件，误认 '+o.fp+' 件。提取 '+d.proposals+' 个交互候选，无法核对位置和时间区间。</p><table>'+
   o.rows.map(r=>'<tr><td>'+title(r)+'</td><td>'+(r.detected?'命中':'漏认')+'</td></tr>').join('')+
   o.false.map(name=>'<tr><td>'+title({name})+'</td><td>误认</td></tr>').join('')+
   '</table>'+diagnostic()+gapTable+'<p><a href="?run=extra">打开可评估轨迹的回归 B</a></p><small>预测 SHA-256　'+doc.freeze.files['tracks.npz']+'</small>')
   return
 }
 const imageErrors=d.image,base=d.baseline
 const hb=d.handBoxes
 const handCheck='<h3>手部补全是否准确？</h3><p>同侧手框 IoU ≥ 0.3 的帧数从 '+hb.old.groups[0].over30+' 变为 '+hb.new.groups[0].over30+'，共 '+hb.new.possible+' 个可核对手帧。</p><table><tr><th>来源</th><th>可配对</th><th>达标</th><th>中位 IoU</th></tr>'+
 [1,2,3].map(k=>{const v=hb.new.groups[k];return '<tr><td>'+sourceNames[k]+'</td><td>'+v.matched+'</td><td>'+v.over30+'</td><td>'+(v.iou?.median??'—')+'</td></tr>'}).join('')+
 '</table><p>按左右手分别核对关键点外接框与官方可见手框，保持帧不计。框重合不代表每个关节的三维位置准确。</p>'
 const sourceRows=[1,2,3].map(k=>{
   const v=d.sources.new[k]
   return '<tr><td>'+sourceNames[k]+'</td><td>'+(v.errors?.n||0)+'</td><td>'+mm(v.errors)+'</td><td>'+v.hits+'</td></tr>'
 }).join('')
 const bearingRows=Object.entries(d.bearing.objects).map(([name,v])=>
   '<tr><td>'+title({name})+'</td><td>'+v.n+'</td><td>'+v.old.under30+' → '+v.new.under30+'</td><td>'+v.old.opposite+' → '+v.new.opposite+'</td></tr>').join('')
 const rotationRows=Object.entries(d.sources.objects).filter(([,v])=>v.new.direction).map(([name,v])=>
   '<tr><td>'+title({name})+'</td><td>'+v.new.direction.n+'</td><td>'+degrees(v.old.direction)+'</td><td>'+degrees(v.new.direction)+'</td></tr>').join('')
 const how=Object.values(d.confusions.inclusive.v44)
 const total=k=>how.reduce((n,x)=>n+(x[k]||0),0)
 const recheck='<p>可核对的再检索帧中，'+total('retrievalHit')+' / '+total('retrieval')+' 次框中心距离达标。长失联后首个有效位置达标 '+total('returnHit')+' / '+total('return')+' 次。两组可能重叠，只统计有官方可见框的画面。</p>'
 const visibleRows=Object.entries(d.visibility).map(([name,v])=>'<tr><td>'+title({name})+'</td><td>'+v.possible+'</td><td>'+v.v43+' → '+v.v44+'</td><td>'+v.lost+' / '+v.added+'</td></tr>').join('')
 const errors=Object.entries(d.confusions.inclusive.v44).map(([name,v])=>{
    const other=Object.keys(v).filter(k=>k.startsWith('closer_')).map(k=>title({name:k.slice(7)})+'附近 '+v[k]+' 帧')
    return '<tr><td>'+title({name})+'</td><td>'+(v.within5pct||0)+' / '+(v.total||0)+'</td><td>'+(other.join('、')||'—')+'</td></tr>'
 }).join('')
 const tilt=Object.entries(d.tilt.new).map(([name,v])=>'<tr><td>'+title({name})+'</td><td>'+v.hit+' / '+v.tilted+'</td><td>'+v.falseTilt+'</td><td>'+degrees(v.axisWhileTilted)+'</td></tr>').join('')
 const stat=(label,value)=>'<tr><td>'+label+'</td><td>'+value+'</td></tr>'
 const event=(label,y)=>'<tr><td>'+label+'</td><td>'+y.tp+'</td><td>'+y.fp+'</td><td>'+y.fn+'</td><td>'+percent(y.f1,1)+'</td></tr>'
 const hits=new Set(d.iou30.matches.map(x=>x[0])),strong=new Set(d.iou50.matches.map(x=>x[0]))
 const jump=doc.events.map((e,i)=>'<button data-go="'+i+'" class="'+(strong.has(i)?'on':hits.has(i)?'loose':'')+'">'+(i+1)+'</button>').join('')
 show('<h2>冻结后对比</h2><small>'+d.sequence+' · '+(current==='dev'?'开发片':current==='hold'?'新盲测':current==='new'?'回归 E':current==='test'?'回归 D':current==='fresh'?'回归 C':'回归 B')+'</small>'+
 '<section class="primary"><small>位置 &lt; 5 cm 且旋转 &lt; 15°</small><h2>'+percent(d.joint.v43.angle15,d.possible)+' → '+percent(d.joint.v44.angle15,d.possible)+'</h2>V4.3 → V4.4 主解 · 全部 '+d.possible+' 个物体帧</section>'+
 (current==='hold'?'<p>盲测片的初始 SfM 仅注册 28 / 295 帧。求解器锁定后，两版统一启用已有的约束重建，注册 294 帧。两版结果冻结后才获取 GT。</p>':'')+
 '<h3>同片对照 · V4.3 → V4.4</h3><table>'+
 stat('三维中位误差',mm(base.raw)+' → '+mm(d.raw))+
 stat('共同帧误差',mm(d.common.old)+' → '+mm(d.common.new))+
 stat('覆盖率',percent(base.covered,base.possible)+' → '+percent(d.covered,d.possible))+
 stat('误差 < 5 cm¹',percent(base.within50,base.possible)+' → '+percent(d.within50,d.possible))+
 stat('旋转中位误差',degrees(base.rotation)+' → '+degrees(d.rotation))+
 stat('共同帧旋转',degrees(d.sources.common.old.full)+' → '+degrees(d.sources.common.new.full))+
 stat('旋转 P95',degrees(base.rotation,'p95')+' → '+degrees(d.rotation,'p95'))+
 stat('运动 F1 · IoU 0.3',percent(base.iou30.f1,1)+' → '+percent(d.iou30.f1,1))+
 '</table><p>¹ 分母为全部有效 GT 物体帧，缺测也算未达标。共同帧要求两版均有同一物体的位置。旋转按完整三轴评估，未消除对称性。两版只按相机中心对齐，保持位置不计分。</p>'+
 '<h3>6DoF 同时达标</h3><table>'+
 stat('位置 &lt; 5 cm，旋转 &lt; 15°',d.joint.v43.angle15+' → '+d.joint.v44.angle15)+
 stat('位置 &lt; 5 cm，旋转 &lt; 30°',d.joint.v43.angle30+' → '+d.joint.v44.angle30)+
 '</table><p>主指标 · 分母为全部 '+d.joint.possible+' 个有效 GT 物体帧。只计同一帧位置和完整三轴旋转同时满足的次数。缺测和保持均不达标，未消除对称性。</p>'+
 '<h3>半转复核 · 独立实验</h3><p>依次是 V4.3、V4.4 主解、复核。每列统计帧数。大角误差指相对 GT 超过 150°，可能连续多帧朝错方向。</p><table><tr><th>物体</th><th>同时达标</th><th>大角误差</th></tr>'+
 [...o.rows,{name:'合计'}].map(r=>{
   const cells=[d.joint.v43,d.joint.v44,d.alternate].map(g=>r.uid?g.objects[r.name]:g)
   return '<tr><td>'+title(r)+'</td>'+['angle15','flip'].map(k=>'<td>'+cells.map(x=>x?.[k]??0).join(' / ')+'</td>').join('')+'</tr>'
 }).join('')+'</table><p>在两版均有定位的帧中，大角误差从 '+d.joint.paired.v43.flip+' 帧变为 '+d.joint.paired.v44.flip+' 帧。复核不参与主解选择。</p>'+
 '<h3>置信度与实际表现</h3><table><tr><th>主解分值</th><th>有定位</th><th>同时达标率</th></tr>'+d.joint.confidence.map((c,i)=>'<tr><td>'+['低于 30','30 至不足 60','60 及以上'][i]+'</td><td>'+c.n+'</td><td>'+percent(c.angle15,c.n)+'</td></tr>').join('')+'</table>'+
 '<section><strong>物体识别与三维定位</strong><table>'+
 stat('识别命中 / 官方记录',o.tp+' / '+n)+stat('误认 / 漏认',o.fp+' / '+o.fn)+
 stat('直接观测覆盖',percent(d.observed,d.possible))+stat('含短时插值覆盖',percent(d.covered,d.possible))+
 stat('中心误差中位数',mm(d.raw))+stat('中心误差 P95',mm(d.raw&&{median:d.raw.p95}))+stat('仅直接观测',mm(d.direct))+stat('全局尺度校正后',mm(d.aligned))+
 stat('相机中心误差中位数',mm(d.camera))+'</table></section>'+
 '<p>用相机中心拟合全片共享的旋转和平移。主误差保留预测尺度，另列允许整体缩放后的结果。误差仅统计可配对的位置。覆盖率分母含未检出的对象。</p>'+
 '<table><tr><th>物体</th><th>覆盖</th><th>三维中心</th><th>框中心</th><th>旋转</th></tr>'+
 o.rows.map(r=>'<tr><td>'+title(r)+'</td><td>'+percent(r.covered,r.samples)+'</td><td>'+mm(r.raw)+'</td><td>'+(imageErrors[r.uid]?imageErrors[r.uid].median+'%':'—')+'</td><td>'+degrees(r.rotation)+'</td></tr>').join('')+'</table>'+
 '<p>表中为中位误差。框中心是冻结后补查的二维距离，占图像宽度的比例，仅计直接观测且官方框中心在画内的样本。</p>'+
 (o.false.length?'<p>误认物体　'+o.false.map(name=>title({name})).join('、')+'</p>':'')+
 '<h3>有可见框时的定位覆盖</h3><table><tr><th>物体</th><th>可见帧</th><th>有位置</th><th>丢失 / 新增</th></tr>'+visibleRows+'</table><p>补充对照 · V4.3 → V4.4。只取官方框中心在图内、可见比例至少 25% 的采样帧。丢失指仅旧版有位置，新增指仅新版有位置。有位置不保证准确。</p>'+
 '<h3>定位来源</h3><table><tr><th>状态</th><th>物体帧</th><th>中位误差</th><th>小于 5 cm</th></tr>'+sourceRows+'</table><p>只统计 GT 可配对的物体帧。跟踪与插值通常发生在更难的画面，三组样本不同。</p>'+
 diagnostic()+gapTable+handCheck+'<h3>身份跟踪检查</h3>'+recheck+'<table><tr><th>物体</th><th>框中心接近</th><th>偏向其他目标</th></tr>'+errors+'</table>'+
 '<p>有检测或视频跟踪且官方框中心可见时，检查中心距离是否小于画宽的 5%。距离超标时，标出落在其他物体框中心附近的次数。物体重叠也会影响判断。</p>'+
 '<h3>明显倾斜时的方向</h3><table><tr><th>物体</th><th>命中 / 全部</th><th>误报</th><th>轴误差</th></tr>'+tilt+'</table>'+
 '<p>模型 +Y 轴偏离该物体 GT 典型方向至少 35°，记为倾斜。末列是 GT 倾斜且有预测时的轴向误差中位数。即使检测到倾斜，也可能倒向相反方向。</p>'+
 (rotationRows?'<h3>同一批倾斜帧的轴误差</h3><table><tr><th>物体</th><th>帧数</th><th>V4.3</th><th>V4.4</th></tr>'+rotationRows+'</table><p>两版都有预测且 GT 明显倾斜时，轴误差小于 30° 的帧数从 '+d.sources.common.old.under30+' 变为 '+d.sources.common.new.under30+'，共 '+d.sources.common.new.direction.n+' 个物体帧。</p>':'')+
 (bearingRows?'<h3>倒向哪一边？</h3><table><tr><th>物体</th><th>共同帧</th><th>偏差 &lt;30°</th><th>偏差 &gt;90°</th></tr>'+bearingRows+'</table><p>补充诊断 · V4.3 → V4.4。把模型轴投影到垂直于典型方向的平面，比较投影朝向。GT 明显倾斜的共同帧中，两版分别判出 '+d.bearing.common.old.detected+' 和 '+d.bearing.common.new.detected+' 帧明显倾斜。其余帧不计入任一角度档。这个指标无法判断液体是否倒入了杯中。</p>':'')+
 '<h3>交互候选与物体运动区间</h3><p>自动提取 '+d.proposals+' 段，官方轨迹推导出 '+d.reference+' 个运动区间。</p>'+
 '<table><tr><th>时间 IoU</th><th>命中</th><th>多报</th><th>漏报</th><th>F1</th></tr>'+event('≥ 0.3',d.iou30)+event('≥ 0.5',d.iou50)+'</table>'+
 '<p>只有同一物体的时间交并比达到阈值才可一对一配对。运动区间以中心速度与位移阈值推导，不能核实手别、目的、原地转动或机器人抓取成功。</p>'+
 '<h3>按候选编号回看</h3><p>绿色命中 0.5 档，黄色仅命中 0.3 档，灰色未匹配。点击编号回到对应片段。</p><div id="jump">'+jump+'</div>'+
 '<small>冻结时间（UTC） '+doc.freeze.utc+'<br>预测 SHA-256　'+doc.freeze.files['tracks.npz']+'</small>'+
 '<p><a href="comparison.json">完整指标数据</a> · <a href="'+repo+'/records">冻结清单</a></p>')
 $('jump').onclick=e=>{if(e.target.dataset.go!==undefined){dialog.close();go(Number(e.target.dataset.go))}}
 }catch(e){show('<h2>评测暂不可用</h2><p>'+e.message+'</p>')}
}
