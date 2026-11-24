import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const load=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const {analyseTrail,sampleSkiTrack}=runInNewContext(load('browser-trail.js')+load('trail-analysis.js')+';({analyseTrail,sampleSkiTrack})');
const start=1_800_000_000_000;
const fix=(i,lon,extra={})=>({t:start+i*5000,lat:36.92,lon,...extra});

test('demo produces distinct climbs, descents and pauses',()=>{
  for(const resort of ['野澤溫泉','藏王溫泉']){
    const a=analyseTrail(sampleSkiTrack(start,resort));
    assert.equal(a.runs.length,3);
    assert.equal(a.climbs.length,3);
    assert.ok(a.segments.some(s=>s.kind==='rest'));
    assert.ok(a.vertical>=800&&a.vertical<=950);
    assert.ok(a.distance>a.downDistance&&a.peak>a.average);
  }
});

test('old tracks retain distance and speed without guessing elevation or ski runs',()=>{
  const a=analyseTrail([fix(2,138.451),fix(0,138.45),fix(1,138.4505)]);
  assert.equal(a.runs.length,0);
  assert.equal(a.vertical,null);
  assert.ok(a.peak>0&&a.distance>80);
  assert.equal(a.segments[0].kind,'travel');
});

test('time gaps and GPS jumps are excluded from speed and distance',()=>{
  const a=analyseTrail([fix(0,138.45),fix(1,138.4505),fix(2,139),fix(24,139),fix(25,139.0005)]);
  assert.equal(a.segments.filter(s=>s.kind==='gap').length,2);
  assert.ok(a.distance>70&&a.distance<105);
  assert.equal(a.recorded,10);
  assert.equal(a.speedSamples[2],null);
  assert.equal(a.speedSamples[3],null);
});

test('low accuracy locations and elevation are filtered; timestamps are deduplicated',()=>{
  const a=analyseTrail([fix(0,138.45,{altitude:1220,altitudeAccuracy:500}),
    fix(1,138.4501,{accuracy:80}),fix(2,138.4508),fix(2,138.4508)]);
  assert.equal(a.points.length,2);
  assert.equal(a.highest,null);
});
