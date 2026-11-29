const trailKinds={
  down:{label:'下滑',color:'#087664'},up:{label:'上升',color:'#7048a9'},
  rest:{label:'停留',color:'#788899'},travel:{label:'移動',color:'#2769a7'},gap:{label:'定位中斷',color:'#be641d'}
};

function skiDistance(a,b){
  const rad=Math.PI/180;
  const v=Math.sin((b.lat-a.lat)*rad/2)**2+
    Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin((b.lon-a.lon)*rad/2)**2;
  return 12742000*Math.asin(Math.sqrt(Math.min(1,v)));
}

function analyseTrail(raw,pauses=[]){
  const points=raw.filter(p=>validTrailPoint(p)&&(!Number.isFinite(p.accuracy)||p.accuracy<=50))
    .map(p=>({...p,alt:Number.isFinite(p.altitude)&&p.altitude>=-500&&p.altitude<=9000&&
      (!Number.isFinite(p.altitudeAccuracy)||p.altitudeAccuracy<=25)?p.altitude:null}))
    .sort((a,b)=>a.t-b.t).filter((p,i,a)=>i===0||p.t>a[i-1].t);
  const edges=[];
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],seconds=(b.t-a.t)/1000;
    const metres=skiDistance(a,b),speed=metres/seconds;
    const gap=seconds>45||speed>55||pauses.some(([start,end])=>a.t<end&&b.t>=start);
    const noise=Math.min(10,Math.max(3,Math.min(a.accuracy??6,b.accuracy??6)));
    const reported=[a.speed,b.speed].filter(v=>Number.isFinite(v)&&v>=0&&v<=55);
    const moved=!gap&&(metres>=noise||reported.some(v=>v>=1.5));
    edges.push({i,seconds,metres:moved?metres:0,speed:gap?null:!moved?0:
      (reported.length===2?reported.reduce((s,v)=>s+v,0)/2:speed)*3.6,gap,moved});
  }
  const segments=[];
  function add(part,kind){
    if(!part.length)return;
    const first=part[0].i-1,last=part.at(-1).i;
    const previous=segments.at(-1);
    if(previous&&previous.kind===kind&&kind!=='gap'){
      previous.last=last;previous.edges.push(...part);
    }else segments.push({kind,first,last,edges:[...part]});
  }
  let block=[];
  function finishBlock(){
    if(!block.length)return;
    const seconds=block.reduce((s,e)=>s+e.seconds,0);
    const moving=block.filter(e=>e.moved).reduce((s,e)=>s+e.seconds,0);
    const first=points[block[0].i-1],last=points[block.at(-1).i];
    const delta=first.alt===null||last.alt===null?null:last.alt-first.alt;
    const threshold=Math.max(8,seconds*.32);
    const kind=moving<seconds*.35?'rest':delta===null||Math.abs(delta)<threshold?'travel':delta<0?'down':'up';
    add(block,kind);block=[];
  }
  for(const e of edges){
    if(e.gap){finishBlock();add([e],'gap');continue}
    block.push(e);
    if(points[e.i].t-points[block[0].i-1].t>=20_000)finishBlock();
  }
  finishBlock();
  const speedSamples=points.map(()=>null);
  for(let i=0;i<edges.length;i++){
    const e=edges[i];
    if(e.gap)continue;
    const span=[edges[i-1],e,edges[i+1]].filter(x=>x&&!x.gap).map(x=>x.speed).sort((a,b)=>a-b);
    speedSamples[e.i]=span[Math.floor((span.length-1)/2)];
  }
  let distance=0,moving=0,peak=null,vertical=0,downDistance=0,recorded=0,completeAltitude=false;
  for(const seg of segments){
    seg.seconds=(points[seg.last].t-points[seg.first].t)/1000;
    seg.distance=seg.edges.reduce((s,e)=>s+e.metres,0);
    seg.moving=seg.edges.filter(e=>e.moved).reduce((s,e)=>s+e.seconds,0);
    const startAlt=points[seg.first].alt,endAlt=points[seg.last].alt;
    seg.delta=startAlt===null||endAlt===null||seg.kind==='gap'?null:endAlt-startAlt;
    seg.peak=null;
    for(let i=seg.first+1;i<=seg.last;i++){
      const speed=speedSamples[i];if(speed!==null)seg.peak=Math.max(seg.peak??0,speed);
    }
    distance+=seg.distance;moving+=seg.moving;
    if(seg.kind!=='gap')recorded+=seg.seconds;
    if(seg.delta!==null&&seg.seconds>=5)completeAltitude=true;
    if(seg.peak!==null)peak=Math.max(peak??0,seg.peak);
    if(seg.kind==='down'){downDistance+=seg.distance;vertical+=Math.max(0,-seg.delta)}
  }
  const runs=segments.filter(s=>s.kind==='down'&&s.seconds>=15&&s.distance>=30);
  const climbs=segments.filter(s=>s.kind==='up'&&s.seconds>=15&&s.delta>=12);
  const heights=points.map(p=>p.alt).filter(Number.isFinite);
  return {points,segments,speedSamples,distance,moving,peak,recorded,runs,climbs,downDistance,
    vertical:completeAltitude?vertical:null, highest:heights.length?Math.max(...heights):null,
    lowest:heights.length?Math.min(...heights):null,average:moving?distance/moving*3.6:null};
}

function sampleSkiTrack(start,resort){
  const origin=resort==='藏王溫泉'?[38.166,140.412]:[36.920,138.451];
  const steps=[
    [15,0,0,0],[55,.010,.002,325],[42,-.008,.001,-310],[18,0,0,0],
    [58,.011,-.001,370],[48,-.010,-.002,-352],[22,0,0,0],
    [48,.008,.001,235],[37,-.008,.001,-225],[15,0,0,0]
  ];
  let [lat,lon]=origin,alt=650,t=start;
  const points=[{lat,lon,t,altitude:alt,accuracy:5,altitudeAccuracy:8}];
  for(const [n,dLon,dLat,dAlt] of steps){
    for(let j=1;j<=n;j++){
      points.push({lat:lat+dLat*j/n+Math.sin(Math.PI*j/n)*dLon*.12,
        lon:lon+dLon*j/n,t:t+j*5000,altitude:alt+dAlt*j/n,accuracy:5,altitudeAccuracy:8});
    }
    lat+=dLat;lon+=dLon;alt+=dAlt;t+=5000*n;
  }
  return points;
}
