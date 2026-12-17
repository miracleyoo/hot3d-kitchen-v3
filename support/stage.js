import * as T from 'three'
import {OrbitControls} from '../OrbitControls.js'
const V=T.Vector3
export function stage(el,meta,parts,buffer,D){
 const scene=new T.Scene(), camera=new T.PerspectiveCamera(35,1,.018,40)
 camera.up.set(0,0,1)
 const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'})
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.8))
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
 key.shadow.mapSize.set(1024,1024);key.shadow.normalBias=.0016;key.shadow.bias=-.00025
 const rim=new T.DirectionalLight(0xe4f2ff,1.32);rim.position.set(-2,-3,2);scene.add(rim)
 const ground=mesh(scene,new T.PlaneGeometry(25,25),0xcdd6d4)
 ground.castShadow=false
 const grid=new T.GridHelper(10,80,0x879a9a,0x93a09e)
 grid.material.transparent=true;grid.material.opacity=.25;grid.rotation.x=Math.PI/2;grid.position.z=.001;scene.add(grid)
 const steel=mat(0x324342),wood=mat(0xc69362)
 box(scene,wood,.361,.72,.032,.35,0,.764)
 box(scene,steel,.326,.68,.022,.35,0,.737)
 for(const x of [.208,.492])for(const y of [-.312,.312])box(scene,steel,.031,.031,.73,x,y,.365)
 for(const z of [.74,1.015])box(scene,wood,.24,.205,.014,.083,-.55,z-.007)
 for(const x of [-.026,.192])for(const y of [-.64,-.46])box(scene,steel,.014,.014,1.025,x,y,.5125)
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
 const trails=palette.map(color=>{
   const g=new T.BufferGeometry()
   const p=new T.BufferAttribute(new Float32Array(121*3),3)
   g.setAttribute('position',p)
   const line=new T.Line(g,new T.LineBasicMaterial({color,depthTest:false}))
   line.frustumCulled=false;line.renderOrder=3;paths.add(line);return p
 })
 let dirty=true
 function draw(t){
   const idx=t*meta.stride
   bodies.forEach((a,i)=>{a.position.fromArray(D,idx+i*7);a.quaternion.fromArray(D,idx+i*7+3)})
   props.forEach((a,i)=>{
     let k=idx+315+i*4
     a.position.fromArray(D,k);a.rotation.x=D[k+3]
     if(paths.visible){
       const p=trails[i]
       for(let j=0;j<=120;j++){
         const x=Math.max(0,t-j)*meta.stride+315+i*4
         p.setXYZ(j,D[x],D[x+1],D[x+2])
       }
       p.needsUpdate=true
     }
   })
   skeletons.forEach((p,i)=>{let j=idx+339+i*63;p.array.set(D.subarray(j,j+63));p.needsUpdate=true})
   dirty=true
 }
 let mode=0
 function viewpoint(i=mode){
   mode=i
   const [target,dir,span]=[
    [[.19,-.06,.87],[1.28,1.0,.88],1.28],
    [[.285,-.045,.947],[1,.52,.62],.82],
    [[.18,-.08,.83],[-.001,0,1],1.14],
    [[.325,-.07,.92],[-1,.32,.68],1.12],
    [[.15,-.06,.72],[1.15,.82,.54],1.72],
    [[.435,-.253,1.016],[1,.77,.35],.63],
    [[.28,-.16,1.015],[1,.47,.73],1.34]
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
 return {scene,props,box,invalidate(){dirty=true},draw,viewpoint,bot,bones,paths,render(){if(dirty){renderer.render(scene,camera);dirty=false}}}
}
