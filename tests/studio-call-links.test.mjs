import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUsage } from '../plugin/lib/ingest.mjs';
import { reduceEvents } from '../plugin/lib/model.mjs';
import { liveView, callLinks, freshEvents } from '../plugin/web/studio/live-model.mjs';

const now = Date.parse('2026-12-15T08:00:00Z');
const key = (session,agent) => JSON.stringify([session,agent]);
const event = (id,type,agentId,offset,extra={}) =>
  ({id,type,agentId,timestamp:now+offset,sessionId:'a',...extra});
const initial = [event('s','session.start','main',-500),event('turn','turn.start','main',-499),
  event('one','agent.start','one',-490,{name:'Builder',parentId:'main'}),
  event('two','agent.start','two',-480,{name:'Builder',parentId:'main'}),
  event('s','session.start','main',-470,{sessionId:'b'}),
  event('one','agent.start','one',-460,{sessionId:'b',name:'Builder'})];
const view = (events=[],scope='') => liveView(reduceEvents([...initial,...events],{now}),scope,key('a','main'));
const beams = (from,to) => [...callLinks(freshEvents(from,to),to.map,from.events).values()];

test('Tool and model paths follow exact scoped peers even while another agent is pinned', () => {
  const events = [event('x','tool.start','one',-5,{toolId:'id'}),
    event('y','model.start','two',-4,{requestId:'id'}),
    event('x','model.start','one',-3,{requestId:'id',sessionId:'b'}),
    event('z','model.start','one',-2,{requestId:'id'})];
  const next = view(events);
  const original = JSON.stringify(next);
  assert.equal(next.selected.key,key('a','main'));
  const routes = beams(view(),next);
  assert.deepEqual(routes.map(r=>[r.key,r.chart,r.color]),[
    [key('a','one'),2,'#b4a1ff'], [key('b','one'),2,'#b4a1ff'],
    [key('a','two'),2,'#b4a1ff'], [key('a','one'),0,'#ffcd77'],
  ]);
  assert.ok(routes.every(r=>!r.returning && !r.roundTrip));
  assert.equal(beams(view([],'a'),view(events,'a')).length,3);
  assert.deepEqual(beams(next,view(events)),[]);
  assert.equal(JSON.stringify(next),original);
});

test('Coalescing, repeated writes and late starts respect each exact request and call phase', () => {
  const begin = event('a1','model.start','one',-30,{requestId:'first'});
  const end = event('a2','model.end','one',-15,{requestId:'first'});
  const other = event('a3','model.start','one',-28,{requestId:'second'});
  const again = {...begin,id:'repeat'};
  const both = beams(view(),view([begin,end]));
  assert.equal(both.length,1);
  assert.equal(both[0].roundTrip,true);
  assert.equal(beams(view(),view([other,end]))[0].roundTrip,false,'different calls cannot pair');
  assert.equal(beams(view([begin]),view([begin,again,other])).length,1,'a distinct concurrent request is still fresh');
  assert.deepEqual(beams(view([begin]),view([begin,again])),[]);
  const after = beams(view([begin]),view([begin,end]));
  assert.ok(after[0].returning && !after[0].roundTrip);
  assert.deepEqual(beams(view([end]),view([begin,end])),[],'no late start after end');
  assert.deepEqual(beams(view([end]),view([end,{...end,id:'another'}])),[]);
  const read = event('t','tool.start','one',-20,{toolId:'first',toolName:'Read'});
  const denied = event('u','tool.error','one',-19,{toolId:'first',status:'denied'});
  const resumed = event('a4','turn.start','one',-1);
  assert.deepEqual(beams(view([end]),view([end,read,denied])),[],'agent in error leaves Live');
  assert.equal(beams(view([end]),view([end,read,denied,resumed]))[0].roundTrip,true,'separate model and tool namespaces');
  assert.equal(beams(view(),view([read,{...denied,toolId:'other'},resumed]))[0].roundTrip,false);
  const next = view([read,denied,begin,end,resumed]);
  assert.deepEqual(next.bins.map(b=>b.at(-1)),[1,0,1,3,0,1],'ends never double the start counters');
});

test('Unattributed, stale, off-map and non-call activity cannot create chart paths', () => {
  const a = view();
  const node = a.map.find(item=>item.key===key('a','one'));
  const hook = event('t','tool.start','one',-2,{toolId:'id'});
  assert.equal(callLinks([hook],[node]).size,1);
  for (const map of [[],[{...node,stale:true}],[{...node,agent:{...node.agent,endedAt:now}}]])
    assert.equal(callLinks([hook],map).size,0);
  for (const extra of [{toolId:null},{sessionId:'b'},{agentId:''},{type:'model.end'},
    {type:'model.start',requestId:'[redacted]'},{type:'tool.result'},{type:'usage'},{type:'agent.metadata'}])
    assert.equal(callLinks([{...hook,...extra}],[node]).size,0);
  assert.deepEqual(beams(a,view([{...hook,timestamp:now-6000}])),[]);
  assert.deepEqual(beams(a,view([{...hook,timestamp:now+1}])),[]);
});

test('Model event projection keeps only a bounded, sanitized request ID in addition to public fields', () => {
  const request = {sessionId:'s',agentId:'one',type:'model.start',timestamp:new Date(now).toISOString(),
    prompt:'PRIVATE',messages:['PRIVATE'],thinking:'PRIVATE',model:'local',requestId:'r'.repeat(300)};
  const frame = reduceEvents([...normalizeUsage(request), ...normalizeUsage({...request,
    type:'model.end',requestId:'Bearer PRIVATE'})],{now});
  const events = frame.sessions[0].events;
  assert.deepEqual(events.map(e=>e.requestId),['[redacted]','r'.repeat(180)]);
  assert.doesNotMatch(JSON.stringify(frame),/PRIVATE/);
  assert.deepEqual(Object.keys(events[0]).sort(),
    ['agentId','detail','id','requestId','status','timestamp','title','type']);
});
