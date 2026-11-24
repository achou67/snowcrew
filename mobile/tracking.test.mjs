import {test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {DatabaseSync} from 'node:sqlite';

process.env.EXPO_PUBLIC_SNOWCREW_URL='https://test.invalid';
const sql=new DatabaseSync(':memory:');
const sqlite={
  execSync:s=>sql.exec(s),
  runSync:(s,...args)=>sql.prepare(s).run(...args),
  getFirstSync:(s,...args)=>sql.prepare(s).get(...args),
  getAllSync:(s,...args)=>sql.prepare(s).all(...args),
  withTransactionSync:fn=>{sql.exec('BEGIN');try{fn();sql.exec('COMMIT')}catch(e){sql.exec('ROLLBACK');throw e}}
};
const mock={sqlite,started:false,permissions:true};
globalThis.nativeQa=mock;
const modules={
  'expo-location':`export const Accuracy={High:1};
    export const hasStartedLocationUpdatesAsync=async()=>nativeQa.started;
    export const stopLocationUpdatesAsync=async()=>{nativeQa.started=false};
    export const startLocationUpdatesAsync=async()=>{nativeQa.started=true};
    export const requestForegroundPermissionsAsync=async()=>({status:nativeQa.permissions?'granted':'denied'});
    export const requestBackgroundPermissionsAsync=async()=>nativeQa.backgroundDialog?nativeQa.backgroundDialog():({status:'granted'});`,
  'expo-task-manager':`export const defineTask=(id,callback)=>nativeQa.send=callback;`,
  'expo-sqlite':`export const openDatabaseSync=()=>nativeQa.sqlite;`
};
registerHooks({resolve(specifier,context,next){if(specifier in modules)return {url:'data:text/javascript,'+encodeURIComponent(modules[specifier]),shortCircuit:true};return next(specifier,context)}});
const app=await import('./tracking.js');
const uploads=[];let offline=false;
globalThis.fetch=async(url,opts)=>{if(offline)throw Error('offline');uploads.push(JSON.parse(opts.body));return {ok:true,json:async()=>({})}};
let t=Date.now();const clock=Date.now;Date.now=()=>t;
const member={id:'a',code:'groupA',key:'test'},other={id:'b',code:'groupB',key:'test'};
const fix=(at,lat=36)=>({timestamp:at,coords:{latitude:lat,longitude:138,accuracy:5}});
const send=(...locations)=>mock.send({data:{locations}});
const setup=async({session=member,track=null,sharing=null,expires=t+60000}={})=>{
  app.put('session',session);app.put('track',track);app.put('sharing',sharing);
  await app.configure({session,track,sharing,expires});
};
app.put('capture',null);
await test('native recording and sharing lifecycle with real SQLite and mocked sensor/OS/network',async suite=>{
  suite.after(()=>{Date.now=clock;sql.close()});
  suite.beforeEach(()=>{sql.exec('DELETE FROM settings;DELETE FROM points;DELETE FROM point_metrics;');mock.started=false;mock.permissions=true;mock.backgroundDialog=null;uploads.length=0;offline=false;t+=100000});
  await suite.test('private speed and altitude are stored locally; legacy tracks still read',async()=>{
    sql.prepare('INSERT INTO points VALUES (?,?,?,?)').run('legacy',t-100,36,138);
    assert.equal(app.points('legacy')[0].altitude,null);
    await setup({track:{id:'metrics',start:t},sharing:'lease'});
    const p=fix(t);Object.assign(p.coords,{altitude:1020,altitudeAccuracy:12,speed:8});
    await send(p);
    assert.equal(app.points('metrics')[0].altitude,1020);
    assert.equal(app.points('metrics')[0].speed,8);
    assert.deepEqual(Object.keys(uploads[0].pos).sort(),['lat','lon','t']);
  });
  await suite.test('denied GPS permission rolls back capture',async()=>{
    mock.permissions=false;await assert.rejects(setup({sharing:'lease'}));assert.equal(app.get('capture'),null);assert.equal(mock.started,false);
  });
  await suite.test('denied background access after foreground grant preserves a clean stopped state',async()=>{
    mock.backgroundDialog=async()=>({status:'denied'});await assert.rejects(setup({sharing:'lease'}));
    assert.equal(app.get('capture'),null);assert.equal(mock.started,false);
  });
  await suite.test('offline duplicate and out-of-order samples are durable; reconnect only uploads newest',async()=>{
    await setup({track:{id:'r1',start:t},sharing:'lease'});
    offline=true;const start=t;t+=8000;
    await send(fix(t),fix(t-4000),fix(t),fix(start-1000),fix(t+90000),fix(t,100),{timestamp:t});
    assert.deepEqual(app.points('r1').map(x=>x.t),[t-4000,t]);assert.equal(uploads.length,0);
    offline=false;await send(fix(t-7000));assert.equal(uploads.at(-1).pos.t,t);
  });
  await suite.test('new sharing consent never uploads earlier private fixes',async()=>{
    const track={id:'r2',start:t};await setup({track});t+=2000;await send(fix(t));t+=2000;
    await setup({track,sharing:'lease'});await send(fix(t-1000));assert.equal(uploads.length,0);
    t+=1000;await send(fix(t));assert.equal(uploads[0].pos.t,t);
    await setup({track});t+=1000;await send(fix(t));assert.equal(uploads.length,1);assert.equal(app.points('r2').at(-1).t,t);
  });
  await suite.test('fresh rooms never display previous private position or send a queued pre-join fix',async()=>{
    await setup({sharing:'one'});await send(fix(t));const previous=t;t+=2000;
    app.put('session',other);assert.equal(app.latestForSession(),null);
    await setup({session:other,sharing:'two'});await send(fix(previous));assert.equal(uploads.length,1);
    await send(fix(t));assert.equal(uploads[1].code,other.code);assert.equal(app.latestForSession().t,t);
  });
  await suite.test('expiry handles a final batch, excludes cutoff and prevents uploads',async()=>{
    const cutoff=t+4000;await setup({track:{id:'r3',start:t},sharing:'three',expires:cutoff});
    t+=10000;await send(fix(cutoff-1000),fix(cutoff),fix(cutoff+1000));
    assert.deepEqual(app.points('r3').map(p=>p.t),[cutoff-1000]);assert.equal(uploads.length,0);
    assert.equal(mock.started,false);assert.equal(app.get('capture'),null);
  });
  await suite.test('expiry stops sensor service on error-only wake without GPS points',async()=>{
    await setup({sharing:'four',expires:t+1000});t+=1000;await mock.send({error:{message:'no fix'}});
    assert.equal(app.get('capture'),null);assert.equal(mock.started,false);
  });
  await suite.test('stopping while the OS permission dialog is open prevents a late start',async()=>{
    const opened=Promise.withResolvers(),answer=Promise.withResolvers();
    mock.backgroundDialog=()=>{opened.resolve();return answer.promise};
    const start=setup({sharing:'five'});await opened.promise;
    const stop=setup();answer.resolve({status:'granted'});await Promise.all([start,stop]);
    assert.equal(mock.started,false);assert.equal(app.get('capture'),null);
  });
});

