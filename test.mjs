import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,unlink,rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createService} from './server.mjs';

function client(server){
  const origin='http://127.0.0.1:'+server.address().port;
  return async(op,body,key)=>{
    const response=await fetch(origin+'/api/'+op,{
      method:'POST',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+(key||'')},
      body:JSON.stringify(body)
    });
    return [response.status,await response.json()];
  };
}
async function listen(file,now){
  const server=createService(file,now);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return server;
}
const close=server=>new Promise(resolve=>server.close(resolve));

test('two independent devices, permissions, map freshness, meeting changes and cutoff',async()=>{
  let now=Date.now();
  const server=await listen(':memory:',()=>now);
  const call=client(server);
  try{
    const expires=now+60000;
    const [s,a]=await call('create',{name:'A',title:'雪團',resort:'野澤溫泉',expires});assert.equal(s,200);
    const {code}=a;const [,b]=await call('join',{code,name:'B'});assert.equal(b.members.length,2);
    assert.equal((await call('state',{code}))[0],403);
    const [,lease1]=await call('share',{code},a.key);const lease=lease1.lease;
    const pos={lat:36.9,lon:138.4,t:now};
    assert.equal((await call('position',{code,lease,pos},b.key))[0],409);
    assert.equal((await call('position',{code,lease,pos},a.key))[0],200);
    await call('position',{code,lease,pos:{lat:22,lon:120,t:now-3000}},a.key);
    const [,state]=await call('state',{code},b.key);assert.deepEqual(state.members[0].pos,pos);assert.ok(!JSON.stringify(state).includes(a.key));assert.ok(!JSON.stringify(state).includes(lease));
    const [,meeting]=await call('meet',{code,...pos,name:'山麓站',time:now+30000},b.key);
    await call('reply',{code,meetId:meeting.meet.id,reply:'會到'},a.key);
    assert.equal((await call('state',{code},b.key))[1].meet.replies[a.id],'會到');
    const [,newMeet]=await call('meet',{code,...pos,name:'山頂站',time:now+40000},a.key);assert.deepEqual(newMeet.meet.replies,{});
    assert.equal((await call('reply',{code,meetId:meeting.meet.id,reply:'會到'},a.key))[0],409);
    assert.equal((await call('cancel-meet',{code,meetId:meeting.meet.id},b.key))[0],409);
    assert.equal((await call('cancel-meet',{code,meetId:newMeet.meet.id},b.key))[0],403);
    await call('reply',{code,meetId:newMeet.meet.id,reply:'會到'},b.key);
    assert.equal((await call('cancel-meet',{code,meetId:newMeet.meet.id},a.key))[1].meet,null);
    assert.equal((await call('state',{code},b.key))[1].meet,null);
    assert.equal((await call('reply',{code,meetId:newMeet.meet.id,reply:'會到'},b.key))[0],409);
    const [,guestMeet]=await call('meet',{code,...pos,name:'山麓站',time:now+30000},b.key);
    assert.equal((await call('cancel-meet',{code,meetId:guestMeet.meet.id},b.key))[1].meet,null);
    await call('hide',{code,lease},a.key);assert.equal((await call('position',{code,lease,pos},a.key))[0],409);
    assert.equal((await call('state',{code},b.key))[1].members[0].pos,null);
    const [,next]=await call('share',{code},a.key);await call('hide',{code,lease},a.key);
    assert.equal((await call('position',{code,lease:next.lease,pos},a.key))[0],200);
    now=expires;assert.equal((await call('state',{code},b.key))[0],410);
    assert.equal((await call('position',{code,lease:next.lease,pos},a.key))[0],410);
  }finally{await new Promise(r=>server.close(r))}
});

