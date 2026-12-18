import * as T from 'three'
import {OrbitControls} from '../OrbitControls.js'
const V=T.Vector3
export function stage(el,meta,parts,buffer,D){
 const scene=new T.Scene(), camera=new T.PerspectiveCamera(35,1,.018,40)
 camera.up.set(0,0,1)
 const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'})
 const mobile=matchMedia('(pointer:coarse)').matches
 renderer.setPixelRatio(Math.min(devicePixelRatio,mobile?1.4:1.8))
 renderer.shadowMap.enabled=true
 renderer.shadowMap.type=T.PCFShadowMap
 scene.background=new T.Color(0xdce3e2)
 scene.fog=new T.Fog(0xdce3e2,2.9,6)
 el.append(renderer.domElement)
 const orbit=new OrbitControls(camera,renderer.domElement)
 orbit.minDistance=.33;orbit.maxDistance=3.8;orbit.maxPolarAngle=1.54
 const bot=new T.Group(),bones=new T.Group(),paths=new T.Group()
 scene.add(bot,bones,paths)
 const mat=c=>new T.MeshStandardMaterial({color:c,roughness:.68})
 function mesh(parent,geo,m,x=0,y=0,z=0){
   let a=new T.Mesh(geo,m.isMaterial?m:mat(m))
   a.position.set(x,y,z);a.castShadow=a.receiveShadow=true;parent.add(a);return a
 }
 const box=(p,c,w,d,h,...xyz)=>mesh(p,new T.BoxGeometry(w,d,h),c,...xyz)
 function cyl(p,c,r,h,...xyz){
   const a=mesh(p,new T.CylinderGeometry(r,r,h,40),c,...xyz);a.rotation.x=Math.PI/2;return a
 }
 scene.add(new T.HemisphereLight(0xf6fdff,0xe0decf,1.86))
 const key=new T.DirectionalLight(0xfff4e6,2.25)
 key.position.set(2.1,1.6,4);key.target.position.set(.18,0,.58);scene.add(key,key.target)
 key.castShadow=true
 Object.assign(key.shadow.camera,{left:-1.15,right:1.15,bottom:-1.15,top:1.15,near:.2,far:7})
 key.shadow.mapSize.setScalar(mobile?512:1024);key.shadow.normalBias=.0016;key.shadow.bias=-.00025
 const rim=new T.DirectionalLight(0xe4f2ff,1.32);rim.position.set(-2,-3,2);scene.add(rim)
 const ground=mesh(scene,new T.PlaneGeometry(25,25),0xcdd6d4)
 ground.castShadow=false
 const grid=new T.GridHelper(10,80,0x879a9a,0x93a09e)
 grid.material.transparent=true;grid.material.opacity=.25;grid.rotation.x=Math.PI/2;grid.position.z=.001;scene.add(grid)
 const steel=mat(0x324342),wood=mat(0xc69362)
 box(scene,wood,.361,.72,.032,.35,0,.764)
 box(scene,steel,.326,.68,.022,.35,0,.737)
 for(const x of [.208,.492])for(const y of [-.312,.312])box(scene,steel,.031,.031,.73,x,y,.365)
 // Same world-space vertices and triangle winding as the MuJoCo assets.
 const grain=document.createElement('canvas')
 grain.width=512;grain.height=256
 const ink=grain.getContext('2d')
 ink.fillStyle='#d19a70';ink.fillRect(0,0,512,256)
 for(let i=0;i<520;i++){
   ink.strokeStyle=i%3?'#66290318':'#ffd8a238'
   ink.lineWidth=.38+(i%6)*.11
   ink.beginPath()
   for(let x=0;x<=512;x+=4){
     const y=i/2+2*Math.sin(x*Math.PI/128+i*.04)+Math.sin(i*3.5+x*Math.PI/32)
     ink.lineTo(x,y)
   }
   ink.stroke()
 }
 for(let y=0;y<256;y+=64){
   ink.fillStyle='#58260f69';ink.fillRect(0,y,512,1.8)
 }
 const texture=new T.CanvasTexture(grain)
 texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.colorSpace=T.SRGBColorSpace
 const oak=new T.MeshStandardMaterial({map:texture,roughness:.72})
 const walnut=oak.clone();walnut.color.set(0xc19c87)
 const c=Math.cos(meta.rack.yaw),sn=Math.sin(meta.rack.yaw)
 for(const part of meta.rack.solids){
   const post=part.kind==='post'
   const geo=new T.BufferGeometry()
   geo.setAttribute('position',new T.Float32BufferAttribute(part.vertices.flat(),3))
   geo.setAttribute('uv',new T.Float32BufferAttribute(part.vertices.flatMap(([x,y,z])=>
     post?[z*2.6,5.8*(x+y)]:[(x*c+y*sn)*2.2,(-x*sn+y*c+z*.55)*5]),2))
   const g=geo.setIndex(part.indices).toNonIndexed()
   g.computeVertexNormals()
   mesh(scene,g,post?walnut:oak).name="rack"
 }
 const bodies=Array.from({length:45},()=>{let a=new T.Group();bot.add(a);return a})
 const materials=[mat(0x1c262d),mat(0xdce3e7)]
 materials[0].metalness=.23;materials[1].metalness=.32
 let offset=0
 for(const [id,name,n,f,light] of parts){
   let g=new T.BufferGeometry()
   g.setAttribute('position',new T.BufferAttribute(new Float32Array(buffer,offset,n*3),3))
   offset+=n*12
   g.setIndex(new T.BufferAttribute(new Uint16Array(buffer,offset,f*3),1))
   offset+=f*6+(f%2)*2
   g.computeVertexNormals()
   mesh(bodies[id],g,materials[light])
 }
 const palette=[0xdc4435,0x92ae47,0xff961f,0xe976ae,0x293236,0x91afab]
 function label(g,i,x,z){
   const canvas=document.createElement('canvas');canvas.width=256;canvas.height=144
   const ctx=canvas.getContext('2d')
   ctx.fillStyle='#fffbe6';ctx.fillRect(0,0,256,144)
   ctx.font='900 49px Arial';ctx.textAlign='center';ctx.fillStyle='#202c2a'
   ctx.fillText(['SAUCE','CHEESE','JUICE','MILK'][i],128,85)
   const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace
   const a=mesh(g,new T.PlaneGeometry(x*1.36,x*.76),new T.MeshBasicMaterial({map:tex}),x+.0005,0,z)
   a.rotation.set(Math.PI/2,Math.PI/2,0,'ZXY')
 }
 const props=meta.size.map(([w,d,h],i)=>{
   const g=new T.Group(),r=w/2,c=palette[i];scene.add(g)
   if(i<2){
     cyl(g,c,r,h-.004)
     for(const side of [-1,1])cyl(g,i===1&&side>0?0xe1be35:0xc3c4b9,r+.001,.005,0,0,side*(h/2-.0025))
     label(g,i,r,0)
   }else if(i<4){
     box(g,c,w,d,h-.026,0,0,-.013)
     const roof=mesh(g,new T.CylinderGeometry(.003,r*Math.SQRT2,.025,4),0xffeed6,0,0,h/2-.013)
     roof.geometry.rotateY(Math.PI/4);roof.rotation.x=Math.PI/2
     box(g,0xffeed6,w,.005,.008,0,0,h/2-.004)
     cyl(g,c,.012,.009,.011,-.017,h/2-.007)
     label(g,i,r,0)
   }else if(i===4){
     cyl(g,c,r,h-.004,0,0,-.002)
     cyl(g,0xfaf0d6,r+.001,.0034,0,0,h/2-.0023)
     cyl(g,0x443c34,r-.004,.002,0,0,h/2-.001)
   }else{
     cyl(g,c,r,h-.01,0,0,-.005)
     cyl(g,0xe4ebdc,r+.002,.0124,0,0,h/2-.0068)
     cyl(g,0x728e8a,r*.8,.005,0,0,h/2-.0025)
     box(g,c,.017,.014,.114,0,-.094,.065)
     for(const z of [.012,.118])box(g,c,.017,.049,.014,0,-.077,z)
   }
   return g
 })
 const marker=new T.Mesh(new T.SphereGeometry(.013,16,12),new T.MeshBasicMaterial({color:0xe43825,depthTest:false}))
 marker.renderOrder=6;marker.visible=false;scene.add(marker)
 const links=[0,1,1,2,2,3,3,4,0,5,5,6,6,7,7,8,5,9,9,10,10,11,11,12,9,13,13,14,14,15,15,16,13,17,17,18,18,19,19,20,17,0]
 const skeletons=[0x00ad9b,0xff7625].map(color=>{
   const g=new T.BufferGeometry(),p=new T.BufferAttribute(new Float32Array(63),3)
   g.setAttribute('position',p);g.setIndex(links)
   const line=new T.LineSegments(g,new T.LineBasicMaterial({color,depthTest:false}))
   const points=new T.Points(g,new T.PointsMaterial({color,size:.009,depthTest:false}))
   for(const a of [line,points]){a.frustumCulled=false;a.renderOrder=4;bones.add(a)}
   return p
 })
 bones.visible=paths.visible=false

 const pathsData=[0x1961c4,0xd2440c,0x1961c4,0xd2440c].map((color,j)=>{
   const g=new T.BufferGeometry(),attr=new T.BufferAttribute(new Float32Array(3*meta.rgbFrames),3)
   g.setAttribute('position',attr)
   const l=new T.Line(g,new T.LineBasicMaterial({color,depthTest:false,transparent:true,opacity:.95}))
   l.frustumCulled=false;l.renderOrder=j+2;paths.add(l)
   return {g,attr}
 })
 let tracked=null
 function overlay(refs,rgb,D,n,offset,row){
   const t=146*rgb
   if(bones.visible)skeletons.forEach((p,h)=>{
     p.array.set(refs.subarray(t+63*h,t+63*h+63));p.needsUpdate=true
     bones.children[h*2].visible=bones.children[h*2+1].visible=!!refs[t+144+h]
   })
   if(!paths.visible)return
   const targets=[row]
   if(row.peer!=null){
     const [i,a,b]=meta.events[row.peer]
     targets.push({i,a,b,ref:row.ref+a-row.a,finish:row.ref+b-row.a})
   }
   if(tracked!==row){
     tracked=row
     pathsData.forEach(({g})=>g.setDrawRange(0,0))
     targets.forEach(({i,a,b,ref},p)=>{
       for(let f=0;f<=b-a;f++){
         const j=(f+a)*146+126+3*i,k=(f+ref+offset)*389+315+7*i
         pathsData[2*p].attr.setXYZ(f,refs[j],refs[j+1],refs[j+2])
         pathsData[2*p+1].attr.setXYZ(f,D[k],D[k+1],D[k+2])
       }
       pathsData[2*p].g.setDrawRange(0,b-a+1)
     })
     pathsData.forEach(({attr})=>attr.needsUpdate=true)
   }
   targets.forEach(({ref,finish},p)=>pathsData[2*p+1].g.setDrawRange(0,Math.max(0,Math.min(n,finish)-ref+1)))
 }
 let dirty=true
 renderer.domElement.addEventListener('webglcontextrestored',()=>{dirty=true})
 function draw(D,k,alert){
   const set=(a,i)=>{a.position.fromArray(D,k+i*7);a.quaternion.fromArray(D,k+i*7+3)}
   bodies.forEach(set);props.forEach((a,i)=>set(a,45+i))
   marker.visible=alert
   if(alert)marker.position.fromArray(D,k+360)
   dirty=true
 }
 let mode=0
 for(const obj of scene.children)
   if(obj===ground||obj.isLight||obj.name==='rack'||obj===grid)obj.layers.enable(1)
 function viewpoint(i=mode){
   camera.layers.set(i===9?1:0)
   mode=i
   const [target,dir,span]=[
    [[.19,-.06,.87],[1.28,1.0,.88],1.28],
    [[.285,-.045,.947],[1,.52,.62],.82],
    [[.18,-.08,.83],[-.001,0,1],1.14],
    [[.325,-.07,.92],[-1,.32,.68],1.12],
    [[.15,-.06,.72],[1.15,.82,.54],1.72],
    [[.435,-.253,1.016],[1,.77,.35],.63],
    [[.28,-.16,1.015],[1,.47,.73],1.34],
    [[-.28,-.08,.68],[.55,1,.67],2.48],
    [[.08,-.56,.89],[.54,1,.32],.84],
    [[.08,-.56,.58],[.33,1,.31],1.60]
   ][i]
   orbit.target.set(...target)
   const dist=span/(2*Math.tan(camera.fov*Math.PI/360))*Math.max(1,.94/camera.aspect)
   camera.position.copy(orbit.target).addScaledVector(new V(...dir).normalize(),dist)
   orbit.update();dirty=true
 }
 orbit.addEventListener('change',()=>dirty=true)
 new ResizeObserver(()=>{
   const w=el.clientWidth,h=el.clientHeight
   if(!w||!h)return
   camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);viewpoint()
 }).observe(el)
 viewpoint()
 return {draw,bones,paths,overlay,viewpoint,bot,props,render(){if(dirty){renderer.render(scene,camera);dirty=false}}}
}
