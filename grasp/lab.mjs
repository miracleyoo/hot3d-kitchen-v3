import load from './mujoco.mjs'
import {task,simulate,labels} from './engine.mjs'
import {render} from './render.mjs'
const $=id=>document.getElementById(id),modes=[...document.querySelectorAll('[data-mode]')],jumps=[...document.querySelectorAll('[data-phase]')]
const phases=['接近','闭合','抬升','悬停','搬运','放下','释放','撤离','中止搬运']
const read=async name=>{const resp=await fetch(name+'.json');if(!resp.ok)throw Error(name);return resp.json()}
const pad=x=>String(x).padStart(2,'0')
async function main(){
 const [mj,trials,policy,report]=await Promise.all([load(),read('trials'),read('policy'),read('scores')])
 const view=render($('canvas')),pick=$('event')
 let a,mode='learned',res,config,playing=false,now=0,rate=1,last=0,key='',cache=new Map(),index=0
 const opts=()=>({gap:+$('gap').value,offset:+$('offset').value,mu:+$('mu').value})
 trials.events.forEach(({i,start,end},k)=>{
   const label=pad(k+1)+'　'+labels[i]+'　'+(start/30).toFixed(1)+' s'
   pick.add(new Option(label,String(k)))
 })
 const incoming=Number(new URLSearchParams(location.search).get('event'))
 pick.selectedIndex=Number.isInteger(incoming)&&incoming>=1&&incoming<=43?incoming-1:0
 function playback(on){
   if(on&&index>=res.frames.length-1)now=0
   last=performance.now();playing=on
   $('play').textContent=on?'Ⅱ':'▶';$('play').setAttribute('aria-label',on?'暂停':'播放')
 }
 function display(){
   index=Math.min(res.frames.length-1,Math.max(0,Math.round(now/.02)))
   const f=res.frames[index]
   view.show(f)
   $('seek').value=index;$('clock').textContent=f.t.toFixed(2)+' s'
   $('left').textContent=f.f[0].toFixed(1)+' N';$('right').textContent=f.f[1].toFixed(1)+' N'
   $('lift').textContent=Math.round(f.lift*1000)+' mm'
   const count=f.f.filter(v=>v>.2).length
   $('count').textContent=count+' / 2';$('stage').textContent=phases[f.phase]
   $('touch').textContent=f.dual?'双侧接触':count?'单侧接触':'未夹住';$('touch').classList.toggle('off',!f.dual)
   jumps.forEach(j=>j.classList.toggle('active',Number(j.dataset.phase)===f.phase))
 }
 function run(reset=false){
   playback(false)
   const values=opts(),idx=pick.selectedIndex,k=JSON.stringify([idx,values])
   if(key!==k){cache.clear();key=k}
   if(a?.idx!==idx){a=task(trials,idx);view.configure(a);reset=true}
   $('back').href='../?event='+(idx+1)
   const boost=mode==='base'?0:mode==='learned'?policy.policy[a.i]:Number($('boost').value)
   config={...values,boost}
   const sim=force=>{
     if(!cache.has(force))cache.set(force,simulate(mj,a,{...values,boost:force}))
     return cache.get(force)
   }
   const base=sim(0),trained=sim(policy.policy[a.i])
   res=sim(boost)
   $('force').textContent=(boost?'每侧增力 +'+boost+' N':'无额外握力')+'　·　'+Math.round(a.mass*1000)+' g'
   $('result').textContent=res.success?'抓取与放置成功':!res.stable?'抬升或保持失败':!res.carried?'搬运时失稳':'放置失败'
   $('result').classList.toggle('bad',!res.success)
   $('detail').textContent='连续保持 '+res.hold.toFixed(2)+' s'
   const label=r=>r.success?'成功':!r.stable?'未稳持':!r.carried?'失稳':'放置失败'
   $('diff').textContent='普通 '+label(base)+'　/　学习 '+label(trained)+'　·　宽差 '+values.gap+' mm'
   $('seek').max=res.frames.length-1
   now=reset?1.65:Math.min(now,res.frames.at(-1).t)
   jumps.forEach(j=>j.disabled=!res.frames.some(f=>f.phase===+j.dataset.phase))
   modes.forEach(b=>b.classList.toggle('active',b.dataset.mode===mode))
   $('custom').hidden=mode!=='custom'
   display()
 }
 function tick(t){
   if(playing){
     now+=Math.max(0,t-last)*rate/1000;last=t
     display()
     if(index===res.frames.length-1)playback(false)
   }
   view.draw();requestAnimationFrame(tick)
 }
 $('home').onclick=()=>view.home()
 $('target').onclick=()=>$('target').setAttribute('aria-pressed',view.toggle())
 $('seek').oninput=()=>{playback(false);now=.02*Number($('seek').value);display()}
 $('play').onclick=()=>playback(!playing)
 $('speed').onclick=()=>{rate=rate===1?.5:rate===.5?2:1;$('speed').textContent=rate+'×'}
 $('about').onclick=()=>{playback(false);$('method').showModal()}
 $('close').onclick=()=>$('method').close()
 $('tune').onclick=()=>{$('settings').hidden=!$('settings').hidden}
 $('save').onclick=e=>{
   e.preventDefault()
   const link=document.createElement('a')
   link.href=URL.createObjectURL(new Blob([JSON.stringify({freeze:trials.freeze,version:policy.version,trial:a,mode,config,res})],{type:'application/json'}))
   link.download='grasp-'+(a.idx+1)+'-'+mode+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000)
 }
 pick.onchange=()=>run(true)
 for(const [id,inc] of [['prev',-1],['next',1]])$(id).onclick=()=>{pick.selectedIndex=(pick.selectedIndex+inc+43)%43;run(true)}
 modes.forEach(b=>b.onclick=()=>{mode=b.dataset.mode;if(mode==='custom')$('settings').hidden=false;run()})
 jumps.forEach(b=>b.onclick=()=>{
   playback(false)
   const phase=+b.dataset.phase,sub=res.frames.filter(f=>f.phase===phase)
   if(sub.length){now=sub[Math.floor((phase===1?.95:phase===0?0:.5)*(sub.length-1))].t;display()}
 })
 const settings=['gap','offset','mu','boost']
 function update(){for(const id of settings)$(id).nextElementSibling.textContent=$(id).value+({gap:' mm',offset:' mm',mu:'',boost:' N'})[id]}
 for(const id of settings){$(id).oninput=update;$(id).onchange=()=>run()}
 for(const [id,j] of [['clean',1],['default',0],['hard',2]])$(id).onclick=()=>{
   for(const [k,v] of Object.entries(report.metrics[j].opt))$(k).value=v
   update();run()
 }
 $('learned').textContent=labels.map((l,i)=>l+' +'+policy.policy[i]+' N').join('　')
 for(const {opt,summary} of report.metrics){
   const tr=$('scores').insertRow()
   for(const v of [opt.gap+' / '+opt.offset+' / '+opt.mu,summary.base.success+' / 37',summary.learned.success+' / 37'])tr.insertCell().textContent=v
 }
 document.onvisibilitychange=()=>{if(document.hidden)playback(false)}
 update();run(true);$('loading').hidden=true;requestAnimationFrame(tick)
}
main().catch(e=>{console.error(e);$('loading').textContent='加载失败，请检查网络或 WebGL 支持后刷新。'})
