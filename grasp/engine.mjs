export const dt=.002
export const mass=[.24,.16,.32,.37,.14,.46]
export const labels=['番茄酱罐','芝士罐','果汁盒','牛奶盒','黑杯','水壶']
const clip=(x,a=0,b=1)=>Math.max(a,Math.min(b,x))
const smooth=x=>clip(x)**2*(3-2*clip(x))
const mix=(a,b,t)=>a+(b-a)*t
export function task(trials,idx){
 const {i,start,end,path}=trials.events[idx], [w,d,h]=trials.size[i]
 const box=i===2||i===3
 const support=r=>.5*(Math.abs(Math.cos(r))*h+Math.abs(Math.sin(r))*d)
 const first=path[0],last=path.at(-1)
 const angle0=Math.round(first[3]*2/Math.PI)*Math.PI/2
 const angle1=Math.round(last[3]*2/Math.PI)*Math.PI/2
 const low=support(angle0),high=support(angle1)
 const centers=path.map((p,k)=>{
   const u=k/(path.length-1),s=smooth(u)
   const theta=p[3]-mix(first[3]-angle0,last[3]-angle1,s)
   const dz=p[2]-mix(first[2],last[2],s)
   return [p[0]-first[0],p[1]-first[1],Math.max(support(theta)+.082,mix(low,high,s)+dz),theta]
 })
 // Resample the frozen estimate for the wrist, with clearance over one flat table.
 const filtered=centers.map((p,i)=>p.map((v,j)=>{
   let sum=0
   for(let k=-4;k<=4;k++)sum+=(5-Math.abs(k))*centers[clip(i+k,0,centers.length-1)][j]
   return sum/25
 }))
 const duration=Math.max(1.25,(end-start)/30*1.18)
 const phases=[.32,.68,1.18,2.18,2.18+duration,2.78+duration,3.12+duration,3.65+duration]
 function goal(t){
   let phase=phases.findIndex(x=>x>t)
   if(phase<0)phase=7
   const local=(t-(phases[phase-1]||0))/(phases[phase]-(phases[phase-1]||0))
   const a=smooth(local)
   const u=clip((t-2.18)/duration),k=u*(filtered.length-1),j=Math.floor(k)
   const p=filtered[j].map((v,m)=>mix(v,filtered[Math.min(j+1,filtered.length-1)][m],k-j))
   let xyzr
   if(phase<4)xyzr=[0,0,low+(phase===0?.055*(1-a):phase===1?0:phase===2?.1*a:.1),angle0]
   else if(phase===4){
     const t0=smooth(u/.18),t1=smooth((u-.82)/.18)
     xyzr=p.map((v,m)=>mix(mix([0,0,low+.10,angle0][m],v,t0),[last[0]-first[0],last[1]-first[1],high+.10,angle1][m],t1))
   }else xyzr=[last[0]-first[0],last[1]-first[1],high+(phase===5?.10*(1-a):phase===6?0:.085*a),angle1]
   return {phase,xyzr,close:phase===0?0:phase===1?a:phase<6?1:phase===6?1-a:0,src:mix(start,end,u)/30}
 }
 return {i,idx,low,high,w,d,h,angle0,angle1,box,phases,goal,total:phases.at(-1),mass:mass[i]}
}
function xml(a,mu,offset,kg){
 const {w,d,h,low,angle0,box}=a
 const finger=s=>'<body pos="'+s*.005+' 0 0" gravcomp="1"><joint type="slide" name="f'+s+'" axis="'+s+' 0 0" range=".004 .091"/><geom name="pad'+s+'" type="box" size=".005 .023 .022" mass=".075" friction="'+mu+' .012 .0002" priority="1" condim="4"/></body>'
 return '<mujoco><option gravity="0 0 -9.81" iterations="40" timestep=".002" integrator="implicitfast" cone="elliptic" impratio="8"/>'+
 '<default><geom solref=".006 1" solimp=".96 .995 .001"/><motor ctrllimited="true" ctrlrange="-350 350"/></default>'+
 '<worldbody><geom type="plane" size="1 1 .02" friction=".63 .006 .0002"/>'+
 '<body gravcomp="1"><joint name="x" type="slide" axis="1 0 0"/><joint name="y" type="slide" axis="0 1 0"/><joint name="z" type="slide" axis="0 0 1"/><joint name="r" axis="1 0 0"/>'+
 '<inertial pos="0 0 0" mass="1.15" diaginertia=".012 .012 .012"/>'+finger(-1)+finger(1)+'</body>'+
 '<body pos="'+offset+' 0 '+low+'" quat="'+Math.cos(angle0/2)+' '+Math.sin(angle0/2)+' 0 0"><freejoint/>'+
 '<geom name="item" mass="'+kg+'" type="'+(box?'box':'cylinder')+'" size="'+[w/2,...(box?[d/2]:[]),h/2].join(' ')+'"/></body></worldbody>'+
 '<actuator>'+['x','y','z','r','f-1','f1'].map(j=>'<motor joint="'+j+'"/>').join('')+'</actuator></mujoco>'
}
export function simulate(mj,a,{mu=.65,gap=4,offset=0,boost=0,kg=a.mass,record=true}={}){
 const m=mj.MjModel.from_xml_string(xml(a,mu,offset/1000,kg))
 const d=new mj.MjData(m),buf=new mj.DoubleBuffer(6),frames=[]
 const q=d.qpos,v=d.qvel,ctrl=d.ctrl
 const open=a.w/2+.022
 q.set([...a.goal(0).xyzr,open,open])
 const initial=[q[6],q[7],q[8]]
 let minZ=Infinity,maxZ=0,peak=0,good=0,tests=0,run=0,longest=0,slip=0,travel=0,covered=0,first=null
 let previous=a.goal(0).xyzr,aborted=false,onTable=false,free=false
 try{
 for(let k=0;k<=Math.ceil(a.total/dt);k++){
   const t=k*dt
   let {phase,xyzr,close,src}=a.goal(t)
   if(phase===4&&good!==tests)aborted=true
   if(aborted){
     xyzr=[0,0,a.low+.10,a.angle0]
     close=1-smooth((t-2.18)/.25)
     src=a.goal(0).src
   }
   for(let j=0;j<4;j++){
     const kp=j===3?115:16500,kd=j===3?2.35:257
     ctrl[j]=kp*(xyzr[j]-q[j])+kd*((xyzr[j]-previous[j])/dt-v[j])
   }
   previous=xyzr
   const desired=mix(open,a.w/2+(gap/2-1.5)*.001,close)
   // A bounded squeeze on the two slide motors only, never a wrench on the object.
   const extra=boost*smooth((close-.71)/.29)
   for(let j=4;j<6;j++)ctrl[j]=clip(2000*(desired-q[j])-20*v[j]-extra,-30,30)
   mj.mj_step(m,d)
   const f=[0,0],points=[null,null],strong=[0,0]
   let ground=false
   const save=record&&k%10===0
   const list=d.contact
   for(let n=0;n<d.ncon;n++){
     const c=list.get(n),g=c.geom1===3?c.geom2:c.geom2===3?c.geom1:-1
     if(g>=0){
       mj.mj_contactForce(m,d,n,buf)
       const normal=buf.GetView()[0]
       if(g===0)ground||=normal>.05
       else if(g===1||g===2){
         f[g-1]+=normal
         if(save&&normal>strong[g-1]&&normal>.05){
           strong[g-1]=normal;points[g-1]=Array.from(c.pos)
         }
       }
     }
     c.delete()
   }
   list.delete()
   const dual=f[0]>.2&&f[1]>.2
   onTable=ground;free=f[0]<.05&&f[1]<.05
   if(dual&&first===null)first=t
   const lift=q[8]-initial[2]
   const drift=Math.hypot(q[6]-q[0],q[7]-q[1],q[8]-q[2])
   const held=dual&&!ground&&lift>=.07&&drift<.03
   if(phase===3){
     tests++;if(held)good++
     minZ=Math.min(minZ,lift);run=held?run+1:0;longest=Math.max(longest,run)
   }
   if(phase===4){travel++;if(dual&&!ground&&drift<.03)covered++}
   if(phase===3||phase===4)slip=Math.max(slip,drift)
   if(phase<6){maxZ=Math.max(maxZ,lift);peak=Math.max(peak,...f)}
   if(save)frames.push({t,src,phase:aborted?8:phase,q:Array.from(q),f,points,dual,ground,lift,extra,drift})
   if(aborted&&t>2.80)break
 }
 if(!Array.from(q).every(Number.isFinite)||(!aborted&&d.time<a.total-.01))throw Error('Simulation diverged')
 const last=a.goal(a.total).xyzr
 const placement=Math.hypot(q[6]-last[0],q[7]-last[1],q[8]-a.high)
 const stable=good===tests&&tests>0,carried=covered===travel&&travel>0
 const released=!aborted&&onTable&&free&&Math.hypot(...Array.from(v.slice(6,9)))<.05&&placement<.035
 return {frames,stable,carried,released,success:stable&&carried&&released,hold:longest*dt,
         minZ,maxZ,first,peak,slip,placement,cover:covered/travel}
 }finally{buf.delete();d.delete();m.delete()}
}
