import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=['ski-map.js','ski-geometry.js'].map(f=>fs.readFileSync(new URL('./'+f,import.meta.url),'utf8')).join('\n');
function app(){
 const ids=new Map(), events=new Map();
 class El{
   constructor(tag){this.tag=tag;this.children=[];this.style={};this.attr={};this.hidden=false;this.textContent=''}
   append(...kids){this.children.push(...kids)}
   replaceChildren(...kids){this.children=kids}
   setAttribute(k,v){this.attr[k]=String(v)}
   getAttribute(k){return this.attr[k]}
   focus(){doc.activeElement=this}
   contains(e){return this===e||this.children.some(n=>n.contains?.(e))}
   get src(){return this.attr.src}
   set src(v){this.attr.src=v}
 }
 const $=id=>{if(!ids.has(id))ids.set(id,new El(id));return ids.get(id)};
 const doc={createElementNS:(_,t)=>new El(t),activeElement:null};
 let stored=null,calls=0,network=true;
 const window={addEventListener:(e,cb)=>events.set(e,cb)};
 const ways=[{line:[[36.92,138.45],[36.921,138.452]],grade:'easy',name:'雪道'}];
 const ctx=vm.createContext({Date,AbortSignal,URL,state:{resort:'野澤溫泉',members:[]},tab:'map',session:{id:'me'},latest:null,native:false,
   get:async()=>stored,put:async(k,v)=>{stored=v},renderMap:()=>{},fetch:async()=>{calls++;if(!network)throw Error('offline');return {ok:true,json:async()=>({elements:[{geometry:[{lat:36.92,lon:138.45},{lat:36.921,lon:138.452}],tags:{'piste:type':'downhill'}}]})}},
   $,document:doc,window,node:(tag,txt)=>Object.assign(new El(tag),{textContent:txt}),show:(id,v)=>$(id).hidden=!v,
   zoom:15,project:p=>({x:p.lon,y:p.lat}),setTimeout,clearTimeout});
 vm.runInContext(source,ctx);const ev=q=>vm.runInContext(q,ctx);
 return {ev,ctx,events,ways,$,get calls(){return calls},store:v=>stored=v,net:v=>network=v};
}
test('concurrent first use and retries share one fetch',async()=>{const a=app();await Promise.all([a.ev("loadSkiGeometry('野澤溫泉')"),a.ev("loadSkiGeometry('野澤溫泉')"),a.ev("loadSkiGeometry('野澤溫泉',true)")]);assert.equal(a.calls,1)});
test('fresh valid cache with zero requests',async()=>{const a=app();a.store({ways:a.ways,saved:Date.now()});await a.ev("loadSkiGeometry('野澤溫泉')");assert.equal(a.calls,0);assert.match(a.ev('drawSkiGeometry(400,400,0,0)'),/已儲存/)});
test('stale cache stays visible while offline',async()=>{const a=app();a.store({ways:a.ways,saved:0});a.net(false);await a.ev("loadSkiGeometry('野澤溫泉')");assert.match(a.ev('drawSkiGeometry(400,400,0,0)'),/已儲存/);assert.equal(a.$('tiles').children[0].children.filter(e=>e.tag==='path').length,2)});
test('damaged stored geometry does not break drawing',async()=>{const a=app();a.store({ways:[{line:[]},null],saved:Date.now()});await a.ev("loadSkiGeometry('野澤溫泉')");assert.doesNotThrow(()=>a.ev('drawSkiGeometry(400,400,0,0)'));assert.equal(a.calls,1)});
test('online event retries a previously failed active GPS map',async()=>{const a=app();a.net(false);a.ev("skiView='gps'");await a.ev("loadSkiGeometry('野澤溫泉')");a.net(true);a.events.get('online')?.();await new Promise(r=>setTimeout(r,2));assert.equal(a.calls,2);assert.equal(a.ev("resortGeometry.get('pistes-v1-nozawa').ways.length"),1)});
test('selected station stays accurate as a friend leaves',()=>{const a=app();a.ctx.state.members=[{id:'x',name:'朋友',pos:{lat:36.9199332,lon:138.4517962,t:Date.now()}}];a.ev("drawDiagram(skiResorts['野澤溫泉'])");const station=a.$('resortDrawing').children.find(k=>k.attr['aria-label']==='長坂站');station.onkeydown({key:'Enter',preventDefault(){}});assert.ok(a.$('skiDetail').children.some(k=>k.textContent.includes('朋友')));a.ctx.state.members=[];a.ev("drawDiagram(skiResorts['野澤溫泉'])");assert.ok(!a.$('skiDetail').children.some(k=>k.textContent.includes('朋友')))});
test('poster error gives clearly labelled retry',()=>{const a=app();a.ev('initSkiPanel()');a.$('pistePoster').onerror();assert.match(a.$('posterZoom').textContent,/重新|重試/)});
test('near-station threshold, other resort, unknown position',()=>{const a=app();assert.equal(a.ev("nearestSkiStation({lat:36.9199332+199/111195,lon:138.4517962},skiResorts['野澤溫泉'])[0]"),'長坂站');assert.equal(a.ev("nearestSkiStation({lat:36.9199332+201/111195,lon:138.4517962},skiResorts['野澤溫泉'])"),null);assert.equal(a.ev("nearestSkiStation(null,skiResorts['藏王溫泉'])"),null)});



