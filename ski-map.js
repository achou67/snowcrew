// Original resort schematics. Diagram coordinates have no geographic meaning.
// Verified meeting points use their own WGS84 coordinates; all others are informational.
const skiResorts={
  '野澤溫泉':{
    image:'https://nozawaski.com/cms/wp-content/uploads/2026/11/Gerende2027-JP-web.jpg',slug:'nozawa',english:'NOZAWA ONSEN',official:'https://nozawaski.com/winter/course/map/',
    bounds:[36.906,138.437,36.941,138.535],
    features:[
      ['yamabiko','山彥滑行區','mixed','M248 38 C237 63 213 60 230 88 S257 106 220 138',268,74,'毛無山山頂附近，包含多條中、上級雪道。'],
      ['uenotaira','上之平','easy','M220 138 C188 150 202 179 163 197',154,148,'上ノ平是寬闊的緩坡，可由長坂或日影纜車前往。'],
      ['paradise','Paradise','easy','M163 197 C150 206 188 225 177 243',211,232,'寬廣的緩坡區，附近有 Paradise 四人吊椅。'],
      ['forest','林間雪道','easy','M177 243 C155 255 92 249 103 265 S161 274 130 289 S77 293 88 314 S111 325 69 348',53,280,'由 Paradise 通往日影的林間路線。'],
      ['schneider','Schneider','hard','M177 243 Q177 261 143 281 T100 319 L69 348',177,279,'連接 Paradise 與日影的上級稜線雪道。'],
      ['skyline','Skyline','mixed','M288 124 C300 158 284 175 305 199 S319 232 303 254 S324 281 311 312 L319 344',312,212,'沿稜線下滑，通往長坂、柄澤山麓方向。'],
      ['hikageLift','日影纜車','lift','M69 348 L163 197',69,232,'連接日影山麓與上之平。'],
      ['nagasakaLift','長坂纜車','lift','M228 351 L220 138',245,317,'由長坂山麓直上山彥區。']
    ],
    stations:[
      ['毛無山',248,38],['山彥休息站',220,138,36.918181,138.489525],['小毛無山',288,124],['上之平站',163,197],
      ['日影',69,348],['長坂站',228,351,36.9199332,138.4517962],['柄澤中心',319,344,36.915085,138.443385]
    ]
  },
  '藏王溫泉':{
    image:'https://zaomountainresort.com/wp-content/uploads/2025/12/210c598b11121dd10b3e11abbca219c6-scaled.jpg',slug:'zao',english:'ZAO ONSEN',official:'https://zaomountainresort.com/gerende/',
    bounds:[38.137,140.384,38.180,140.454],
    features:[
      ['zange','懺悔坂','run','M270 43 C245 66 271 79 241 98 S235 117 210 132',272,90,'地藏山頂站出發，通往 Paradise 三岔路。'],
      ['ice','樹冰原','run','M210 132 C217 155 251 142 245 169 S231 183 256 207 S266 232 243 249',281,165,'從懺悔坂銜接樹冰原，經過 Utopia 和百萬人滑行區。'],
      ['yokokura','橫倉之壁','hard','M256 268 Q267 292 243 309 L234 345',287,299,'橫倉滑行區內的陡坡，最大坡度為 38°。'],
      ['takatori','高鳥雪道','run','M111 198 C75 208 84 234 65 247 S105 263 74 284 S61 310 54 345',54,263,'由中央高原站一帶通往上之台。'],
      ['skyCable','Sky Cable','lift','M54 345 L111 198',57,210,'連接上之台站與中央高原站。'],
      ['chuo','中央纜車','lift','M154 357 L147 159',132,269,'連接中央纜車溫泉站與鳥兜站。'],
      ['sanroku','藏王山麓線','lift','M234 345 L203 211',207,306,'由藏王山麓站前往樹冰高原站。'],
      ['summit','藏王山頂線','lift','M203 211 L270 43',185,92,'由樹冰高原站前往地藏山頂站。']
    ],
    stations:[['地藏山頂站',270,43],['鳥兜站',147,159,38.165764,140.415086],['中央高原站',111,198],
      ['樹冰高原站',203,211,38.151778,140.409973],['上之台站',54,345,38.170814,140.398047],
      ['溫泉站',154,357,38.164833,140.395417],['藏王山麓站',234,345,38.161681,140.395153]]
  }
};
const skiPalette={easy:'#157b62',mixed:'#b14e30',hard:'#253442',lift:'#62459b',run:'#2e778d'};
const skiLegend={easy:'適合初學',mixed:'中至上級',hard:'上級',lift:'纜車',run:'雪道'};
let skiView='gps',lastDiagram='',skiScale=1,selectedStation=null;
const terrainSilhouette='<path fill="#ccddd7" d="M0 142 47 114 68 86 103 110 140 62 165 83 203 44 225 60 250 18 265 33 287 19 336 83 365 65 400 104V405H0Z"/><path fill="#e8f1ef" d="m0 169 59-36 21-24 19 23 43-46 19 15 39-38 24 21 25-46 18 20 16-17 58 60 28-14 31 44v274H0Z"/><path fill="#d4e2dd" d="m0 277 51-61 35-51 22 41 38-11 22 46 46 31 24 47 37-26 45-74 17-43 63 37v192H0Z"/><path fill="#e6eeeb" d="m0 346 54-55 39 9 40-50 91 78 32 12 64-40 47-33 33 10v128H0Z"/>';
function svgNode(tag,attrs,parent,text){
  const e=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);
  if(text!==undefined)e.textContent=text;
  parent.append(e);return e;
}
function nearestSkiStation(p,data){
  if(!p)return null;let best=null,min=200;
  for(const station of data.stations){if(station.length<5)continue;
    const dy=(p.lat-station[3])*111195,dx=(p.lon-station[4])*111195*Math.cos(p.lat*Math.PI/180);
    const metres=Math.hypot(dx,dy);if(metres<min){min=metres;best=station}}
  return best;
}
function skiDetail(title,detail,station){
  selectedStation=station||null;
  $('skiDetail').replaceChildren(node('b',title),node('span',detail));
  if(station?.length===5){const b=node('button','約在此站','alt');b.onclick=()=>choose(point(station[3],station[4]),station[0]);$('skiDetail').append(b)}
}
function diagramLabel(g,x,y,name,cls){return svgNode('text',{x,y,'text-anchor':'middle',class:cls},g,name)}
function drawDiagram(data){
  const members=state.members.map(m=>({m,p:m.id===session.id?(latest||m.pos):m.pos}));
  const groups=new Map();
  for(const {m,p} of members){const station=nearestSkiStation(p,data);if(!station)continue;
    const list=groups.get(station[0])||[];list.push({name:m.id===session.id?'我':m.name,stale:Date.now()-p.t>120000});groups.set(station[0],list)}
  const meet=nearestSkiStation(state.meet,data);
  const signature=JSON.stringify([state.resort,[...groups],meet?.[0]]);
  if(lastDiagram===signature)return;
  lastDiagram=signature;
  const svg=$('resortDrawing');
  const focusedLabel=svg.contains(document.activeElement)?document.activeElement.getAttribute('aria-label'):null;
  svg.replaceChildren();
  const bg=svgNode('g',{'aria-hidden':'true'},svg);bg.innerHTML=terrainSilhouette;
  const strokes=svgNode('g',{},svg),labels=svgNode('g',{},svg);
  function activate(el,fn){el.setAttribute('role','button');el.setAttribute('tabindex','0');el.onclick=fn;el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();fn()}};if(focusedLabel&&el.getAttribute('aria-label')===focusedLabel)el.focus({preventScroll:true})}
  for(const [id,name,type,d,x,y,desc] of data.features){
    const g=svgNode('g',{'aria-label':name+' · '+skiLegend[type],'data-route':id,class:'skiFeature'},strokes);
    const attr={d,fill:'none','stroke-linecap':'round','stroke-linejoin':'round'};
    svgNode('path',{...attr,stroke:'#fcfffd','stroke-width':type==='lift'?5:9},g);
    svgNode('path',{...attr,stroke:skiPalette[type],'stroke-width':type==='lift'?2.5:4,'stroke-dasharray':type==='lift'?'4 4':'none'},g);
    svgNode('path',{...attr,stroke:'transparent','stroke-width':16},g);
    const select=()=>skiDetail(name,skiLegend[type]+' · '+desc);activate(g,select);
    const t=diagramLabel(labels,x,y,name,'routeLabel');t.setAttribute('fill',skiPalette[type]);t.onclick=select;
  }
  for(const station of data.stations){
    const [name,x,y]=station,g=svgNode('g',{'aria-label':name,class:'skiFeature'},svg);
    svgNode('circle',{cx:x,cy:y,r:12,fill:'transparent'},g);
    svgNode('circle',{cx:x,cy:y,r:4,fill:'#fff',stroke:'#304d49','stroke-width':2},g);
    diagramLabel(g,x,y+16,name,'stationLabel');
    const nearby=groups.get(name)||[];
    const detail=nearby.length?'附近隊友 · '+nearby.map(k=>k.name+(k.stale?'（舊位置）':'')).join('、'):'雪場地標';
    const select=()=>skiDetail(name,detail,station);
    if(selectedStation===station){const text=$('skiDetail').children[1];if(text&&text.textContent!==detail)text.textContent=detail}
    activate(g,select);
    if(nearby.length||name===meet?.[0]){
      const title=(name===meet?.[0]?'⚑ ':'')+nearby.map(k=>k.name).join('、');
      const label=title.length>10?nearby.length+' 位隊友':title;
      const width=Math.max(32,[...label].length*12+14);
      svgNode('rect',{x:x-width/2,y:y-27,width,height:20,rx:8,fill:name===meet?.[0]?'#816020':nearby.every(k=>k.stale)?'#687875':'#155953'},g);
      diagramLabel(g,x,y-13,label,'nearLabel');
    }
  }
}
function setSkiView(view){
  skiView=view;const data=skiResorts[state?.resort];
  if(!data)skiView='gps';
  if(skiView==='gps')fit();else renderMap();
}
function syncSkiView(){
  const data=skiResorts[state?.resort],overview=!!data&&skiView==='overview',official=!!data&&skiView==='official';
  const guide=overview||official;
  show('skiToolbar',!!data);show('skiGuide',guide);show('skiDiagram',overview);show('map',!guide);show('mapLegend',!!data&&!guide);show('officialPanel',official);
  $('overviewTab').setAttribute('aria-pressed',String(guide));$('gpsTab').setAttribute('aria-pressed',String(!guide));
  $('guideDiagramTab').setAttribute('aria-pressed',String(overview));$('officialTab').setAttribute('aria-pressed',String(official));
  if(data){
    $('officialSki').href=data.official;$('skiEnglish').textContent=data.english;
    $('skiTitle').textContent=state.resort+'滑雪場';
  }
  if(overview)drawDiagram(data);
  if(official&&$('pistePoster').getAttribute('src')!==data.image){$('pistePoster').style.width='100%';loadPoster(data.image)}
  return guide;
}
let posterTimeout;
function loadPoster(url){
  clearTimeout(posterTimeout);
  show('posterStatus',true);$('posterStatus').textContent='正在載入官方雪道圖…';show('pistePoster',false);
  $('posterZoom').textContent='重新載入';$('posterZoom').disabled=false;
  $('pistePoster').removeAttribute('src');$('pistePoster').src=url;
  posterTimeout=setTimeout(()=>{if($('pistePoster').hidden){$('posterStatus').textContent='官方雪道圖載入較慢，可重新載入或開啟官方圖源。';$('posterZoom').textContent='重新載入'}},8000);
}
function initSkiPanel(){
  $('officialTab').onclick=()=>setSkiView('official');
  $('pistePoster').onload=()=>{clearTimeout(posterTimeout);show('posterStatus',false);show('pistePoster',true);$('posterZoom').disabled=false;$('posterZoom').textContent=$('pistePoster').style.width==='240%'?'全圖':'放大'};
  $('pistePoster').onerror=()=>{clearTimeout(posterTimeout);show('pistePoster',false);$('posterStatus').textContent='官方全圖載入失敗，可切到「互動示意圖」查看路線。';show('posterStatus',true);$('posterZoom').disabled=false;$('posterZoom').textContent='重新載入'};
  $('posterZoom').onclick=()=>{const img=$('pistePoster');if(img.hidden){const url=skiResorts[state?.resort]?.image;if(url)loadPoster(url);return}const enlarged=img.style.width==='240%';img.style.width=enlarged?'100%':'240%';$('posterZoom').textContent=enlarged?'放大':'全圖'};
  $('overviewTab').onclick=()=>{if(skiView==='gps')setSkiView('overview')};
  $('guideDiagramTab').onclick=()=>setSkiView('overview');$('gpsTab').onclick=()=>setSkiView('gps');
  $('skiZoom').onclick=()=>{skiScale=skiScale===1?1.7:1;$('resortDrawing').style.width=100*skiScale+'%';$('skiZoom').textContent=skiScale===1?'放大':'全圖'};
  $('officialSki').onclick=e=>{if(native){e.preventDefault();rpc('skiWebsite',{resort:state.resort}).catch(err=>toast(err.message))}};
}
function resetSkiView(){
  skiView='gps';lastDiagram='';skiScale=1;selectedStation=null;
  $('resortDrawing').style.width='100%';$('skiZoom').textContent='放大';
  $('skiDetail').replaceChildren(node('span','點雪道看介紹，點有座標的車站可約集合。'));
}

