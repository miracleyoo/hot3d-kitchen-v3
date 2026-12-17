import * as T from 'three'
import {OrbitControls} from '../OrbitControls.js'
import {labels} from './engine.mjs'
const V=T.Vector3
export function render(el){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(35,1,.01,8)
 camera.up.set(0,0,1)
 const r=new T.WebGLRenderer({antialias:true})
 r.setPixelRatio(Math.min(2,devicePixelRatio));r.shadowMap.enabled=true
 el.appendChild(r.domElement)
 const orbit=new OrbitControls(camera,r.domElement)
 orbit.minDistance=.15;orbit.maxDistance=2.6;orbit.maxPolarAngle=1.54
 const group=p=>{const g=new T.Group();p.add(g);return g}
 function material(color,metalness=.08){return new T.MeshStandardMaterial({color,roughness:.52,metalness})}
 function mesh(parent,geo,mat,x=0,y=0,z=0){
   const m=new T.Mesh(geo,mat.isMaterial?mat:material(mat))
   m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;parent.add(m);return m
 }
 const box=(p,m,x,y,z,...pos)=>mesh(p,new T.BoxGeometry(x,y,z),m,...pos)
 function cylinder(p,m,rad,h,...pos){
   const a=mesh(p,new T.CylinderGeometry(rad,rad,h,56),m,...pos)
   a.rotation.x=Math.PI/2;return a
 }
 scene.background=new T.Color(0xd9e2df);scene.fog=new T.Fog(0xd9e2df,1.7,4)
 const fill=new T.HemisphereLight(0xfffefa,0xe2eeff,1.65);fill.position.set(0,0,1);scene.add(fill)
 const sun=new T.DirectionalLight(0xfff4df,2.25);sun.position.set(.68,-.38,1.6);scene.add(sun)
 sun.castShadow=true;sun.shadow.normalBias=.0007;sun.shadow.bias=-.00014
 Object.assign(sun.shadow.camera,{near:.1,far:3,left:-.85,right:.85,bottom:-.85,top:.85})
 sun.shadow.mapSize.set(1024,1024)
 const rim=new T.DirectionalLight(0xe1f5ff,1.1);rim.position.set(-1,1,.55);scene.add(rim)
 mesh(scene,new T.PlaneGeometry(10,10),0xd3dedb,0,0,-.0003)
 const grid=new T.GridHelper(5,100,0x8a9e98,0xa8bdb9)
 grid.rotation.x=Math.PI/2;grid.material.transparent=true;grid.material.opacity=.48;scene.add(grid)
 const wrist=group(scene),metal=material(0xa7b9c3,.52),body=material(0x21313b,.32),rubber=material(0x152027),teal=material(0x228774)
 const head=group(wrist)
 box(head,body,.214,.057,.04)
 box(head,metal,.17,.059,.024,0,0,.004)
 box(head,teal,.057,.061,.026,0,0,.004)
 cylinder(head,body,.03,.012,0,0,.026)
 cylinder(head,metal,.024,.026,0,0,.043)
 cylinder(head,body,.019,.014,0,0,.06)
 for(let i=-3;i<=3;i++)box(head,0xc1edd6,.003,.002,.01,i*.006,-.031,.004)
 const fingers=[-1,1].map(s=>{
   const g=group(wrist)
   const pad=box(g,rubber,.010,.046,.044,s*.005,0,0)
   const stem=box(g,metal,.012,.032,1,s*.016,0,0)
   const slide=box(g,body,.031,.051,.021,s*.012,0,0)
   const jaw=box(g,body,.014,.043,.043,s*.017,0,0)
   for(const z of [-.012,.012]){
     const bolt=cylinder(g,metal,.003,.003,s*.017,-.022,z);bolt.rotation.x=Math.PI/2
   }
   return {g,pad,stem,slide,jaw}
 })
 const markers=[0,1].map(()=>{
   const m=mesh(scene,new T.SphereGeometry(.0055,18,12),new T.MeshBasicMaterial({color:0x00ff98,depthTest:false}))
   m.renderOrder=5;m.castShadow=false;return m
 })
 const obj=group(scene)
 const path=new T.Line(new T.BufferGeometry(),new T.LineDashedMaterial({color:0x096b5f,dashSize:.011,gapSize:.007,transparent:true,opacity:.84}))
 scene.add(path)
 let center=new V(),span=.55,dirty=true
 function home(){
   orbit.target.copy(center)
   camera.position.copy(center).addScaledVector(new V(.39,-1,.53).normalize(),span/(.63*Math.min(.99,camera.aspect)))
   orbit.update();dirty=true
 }
 function configure(a){
   for(const child of [...obj.children]){
     child.geometry.dispose();child.material.map?.dispose();child.material.dispose();obj.remove(child)
   }
   const {i,w,d,h}=a,z=h/2+.062
   head.position.z=z
   for(const {stem,slide} of fingers){
     stem.scale.z=z-.03;stem.position.z=stem.scale.z/2;slide.position.z=z-.027
   }
   const palette=[0xd34c39,0x95b353,0xff932c,0xe089ae,0x31393d,0x5e9f96],c=palette[i]
   if(a.box){
     box(obj,c,w,d,h)
     box(obj,0xffedd1,w+.0001,d+.0001,.026,0,0,h/2-.013)
   }else{
     cylinder(obj,c,w/2,h)
     for(const s of [-1,1])cylinder(obj,i===1&&s>0?0xf0b433:0xc2cbcc,w/2+.0003,.003,0,0,s*(h/2-.0015))
     if(i===4)cylinder(obj,0x26302e,w/2-.003,.001,0,0,h/2+.0004)
   }
   const tex=document.createElement('canvas');tex.width=384;tex.height=152
   const ctx=tex.getContext('2d')
   ctx.fillStyle='#fffaea';ctx.fillRect(0,0,384,152)
   ctx.font='bold 64px sans-serif';ctx.textAlign='center';ctx.fillStyle='#263133';ctx.fillText(labels[i],192,99)
   const texture=new T.CanvasTexture(tex);texture.colorSpace=T.SRGBColorSpace
   const label=mesh(obj,new T.PlaneGeometry(w*.76,w*.302),new T.MeshBasicMaterial({map:texture}),0,-d/2-.0007,0)
   label.rotation.x=Math.PI/2
   const line=Array.from({length:200},(_,j)=>new V(...a.goal(a.total*j/199).xyzr.slice(0,3)))
   path.geometry.dispose();path.geometry=new T.BufferGeometry().setFromPoints(line);path.computeLineDistances()
   const b=new T.Box3().setFromPoints(line),sz=b.getSize(new V())
   center=b.getCenter(new V());center.z=(b.max.z+z+.05)/2-.014
   span=Math.max(.46,b.max.z+z+.16,sz.x+.32,sz.y+.28)
   home()
 }
 function show(frame){
   const {q,points}=frame
   wrist.position.fromArray(q);wrist.rotation.x=q[3]
   obj.position.fromArray(q,6);obj.quaternion.set(q[10],q[11],q[12],q[9])
   for(let j=0;j<2;j++){
     fingers[j].g.position.x=(j?1:-1)*q[4+j]
     markers[j].visible=!!points[j]&&frame.f[j]>.2
     if(points[j])markers[j].position.fromArray(points[j])
   }
   dirty=true
 }
 orbit.addEventListener('change',()=>dirty=true)
 new ResizeObserver(()=>{
   const w=el.clientWidth,h=el.clientHeight
   if(w*h===0)return
   camera.aspect=w/h;camera.updateProjectionMatrix();r.setSize(w,h);home()
 }).observe(el)
 return {home,show,configure,toggle(){path.visible=!path.visible;dirty=true;return path.visible},draw(){if(dirty){r.render(scene,camera);dirty=false}}}
}