test('late GPS fixes from a fast phone clock cannot rewind a teammate pin',async t=>{
  let now=Date.now();
  const server=await listen(':memory:',()=>now);
  t.after(()=>close(server));
  const call=client(server);
  const [,owner]=await call('create',{name:'A',title:'Timing',resort:'野澤溫泉',expires:now+360000});
  const {code,key}=owner;
  const [,consent]=await call('share',{code},key);
  const send=(pos)=>call('position',{code,lease:consent.lease,pos},key);
  const latest={lat:36.921,lon:138.455,t:now+12000};
  assert.equal((await send(latest))[0],200);
  const received=now;
  now+=3000;
  assert.equal((await send({...latest,lat:36.919,t:latest.t-5000}))[0],200);
  const [,state]=await call('state',{code},key);
  assert.deepEqual(state.members[0].pos,{...latest,t:received});
  now+=1000;
  const newer={lat:36.922,lon:138.454,t:latest.t+1000};
  assert.deepEqual((await send(newer))[1].members[0].pos,{...newer,t:now});
});

test('simultaneous joins, location updates and RSVPs preserve all members through the capacity limit',async t=>{
  const now=Date.now();
  const server=await listen(':memory:',()=>now);
  t.after(()=>close(server));
  const call=client(server);
  const [,owner]=await call('create',{name:'A',title:'Capacity',resort:'藏王溫泉',expires:now+360000});
  const {code}=owner;
  const arrivals=await Promise.all(Array.from({length:41},(_,i)=>call('join',{code,name:'友'+i})));
  assert.equal(arrivals.filter(([status])=>status===409).length,2);
  const members=[owner,...arrivals.filter(([status])=>status===200).map(([,member])=>member)];
  assert.equal(new Set(members.map(m=>m.id)).size,40);
  const [,plan]=await call('meet',{code,lat:38.16,lon:140.4,name:'集合站',time:now+60000},owner.key);
  await Promise.all(members.map(async(member,i)=>{
    const [,shared]=await call('share',{code},member.key);
    const [update,reply]=await Promise.all([
      call('position',{code,lease:shared.lease,pos:{lat:38.16+i/10000,lon:140.4,t:now}},member.key),
      call('reply',{code,meetId:plan.meet.id,reply:'會到'},member.key)
    ]);
    assert.equal(update[0],200);
    assert.equal(reply[0],200);
  }));
  const [,state]=await call('state',{code},owner.key);
  assert.equal(state.members.length,40);
  assert.equal(Object.keys(state.meet.replies).length,40);
  for(const [i,member] of members.entries()){
    assert.equal(state.members.find(m=>m.id===member.id).pos.lat,38.16+i/10000);
    assert.equal(state.meet.replies[member.id],'會到');
  }
});

test('saved group, consent revocation and meeting survive restart, and the room expires at its deadline',async t=>{
  let now=Date.now();
  const folder=await mkdtemp(join(tmpdir(),'snowcrew-api-'));
  const file=join(folder,'group.sqlite');
  let server;
  t.after(async()=>{
    if(server?.listening)await close(server);
    for(const path of [file,file+'-shm',file+'-wal']){
      await unlink(path).catch(e=>{if(e.code!=='ENOENT')throw e});
    }
    await rmdir(folder);
  });
  const restart=async()=>{
    if(server?.listening)await close(server);
    server=await listen(file,()=>now);
    return client(server);
  };
  let call=await restart();
  const expires=now+360000;
  const [,owner]=await call('create',{name:'A',title:'Persist',resort:'藏王溫泉',expires});
  const {code,key}=owner;
  const [,friend]=await call('join',{code,name:'B'});
  const [,shared]=await call('share',{code},key);
  const pos={lat:38.16,lon:140.4,t:now};
  const [,before]=await call('meet',{code,...pos,name:'車站',time:now+60000},friend.key);
  await call('position',{code,lease:shared.lease,pos},key);
  call=await restart();
  const [,after]=await call('state',{code},friend.key);
  assert.deepEqual(after.meet,before.meet);
  assert.deepEqual(after.members.find(m=>m.id===owner.id).pos,pos);
  await call('hide',{code,lease:shared.lease},key);
  call=await restart();
  assert.equal((await call('state',{code},friend.key))[1].members.find(m=>m.id===owner.id).pos,null);
  assert.equal((await call('position',{code,lease:shared.lease,pos},key))[0],409);
  now=expires;
  call=await restart();
  assert.equal((await call('state',{code},friend.key))[0],410);
  assert.equal((await call('join',{code,name:'C'}))[0],410);
});

