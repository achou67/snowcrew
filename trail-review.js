const trailKm=m=>(m/1000).toFixed(2)+' km';
const trailTime=s=>{
  const n=Math.max(0,Math.round(s));
  const h=Math.floor(n/3600),m=Math.floor(n/60)%60;
  return h?h+' 小時 '+m+' 分':m?m+' 分 '+(n%60)+' 秒':n+' 秒';
};
const trailSpeed=v=>v===null?'—':Math.round(v)+' km/h';
const trailHeight=v=>v===null?'—':Math.round(v)+' m';

function drawReviewMap(container,record,a){
  const map=svgNode('svg',{viewBox:'0 0 420 220',class:'trace trail-map',role:'img','aria-label':'滑行軌跡'},container);
  const plotted=a.points.map(p=>project(p,14));
  const minX=Math.min(...plotted.map(p=>p.x)),maxX=Math.max(...plotted.map(p=>p.x));
  const minY=Math.min(...plotted.map(p=>p.y)),maxY=Math.max(...plotted.map(p=>p.y));
  const w=maxX-minX,h=maxY-minY;
  const factor=Math.min(382/(w||1),182/(h||1));
  const xy=p=>[210+(p.x-minX-w/2)*factor,110+(p.y-minY-h/2)*factor];
  // Use the same Mercator coordinates and bundled resort layers as the live GPS map.
  const slug=skiResorts[record.resort]?.slug;
  const relief=slug?bundledRelief[slug]:null;
  const ways=slug?(bundledPistes[slug]?.length?bundledPistes[slug]:resortGeometry.get('pistes-v1-'+slug)?.ways||[]):[];
  const background=svgNode('g',{'aria-hidden':'true','data-layer':'resort-basemap'},map);
  if(relief){
    const unit=256;
    const [x,y]=xy({x:relief.x0*unit,y:relief.y0*unit});
    svgNode('image',{href:relief.src,x,y,width:(relief.x1-relief.x0)*unit*factor,height:(relief.y1-relief.y0)*unit*factor,preserveAspectRatio:'none',opacity:.65},background);
  }
  const labels=new Set();
  for(const way of ways){
    const coords=way.line.map(([lat,lon])=>xy(project({lat,lon},14)));
    const xs=coords.map(p=>p[0]),ys=coords.map(p=>p[1]);
    if(Math.max(...xs)<0||Math.min(...xs)>420||Math.max(...ys)<0||Math.min(...ys)>220)continue;
    const points=coords.map(p=>p.map(v=>v.toFixed(1)).join(',')).join(' ');
    const color=way.lift?'#67509c':({novice:'#087657',easy:'#087657',intermediate:'#bf5322',advanced:'#26364e',expert:'#26364e'})[way.grade]||'#35778e';
    svgNode('polyline',{points,fill:'none',stroke:'#fbfffd','stroke-width':4,'stroke-linejoin':'round'},background);
    svgNode('polyline',{points,fill:'none',stroke:color,'stroke-width':way.lift?1.4:2,'stroke-dasharray':way.lift?'4 4':'none','stroke-linejoin':'round',opacity:.75},background);
    const [x,y]=coords[Math.floor(coords.length/2)],cell=Math.floor(x/80)+','+Math.floor(y/27);
    if(way.name&&x>30&&x<390&&y>15&&y<205&&!labels.has(cell)){
      labels.add(cell);svgNode('text',{x,y,'text-anchor':'middle','font-size':9,fill:'#26364e',stroke:'#fff','stroke-width':2,'paint-order':'stroke'},background,way.name);
    }
  }
  const lines=a.segments.map(seg=>{
    if(seg.kind==='gap')return null;
    const coords=plotted.slice(seg.first,seg.last+1).map(xy);
    return svgNode('polyline',{points:coords.map(p=>p.map(v=>v.toFixed(1)).join(',')).join(' '),
      fill:'none',stroke:trailKinds[seg.kind].color,'stroke-width':3.5,'stroke-linejoin':'round',
      'stroke-linecap':'round'},map);
  });
  return {map,plotted,xy,lines,relief,ways};
}
function drawLogThumbnail(container,record,a){
  const result=drawReviewMap(container,record,a);
  result.map.setAttribute('aria-label','滑行軌跡縮圖');
  result.map.setAttribute('class','log-thumbnail');
  if(result.relief||result.ways.length)container.append(node('small','© OpenStreetMap · OpenSkiMap'+(result.relief?' · 國土地理院':''),'log-map-credit'));
}

