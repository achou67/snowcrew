'use strict';
const $ = id => document.getElementById(id);
const show = (id,visible) => $(id).hidden=!visible;
const node = (tag,txt,cls) => {const el=document.createElement(tag);el.textContent=txt;if(cls)el.className=cls;return el};
const native = !!window.ReactNativeWebView, pending = new Map();
let rpcId=0;
function rpc(op,data={}) {
  const id=++rpcId;
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{pending.delete(id);reject(Error('操作逾時，請確認網路與定位權限。'))},65000);
    pending.set(id,{resolve,reject,timer});
    window.ReactNativeWebView.postMessage(JSON.stringify({id,op,data}));
  });
}
window.fromNative = ({id,result,error})=>{const p=pending.get(id);if(!p)return;clearTimeout(p.timer);pending.delete(id);error?p.reject(Error(error)):p.resolve(result)};
const rawStore = { get:k=>JSON.parse(localStorage.getItem('snow.'+k)||'null'), set:(k,v)=>localStorage.setItem('snow.'+k,JSON.stringify(v)) };
const get=k=>native?rpc('get',{k}):rawStore.get(k);
const put=(k,v)=>native?rpc('put',{k,v}):rawStore.set(k,v);
const fmt=t=>new Date(t).toLocaleTimeString('zh-TW',{hour:'2-digit',minute:'2-digit',hour12:false});
const localTime=t=>{const d=new Date(t);return [d.getHours(),d.getMinutes()].map(x=>String(x).padStart(2,'0')).join(':')};
const parseTime=s=>{const [h,m]=s.split(':').map(Number),d=new Date();d.setHours(h,m,0,0);return d.getTime()};
let session=null,state=null,sample=false,joining=false,picking=false,chosen=null,sharing=null,track=null,latest=null,watch=null,logs=[],busy=false,tab='map',mapMoved=false,base='',messageTimer,lastSync=0,offline=false;
let demoLogs=[],undoHide=null,backgroundActive=false,locationIssue='',storageIssue='',lastStoredFix=0,dismissedSampleLog=false;
const demoPath=[[36.9222,138.4558],[36.9209,138.4538],[36.9196,138.4528],[36.9181,138.4508]];
function toast(s){$('msg').textContent=s;show('msg',true);clearTimeout(messageTimer);messageTimer=setTimeout(()=>show('msg',false),4500)}
function action(id,fn){$(id).onclick=async e=>{e.preventDefault();if(busy)return;busy=true;try{await fn()}catch(e){toast(e.message)}finally{busy=false}}}
async function request(op,data={},s=session){
  if(!base && !native)throw Error('請從已啟動的雪伴服務開啟，或先體驗示範團。');
  const body={code:s?.code,...data};
  if(native)return rpc('api',{op,body,key:s?.key});
  let r;try{r=await fetch(base+'/api/'+op,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(s?.key||'')},body:JSON.stringify(body),signal:AbortSignal.timeout(9000)})}catch{throw Error('暫時連不上雪團服務。')}
  const j=await r.json();if(!r.ok)throw Error(j.error);return j;
}
function selectForm(join){if(join!==joining){$('joinShare').checked=true;$('joinRecord').checked=true}joining=join;show('createFields',!join);show('joinFields',join);show('joinOptions',true);$('joinTab').setAttribute('aria-pressed',join);$('createTab').setAttribute('aria-pressed',!join);$('joinTab').className=join?'on':'';$('createTab').className=join?'':'on';$('submitRoom').textContent=join?'加入雪團':'建立雪團';show('openApp',join&&!native&&!!base)}
function codeFrom(v){const m=v.trim().match(/(?:[#?]join=|snowcrew:\/\/join\/|^)([a-f0-9]{16})(?:$|[&#])/i);if(!m)throw Error('請確認邀請連結或 16 碼邀請碼。');return m[1].toLowerCase()}
function acceptInvite(v){if(!v)return;try{const code=codeFrom(v);if(session){if(session.code!==code)toast('請先結束目前雪團，再加入新的邀請。');return}selectForm(true);$('invite').value=code}catch{}}
window.acceptInvite=acceptInvite;
window.addEventListener('hashchange',()=>acceptInvite(location.hash));
function displayGroup(){
  const returning=tab==='logs';
  closeLogDetail();
  show('lobby',false);show('group',true);show('mapScreen',true);show('logs',false);
  tab='map';$('mapTab').className='on';$('logTab').className='';$('mapTab').setAttribute('aria-pressed','true');$('logTab').setAttribute('aria-pressed','false');$('teamLabel').textContent=state.title;$('resortLabel').textContent=state.resort+'  ·  '+fmt(state.expires)+' 結束';
  $('mode').textContent=sample?'示範模式':native?'手機 App':'網頁前景模式';show('shareInvite',!sample);
  if(returning){skiView='gps';if(!validResortView())fit();}
  draw();
  if(returning)requestAnimationFrame(()=>{if(tab==='map'){if(!validResortView())fit();else renderMap();window.scrollTo(0,0)}});
}
function point(lat,lon,t=Date.now()){return {lat,lon,t}}
function sampleRoom(resort="野澤溫泉"){
  resetSkiView();
  sample=true;dismissedSampleLog=false;locationIssue='';backgroundActive=false;latest=point(...demoPath[3]);session={id:'me',code:'demo'};
  state={title:resort.slice(0,2)+'週末團',resort,expires:Date.now()+4*3600000,meet:null,members:[
    {id:'me',name:'我',pos:null},{id:'a',name:'小岳',pos:point(36.9213,138.4536,Date.now()-18000)},
    {id:'b',name:'阿晴',pos:point(36.9167,138.4478,Date.now()-430000)}]};
  const anchors=skiResorts[resort].stations.filter(st=>st.length===5);
  latest=point(anchors[0][3],anchors[0][4]);
  for(let i=1;i<state.members.length;i++){const st=anchors[i%anchors.length];state.members[i].pos=point(st[3]+.00025*i,st[4],state.members[i].pos.t)}
  offline=false;lastSync=Date.now();track=null;sharing=null;mapMoved=false;displayGroup();fit();
}
async function roomSubmit(e){e.preventDefault();if(busy)return;busy=true;
  try{await flushHide();const name=$('nick').value.trim();
    const body=joining?{name,code:codeFrom($('invite').value)}:{name,resort:$('resort').value,title:$('titleInput').value.trim(),expires:parseTime($('endTime').value)};
    if(!joining&&!(body.expires>Date.now()))throw Error('請選今天稍晚的結束時間。');
    const autoShare=$('joinShare').checked, autoRecord=$('joinRecord').checked;
    const r=await request(joining?'join':'create',body);session={code:r.code,id:r.id,key:r.key};state=publicView(r);lastSync=Date.now();offline=false;
    await put('session',session);await put('snapshot',state);resetSkiView();mapMoved=false;displayGroup();fit();
    if(autoShare||autoRecord)await activateJoinPreferences(autoShare,autoRecord);
  }catch(e){toast(e.message)}finally{busy=false}}
async function activateJoinPreferences(autoShare,autoRecord){
  const errors=[];
  if(autoShare){
    try{await enableSharing()}catch(e){errors.push(e.message)}
  }
  if(autoRecord){
    track=newTrack();storageIssue='';lastStoredFix=0;
    try{await put('track',track)}catch(e){track=null;errors.push('無法開始儲存滑行紀錄：'+e.message)}
  }
  try{await configure()}catch(e){
    if(track){track=null;await put('track',null)}
    if(sharing)await toggleSharing();
    locationIssue=e.message;errors.push(e.message);
  }
  draw();
  if(errors.length)toast(errors.join(' · '));
}
const publicView=r=>({title:r.title,resort:r.resort,expires:r.expires,members:r.members,meet:r.meet});
async function refresh(){
  if(!session||sample)return;
  const current=session, previous=state;
  try{await flushHide();await uploadLatest();const r=await request('state',{},current);if(current!==session||state!==previous)return;
    state=publicView(r);offline=false;lastSync=Date.now();await put('snapshot',state);
    if(state.meet&&state.meet.id!==previous?.meet?.id&&state.meet.createdBy!==session.id)toast('新集合點 · '+state.meet.name+' · '+fmt(state.meet.time));
  }catch(e){if(current!==session)return;offline=true;}
  if(session===current&&tab==='map')draw();
}
async function flushHide(){
  if(!undoHide)return;const h=undoHide;
  if(h.expires>Date.now())await request('hide',{lease:h.lease},h.session);
  if(undoHide===h){undoHide=null;await put('pendingHide',null)}
}
async function configure(){
  try{await configureCapture();locationIssue=''}catch(e){backgroundActive=false;throw e}
}
const recording=()=>Boolean(track&&!track.pausedAt);
async function configureCapture(){
  if(sample)return;
  if(native){backgroundActive=Boolean(await rpc('configure',{sharing,track:recording()?track:null,session,expires:state?.expires}));return}
  if(!sharing&&!recording()){if(watch!==null)navigator.geolocation?.clearWatch(watch);watch=null;return}
  if(watch!==null)return;
  if(!navigator.geolocation||!window.isSecureContext)throw Error('手機定位需要 HTTPS 網址和定位權限。');
  const owner=session;
  const fix=await new Promise((yes,no)=>navigator.geolocation.getCurrentPosition(yes,no,{enableHighAccuracy:true,maximumAge:0,timeout:18000}));
  if(owner!==session||(!recording()&&!sharing)||Date.now()>=state.expires)return;
  await browserFix(fix,owner);
  if(watch===null&&owner===session&&(recording()||sharing))
    watch=navigator.geolocation.watchPosition(p=>browserFix(p,owner).catch(e=>toast(e.message)),e=>{locationIssue=e.message;draw();toast('定位暫停：'+e.message)},{enableHighAccuracy:true,maximumAge:3000,timeout:25000});
}
let lastUpload=0,queuedPosition=null,uploading=null,sharedSince=0;
async function uploadLatest(){
  const q=queuedPosition;
  if(!q||uploading||q.session!==session||q.lease!==sharing||Date.now()>=state.expires||Date.now()-lastUpload<5000)return;
  // Another tab may already have withdrawn consent for this member.
  if(rawStore.get('sharing')!==q.lease||rawStore.get('session')?.id!==session.id)return;
  if(Date.now()-q.pos.t>=86400000){queuedPosition=null;return}
  uploading=q;lastUpload=Date.now();
  try{
    await request('position',{lease:q.lease,pos:q.pos},q.session);
    if(queuedPosition===q)queuedPosition=null;
  }catch{if(session===q.session&&sharing===q.lease)offline=true}
  finally{if(uploading===q)uploading=null}
}
async function browserFix(fix,owner=session){
  if(!session||session!==owner||sample||(!recording()&&!sharing)||Date.now()>=state.expires)return;
  const p=point(fix.coords.latitude,fix.coords.longitude,Math.round(fix.timestamp));
  if(!Number.isFinite(p.lat)||!Number.isFinite(p.lon)||!Number.isSafeInteger(p.t)||fix.coords.accuracy>150||p.t>state.expires||p.t<(latest?.t||0))return;
  latest=p;locationIssue='';
  if(sharing&&p.t>=sharedSince)queuedPosition={session,lease:sharing,pos:p};
  const send=uploadLatest();
  if(recording()&&p.t>=(track.resumedAt||track.start)&&rawStore.get('track')?.id===track.id&&!rawStore.get('track')?.pausedAt){
    try{
      const {altitude,altitudeAccuracy,accuracy,speed}=fix.coords;
      const stored=await appendTrailPoint(track.id,{...p,altitude,altitudeAccuracy,accuracy,speed});
      if(stored){lastStoredFix=p.t;storageIssue=''}
    }catch{storageIssue='軌跡寫入失敗，請勿關閉頁面';toast('這支手機暫時無法儲存軌跡。')}
  }
  await send;
  if(tab==='map')draw();
}
async function toggleSharing(){
  if(sharing){const old=sharing;sharing=null;queuedPosition=null;
    if(!sample){undoHide={lease:old,session,expires:state.expires};await put('pendingHide',undoHide);await put('sharing',null);await configure();try{await flushHide()}catch{toast('已停止傳送；連線後移除隊友看到的最後位置。')}}
    state.members.find(m=>m.id===session.id).pos=null;
  }else{
    if(sample){sharing='demo';state.members[0].pos=latest}
    else{await enableSharing();
      try{await configure()}catch(e){await toggleSharing();locationIssue=e.message;draw();throw e}}
  }draw()
}
async function enableSharing(){
  await flushHide();sharedSince=Date.now();
  const r=await request('share');sharing=r.lease;lastUpload=0;queuedPosition=null;await put('sharing',sharing);
}
const newTrack=()=>({id:String(Date.now()),start:Date.now(),title:state.title,resort:state.resort});
const activeSeconds=(t,end=Date.now())=>Math.max(0,Math.floor(((t.pausedAt||end)-t.start-(t.pausedMs||0))/1000));
async function stopTrack(){
  if(!track)return;
  const end=Math.min(Date.now(),state.expires),done={...track,end,activeSeconds:activeSeconds(track,end)};
  if(sample){const points=sampleSkiTrack(done.start,state.resort);demoLogs.unshift({...done,title:'示範滑行（模擬完整路線）',end:points.at(-1).t,activeSeconds:Math.round((points.at(-1).t-done.start)/1000),pauses:[],points});track=null}
  else{const list=(await get('logs'))||[];await put('logs',[done,...list.filter(x=>x.id!==done.id)]);track=null;await put('track',null);await configure()}
}
async function toggleTrack(){
  if(track)await stopTrack();else{track=newTrack();storageIssue='';lastStoredFix=0;
    if(!sample){await put('track',track);try{await configure()}catch(e){track=null;await put('track',null);await configure();locationIssue=e.message;draw();throw e}}}
  draw();
}
async function pauseTrack(){
  if(!track)return;
  const previous=track,now=Date.now();
  track=track.pausedAt
    ?{...track,pausedAt:null,pausedMs:(track.pausedMs||0)+now-track.pausedAt,resumedAt:now,pauses:[...(track.pauses||[]),[track.pausedAt,now]]}
    :{...track,pausedAt:now};
  if(!sample){
    await put('track',track);
    try{await configure()}catch(e){track=previous;await put('track',track);await configure();throw e}
  }
  draw();void updateRecording();
}
async function finish(expired=false){
  if(!expired&&!confirm('結束今天的雪團？滑行軌跡會保存在這支手機。'))return;
  if(sharing)await toggleSharing();await stopTrack();
  if(!sample){await put('session',null);await put('snapshot',null)}
  session=null;state=null;sharing=null;latest=null;queuedPosition=null;sample=false;picking=false;offline=false;tab='lobby';mapMoved=false;show('group',false);show('logs',false);show('lobby',true);$('mode').textContent='滑雪同行';
  for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
  $('joinShare').checked=true;$('joinRecord').checked=true;
  acceptInvite(location.hash);
  if(expired)toast('雪團時間已到，已結束今天的活動。')
}
function age(t){const s=Math.max(0,Math.floor((Date.now()-t)/1000));return s<60?s+' 秒前更新':Math.floor(s/60)+' 分鐘前更新'}
function distance(a,b){const rad=Math.PI/180,dLat=(b.lat-a.lat)*rad,dLon=(b.lon-a.lon)*rad;
  const h=Math.sin(dLat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dLon/2)**2;
  const m=6371000*2*Math.asin(Math.sqrt(Math.min(1,h)));return m>999?(m/1000).toFixed(1)+' km':Math.round(m)+' m'}
let zoom=15,center=point(36.919,138.451);
let awaitingMapPosition=false;
const project=(p,z=zoom)=>{const n=256*2**z,s=Math.sin(Math.max(-85,Math.min(85,p.lat))*Math.PI/180);return {x:(p.lon+180)/360*n,y:(.5-Math.log((1+s)/(1-s))/(4*Math.PI))*n}};
const invert=(x,y,z=zoom)=>{const n=256*2**z;return point(Math.atan(Math.sinh(Math.PI*(1-2*Math.max(0,Math.min(n,y))/n)))*180/Math.PI,((x/n*360)%360+360)%360-180)};
function validResortView(){const area=skiResorts[state?.resort];if(!area)return Number.isFinite(zoom)&&zoom>=2;const [s,w,n,e]=area.bounds;return Number.isFinite(zoom)&&zoom>=12&&zoom<=19&&center.lat>=s&&center.lat<=n&&center.lon>=w&&center.lon<=e}
function fit(){if(!state||tab!=='map'||$('mapScreen').hidden||$('group').hidden)return false;if(syncSkiView())return false;
  const w=$('map').clientWidth,h=$('map').clientHeight;if(w<1||h<1)return false;const pts=state.members.map(m=>m.pos).filter(Boolean);if(latest)pts.push(latest);if(state.meet)pts.push(state.meet);
  const area=skiResorts[state.resort];if(area){const [s,w,n,e]=area.bounds;pts.splice(0,pts.length,...pts.filter(p=>p.lat>=s&&p.lat<=n&&p.lon>=w&&p.lon<=e));if(!pts.length)pts.push(point(s,w),point(n,e))}
  awaitingMapPosition=!area&&!pts.length;
  if(awaitingMapPosition){center=point(23.7,120.95);zoom=7}
  else{const xs=pts.map(p=>p.lon),ys=pts.map(p=>p.lat);center=point((Math.max(...ys)+Math.min(...ys))/2,(Math.max(...xs)+Math.min(...xs))/2);zoom=17;
  while(zoom>(area?12:2)){const c=project(center);if(pts.every(p=>{const v=project(p);return Math.abs(v.x-c.x)<w*.39&&Math.abs(v.y-c.y)<h*.37}))break;zoom--}}
  renderMap();return true
}
// Landmark positions are WGS84. MapFan spot references are listed in README.
const landmarks=[
  [36.9199332,138.4517962,'長坂纜車站'],[36.923026,138.448682,'大湯地區'],
  [36.918181,138.489525,'山彥休息站'],[38.165764,140.415086,'鳥兜站'],[38.151778,140.409973,'樹冰高原站'],
  [36.915085,138.443385,'柄澤滑雪中心'],[38.161681,140.395153,'藏王山麓站'],
  [38.164833,140.395417,'中央纜車溫泉站'],[38.170814,140.398047,'上之台站']
];

function makeLayer(tag,id,parent){
  const el=document.createElement(tag);el.id=id;parent.append(el);return el;
}
const grid=$('art'),scale=makeLayer('div','mapScale',$('map'));
const roadTiles=$('tiles'),roadAttribution=node('a','© OpenStreetMap contributors');
roadAttribution.href='https://www.openstreetmap.org/copyright';
roadAttribution.target='_blank';roadAttribution.rel='noopener';
function drawRoadTiles(w,h,x0,y0){
  const visible=new Map([...roadTiles.children].map(img=>[img.dataset.tile,img]));
  const limit=2**zoom;
  for(let y=Math.max(0,Math.floor(y0/256));y<limit&&y<(y0+h)/256;y++){
    for(let x=Math.floor(x0/256);x<(x0+w)/256;x++){
      const key=zoom+'/'+x+'/'+y;
      let img=visible.get(key);
      if(!img){
        img=document.createElement('img');img.alt='';img.draggable=false;img.dataset.tile=key;
        img.src='https://tile.openstreetmap.org/'+zoom+'/'+((x%limit+limit)%limit)+'/'+y+'.png';
        roadTiles.append(img);
      }
      img.style.left=(x*256-x0)+'px';img.style.top=(y*256-y0)+'px';
      visible.delete(key);
    }
  }
  for(const img of visible.values())img.remove();
}
const reliefImage=document.createElement('img');reliefImage.id='terrainRelief';reliefImage.alt='';reliefImage.draggable=false;
const compass=makeLayer('span','compass',$('map'));compass.textContent='▲ 北';
const retryMap=makeLayer('button','retryMap',$('map'));retryMap.className='soft';retryMap.textContent='重新載入底圖';retryMap.hidden=true;
retryMap.textContent='載入雪道線';retryMap.onclick=()=>{if(state&&skiResorts[state.resort])void loadSkiGeometry(state.resort,true)};
function renderMap(){
  if(!state||tab!=='map'||$('mapScreen').hidden||$('group').hidden||syncSkiView())return;
  const el=$('map'),w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;
  if(!validResortView())return fit();
  if(awaitingMapPosition&&!mapMoved&&!skiResorts[state.resort]&&(latest||state.meet||state.members.some(m=>m.pos)))return fit();
  const c=project(center),x0=c.x-w/2,y0=c.y-h/2;
  const metresPerPixel=40075016.686*Math.cos(center.lat*Math.PI/180)/(256*2**zoom);
  const power=10**Math.floor(Math.log10(84*metresPerPixel));
  const metres=[5,2,1].find(n=>power*n<=84*metresPerPixel)*power;
  const pixels=metres/metresPerPixel;
  scale.style.width=pixels+'px';scale.textContent=metres>=1000?metres/1000+' km':metres+' m';
  grid.style.backgroundSize=pixels+'px '+pixels+'px';
  grid.style.backgroundPosition=(-x0%pixels)+'px '+(-y0%pixels)+'px';
  const slug=skiResorts[state.resort]?.slug,relief=bundledRelief[slug];
  const roadMap=!slug&&location.protocol.startsWith('http');
  if(roadMap)drawRoadTiles(w,h,x0,y0);else roadTiles.replaceChildren();
  grid.replaceChildren();
  if(relief){
    const unit=256*2**(zoom-14);
    if(reliefImage.getAttribute('src')!==relief.src)reliefImage.src=relief.src;
    reliefImage.style.left=(relief.x0*unit-x0)+'px';reliefImage.style.top=(relief.y0*unit-y0)+'px';
    reliefImage.style.width=((relief.x1-relief.x0)*unit)+'px';reliefImage.style.height=((relief.y1-relief.y0)*unit)+'px';
    grid.append(reliefImage);
  }
  for(const [lat,lon,name] of landmarks){
    if(!slug)break;
    const [south,west,north,east]=skiResorts[state.resort].bounds;if(lat<south||lat>north||lon<west||lon>east)continue;
    const v=project({lat,lon}),x=v.x-x0,y=v.y-y0;
    if(x<0||y<0||x>w||y>h)continue;
    const label=node('span',name,x>w-(name.length*11+28)?'landmark edge':'landmark');label.style.left=x+'px';label.style.top=y+'px';grid.append(label);
  }
  const message=drawSkiGeometry(w,h,x0,y0);
  $('mapNote').textContent=picking?'點選集合座標':roadMap
    ?(awaitingMapPosition&&!mapMoved?'分享位置後聚焦到隊伍':''):message;
  show('mapNote',!!$('mapNote').textContent);
  retryMap.hidden=!message.startsWith('未取得');
  const local=bundledPistes[slug];
  const ways=local||resortGeometry.get('pistes-v1-'+slug)?.ways;
  const attribution=$('attrib');
  if(roadMap){if(!attribution.contains(roadAttribution))attribution.replaceChildren(roadAttribution)}
  else{attribution.textContent=local?'© OpenStreetMap · OpenSkiMap · ODbL':'© OpenStreetMap contributors · ODbL';if(relief)attribution.textContent+=' · 地形：國土地理院'}
  show('attrib',roadMap||!!ways?.length||!!relief);
  const pins=$('pins'),focus=pins.contains(document.activeElement)?document.activeElement.dataset.mapFocus:null;pins.replaceChildren();
  function add(p,name,cls,info,key){const v=project(p),b=node('button',name,'pin '+cls);b.style.left=(v.x-x0)+'px';b.style.top=(v.y-y0)+'px';b.onclick=()=>{if(picking)choose(p);else if(cls==='meet')$('meetingList').showModal();else toast(info)};b.setAttribute('aria-label',name+' · '+info);b.dataset.mapFocus=key;pins.append(b);if(key===focus)b.focus({preventScroll:true})}
  for(const m of state.members){const self=m.id===session.id,p=self?(latest||m.pos):m.pos;if(p)add(p,self?'我':m.name,offline||Date.now()-p.t>120000?'stale':Date.now()-p.t>30000?'delayed':self?'self':'',m.name+' · '+age(p.t),m.id)}
  if(state.meet)add(state.meet,'⚑ '+state.meet.name,'meet','集合時間 '+fmt(state.meet.time),'meet-'+state.meet.id);
}
function peerStatus(member,pos){
  if(member.id===session.id&&!sharing)return {kind:'off',label:'已停止分享'};
  if(!pos)return {kind:'off',label:member.sharing===false?'已停止分享':member.sharing===true?'等待 GPS':'尚未分享位置'};
  const elapsed=Date.now()-pos.t;
  if(offline||elapsed>120000)return {kind:'off',label:'離線／最後位置 · '+age(pos.t)};
  if(elapsed>30000)return {kind:'delayed',label:'定位延遲 · '+age(pos.t)};
  return {kind:'live',label:'即時定位 · '+age(pos.t)};
}
function draw(){
  if(!state||!session)return;
  show('network',offline);$('network').textContent='連線中斷 · 顯示上次取得的隊友位置';
  $('status').textContent=sample?'示範團使用模擬位置':(lastSync?'隊伍更新 '+fmt(lastSync)+' · ':'')+(native?(backgroundActive?'背景定位已登記 · 鎖屏更新以系統回報為準':'背景定位未啟動'):'網頁前景定位 · 請保持畫面開啟');
  $('toggleShare').textContent=sharing?'停止分享位置':'分享我的位置';
  $('shareDesc').textContent=sharing?(state.members.find(m=>m.id===session.id)?.pos?'隊友可以看到你最後傳出的位置。':'等待新的 GPS 定位，取得後會分享給隊友。'):'位置只留在自己的裝置。';
  $('record').textContent=track?(track.pausedAt?'記錄已暫停':'記錄中'):'開始記錄';
  $('recDesc').textContent=track?(track.pausedAt?'記錄已暫停':'記錄中 · '+fmt(track.start)+' 開始'):'尚未開始 · 軌跡儲存在此裝置';
  document.body.classList.toggle('map-picking',picking);
  $('mapMeet').setAttribute('aria-pressed',picking);
  $('mapMeet').setAttribute('aria-label',picking?'取消選點':state.meet?'查看集合點與回覆':'設定集合點');
  $('pick').textContent=picking?'取消選點':'選擇位置';
  const focus=document.activeElement?.dataset.groupFocus;
  const list=$('people');list.replaceChildren();
  $('dockStatus').textContent=offline?'離線 · 顯示最後位置':((sample?'示範團 · ':'')+state.members.length+' 人 · '+(sharing?'分享中':'分享關閉')+(track?' · '+(track.pausedAt?'記錄暫停':'記錄中'):''));
  for(const m of state.members){const row=node('div','','person'),p=m.id===session.id&&latest?latest:m.pos;
    const status=peerStatus(m,p),dot=node('span',Array.from(m.name)[0],'dot '+status.kind);
    dot.setAttribute('aria-hidden','true');row.append(dot);
    const col=node('div','');
    col.append(node('b',m.name+(m.id===session.id?'（我）':'')),node('div',status.label+(p&&latest&&m.id!==session.id?' · 直線 '+distance(latest,p):'') ,'hint'));
    row.append(col);
    if(p){const area=skiResorts[state.resort],near=area&&nearestSkiStation(p,area);if(near)col.append(document.createElement('br'),node('small',near[0]+'附近'));
      const b=node('button','地圖','alt peer-map-action');b.setAttribute('aria-label','在地圖查看 '+m.name);b.dataset.groupFocus=m.id;
      b.onclick=()=>{
        if(area){
          const [s,w,n,e]=area.bounds;
          if(p.lat<s||p.lat>n||p.lon<w||p.lon>e){toast('這位隊友的最後位置在雪場範圍外。');return}
        }
        $('crewDialog').close();
        if(tab!=='map')displayGroup();
        skiView='gps';center=p;zoom=16;mapMoved=true;
        renderMap();
        const pin=$('pins').querySelector('[data-map-focus="'+CSS.escape(m.id)+'"]');
        pin?.focus({preventScroll:true});
        $('map').scrollIntoView({block:'center'});
      };
      row.append(b);
    }
    list.append(row);
  }
  const meet=$('meeting');meet.replaceChildren();const m=state.meet;
  if(!m)meet.append(node('small','還沒有集合點。可以約在同一個纜車站，再一起出發。'));
  else{const replies=m.replies||{},minutes=Math.ceil((m.time-Date.now())/60000),yes=state.members.filter(x=>replies[x.id]==='會到').length,pending=state.members.filter(x=>!replies[x.id]).length;
    const summary=node('div','','meet-summary');summary.append(node('h3',m.name),node('p',fmt(m.time)+' · '+(minutes>0?'剩 '+minutes+' 分鐘':minutes===0?'集合時間到':'已過 '+Math.abs(minutes)+' 分鐘'),'meet-countdown'),node('p',yes+'/'+state.members.length+' 會到 · '+pending+' 未回覆','hint'));
    const roster=node('div','','meet-roster');for(const member of state.members){const response=replies[member.id]||'未回覆';const item=node('div','','meet-reply');item.append(node('span',member.name),node('span',response,response==='會到'?'reply-yes':'hint'));roster.append(item)}
    const locate=node('button','在地圖查看集合點','soft wide');locate.onclick=()=>{$('meetingList').close();if(tab!=='map')displayGroup();skiView='gps';center=point(m.lat,m.lon);zoom=16;mapMoved=true;renderMap();$('map').scrollIntoView({block:'center'})};
    meet.append(summary,roster,locate);
    const row=node('div','','row');
    for(const reply of ['會到','先滑下一趟']){
      const b=node('button',reply,replies[session.id]===reply?'':'alt');b.dataset.groupFocus=m.id+reply;
      b.onclick=async()=>{
        if(busy)return;
        busy=true;
        try{if(sample){m.replies=m.replies||{};m.replies.me=reply;}else state=publicView(await request('reply',{meetId:m.id,reply}));draw()}
        catch(e){toast(e.message)}finally{busy=false}
      };
      row.append(b);
    }
    if(m.createdBy===session.id||state.members[0]?.id===session.id){
      const cancel=node('button','撤銷集合點','soft');
      cancel.dataset.groupFocus=m.id+'cancel';
      cancel.onclick=()=>cancelMeeting(m.id);
      row.append(cancel);
    }
    meet.append(row);
  }
  if(focus)document.querySelector('[data-group-focus="'+CSS.escape(focus)+'"]')?.focus({preventScroll:true});
  if(tab==='map')renderMap()
}
let pendingMeetingCancel=null;
function cancelMeeting(meetId){
  if(busy||state?.meet?.id!==meetId)return;
  pendingMeetingCancel=meetId;
  $('cancelMeetingName').textContent=state.meet.name;
  $('cancelMeetingDialog').showModal();
  $('keepMeeting').focus();
}
action('keepMeeting',()=>{$('cancelMeetingDialog').close();pendingMeetingCancel=null});
$('cancelMeetingDialog').addEventListener('cancel',()=>{pendingMeetingCancel=null});
action('confirmCancelMeeting',async()=>{
  const meetId=pendingMeetingCancel;pendingMeetingCancel=null;$('cancelMeetingDialog').close();
  if(!meetId||state?.meet?.id!==meetId)return;
  await removeMeeting(meetId);
});
async function removeMeeting(meetId){
  if(state?.meet?.id!==meetId)return;
  try{
    if(sample)state.meet=null;
    else{
      state=publicView(await request('cancel-meet',{meetId}));
      await put('snapshot',state);
    }
    draw();
    $('pick').focus({preventScroll:true});
    toast('已撤銷集合點。');
  }catch(e){toast(e.message)}
}
function choose(p,stationName){
  const area=skiResorts[state.resort];
  const nearby=area&&nearestSkiStation(p,area);
  picking=false;
  chosen=p;
  $('meetTime').value=localTime(Date.now()+15*60000);
  $('meetName').value=stationName||(nearby?nearby[0]+'附近':'地圖集合點');
  $('meetDialog').showModal();
  draw();
}
const map=$('map'), fingers=new Map();
let drag=null,pinch=null,longTimer;
map.addEventListener('keydown',e=>{
  if(e.target!==map)return;
  const shifts={ArrowLeft:[80,0],ArrowRight:[-80,0],ArrowUp:[0,80],ArrowDown:[0,-80]};
  if(shifts[e.key]){
    e.preventDefault();const [x,y]=shifts[e.key];anchorAt(center,{x,y},zoom);
  }else if(e.key==='Enter'&&picking){
    e.preventDefault();choose({...center});
  }else if(e.key==='Escape'&&picking){
    e.preventDefault();picking=false;draw();$('pick').focus();
  }
});
function cursor(e){const r=map.getBoundingClientRect();return {x:e.clientX-r.left-map.clientWidth/2,y:e.clientY-r.top-map.clientHeight/2}}
function under(p){const c=project(center);return invert(c.x+p.x,c.y+p.y)}
function anchorAt(focus,p,z){zoom=Math.max(skiResorts[state.resort]?12:2,Math.min(19,z));const f=project(focus);center=invert(f.x-p.x,f.y-p.y);const area=skiResorts[state.resort];if(area){const [s,w,n,e]=area.bounds;center=point(Math.max(s,Math.min(n,center.lat)),Math.max(w,Math.min(e,center.lon)))}mapMoved=true;renderMap()}
function pair(){const [a,b]=fingers.values();return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}}
map.onpointerdown=e=>{
  if(e.target.closest('button')||e.button!==0)return;
  const p=cursor(e);fingers.set(e.pointerId,p);map.setPointerCapture(e.pointerId);
  clearTimeout(longTimer);
  if(fingers.size>=2){const mid=pair();pinch={focus:under(mid),d:mid.d,z:zoom};drag=null;return}
  drag={focus:under(p),origin:p,moved:false};
  longTimer=setTimeout(()=>{if(drag&&!drag.moved){const f=drag.focus;drag=null;choose(f)}},570);
};
map.onpointermove=e=>{
  if(!fingers.has(e.pointerId))return;
  const p=cursor(e);fingers.set(e.pointerId,p);
  if(pinch&&fingers.size>=2){const mid=pair();anchorAt(pinch.focus,mid,pinch.z+Math.round(Math.log2(mid.d/pinch.d)));return}
  if(!drag)return;
  if(drag.moved||Math.hypot(p.x-drag.origin.x,p.y-drag.origin.y)>4){
    clearTimeout(longTimer);drag.moved=true;anchorAt(drag.focus,p,zoom);
  }
};
function endPointer(e){
  clearTimeout(longTimer);if(!fingers.delete(e.pointerId))return;
  if(drag&&!drag.moved&&!pinch&&picking&&e.type==='pointerup')choose(under(cursor(e)));
  drag=null;pinch=null;
  if(fingers.size===1){const p=[...fingers.values()][0];drag={focus:under(p),origin:p,moved:true}}
}
map.onpointerup=endPointer;map.onpointercancel=endPointer;
map.addEventListener('wheel',e=>{if(!e.deltaY)return;e.preventDefault();const p=cursor(e);anchorAt(under(p),p,zoom-Math.sign(e.deltaY))},{passive:false});
$('meetForm').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;try{const body={...chosen,name:$('meetName').value.trim(),time:parseTime($('meetTime').value)};
  if(!body.name||body.time<Date.now()-60000||body.time>state.expires)throw Error('請選擇雪團結束前的集合時間。');
  if(sample)state.meet={...body,id:'m',createdBy:session.id,replies:{}};else state=publicView(await request('meet',body));$('meetDialog').close();draw()}catch(e){toast(e.message)}finally{busy=false}};
let logViewGeneration=0;
let journalScroll=0;
function closeLogDetail(){
  document.body.classList.remove('log-detail-open');
  show('logDetail',false);show('logList',true);
}
async function showLogs(){
  const generation=++logViewGeneration;
  closeLogDetail();
  tab='logs';show('lobby',false);show('mapScreen',false);show('logs',true);$('mapTab').className='';$('logTab').className='on';$('mapTab').setAttribute('aria-pressed','false');$('logTab').setAttribute('aria-pressed','true');
  for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
  logs=sample?demoLogs.filter(l=>l.resort===state.resort):(await get('logs'))||[];
  if(sample&&!logs.length&&!dismissedSampleLog){
    const start=Date.now()-3600000,points=sampleSkiTrack(start,state.resort);
    logs=[{id:'sample',title:'示範滑行',resort:state.resort,start,end:points.at(-1).t,points}];
  }
  const el=$('entries');el.replaceChildren();
  if(track){const live=node('button','查看進行中的滑行','soft wide');live.onclick=()=>openRecording();el.append(live)}
  if(!logs.length)el.append(node('p','還沒有已儲存的滑行紀錄。開始記錄後，結束並儲存即可在這裡查看。','hint log-empty'));
  let previousMonth='';
  for(const l of [...logs].sort((a,b)=>b.start-a.start)){
    const date=new Date(l.start),month=date.getFullYear()+' 年 '+(date.getMonth()+1)+' 月';
    if(month!==previousMonth){el.append(node('h3',month,'log-month'));previousMonth=month}
    const row=node('article','','log-card');
    const head=node('div','','log-card-head'),heading=node('div','','log-heading');
    heading.append(node('h3',l.resort||'滑行紀錄'),node('p',date.toLocaleDateString('zh-TW')+' · '+(l.title||'滑行'),'hint'),node('p',fmt(l.start)+'–'+fmt(l.end),'hint log-time'));
    const menu=node('div','','log-menu'),toggle=node('button','⋯','soft log-menu-toggle');toggle.type='button';
    toggle.setAttribute('aria-label','更多操作');toggle.setAttribute('aria-expanded','false');
    const panel=node('div','','log-menu-panel');panel.hidden=true;
    const del=node('button','刪除日誌','soft log-delete');del.type='button';
    const cancel=node('button','取消','soft');cancel.type='button';
    const setMenu=open=>{panel.hidden=!open;toggle.setAttribute('aria-expanded',String(open))};
    toggle.onclick=()=>setMenu(panel.hidden);cancel.onclick=()=>{setMenu(false);toggle.focus()};
    panel.append(del,cancel);menu.append(toggle,panel);head.append(heading,menu);row.append(head);
    const open=node('button','','log-open');open.type='button';open.setAttribute('aria-label','分析回顧：'+(l.resort||'')+' '+date.toLocaleDateString('zh-TW'));
    const preview=node('div','','log-preview'),stats=node('dl','','log-stats');
    const values=[];
    for(const label of ['移動距離','記錄時間','最高速度']){
      const cell=node('div',''),value=node('dd','—');
      cell.append(node('dt',label),value);stats.append(cell);values.push(value);
    }
    values[1].textContent=trailTime(l.activeSeconds??Math.max(0,(l.end-l.start)/1000));
    preview.append(node('span','載入軌跡…','hint'));
    const link=node('span','分析回顧  ›','log-link');
    open.append(preview,stats,link);row.append(open);el.append(row);
    let pointsPromise;
    const loadPoints=()=>pointsPromise||(pointsPromise=Promise.resolve().then(()=>l.points||getTrackPoints(l.id)).catch(e=>{pointsPromise=null;throw e}));
    loadPoints().then(pts=>{
      if(!row.isConnected||generation!==logViewGeneration)return;
      const a=analyseTrail(pts,l.pauses||[]);
      values[0].textContent=trailKm(a.distance);values[2].textContent=trailSpeed(a.peak);
      preview.replaceChildren();
      if(a.points.length<2||!a.recorded){preview.append(node('span','沒有足夠定位點','hint'));return}
      drawLogThumbnail(preview,l,a);
    }).catch(()=>{if(row.isConnected){preview.replaceChildren(node('span','暫時無法載入軌跡','hint'))}});
    open.onclick=async()=>{
      open.disabled=true;
      try{
        const pts=await loadPoints();
        if(generation!==logViewGeneration||tab!=='logs')return;
        const detail=$('logDetailContent');detail.replaceChildren();
        drawTrailReview(detail,l,pts);
        $('logDetailTitle').textContent=l.resort||'滑行分析';
        $('logDetailDate').textContent=date.toLocaleDateString('zh-TW')+' · '+(l.title||'滑行');
        journalScroll=window.scrollY;show('logList',false);show('logDetail',true);document.body.classList.add('log-detail-open');
        window.scrollTo(0,0);$('closeLogDetail').focus({preventScroll:true});
      }catch(e){toast(e.message)}finally{open.disabled=false}
    };
    del.onclick=async()=>{
      setMenu(false);
      if(busy||!confirm('刪除這筆滑行日誌與軌跡？'))return;
      busy=true;
      try{
        if(sample){demoLogs=demoLogs.filter(log=>log.id!==l.id);if(l.id==='sample')dismissedSampleLog=true}
        else if(native)await rpc('deleteTrail',{id:l.id});
        else await removeBrowserLog(l.id);
        await showLogs();
      }catch(e){toast(e.message)}finally{busy=false}
    };
  }
}
action('closeLogDetail',()=>{closeLogDetail();requestAnimationFrame(()=>window.scrollTo(0,journalScroll))});
action('back',()=>{closeLogDetail();if(session)displayGroup();else{tab='lobby';show('logs',false);show('lobby',true)}});action('demo',()=>sampleRoom());
action('record',async()=>{if(!track)await toggleTrack();openRecording()});action('toggleShare',toggleSharing);action('finish',()=>finish());action('localLogs',showLogs);
action('mapTab',displayGroup);action('logTab',showLogs);action('createTab',()=>selectForm(false));action('joinTab',()=>selectForm(true));
action('fit',()=>{mapMoved=true;fit()});for(const [id,step] of [['plus',1],['minus',-1]])action(id,()=>{zoom=Math.max(skiResorts[state.resort]?12:2,Math.min(19,zoom+step));mapMoved=true;renderMap()});
action('pick',startPicking);
function startPicking(){if($('meetingList').open)$('meetingList').close();if(skiView!=='gps')setSkiView('gps');picking=!picking;draw();if(picking){map.focus({preventScroll:true});toast('點選集合位置，或用方向鍵移動、Enter 選擇中心。')}}
action('cancelMeet',()=>$('meetDialog').close());
action('shareInvite',()=>{$('crewDialog').close();$('inviteText').value=base+'/#join='+session.code;$('inviteDialog').showModal()});action('closeInvite',()=>$('inviteDialog').close());
action('copy',async()=>{const txt=$('inviteText').value;if(native)await rpc('invite',{text:txt});else if(navigator.share)await navigator.share({title:'加入我的雪團',text:'加入我的雪團',url:txt});else if(navigator.clipboard)await navigator.clipboard.writeText(txt);else{$('inviteText').select();document.execCommand('copy')}});
$('roomForm').onsubmit=roomSubmit;
const openApp=node('button','用已安裝的雪伴 App 加入','soft');
openApp.id='openApp';openApp.hidden=true;
openApp.onclick=()=>{try{location.href='snowcrew://join/'+codeFrom($('invite').value)}catch(e){toast(e.message)}};
$('roomForm').after(openApp);
const dialogActions=[
  ['crewDialog',['crewTab','crewDock'],'closeCrew'],['settingsDialog',['crewSettings'],'closeSettings'],
  ['meetingList',[],'closeMeetingList'],['resortDialog',[],'closeResort'],['recordDialog',[],'closeRecording']
];
for(const [id,triggers,close] of dialogActions){
  for(const trigger of triggers)action(trigger,()=>$(id).showModal());
  action(close,()=>$(id).close());
}
action('mapMeet',()=>state.meet&&!picking?$('meetingList').showModal():startPicking());
action('myLocation',()=>{
  if(!latest){toast('尚未取得位置，可在設定啟用位置分享或開始記錄。');return}
  center=latest;zoom=16;mapMoved=true;renderMap();
});
const resortAliases=['nozawa onsen nagano','zao onsen yamagata','gps'];
function showResorts(){
  const query=$('resortSearch').value.trim().toLowerCase(),results=$('resortChoices');results.replaceChildren();
  for(const [i,option] of Array.from($('resort').options).entries()){
    if(query&&!(option.text+' '+resortAliases[i]).toLowerCase().includes(query))continue;
    const b=node('button',option.text,'soft wide resort-result');
    b.onclick=()=>{$('resort').value=option.value;$('chooseResort').textContent=option.text;$('resortDialog').close()};
    results.append(b);
  }
  show('noResort',!results.children.length);
}
$('resortSearch').addEventListener('input',showResorts);
action('chooseResort',()=>{$('resortSearch').value='';showResorts();$('resortDialog').showModal();$('resortSearch').focus()});
const getTrackPoints=id=>native?rpc('points',{id}):readTrailPoints(id);
let readingRecording=false;
async function updateRecording(){
  if(!$('recordDialog').open)return;
  const seconds=track?activeSeconds(track):0;
  $('recordClock').textContent=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
  $('captureStatus').textContent=[track?(track.pausedAt?'已暫停':'記錄中'):'尚未開始',
    sample?'模擬完整滑行':locationIssue?'定位暫停：'+locationIssue:latest?(Date.now()-latest.t>30000?'GPS 資料延遲':'已取得 GPS'):'等待 GPS',
    sharing?'分享中':'分享關閉',native?(backgroundActive?'背景定位已登記':'背景定位未啟動'):'網頁前景'].join(' · ');
  $('pauseRecord').disabled=$('saveRecord').disabled=!track;
  $('pauseRecord').textContent=track?.pausedAt?'繼續記錄':'暫停';
  if(readingRecording)return;
  readingRecording=true;
  const active=track;
  try{
    const points=active?(sample?sampleSkiTrack(active.start,active.resort).filter(p=>p.t<=active.start+Math.max(5,seconds*60)*1000):await getTrackPoints(active.id)):[];
    if(active!==track||!$('recordDialog').open)return;
    const analysis=points.length?analyseTrail(points,sample?[]:active.pauses||[]):null,last=points.at(-1);
    if(last&&!sample)lastStoredFix=Math.max(lastStoredFix,last.t);
    $('storageStatus').textContent=sample?'示範數據 · 儲存時產生完整模擬路線':storageIssue||(!active?'尚未開始':lastStoredFix?'最後儲存 '+fmt(lastStoredFix)+' · '+points.length+' 個定位點':'等待第一筆定位點');
    const fields=[['移動距離',analysis?trailKm(analysis.distance):'—'],['最高速度',analysis?trailSpeed(analysis.peak):'—'],['累計下降',analysis?trailHeight(analysis.vertical):'—'],['下滑趟數',analysis&&analysis.vertical!==null?String(analysis.runs.length):'—']];
    $('recordStats').replaceChildren(...fields.map(([label,value])=>{
      const field=node('div','');field.append(node('dt',label),node('dd',value));return field;
    }));
  }catch{$('storageStatus').textContent='暫時無法讀取已儲存的軌跡，請保留此頁。'}finally{readingRecording=false}
}
function openRecording(){if($('settingsDialog').open)$('settingsDialog').close();$('recordDialog').showModal();void updateRecording()}
action('showRecording',openRecording);
action('pauseRecord',pauseTrack);
action('saveRecord',()=>{$('recordDialog').close();$('stopDialog').showModal()});
action('cancelSave',()=>{$('stopDialog').close();openRecording()});
action('confirmSave',async()=>{await stopTrack();$('stopDialog').close();draw();await showLogs();toast('已儲存到滑行日誌。')});
setInterval(()=>{if($('recordDialog').open&&!document.hidden){const seconds=track?activeSeconds(track):0;$('recordClock').textContent=[Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':')}},1000);
setInterval(()=>{if($('recordDialog').open&&!document.hidden)void updateRecording()},5000);
window.addEventListener('resize',()=>{if(tab==='map')renderMap()});
async function init(){
  initSkiPanel();resetSkiView();
  base=native?await rpc('base'):location.protocol.startsWith('http')?location.origin:'';
  $('endTime').value=localTime(Math.min(Date.now()+6*3600000,new Date().setHours(23,59,0,0)));
  $('lobbyHint').textContent=base?'雪團到期後自動停止位置分享。':'直接體驗示範團。真實連線需從雪伴伺服器開啟。';
  session=await get('session');state=await get('snapshot');sharing=await get('sharing');if(sharing)sharedSince=Date.now();track=await get('track');undoHide=await get('pendingHide');
  if(session&&state){displayGroup();fit();if(state.expires<=Date.now())await finish(true);else{try{await configure()}catch(e){locationIssue=e.message;toast(e.message)}await refresh()}}
  else{session=null;tab='lobby';const code=new URLSearchParams(location.search).get('demo');const demo=Object.keys(skiResorts).find(k=>skiResorts[k].slug===code);if(demo)sampleRoom(demo)}
  acceptInvite(location.hash||location.search);if(native)acceptInvite(await rpc('initialURL'));
  if(session&&track)toast('已恢復本機滑行紀錄。'+(!native?' 網頁版請保持畫面開啟。':''));
}
let ticking=false;
async function tick(){if(ticking||busy||document.hidden)return;ticking=true;
  try{if(!session){if(!sample&&undoHide)await flushHide();return}
    if(state.expires<=Date.now()){await finish(true);return}
  if(!sample&&native){const p=await rpc('latest');if(p&&(!latest||p.t>=latest.t))latest=p}
    await refresh();if(tab==='map'&&!mapMoved&&latest&&fit()){mapMoved=true}draw()
  }catch(e){if(session)toast(e.message)}finally{ticking=false}}
setInterval(tick,6000);
window.addEventListener('online',()=>{lastUpload=0;void tick()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void tick()});
init().catch(e=>toast(e.message));

