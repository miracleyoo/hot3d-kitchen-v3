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
 camera.position.copy(focus).addScaledVector(dir.normalize(),radius*Math.max(1,1.12/camera.aspect))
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
function update(j){
 const active=doc.events.filter(e=>e.a<=j&&e.b>=j)
 $('event').value=String(eventIndex())
 let count=0
 for(let i=0;i<tracks.length;i++){
    const obj=doc.items[i],tr=tracks[i]
    tr.mesh.visible=!!obj.valid[j]
    tr.mesh.position.fromArray(obj.p[j])
    tr.mesh.material.opacity=obj.seenMask[j]?1:.45
    if(obj.seenMask[j])count++
    const pts=[]
    if($('trails').classList.contains('on')){
      for(let k=Math.max(1,j-23);k<=j;k++)if(obj.valid[k-1]&&obj.valid[k])pts.push(obj.p[k-1],obj.p[k])
    }
    drawLine(tr.trail,pts)
 }
 doc.hands[j].forEach((h,s)=>drawLine(hands[s],$('skeleton').classList.contains('on')&&valid(h[0])?links.flatMap(([a,b])=>[h[a],h[b]]):[]))
 $('caption').textContent=(active.map(e=>side(e.hand)+' · '+title(doc.items[e.i])).join(' / ')||'未提取到操作')+'　观测 '+count+'/'+tracks.length+' ›'
 ctx.clearRect(0,0,512,512)
 if(mode==='depth')ctx.drawImage(depth,j%20*128,Math.floor(j/20)*128,128,128,0,0,512,512)
 if(mode==='pose'){ctx.fillStyle='#12212a';ctx.fillRect(0,0,512,512)}
 ctx.lineWidth=3;ctx.font='bold 16px system-ui'
 doc.items.forEach((o,i)=>{
   if(!o.seenMask[j])return
   const [x,y,w,b]=o.boxes[j].map(u=>u*2)
   ctx.strokeStyle=color(i);ctx.strokeRect(x,y,w,b)
   ctx.font='bold 20px system-ui'
   ctx.fillStyle=color(i);ctx.fillText(title(o),x,Math.max(22,y-5))
 })
 if($('skeleton').classList.contains('on'))doc.uv[j].forEach((h,s)=>{
   if(!valid(h[0]))return
   ctx.strokeStyle=s?'#ffba76':'#76ffda';ctx.beginPath()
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
 radius=Math.min(3.3,Math.max(.68,quantile(loc.map(p=>new T.Vector3(...p).distanceTo(focus)),.92)*2.75))
 cloud=dots(points,.005,.32);scene.add(cloud);cloud.visible=$('env').classList.contains('on')
 const grid=new T.GridHelper(2.4,24,0x42605e,0x2a4447)
 grid.rotation.x=Math.PI/2;grid.material.transparent=true;grid.material.opacity=.45;scene.add(grid)
 tracks=assets.map((mesh,i)=>{
    scene.add(mesh)
    return {mesh,trail:line(color(i))}
 })
 hands=[line('#76ffda'),line('#ffba76')]
 $('uid').textContent=doc.freeze.sequence
 $('legend').replaceChildren(...data.items.map((o,i)=>{
   const s=document.createElement('span'),dot=document.createElement('i');dot.style.background=color(i);s.append(dot,title(o));return s
 }))
 for(const k of ['dev','blind','extra'])$(k).classList.toggle('on',key===k)
 $('event').replaceChildren(new Option('全片 · '+doc.events.length+' 个候选','-1'),...doc.events.map((e,j)=>new Option((j+1)+' / '+doc.events.length+'　'+side(e.hand)+' · '+title(doc.items[e.i])+' · '+(e.kind==='move'?'移位':'往返'),j)))
 $('seek').max=String(data.total/data.fps)
 if(key==='dev')video.src='../aria.mp4'
 else{video.removeAttribute('src');video.load()}
 layer(key==='dev'?'rgb':'depth')
 resize();home();timeline()
 const params=new URLSearchParams(location.search)
 if(params.get('run')===key&&params.has('event'))go(Number(params.get('event'))-1)
}
function start(k){openRun(k).catch(e=>{$('caption').textContent='加载失败 · '+e.message;console.error(e)})}
for(const key of ['dev','blind','extra'])$(key).onclick=()=>start(key)
$('home').onclick=home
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
 controls.update();renderer.render(scene,camera)
}
requestAnimationFrame(tick)
const query=new URLSearchParams(location.search).get('run')
start(['blind','extra'].includes(query)?query:'dev')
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
   const state=o.seenMask[j]?'观测':o.valid[j]?'插值':'缺测'
   return '<tr><td><i style="background:'+color(i)+'"></i> '+title(o)+'</td><td>'+state+'</td><td>'+(o.valid[j]?o.p[j].map(k=>Math.round(k*100)).join(' / '):'—')+'</td></tr>'
 })
 const details=doc.events.map((e,i)=>{
   if(e.a>j||e.b<j)return ''
   const pair=scores?.[current].iou30?.matches.find(m=>m[0]===i)
   return '<section><strong>#'+(i+1)+'　'+title(doc.items[e.i])+' · '+side(e.hand)+'</strong><br>'+fmt(e.a/doc.rate)+' – '+fmt(e.b/doc.rate)+'　'+(e.kind==='move'?'移位':'往返')+'<br>离起点最远 '+Math.round(e.reach*100)+' cm，净位移 '+Math.round(e.travel*100)+' cm<br>'+(!scores?'对比数据加载失败':scores[current].withheld?'官方未公开运动轨迹':pair?'与运动区间匹配，时间 IoU '+pair[2]:'未匹配同物体运动区间（IoU ≥ 0.3）')+'</section>'
 }).join('')
 show('<h2>当前观测</h2><small>'+fmt(t)+' · 原片帧 '+doc.frames[j]+'</small>'+details+
 '<h3>物体中心 · 厘米</h3><table><tr><th>对象</th><th>状态</th><th>X / Y / Z</th></tr>'+rows.join('')+'</table><p>使用估计主平面坐标系。匹配信息在预测冻结后计算，不参与轨迹、物体或手别预测。</p>')
}
const repo='https://github.com/miracleyoo/hot3d-recon/tree/main/rgb_v4'
$('method').onclick=()=>{
 if(!doc)return
 show('<h2>这段回放怎样生成？</h2>'+
 '<small>'+doc.freeze.sequence+'　·　'+doc.frames.length+' 个采样帧</small>'+
 '<p>这是从单目 RGB 提取的<strong>物体中心和交互候选</strong>。当前页面不执行机器人控制。物体沿估计中心平移，保持模型库默认方向，不能据此判断倾倒或旋转。</p>'+
 '<h3>画面图例</h3><p>拖动旋转视角，双指缩放。点右上角画面可放大。颜色框代表当前采样帧的物体观测，半透明模型是短时插值，长时间缺测会隐藏。点云由多帧深度叠加，可能留下移动物体的残影。网格是估计的主要平面。</p>'+
 '<p>薄荷色和橙色骨架分别表示估计的左右手。时间轴上排标左手，下排标右手，居中标双手。不同物体可同时操作。拖动时间轴或打开下方的候选列表跳转。</p>'+
 '<p>开发片提供 RGB 和深度切换。盲测页仅展示派生深度和检测，不公开原始新录像。深度由远到近从紫变黄。</p>'+
 '<h3>输入与边界</h3><p>MediaPipe 检测手，SAM 2.1 自动分割，DINOv2 在全部 33 个物体模型中检索。VGGT 估计相机与深度，物体模板尺寸和通用掌长先验给出尺度。用跨帧一致性、手指邻近和物体位移自动提取片段。全片离线处理，未使用逐帧 GT 或手写事件作为输入。</p>'+
 '<h3>各物体的直接观测</h3><table>'+doc.items.map((o,i)=>'<tr><td><i style="background:'+color(i)+'"></i> '+title(o)+'</td><td>'+o.seen+' 帧</td><td>'+Math.round(100*o.seen/doc.frames.length)+'%</td></tr>').join('')+'</table>'+
 '<p><a href="'+repo+'">源码与冻结记录</a> · <a href="../v311/">V3.11 历史版本</a></p>'+
 '<small>HOT3D © Meta Platforms Technologies, LLC. 来源 <a href="https://www.projectaria.com/datasets/hot3d/">Project Aria</a>。视频和派生点云依 CC BY-SA 4.0 分享。网格经居中、量化及贴图缩放，适用禁止出售的修订版 CC BY-SA 4.0。<a href="HOT3D-LICENSE.txt">许可全文</a> · <a href="../THREE.txt">Three.js</a></small>')
}
const percent=(a,b)=>b?(100*a/b).toFixed(1)+'%':'—'
const mm=s=>s?s.median.toFixed(1)+' mm':'—'
$('report').onclick=async()=>{
 if(!doc)return
 try{
 scores??=await load('comparison.json')
 const d=scores[current],o=d.objects,n=o.tp+o.fn
 if(d.withheld){
   show('<h2>盲测 A · 身份核对</h2><small>'+d.sequence+'</small><p>冻结后发现官方未公开这条片的物体位姿，轨迹表只有表头。仅依据官方物体清单核对身份。保留本次结果，另补测了盲测 B。</p>'+
   '<p>命中 <strong>'+o.tp+' / '+n+'</strong> 件，漏认 '+o.fn+' 件，误认 '+o.fp+' 件。提取 '+d.proposals+' 个交互候选，无法核对位置和时间区间。</p><table>'+
   o.rows.map(r=>'<tr><td>'+title(r)+'</td><td>'+(r.detected?'命中':'漏认')+'</td></tr>').join('')+
   o.false.map(name=>'<tr><td>'+title({name})+'</td><td>误认</td></tr>').join('')+
   '</table><p><a href="?run=extra">打开可评估轨迹的盲测 B</a></p><small>预测 SHA-256　'+doc.freeze.files['tracks.npz']+'</small>')
   return
 }
 const imageErrors=(await load('boxes.json'))[current]
 const stat=(label,value)=>'<tr><td>'+label+'</td><td>'+value+'</td></tr>'
 const event=(label,y)=>'<tr><td>'+label+'</td><td>'+y.tp+'</td><td>'+y.fp+'</td><td>'+y.fn+'</td><td>'+percent(y.f1,1)+'</td></tr>'
 const hits=new Set(d.iou30.matches.map(x=>x[0])),strong=new Set(d.iou50.matches.map(x=>x[0]))
 const jump=doc.events.map((e,i)=>'<button data-go="'+i+'" class="'+(strong.has(i)?'on':hits.has(i)?'loose':'')+'">'+(i+1)+'</button>').join('')
 show('<h2>冻结后对比</h2><small>'+d.sequence+' · '+(current==='dev'?'开发片':'盲测 B')+'</small>'+
 '<section><strong>物体识别与三维定位</strong><table>'+
 stat('识别命中 / 官方记录',o.tp+' / '+n)+stat('误认 / 漏认',o.fp+' / '+o.fn)+
 stat('直接观测覆盖',percent(d.observed,d.possible))+stat('含短时插值覆盖',percent(d.covered,d.possible))+
 stat('中心误差中位数',mm(d.raw))+stat('仅直接观测',mm(d.direct))+stat('全局尺度校正后',mm(d.aligned))+
 stat('相机中心误差中位数',mm(d.camera))+'</table></section>'+
 '<p>用相机中心拟合全片共享的旋转和平移。主误差保留预测尺度，另列允许整体缩放后的结果。误差仅统计可配对的位置。覆盖率分母含未检出的对象。</p>'+
 '<table><tr><th>物体</th><th>覆盖</th><th>三维中心</th><th>框中心</th></tr>'+
 o.rows.map(r=>'<tr><td>'+title(r)+'</td><td>'+percent(r.covered,r.samples)+'</td><td>'+mm(r.raw)+'</td><td>'+(imageErrors[r.uid]?imageErrors[r.uid].median+'%':'—')+'</td></tr>').join('')+'</table>'+
 '<p>表中为中位误差。框中心是冻结后补查的二维距离，占图像宽度的比例，仅计直接观测且官方框中心在画内的样本。</p>'+
 (o.false.length?'<p>误认物体　'+o.false.map(name=>title({name})).join('、')+'</p>':'')+
 '<h3>交互候选与物体运动区间</h3><p>自动提取 '+d.proposals+' 段，官方轨迹推导出 '+d.reference+' 个运动区间。</p>'+
 '<table><tr><th>时间 IoU</th><th>命中</th><th>多报</th><th>漏报</th><th>F1</th></tr>'+event('≥ 0.3',d.iou30)+event('≥ 0.5',d.iou50)+'</table>'+
 '<p>只有同一物体的时间交并比达到阈值才可一对一配对。运动区间以中心速度与位移阈值推导，不能核实手别、目的、原地转动或机器人抓取成功。</p>'+
 '<h3>按候选编号回看</h3><p>绿色命中 0.5 档，黄色仅命中 0.3 档，灰色未匹配。点击编号回到对应片段。</p><div id="jump">'+jump+'</div>'+
 '<small>冻结时间（UTC） '+doc.freeze.utc+'<br>预测 SHA-256　'+doc.freeze.files['tracks.npz']+'</small>'+
 '<p><a href="comparison.json">完整指标数据</a> · <a href="'+repo+'/records">冻结清单</a></p>')
 $('jump').onclick=e=>{if(e.target.dataset.go!==undefined){dialog.close();go(Number(e.target.dataset.go))}}
 }catch(e){show('<h2>评测暂不可用</h2><p>'+e.message+'</p>')}
}