function drawTrailReview(container,record,raw){
  const a=analyseTrail(raw,record.pauses||[]);
  if(a.points.length<2){
    container.append(node('p','定位點不足，至少需要兩個有效定位點才能分析。','hint'));return;
  }
  const card=node('section','','trail-review');container.append(card);
  const title=node('div','','spread');
  title.append(node('h3','本次滑行總覽'),node('span',record.points?'示範資料':'GPS 估算','tag'));
  card.append(title);
  const metrics=node('dl','','trail-metrics');
  const elapsed=Math.max(0,(record.end-record.start)/1000);
  const items=[
    ['移動距離',trailKm(a.distance)],['估算下滑距離',a.vertical===null?'—':trailKm(a.downDistance)],
    ['最高速度',trailSpeed(a.peak)],['移動均速',trailSpeed(a.average)],
    ['累計下降',trailHeight(a.vertical)],['最高海拔',trailHeight(a.highest)],
    ['下滑趟數',a.vertical===null?'—':String(a.runs.length)],['上升段數',a.vertical===null?'—':String(a.climbs.length)],
    ['記錄時長',trailTime(elapsed)],['移動時間',trailTime(a.moving)],
    ['下滑時間',a.vertical===null?'—':trailTime(a.segments.filter(s=>s.kind==='down').reduce((total,s)=>total+s.seconds,0))],
    ['最低海拔',trailHeight(a.lowest)]
  ];
  const primary=new Set(['移動距離','最高速度','記錄時長']);
  const extra=node('details','','review-extra'),extraMetrics=node('dl','','trail-metrics');extra.append(node('summary','更多滑行數據'),extraMetrics);
  for(const [label,value] of items){
    const item=node('div','');item.append(node('dt',label),node('dd',value));(primary.has(label)?metrics:extraMetrics).append(item);
  }
  const hint=a.vertical===null?'這筆紀錄缺少可用的海拔資料，仍可查看速度、距離和軌跡。':
    '上下滑依海拔和移動趨勢估算。上升段可能是搭乘纜車，判讀仍需實地驗證。';
  if(a.recorded===0){
    card.append(metrics,node('p',hint,'hint'),extra,node('p','定位點之間存在中斷，沒有連續段可供回顧。','hint'));return;
  }
  const mapBox=node('div','','review-map-box');card.append(mapBox);
  const {map,plotted,xy,lines,relief,ways}=drawReviewMap(mapBox,record,a);
  const mapTools=node('div','','review-map-tools');
  let mapScale=1,focusPoint=[210,110];
  function applyMapZoom(){
    const w=420/mapScale,h=220/mapScale;
    const x=Math.max(0,Math.min(420-w,focusPoint[0]-w/2)),y=Math.max(0,Math.min(220-h,focusPoint[1]-h/2));
    map.setAttribute('viewBox',[x,y,w,h].join(' '));
    zoomIn.disabled=mapScale>=4;zoomOut.disabled=mapScale<=1;
  }
  const zoomIn=node('button','＋','soft'),zoomOut=node('button','−','soft'),reset=node('button','全程','soft');
  zoomIn.setAttribute('aria-label','放大分析地圖');zoomOut.setAttribute('aria-label','縮小分析地圖');reset.setAttribute('aria-label','顯示完整滑行路線');
  zoomIn.onclick=()=>{mapScale=Math.min(4,mapScale*1.5);applyMapZoom()};
  zoomOut.onclick=()=>{mapScale=Math.max(1,mapScale/1.5);applyMapZoom()};
  reset.onclick=()=>{mapScale=1;applyMapZoom()};
  mapTools.append(zoomIn,zoomOut,reset);mapBox.append(mapTools);applyMapZoom();
  if(relief||ways.length)card.append(node('p',(ways.length?'© OpenStreetMap · OpenSkiMap · ODbL':'')+(relief?(ways.length?' · ':'')+'地形：國土地理院':''),'hint map-credit'));
  else card.append(node('p','此雪場暫無可用雪道底圖，僅顯示 GPS 軌跡。','hint'));
  const cursor=svgNode('circle',{r:6,fill:'#162c44',stroke:'#fff','stroke-width':2},map);
  const legend=node('div','','trail-legend');
  for(const kind of new Set(a.segments.map(s=>s.kind))){
    const key=node('span',trailKinds[kind].label);key.style.setProperty('--kind',trailKinds[kind].color);legend.append(key);
  }
  card.append(legend,metrics);

  const controls=node('div','','trail-chart-tabs');
  const chart=svgNode('svg',{viewBox:'0 0 420 133',class:'trail-chart',role:'img','aria-label':'速度曲線'},document.createDocumentFragment());
  const options=[['speed','速度'],['alt','海拔']];
  for(const [kind,label] of options){
    const b=node('button',label,'soft');b.dataset.metric=kind;b.onclick=()=>drawReviewChart(kind);controls.append(b);
  }
  const readout=node('p','','trail-readout');
  const slider=node('input','');slider.type='range';slider.min=0;slider.max=a.points.length-1;slider.value=0;
  slider.setAttribute('aria-label','沿滑行軌跡查看各時間的速度與海拔');
  const selection=node('select','');selection.setAttribute('aria-label','選擇回顧路段');
  selection.append(new Option('完整路段', ''));
  const list=node('div','','trail-segments');
  const start=a.points[0].t,end=a.points.at(-1).t;
  const chartX=t=>42+364*(t-start)/(end-start);
  let metric='speed',guide=null;
  function updateCursor(){
    const i=Number(slider.value),p=a.points[i],[x,y]=xy(plotted[i]);
    cursor.setAttribute('cx',x);cursor.setAttribute('cy',y);focusPoint=[x,y];if(mapScale>1)applyMapZoom();
    const vx=chartX(p.t);guide?.setAttribute('x1',vx);guide?.setAttribute('x2',vx);
    readout.textContent=fmt(p.t)+' · '+trailSpeed(a.speedSamples[i])+' · '+trailHeight(p.alt);
  }
  function drawReviewChart(kind){
    metric=kind;chart.setAttribute('aria-label',kind==='speed'?'速度曲線':'海拔曲線');
    for(const b of controls.children)b.setAttribute('aria-pressed',String(b.dataset.metric===kind));
    chart.replaceChildren();
    const values=kind==='speed'?a.speedSamples:a.points.map(p=>p.alt);
    const numbers=values.filter(Number.isFinite);
    if(!numbers.length){
      guide=null;svgNode('text',{x:210,y:65,'text-anchor':'middle',fill:'#526679'},chart,'沒有可用資料');return;
    }
    const low=kind==='speed'?0:Math.min(...numbers),high=Math.max(low+1,...numbers);
    for(const ratio of [0,.5,1]){
      const y=103-ratio*87,v=Math.round(low+(high-low)*ratio);
      svgNode('line',{x1:42,x2:406,y1:y,y2:y,stroke:'#dce4ea'},chart);
      svgNode('text',{x:37,y:y+4,'text-anchor':'end',fill:'#526679','font-size':11},chart,String(v));
    }
    const unit=kind==='speed'?'km/h':'m';
    svgNode('text',{x:4,y:12,fill:'#526679','font-size':10},chart,unit);
    svgNode('text',{x:42,y:124,fill:'#526679','font-size':11},chart,fmt(start));
    svgNode('text',{x:406,y:124,'text-anchor':'end',fill:'#526679','font-size':11},chart,fmt(end));
    const breaks=new Set(a.segments.filter(s=>s.kind==='gap').map(s=>s.last));
    let path='',next=true;
    values.forEach((v,i)=>{
      if(!Number.isFinite(v)){next=true;return}
      const y=103-87*(v-low)/(high-low);
      path+=(next||breaks.has(i)?'M':'L')+chartX(a.points[i].t).toFixed(1)+' '+y.toFixed(1)+' ';next=false;
    });
    svgNode('path',{d:path,fill:'none',stroke:kind==='speed'?'#087664':'#7048a9','stroke-width':2.3},chart);
    guide=svgNode('line',{x1:42,x2:42,y1:16,y2:103,stroke:'#263f57','stroke-dasharray':'3 3'},chart);updateCursor();
  }
  function chooseSegment(value){
    selection.value=value;
    const s=value===''?null:a.segments[Number(value)];
    slider.min=s?.first??0;slider.max=s?.last??a.points.length-1;slider.value=slider.min;
    lines.forEach((line,i)=>line?.setAttribute('opacity',!s||i===Number(value)?1:.2));
    for(const button of list.children)button.setAttribute('aria-pressed',String(button.dataset.index===value));
    updateCursor();
  }
  let descent=0;
  a.segments.forEach((s,i)=>{
    const label=a.runs.includes(s)?'第 '+(++descent)+' 趟下滑':trailKinds[s.kind].label;
    selection.append(new Option(fmt(a.points[s.first].t)+' · '+label,String(i)));
    const b=node('button','','trail-segment soft');
    b.dataset.index=String(i);b.onclick=()=>chooseSegment(String(i));b.setAttribute('aria-pressed','false');
    b.style.setProperty('--kind',trailKinds[s.kind].color);
    b.append(node('b',label),node('small',fmt(a.points[s.first].t)+' · '+trailTime(s.seconds)),
      node('span',s.kind==='gap'?'無可用軌跡':trailKm(s.distance)+' · '+trailSpeed(s.peak)+(s.delta===null?'':' · '+(s.delta>0?'+':'')+trailHeight(s.delta))));
    list.append(b);
  });
  slider.oninput=updateCursor;selection.onchange=()=>chooseSegment(selection.value);
  chart.onclick=e=>{
    const box=chart.getBoundingClientRect(),fraction=Math.max(0,Math.min(1,((e.clientX-box.left)/box.width*420-42)/364));
    const t=start+(end-start)*fraction;
    let l=Number(slider.min),r=Number(slider.max);
    while(l<r){const m=Math.floor((l+r)/2);if(a.points[m].t<t)l=m+1;else r=m}
    slider.value=l;updateCursor();
  };
  const phases=node('div','','review-phases');
  for(const [kind,label] of [['down','下滑'],['up','上升／纜車估算'],['rest','停留']]){
    const seconds=a.segments.filter(s=>s.kind===kind).reduce((sum,s)=>sum+s.seconds,0),cell=node('div','');cell.append(node('small',label),node('b',a.vertical===null&&kind!=='rest'?'—':trailTime(seconds)));phases.append(cell);
  }
  card.append(controls,chart,readout,slider,phases,extra,node('p',hint,'hint'),node('h3','逐段回顧'),selection,list);
  drawReviewChart(metric);
}
