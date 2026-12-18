const $=id=>document.getElementById(id)
let current=-1,zoom=true,lines=true,rev=0
export function openRack(data,frame,view){
 const panel=$('rackDialog'),canvas=$('projection'),ctx=canvas.getContext('2d')
 const frames=data.frames
 if(current<0)current=Math.max(0,frames.findIndex(p=>p.t===Number(frame||1440)))
 function draw(){
   const item=frames[current],n=item.t,k=n%16,token=++rev
   $('rackWhen').textContent=(current+1)+' / '+frames.length+' · '+(n/30).toFixed(1)+' 秒'
   $('rackError').textContent=(item.held?'留出':'拟合')+' · '+item.median+' px'
   $('rackLines').setAttribute('aria-pressed',lines)
   $('rackZoom').setAttribute('aria-pressed',zoom)
   const img=new Image()
   ctx.clearRect(0,0,880,880)
   img.onload=()=>{
     if(token!==rev)return
     const pts=item.lines.flat()
     const range=j=>[Math.min(...pts.map(p=>p[j])),Math.max(...pts.map(p=>p[j]))]
     const [l,r]=range(0),[t,b]=range(1)
     const span=zoom?Math.min(704,Math.max(b-t,r-l)*1.13):704
     const start=u=>Math.max(0,Math.min(704-span,(u-span)/2))
     const x=start(l+r),y=start(t+b),scale=880/span
     const a=img.naturalWidth/4
     ctx.drawImage(img,a*(k%4+x/704),a*(Math.floor(k/4)+y/704),a*span/704,a*span/704,0,0,880,880)
     if(!lines)return
     ctx.lineJoin='round';ctx.lineCap='round'
     for(const [j,poly] of item.lines.entries()){
       ctx.beginPath()
       for(const [u,v] of poly)ctx.lineTo((u-x)*scale,(v-y)*scale)
       ctx.strokeStyle='#0a1c1c98';ctx.lineWidth=j<3?8:6;ctx.stroke()
       ctx.strokeStyle=j<3?'#7affd3':'#ffb35c';ctx.lineWidth=j<3?5:3;ctx.stroke()
     }
   }
   img.onerror=()=>{if(token===rev)$('rackError').textContent='原片未载入，请重试'}
   img.src='../sync/rgb/'+String(Math.floor(n/16)).padStart(3,'0')+'.webp'
 }
 for(const [id,step] of [['rackNext',1],['rackPrev',-1]]){
   $(id).onclick=()=>{current=(current+step+frames.length)%frames.length;draw()}
 }
 $('rackZoom').onclick=()=>{zoom=!zoom;draw()}
 $('rackLines').onclick=()=>{lines=!lines;draw()}
 $('rackClose').onclick=()=>panel.close()
 $('rackSolo').onclick=()=>{panel.close();view(9)}
 $('rackNear').onclick=()=>{panel.close();view(8)}
 $('rackFit').textContent='原片 704 × 704。9 帧 '+data.fit.count+' 个标注点参与拟合，中位投影误差 '+data.fit.median+' 像素。另留 3 帧 '+data.test.count+' 个点核验，中位误差 '+data.test.median+' 像素。侧柱间净宽在顶层约 21 厘米，中层约 25 厘米。'
 fetch('probe.json').then(r=>r.json()).then(stats=>{
   $('rackStats').innerHTML=['old','new'].map(key=>{
     const d=stats[key].total
     return '<tr><td>'+(key==='old'?'四柱':'三柱')+'</td><td>'+d.post+'</td><td>'+d.deck+'</td><td>'+d.air+'</td><td>'+d.success+'/'+d.count+'</td></tr>'
   }).join('')
 }).catch(()=>{$('rackStats').textContent='统计未载入'})
 panel.showModal();panel.scrollTop=0;draw()
}
