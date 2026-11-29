import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import * as SQLite from 'expo-sqlite';

export const base=(process.env.EXPO_PUBLIC_SNOWCREW_URL?.trim()||'https://snowcrew.vercel.app').replace(/\/$/,'');
const task='snowcrew-location-v1';
let db;
function database(){
  if(!db){
    db=SQLite.openDatabaseSync('snowcrew.db');
    db.execSync(`PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY,v TEXT);
      CREATE TABLE IF NOT EXISTS points(track TEXT,t INTEGER,lat REAL,lon REAL,PRIMARY KEY(track,t));
      CREATE TABLE IF NOT EXISTS point_metrics(track TEXT,t INTEGER,altitude REAL,altitudeAccuracy REAL,accuracy REAL,speed REAL,PRIMARY KEY(track,t));`);
  }
  return db;
}
export function get(k){const row=database().getFirstSync('SELECT v FROM settings WHERE k=?',k);return row?JSON.parse(row.v):null}
export function put(k,v){database().runSync('INSERT OR REPLACE INTO settings VALUES(?,?)',k,JSON.stringify(v??null))}
export function points(id){return database().getAllSync(`SELECT p.t,p.lat,p.lon,m.altitude,m.altitudeAccuracy,m.accuracy,m.speed
  FROM points p LEFT JOIN point_metrics m ON p.track=m.track AND p.t=m.t WHERE p.track=? ORDER BY p.t`,id)}
export function deleteTrail(id) {
  const db=database();
  db.withTransactionSync(()=>{
    if(get('track')?.id===id)throw Error('請先結束這段滑行紀錄。');
    db.runSync('DELETE FROM point_metrics WHERE track=?',id);
    db.runSync('DELETE FROM points WHERE track=?',id);
    put('logs',(get('logs')||[]).filter(log=>log.id!==id));
  });
}
export async function api(op,body,key){
  if(!/^https:\/\//.test(base))throw Error('請設定 HTTPS 雪團服務網址並重新建置 App。');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),9500);
  try{
    const r=await fetch(base+'/api/'+op,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(key||'')},body:JSON.stringify(body),signal:controller.signal});
    const result=await r.json();if(!r.ok)throw Error(result.error||'雪團服務暫時無法使用');return result;
  }finally{clearTimeout(timer)}
}
function sameMember(a,b){
  return Boolean(a?.id && a.id===b?.id && a.code===b.code);
}

export function latestForSession(){
  const latest=get('latest');
  if(!latest || !sameMember(latest.owner,get('session')))return null;
  return latest.pos;
}

// Keep OS start/stop operations in order, including when a permission dialog is open.
let changes=Promise.resolve();
function schedule(change){
  const result=changes.then(change);
  changes=result.catch(()=>{});
  return result;
}
async function stopIfIdle(){
  if(!get('capture') && await Location.hasStartedLocationUpdatesAsync(task)){
    await Location.stopLocationUpdatesAsync(task);
  }
}

export function configure({track,sharing,session,expires}){
  const now=Date.now();
  const old=get('capture');
  if(!sameMember(session,get('session')) || (!track&&!sharing) || !Number.isFinite(expires) || now>=expires){
    put('capture',null);
    return schedule(stopIfIdle);
  }
  const previous=sameMember(old?.session,session)?old:null;
  const config={track,sharing,session,expires,
    started:previous?.started??now,
    sharedSince:sharing && previous?.sharing===sharing ? previous.sharedSince??now : now
  };
  put('capture',config);
  return schedule(async ()=>{
    const current=()=>get('capture');
    // Newer preferences may arrive while permission dialogs or OS operations run.
    if(!sameMember(current()?.session,session))return;
    try{
      if(await Location.hasStartedLocationUpdatesAsync(task))return true;
      if((await Location.requestForegroundPermissionsAsync()).status!=='granted')throw Error('請允許雪伴使用精確位置。');
      if((await Location.requestBackgroundPermissionsAsync()).status!=='granted')throw Error('鎖屏記錄需要背景定位權限，請在手機設定中允許。');
      const beforeStart=current();
      if(!sameMember(beforeStart?.session,session) || Date.now()>=beforeStart.expires)return;
      await Location.startLocationUpdatesAsync(task,{accuracy:Location.Accuracy.High,distanceInterval:5,timeInterval:5000,pausesUpdatesAutomatically:false,showsBackgroundLocationIndicator:true,foregroundService:{notificationTitle:'雪伴正在使用定位',notificationBody:'滑行紀錄或雪團位置分享已啟用。'}});
      return true;
    }catch(e){
      const c=current();
      if(sameMember(c?.session,session)&&c.track?.id===track?.id&&c.sharing===sharing)put('capture',null);
      throw e;
    }
  });
}

TaskManager.defineTask(task,async ({data,error})=>{
  const config=get('capture');
  if(!config){await schedule(stopIfIdle);return}
  if(!sameMember(config.session,get('session'))){
    put('capture',null);
    await schedule(stopIfIdle);
    return;
  }
  const now=Date.now(),expired=now>=config.expires;
  const track=get('track');
  const activeTrack=track?.id && track.id===config.track?.id ? track : null;
  const owner={id:config.session.id,code:config.session.code};
  const last=latestForSession();
  let newest=last;
  const db=database();
  if(!error && Array.isArray(data?.locations)){
    db.withTransactionSync(()=>{
      for(const fix of data.locations){
        const {latitude:lat,longitude:lon,accuracy,altitude,altitudeAccuracy,speed}=fix?.coords??{};
        const t=Math.round(fix?.timestamp);
        if(!Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lon)||Math.abs(lon)>180
          || (accuracy!=null&&(!Number.isFinite(accuracy)||accuracy<0||accuracy>150))
          || !Number.isSafeInteger(t)||t<=0||t<config.started||t>=config.expires||t>now+30000)continue;
        const pos={t,lat,lon};
        if(activeTrack&&!activeTrack.pausedAt&&t>=(activeTrack.resumedAt||activeTrack.start)){
          db.runSync('INSERT OR IGNORE INTO points VALUES(?,?,?,?)',activeTrack.id,t,lat,lon);
          db.runSync('INSERT OR IGNORE INTO point_metrics VALUES(?,?,?,?,?,?)',activeTrack.id,t,
            ...[altitude,altitudeAccuracy,accuracy,speed].map(v=>Number.isFinite(v)?v:null));
        }
        if(!newest||t>newest.t)newest=pos;
      }
      if(newest!==last)put('latest',{owner,pos:newest});
    });
  }
  if(expired){
    put('capture',null);
    await schedule(stopIfIdle);
    return;
  }
  if(!error&&config.sharing&&get('sharing')===config.sharing&&newest
     &&newest.t>=config.sharedSince&&now-newest.t<90000){
    try{await api('position',{code:owner.code,lease:config.sharing,pos:newest},config.session.key)}
    catch{/* Local points remain durable. Only the latest eligible position is retried. */}
  }
});

