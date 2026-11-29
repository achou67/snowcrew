import {spawn} from 'node:child_process';
import {mkdtempSync,readFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createService} from './server.mjs';
const chrome=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const server=createService(':memory:');await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const profile=mkdtempSync(path.join(os.tmpdir(),'snowcrew-test-'));
const browser=spawn(chrome,[...(process.env.CHROME_TEST_COMPAT ? ['--no-sandbox'] : []),'--headless','--in-process-gpu','--disable-software-rasterizer','--disable-gpu','--disable-extensions','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true});
browser.stderr.on('data',chunk=>{if(process.env.SHOW_BROWSER_LOG)process.stderr.write(chunk)});
browser.on('exit',code=>{if(code&&process.env.SHOW_BROWSER_LOG)console.error('Chrome exit',code)});
let stage='launching browser';
const deadline=setTimeout(()=>{console.error('Timed out: '+stage);browser.kill();process.exit(1)},120000);
try{
  let endpoint;while(!endpoint){await new Promise(r=>setTimeout(r,100));try{const [port,route]=readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').trim().split(/\r?\n/);if(route)endpoint='ws://127.0.0.1:'+port+route}catch{}}
  stage='connecting to Chrome';const ws=new WebSocket(endpoint);await once(ws,'open');
  let id=0;const calls=new Map();
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(!m.id)return;const c=calls.get(m.id);if(!c)return;calls.delete(m.id);m.error?c.reject(Error(m.error.message)):c.resolve(m.result)};
  function send(method,params={},sessionId){stage=method+' '+(params.expression||'');const n=++id;return new Promise((resolve,reject)=>{calls.set(n,{resolve,reject});ws.send(JSON.stringify({id:n,method,params,sessionId}))})}
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  async function tab(){
    const {browserContextId}=await send('Target.createBrowserContext');
    const {targetId}=await send('Target.createTarget',{url:'about:blank',browserContextId});
    const {sessionId:s}=await send('Target.attachToTarget',{targetId,flatten:true});
    const ev=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},s);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
    await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true},s);
    await send('Network.enable',{},s);
    await send('Browser.grantPermissions',{origin:base,permissions:['geolocation'],browserContextId});await send('Emulation.setGeolocationOverride',{latitude:36.92,longitude:138.453,accuracy:5},s);
    await send('Page.navigate',{url:base},s);
    const wait=async (expression,timeout=12000)=>{const end=Date.now()+timeout;while(Date.now()<end){if(await ev(expression))return;await sleep(100)}throw Error('UI timeout '+expression+' '+await ev("document.body.innerText.slice(-600)"))};
    await wait("!!document.querySelector('#openApp')");
    const mouse=(type,x,y)=>send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1},s);
    const click=async id=>{await wait("typeof busy!=='undefined' && !busy");await ev("document.getElementById("+JSON.stringify(id)+").click()")};
    const navigate=url=>send('Page.navigate',{url},s);
    const offline=async enabled=>{
      // Chrome can exempt loopback from network throttling. Block the room API on this client too.
      await send('Network.setBlockedURLs',{urls:enabled?[base+'/api/*']:[]},s);
      await send('Network.emulateNetworkConditions',{offline:enabled,latency:0,downloadThroughput:-1,uploadThroughput:-1},s);
    };
    const fix=(latitude,longitude)=>send('Emulation.setGeolocationOverride',{latitude,longitude,accuracy:5},s);
    const foreground=()=>send('Page.bringToFront',{},s);
    return {ev,wait,mouse,click,navigate,offline,fix,foreground};
  }
  const a=await tab(),b=await tab();
  await a.ev("$('demo').click()");await a.wait("sample && !$('group').hidden");
  await a.click('overviewTab');
  await a.ev("const teammate=state.members.find(m=>m.id!==session.id && m.pos);const locate=$('people').querySelector('[data-group-focus='+CSS.escape(teammate.id)+']');locate.scrollIntoView({block:'center'});locate.click()");
  await a.wait("skiView==='gps' && document.activeElement.dataset.mapFocus===teammate.id && document.activeElement.getBoundingClientRect().top>=0 && document.activeElement.getBoundingClientRect().bottom<=innerHeight");
  assert.ok(await a.ev("center.lat===teammate.pos.lat && center.lon===teammate.pos.lon"));
  await a.ev("$('fit').click();window.scrollTo(0,0)");
  console.log('Locating a teammate scrolls to their GPS pin from the resort guide.');
  await a.click('overviewTab');
  await a.ev("document.querySelector('[aria-label=長坂站]').dispatchEvent(new MouseEvent('click',{bubbles:true}));$('skiDetail').querySelector('button').click()");
  assert.equal(await a.ev("$('meetName').value"),'長坂站');
  assert.equal(await a.ev("document.activeElement.textContent"),'送出集合點');
  await a.ev("$('meetForm').requestSubmit()");
  assert.equal(await a.ev("state.meet.name"),'長坂站');
  await a.ev("choose({...state.meet});");
  assert.equal(await a.ev("$('meetName').value"),'長坂站附近');
  await a.click('cancelMeet');
  await a.ev("choose(point(36.90,138.47));");
  assert.equal(await a.ev("$('meetName').value"),'地圖集合點');
  await a.ev("$('meetName').value='纜車入口旁';$('meetForm').requestSubmit()");
  assert.equal(await a.ev("state.meet.name"),'纜車入口旁');
  await a.ev("sampleRoom();window.scrollTo(0,0)");
  console.log('Meeting names are prefilled from stations or map points, ready to submit or edit.');
  assert.ok(await a.ev("!$('map').hidden && $('gpsTab').getAttribute('aria-pressed')==='true' && $('skiToolbar').firstElementChild.id==='gpsTab' && !!document.querySelector('.gpsWays path')"));
  await a.click('overviewTab');
  assert.equal(await a.ev("!$('skiDiagram').hidden && $('map').hidden && document.querySelectorAll('[data-route]').length===8"),true);
  await a.ev("document.querySelector('[data-route=forest]').dispatchEvent(new MouseEvent('click',{bubbles:true}))");
  assert.ok((await a.ev("$('skiDetail').textContent")).includes('林間'));
  await a.ev("$('officialTab').click()");assert.equal(await a.ev("!$('officialPanel').hidden && $('pistePoster').src===skiResorts['野澤溫泉'].image"),true);
  // Reproduce official-map -> journal -> analysis -> return while a periodic tick runs.
  await a.click('logTab');
  await a.wait("!!document.querySelector('.log-open')");
  const beforeHiddenFit=await a.ev("zoom");
  await a.ev("mapMoved=false;fit();tick()");
  assert.equal(await a.ev("zoom"),beforeHiddenFit,'hidden map must not change zoom');
  await a.ev("document.querySelector('.log-menu-toggle').click()");
  assert.ok(await a.ev("!document.querySelector('.log-menu-panel').hidden"));
  await a.ev("document.querySelector('.log-menu-panel button:last-child').click()");
  await a.ev("document.querySelector('.log-open').click()");
  await a.wait("!$('logDetail').hidden && !!document.querySelector('.trail-review .trail-map')");
  await a.click('closeLogDetail');await a.click('back');
  await a.wait("skiView==='gps' && !$('map').hidden && zoom>=12 && !!document.querySelector('#art #terrainRelief')");
  assert.equal(await a.ev("state.resort"),'野澤溫泉');
  assert.ok(await a.ev("!document.querySelector('#mapScale').textContent.includes('2000 km')"));
  await a.offline(true);
  await a.ev("$('gpsTab').click()");await a.wait("!!document.querySelector('.gpsWays path')");
  assert.ok(await a.ev("document.querySelectorAll('.gpsWays path').length >= 24 && !document.getElementById('mapLegend').hidden && document.querySelectorAll('.pin').length === 3 && !resortGeometry.has('pistes-v1-nozawa')"));
  await a.wait("document.getElementById('terrainRelief')?.naturalWidth > 0");
  await a.offline(false);await a.wait("!$('map').hidden && !!document.querySelector('.landmark')");
  const mapBefore=await a.ev("({z:zoom,x:Number.parseFloat(document.querySelector('.landmark').style.left)})");
  await a.ev("$('plus').click()");
  assert.equal(await a.ev("zoom"),mapBefore.z+1);
  assert.ok(await a.ev("document.querySelector('#map > .gpsWays .routeLabel')?.textContent && document.querySelector('#map > .gpsWays path')"));
  await a.ev("$('fit').click()");await a.wait("!busy");
  const position=()=>a.ev("({land:parseFloat(document.querySelector('.landmark').style.left),pin:parseFloat(document.querySelector('.pin').style.left),left:$('map').getBoundingClientRect().left,top:$('map').getBoundingClientRect().top})");
  const first=await position(),x=first.left+34,y=first.top+85;
  await a.mouse('mousePressed',x,y);await a.mouse('mouseMoved',x+21,y+12);await a.mouse('mouseReleased',x+21,y+12);
  const next=await position();
  assert.ok(Math.abs(next.land-first.land-21)<.1 && Math.abs(next.pin-first.pin-21)<.1,'landmark and teammate move together');
  await a.ev("$('pick').click()");await a.wait("picking && !busy");
  await a.ev("let before=JSON.stringify(center);map.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}));if(before===JSON.stringify(center))throw Error('Keyboard pan failed');map.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}));$('meetName').value='山麓站';$('meetForm').requestSubmit()");
  await a.wait("state.meet?.name==='山麓站'");await a.ev("$('record').click()");await a.wait("!!track && $('recordDialog').open");await a.wait("$('recordStats').textContent.includes('最高速度') && !$('recordStats').textContent.includes('目前速度')");await a.click('pauseRecord');await a.wait("!!track.pausedAt && $('recordStats').textContent.includes('最高速度')");await a.click('pauseRecord');await a.wait("!track.pausedAt");await a.click('saveRecord');await a.click('confirmSave');await a.wait("!track");await a.ev("$('logTab').click()");await a.wait("!!document.querySelector('.log-open')");await a.ev("document.querySelector('.log-open').click()");await a.wait("!!document.querySelector('.trace')");
  assert.ok(await a.ev("document.querySelector('.review-extra').textContent.includes('下滑趟數3')"));
  await a.ev("document.querySelector('[data-metric=alt]').click()");
  assert.equal(await a.ev("document.querySelector('.trail-chart').getAttribute('aria-label')"),'海拔曲線');
  await a.ev("const run=[...document.querySelectorAll('.trail-segment')].find(b=>b.textContent.includes('第 2 趟'));run.click()");
  assert.ok(await a.ev("Number(document.querySelector('.trail-review input[type=range]').min)>0 && !!document.querySelector('.trace [opacity=\".2\"], .trace [opacity=\"0.2\"]')"));
  await a.ev("window.confirm=()=>true;finish()");await a.wait("!session");
  assert.ok(await a.ev("$('joinShare').checked && $('joinRecord').checked && !$('joinOptions').hidden"),'host defaults to sharing and recording');
  await a.ev("$('nick').value='A';$('joinShare').checked=false;$('joinRecord').checked=false;$('roomForm').requestSubmit()");await a.wait("session?.key && !!state && !busy");
  assert.ok(await a.ev("!sharing && !track"),'host opt-out is respected');
  assert.ok(await a.ev("!$('map').hidden && $('skiDiagram').hidden && skiView==='gps'"));
  await a.click('shareInvite');
  const invite=await a.ev("$('inviteText').value"),code=await a.ev("session.code");
  assert.equal(new URL(invite).hash,'#join='+code);
  await a.click('closeInvite');
  await b.navigate(invite); // A hash-only navigation when the recipient already has the lobby open.
  await b.wait("!$('joinFields').hidden && $('invite').value==="+JSON.stringify(code));
  assert.ok(await b.ev("$('joinShare').checked && $('joinRecord').checked"),'new join defaults to sharing and recording');
  await b.ev("$('nick').value='B';$('joinShare').checked=false;$('joinRecord').checked=false;$('roomForm').requestSubmit()");await b.wait("state?.members.length===2");
  await b.wait("!busy");assert.ok(await b.ev("!sharing && !track"),'opt-out is respected');
  const bId=await b.ev("session.id");
  await b.ev("window.qaOldDocument=true;setTimeout(()=>location.reload(),0)");
  await b.wait("!window.qaOldDocument && typeof state!=='undefined' && state?.members.length===2 && document.readyState==='complete'");
  assert.equal(await b.ev("session.id"),bId);
  assert.ok(await b.ev("!$('map').hidden && $('skiDiagram').hidden && skiView==='gps'"));
  await a.ev("refresh()");
  assert.equal(await a.ev("state.members.length"),2);
  console.log('Invite link opens join form; recipient keeps identity after reload.');

  await a.click('overviewTab');
  await a.ev("document.querySelector('[aria-label=長坂站]').dispatchEvent(new MouseEvent('click',{bubbles:true}));$('skiDetail').querySelector('button').click()");
  assert.equal(await a.ev("$('meetName').value"),'長坂站');
  await a.ev("$('meetTime').value=localTime(Date.now()+5*60000);$('meetForm').requestSubmit()");
  await a.wait("!busy && state.meet?.name==='長坂站'");
  await b.ev("refresh()");
  await b.wait("$('meeting').textContent.includes('長坂站')");
  assert.equal(await b.ev("state.meet.id"),await a.ev("state.meet.id"));
  await b.ev("Array.from($('meeting').querySelectorAll('button')).find(el=>el.textContent==='會到').click()");
  await b.wait("state.meet.replies[session.id]==='會到'");
  await a.ev("refresh()");
  assert.ok((await a.ev("$('meeting').textContent")).includes('B會到'));
  console.log('Both clients share station coordinates, meeting identity and RSVP.');
  assert.equal(await b.ev("$('meeting').textContent.includes('撤銷集合點')"),false);
  await a.click('gpsTab');
  await a.ev("[...$('meeting').querySelectorAll('button')].find(b=>b.textContent==='撤銷集合點').click()");
  await a.wait("$('cancelMeetingDialog').open");
  await a.click('keepMeeting');
  assert.ok(await a.ev("!!state.meet && !!document.querySelector('.pin.meet')"));
  await a.ev("[...$('meeting').querySelectorAll('button')].find(b=>b.textContent==='撤銷集合點').click()");
  await a.click('confirmCancelMeeting');
  await a.wait("!busy && state.meet===null && !document.querySelector('.pin.meet')");
  await b.ev("refresh()");
  await b.wait("state.meet===null && !$('meeting').textContent.includes('B會到') && !document.querySelector('.pin.meet')");
  console.log('Cancelling a meeting removes the pin and RSVP for both clients.');

  await a.foreground();
  await a.click('record');await a.wait("!!track && !!latest && !busy");
  await a.click('closeRecording');await a.click('crewSettings');await a.click('toggleShare');
  await a.click('closeSettings');
  await a.wait("!!sharing");
  // Supply a fresh sensor fix at the same position after consent.
  await a.fix(36.92,138.453);
  await a.wait("!!sharing && !busy",22000);
  await b.ev("refresh()");await b.wait("state.members.find(m=>m.name==='A')?.pos");
  await b.click('gpsTab');
  await b.wait("Array.from(document.querySelectorAll('.pin')).some(el=>el.textContent==='A')");

  // Advance only the observer's display clock to check the stale-position threshold.
  await b.ev("window.qaRealNow=Date.now;Date.now=()=>window.qaRealNow()+121000;draw()");
  assert.ok(await b.ev("Array.from(document.querySelectorAll('.pin.stale')).some(el=>el.textContent==='A')"));
  await b.ev("Date.now=window.qaRealNow;delete window.qaRealNow;draw()");
  await a.offline(true);
  await a.ev("refresh()");await a.wait("!$('network').hidden");
  await sleep(5200); // GPS writes are throttled in normal use.
  await a.fix(36.9211,138.4541);
  await a.wait("latest?.lat===36.9211");
  await b.ev("refresh()");
  assert.notEqual(await b.ev("state.members.find(m=>m.name==='A').pos.lat"),36.9211);
  await a.offline(false);
  // The skier stands still after reconnecting. Their last offline fix must reach the group.
  const waitForPeer=async (expression,timeout=16000)=>{
    const end=Date.now()+timeout;
    while(Date.now()<end){await b.ev("refresh()");if(await b.ev(expression))return;await sleep(350)}
    throw Error('Peer state did not converge: '+expression);
  };
  await waitForPeer("state.members.find(m=>m.name==='A').pos?.lat===36.9211");
  await a.offline(true);await a.click('crewSettings');await a.click('toggleShare');await a.wait("!sharing && !!track && !busy");await a.click('closeSettings');
  await sleep(4200);await a.fix(36.9217,138.4544);await a.wait("latest?.lat===36.9217");
  await b.ev("refresh()");assert.equal(await b.ev("state.members.find(m=>m.name==='A').pos?.lat"),36.9211);
  await a.offline(false);
  await waitForPeer("state.members.find(m=>m.name==='A').pos===null");
  await a.click('record');await a.click('saveRecord');await a.click('confirmSave');await a.wait("!track && !busy");await a.click('logTab');
  await a.wait("!!document.querySelector('.log-open')");await a.ev("document.querySelector('.log-open').click()");
  await a.wait("!!document.querySelector('.trace')");
  assert.ok(await a.ev("document.querySelector('.trail-review').textContent.includes('缺少可用的海拔資料')"));
  const saved=await a.ev("(async()=>({count:(await readTrailPoints(logs[0].id)).length,hasOffline:(await readTrailPoints(logs[0].id)).some(p=>p.lat===36.9217)}))()");
  assert.ok(saved.count>=2 && saved.hasOffline);
  assert.equal(await a.ev("(async()=>{rawStore.set('trail.qa-legacy',[{t:4000,lat:36.9,lon:138.45}]);await appendTrailPoint('qa-legacy',{t:8000,lat:36.91,lon:138.46});return (await readTrailPoints('qa-legacy')).map(p=>p.t).join(',')})()"),'4000,8000');
  console.log('Recording first, stationary sharing, stale pin, offline capture, reconnect at rest and offline stop-sharing passed.');
  assert.equal(await a.ev("document.documentElement.scrollWidth<=innerWidth"),true);
  console.log('Mobile-width UI passed: demo log and map, two clients, location share and pause while recording.');
  await b.ev("window.confirm=()=>true;finish()");
  await b.ev("sampleRoom('藏王溫泉')");
  assert.ok(await b.ev("!$('map').hidden && $('skiDiagram').hidden && skiView==='gps'"));
  await b.click('overviewTab');
  assert.equal(await b.ev("!$('skiDiagram').hidden&&!!document.querySelector('[data-route=summit]')&&$('officialSki').href.includes('zaomountainresort')"),true);
  await b.ev("document.querySelector('[aria-label=樹冰高原站]').dispatchEvent(new MouseEvent('click',{bubbles:true}));$('skiDetail').querySelector('button').click()");
  assert.equal(await b.ev("$('meetName').value"),'樹冰高原站');
  await b.ev("$('meetDialog').close();finish()");
  await b.ev("location.href='/?demo=zao'");
  await b.wait("typeof state!=='undefined'&&state?.resort==='藏王溫泉'&&!$('map').hidden&&skiView==='gps'");
  await b.click('gpsTab');
  await b.wait("document.getElementById('terrainRelief')?.naturalWidth > 0 && !!document.querySelector('.gpsWays path')");
  console.log('Both offline resort schematics, route selection, station meeting and GPS view passed.');
  ws.close();
}finally{clearTimeout(deadline);browser.kill();server.closeAllConnections();server.close()}



