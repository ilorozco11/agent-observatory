import test from 'node:test';
import assert from 'node:assert/strict';
import { reduceEvents } from '../plugin/lib/model.mjs';
import { liveView, retainedHistory, reportedCost } from '../plugin/web/studio/live-model.mjs';

const now = Date.UTC(2026,11,15,15);
function session(sessionId, input, costUsd) {
  const events = [
    {type:'session.start',project:'Test'},
    {type:'agent.start',agentId:'child',name:'Reviewer',parentId:'main'},
    {type:'usage',agentId:'child',scope:'agent',tokens:{input:1}},
    {type:'usage',agentId:'child',scope:'agent',model:'M2',tokens:{input,output:0,cacheRead:8}},
    {type:'agent.end',agentId:'child',status:'error'},
    {type:'usage',scope:'session',tokens:{input:5000},costUsd},
  ];
  return events.map((event,i) => ({...event,sessionId,id:String(i),timestamp:now+i}));
}

test('History keeps the parent scope separate across repeated IDs, agent filters and frames', () => {
  const journal = [...session('A',110,0), ...session('B',225,0.25)];
  const frame = reduceEvents(journal.concat(journal));
  const original = JSON.stringify(frame);
  const entries = retainedHistory(liveView(frame).historySessions,'  reviewer ',true);
  assert.equal(entries.length,2);
  for (const {session:s,agents} of entries) {
    assert.deepEqual(agents.map(a=>a.id),['child']);
    assert.equal(agents[0].status,'error');
    assert.deepEqual(agents[0].tokens,{input:s.id === 'A' ? 110 : 225,output:0,cacheRead:8,cacheWrite:null});
    assert.equal(agents[0].costUsd,null);
    assert.equal(agents[0].events.length,4);
    assert.equal(s.tokens.input,5000);
    assert.equal(s.costUsd,s.id === 'A' ? 0 : 0.25);
  }
  assert.deepEqual(retainedHistory(liveView(frame,'B').historySessions,'m2',true),entries.filter(e=>e.session.id==='B'));
  assert.deepEqual(retainedHistory(frame.sessions,'no such model'),[]);
  assert.deepEqual(retainedHistory(frame.sessions,'main',true),[]);
  assert.deepEqual(retainedHistory(frame.sessions,'test').map(e=>e.agents.length),[2,2]);
  assert.equal(JSON.stringify(frame),original);
});

test('Session-only data survives with no agent; history never fabricates an inclusive total', () => {
  const frame = reduceEvents([
    {type:'usage',sessionId:'empty',scope:'session',timestamp:now,costUsd:0},
    {type:'usage',sessionId:'other',agentId:'main',scope:'agent',timestamp:now,tokens:{input:10}},
    {type:'usage',sessionId:'other',agentId:'child',scope:'agent',timestamp:now,tokens:{input:90}},
    {type:'session.end',sessionId:'other',timestamp:now+1},
  ]);
  const [other,empty] = retainedHistory(frame.sessions);
  assert.equal(other.session.id,'other');
  assert.equal(other.session.tokens.input,null);
  assert.equal(other.session.costUsd,null);
  assert.equal(other.agents.find(a=>a.id==='child').status,'unknown');
  assert.equal(empty.agents.length,0);
  assert.equal(empty.session.costUsd,0);
  assert.deepEqual(retainedHistory(frame.sessions,'',true),[other]);
});

test('USD display distinguishes tiny, zero, unavailable, incomplete and explicitly reported readings', () => {
  const show = (value, flags={}) => reportedCost({costUsd:value,...flags},'en-US');
  for (const value of [undefined,null,-1,Infinity,NaN,'0']) assert.deepEqual(show(value),{kind:'unknown',value:null});
  assert.deepEqual(show(0),{kind:'estimate',value:'0 USD'});
  assert.deepEqual(show(0.0000001),{kind:'estimate',value:'< 0.000001 USD'});
  assert.equal(show(0.000001).value,'0.000001 USD');
  assert.deepEqual(show(0,{costIncomplete:true}),{kind:'partial',value:null});
  assert.deepEqual(show(123.45,{costEstimated:false}),{kind:'reported',value:'123.45 USD'});
  assert.equal(reportedCost({costUsd:0.012345},'vi-VN').value,'0,012345 USD');
});

test('History matches the recorded session model and orders exact IDs when last event times tie', () => {
  const agents = ['z','a','A'].map(agentId => ({type:'agent.start',agentId,sessionId:'a',timestamp:now}));
  const frames = reduceEvents([...agents,{type:'usage',scope:'session',timestamp:now,sessionId:'a',model:'Parent Model'}]);
  const [record] = retainedHistory(frames.sessions,'parent model');
  assert.deepEqual(record.agents.map(a=>a.id),['A','a','z']);
});
