// Only ski features are requested. The request contains a fixed resort box, never a member location.
const resortGeometry=new Map();
let geometryLayer;
async function loadSkiGeometry(resort,retry=false){
  const data=skiResorts[resort];if(!data)return;
  const key='pistes-v1-'+data.slug,prev=resortGeometry.get(key);
  if(prev?.loading||prev&&!retry)return;
  const item={ways:prev?.ways||[],status:'載入雪道中',loading:true,failed:false};
  resortGeometry.set(key,item);
  let cached=null;try{cached=await get(key)}catch{}
  const validWay=way=>Array.isArray(way?.line)&&way.line.length>=2&&way.line.every(p=>
    Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=85&&Math.abs(p[1])<=180);
  if(!item.ways.length&&Array.isArray(cached?.ways))item.ways=cached.ways.filter(validWay);
  const age=Date.now()-cached?.saved;
  if(!retry&&item.ways.length&&age>=0&&age<7*86400000){
    item.status='已儲存雪道';item.loading=false;
    if(state?.resort===resort&&tab==='map')renderMap();
    return;
  }
  if(item.ways.length&&state?.resort===resort&&tab==='map')renderMap();
  const box=data.bounds.join(',');
  const query='[out:json][timeout:14];(way["piste:type"="downhill"]('+box+');way["aerialway"~"^(gondola|cable_car|chair_lift|mixed_lift|drag_lift|t-bar|platter|rope_tow|magic_carpet)$"]('+box+'););out tags geom;';
  try{
    const url='https://overpass-api.de/api/interpreter?data='+encodeURIComponent(query);
    const raw=native?await rpc('pisteData',{url}):await (async()=>{const r=await fetch(url,{signal:AbortSignal.timeout(18000)});if(!r.ok)throw Error();return r.json()})();
    const ways=[];
    for(const e of raw.elements||[]){
      const geom=e.geometry;if(!Array.isArray(geom)||geom.length<2||!geom.every(p=>Number.isFinite(p?.lat)&&Number.isFinite(p?.lon)))continue;
      const t=e.tags||{};ways.push({name:t['piste:name']||t.name||'',lift:!!t.aerialway,grade:t['piste:difficulty']||'',line:geom.map(p=>[p.lat,p.lon])});
    }
    if(!ways.length)throw Error();
    item.ways=ways;item.status='雪道與纜車';try{await put(key,{ways,saved:Date.now()})}catch{}
  }catch{item.failed=true;item.status=item.ways.length?'使用已儲存雪道':'未取得 GPS 雪道線，顯示地標和隊友'}
  item.loading=false;
  if(state?.resort===resort&&tab==='map')renderMap();
}
window.addEventListener('online',()=>{
  for(const [key,item] of resortGeometry)if(item.failed&&!item.loading)resortGeometry.delete(key);
  if(state&&tab==='map'&&skiView==='gps')void loadSkiGeometry(state.resort);
});
function drawSkiGeometry(w,h,x0,y0){
  if(!geometryLayer){geometryLayer=svgNode('svg',{'aria-hidden':'true',class:'gpsWays'},$('map'))}
  geometryLayer.replaceChildren();geometryLayer.setAttribute('viewBox','0 0 '+w+' '+h);
  const data=skiResorts[state.resort];if(!data)return '未收錄此雪場雪道';
  const item=resortGeometry.get('pistes-v1-'+data.slug);
  const local=typeof bundledPistes!=='undefined'?bundledPistes[data.slug]:null;
  if(!local?.length&&!item){void loadSkiGeometry(state.resort);return '載入雪道中'}
  const ways=local?.length?local:item.ways;
  const labels=new Set();
  for(const way of ways){
    const points=way.line.map(([lat,lon])=>project({lat,lon})).map(p=>[p.x-x0,p.y-y0]);
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
    if(Math.max(...xs)<0||Math.min(...xs)>w||Math.max(...ys)<0||Math.min(...ys)>h)continue;
    const d=points.map(([x,y],i)=>(i?'L':'M')+x.toFixed(1)+' '+y.toFixed(1)).join(' ');
    const color=way.lift?'#67509c':({novice:'#087657',easy:'#087657',intermediate:'#bf5322',advanced:'#26364e',expert:'#26364e'})[way.grade]||'#35778e';
    svgNode('path',{d,fill:'none',stroke:'#fbfffd','stroke-width':way.lift?4.6:6.2,'stroke-linecap':'round','stroke-linejoin':'round'},geometryLayer);
    svgNode('path',{d,fill:'none',stroke:color,'stroke-width':way.lift?2.1:3.3,'stroke-dasharray':way.lift?'4 4':'none','stroke-linecap':'round'},geometryLayer);
    const [x,y]=points[Math.floor(points.length/2)],cell=Math.floor(x/(zoom>=16?100:140))+','+Math.floor(y/(zoom>=16?38:54));
    if(zoom>=15&&way.name&&x>25&&x<w-45&&y>20&&y<h-25&&!labels.has(cell)){labels.add(cell);diagramLabel(geometryLayer,x,y,way.name,'routeLabel')}
  }
  return local?.length?'雪道實圖 · 隊友 GPS 標點':item.status;
}

