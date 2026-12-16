import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { reduceEvents } from '../plugin/lib/model.mjs';
import { liveView, projectGroups, projectSessions, freshEvents, taskDependencies, constellationSignals, motionState } from '../plugin/web/studio/live-model.mjs';

const now = Date.UTC(2026, 0, 2, 11);
const start = (sessionId, cwd) => ({timestamp:now-1000, project:'alpha', sessionId, cwd, type:'session.start'});

test('Studio scopes sessions, history, totals and charts only to a measured directory, never a project basename', () => {
  const frame = reduceEvents([
    start('a','~/left/alpha'),start('b','~/left/alpha'),start('c','~/right/alpha'),
    start('d'),start('e'),start('f','x'.repeat(300)),start('g','x'.repeat(300)),
    start('h','~/[redacted]/alpha'), start('i','~/[redacted]/alpha'),
    {type:'tool.start', timestamp:now-4, sessionId:'a',toolId:'read',toolName:'Read'},
    {type:'waiting', timestamp:now-3, sessionId:'b'},
    {type:'tool.error', timestamp:now-2, sessionId:'c',toolId:'read',toolName:'Read'},
  ], {now});
  const before = JSON.stringify(frame);
  const projects = projectGroups(frame);
  assert.equal(projects.length,8);
  assert.equal(new Set(projects.map(g => g.label)).size,8);
  assert.ok(projects.every(g => !g.label.includes('~/')));
  const left = projects.find(g => g.sessions.length === 2).key;
  const initial = liveView(frame,'',null,now,left);
  assert.deepEqual(initial.totals, [1,1,1,0,1]);
  assert.deepEqual(new Set(initial.events.map(e => e.sessionId)),new Set(['a']));
  assert.deepEqual(initial.bins.map(values => values.reduce((x,y)=>x+y,0)),[1,0,0,0,0,0]);
  assert.equal(initial.signal,0);
  assert.equal(liveView(frame,'',JSON.stringify(['a','main']),now,left).signal,0);
  assert.equal(liveView(frame,'b',null,now,left).events.length,0);
  assert.equal(liveView(frame,'c',null,now,left).selected,null);
  assert.deepEqual(projectSessions(frame,'missing'),[]);
  assert.equal(liveView(frame,'',null,now,'missing').events.length,0);
  assert.equal(JSON.stringify(frame),before);
});

test('Studio keeps stale, future or other-session events from activating the selected signal', () => {
  const frame = reduceEvents([
    start('a','~/left/alpha'),start('b','~/left/alpha'),
    {type:'waiting', timestamp:now-300000, sessionId:'a'},
    {type:'tool.start',timestamp:now+1,sessionId:'a',toolId:'future'},
    {type:'waiting',timestamp:now-1,sessionId:'b'},
  ], {now});
  const picked = JSON.stringify(['a','main']);
  assert.equal(liveView(frame,'',picked,now).signal,-1);
  assert.equal(liveView(frame,'',picked,now+1).signal,0);
  assert.equal(liveView(frame,'',picked,now+300001).signal,-1);
  assert.equal(liveView(frame,'b',null,now).signal,-1);
  assert.equal(liveView(reduceEvents([],{now})).signal,-1);
});

test('Studio navigation opens local sessions and keeps repository samples off the live surface', async () => {
  const html = await readFile('plugin/web/studio/index.html','utf8');
  assert.match(html, /id="explore"/);
  assert.match(html, /id="mode" href="\/studio\?demo=1"/);
  assert.doesNotMatch(html, /studio\/replay|11 repo|id="tour"|github\.com/i);
  const live = await readFile('plugin/web/studio/live.mjs','utf8');
  assert.doesNotMatch(live, /studio\/replay|11 repo|github\.com/i);
});

test('Studio never replays bursts on first load, repeated snapshots, time passage or old backfill', () => {
  const records = [start('web','~/web'), {id:'same',type:'tool.start',sessionId:'web',timestamp:now-50}];
  const snapshot = () => liveView(reduceEvents(records,{now}));
  const first = snapshot();
  assert.deepEqual(freshEvents(null,first),[]);
  assert.deepEqual(freshEvents(first,first),[]);
  assert.deepEqual(freshEvents(first,snapshot()),[]);
  records.push(
    {id:'same',type:'agent.start',agentId:'child',parentId:'main',sessionId:'api',timestamp:now-20},
    {id:'backfill',type:'tool.start',sessionId:'api',timestamp:now-6000},
    {id:'future',type:'tool.start',sessionId:'web',timestamp:now+50},
  );
  const next = snapshot();
  assert.deepEqual(freshEvents(first,next).map(e=>[e.sessionId,e.id,e.type]),[['api','same','agent.start']]);
  assert.deepEqual(freshEvents(next,{...snapshot(),now:now+200}),[]);
});

test('Studio derives outstanding prerequisites from the same session, without guessing missing IDs', () => {
  const record = (sessionId, id, status, blockedBy = []) => ({
    type:'task.update', sessionId, timestamp:now, taskRecord:{id, status, blockedBy},
  });
  const frame = reduceEvents([
    record('a','1','completed'), record('a','2','pending'), record('a','3','deleted'),
    record('a','4','in_progress',['1','2','3','4','5']), record('a','6','completed',['2']),
    record('b','2','completed'), record('b','5','completed'),
  ]);
  const original = JSON.stringify(frame);
  const session = frame.sessions.find(s => s.id === 'a');
  const deps = taskDependencies(session);
  const item = deps.find(t => t.task.id === '4');
  assert.deepEqual(item.waiting.map(t => t.id),['2']);
  assert.deepEqual(item.unknown,['3','4','5']);
  assert.equal(deps.filter(t => t.waiting.length || t.unknown.length).length,1);
  assert.deepEqual(taskDependencies(),[]);
  assert.equal(JSON.stringify(frame),original);
});

test('Constellation coalesces peer activity, follows the last actual handoff, and skips unrelated sessions', () => {
  const base = [start('a','~/one'), start('b','~/two'),{type:'turn.start',sessionId:'b',timestamp:now-900}];
  const before = liveView(reduceEvents(base,{now}));
  const entry = (type,sessionId,agentId,parentId,offset) =>
    ({type,sessionId,agentId,parentId,timestamp:now-offset});
  const events = base.concat([
    entry('agent.start','a','worker','main',30),
    entry('agent.start','b','worker','main',25),
    entry('tool.start','a','worker',null,24),
    entry('agent.end','a','worker',null,23),
    entry('agent.start','b','other','stranger',20),
    entry('agent.start','a','stranger','stranger',15),
    entry('agent.metadata','a','metadata','main',10),
    entry('usage','b','main',null,9),
    entry('waiting','a','too-old',null,6100),
    entry('waiting','a','future',null,-1),
  ]);
  const view = liveView(reduceEvents(events,{now}));
  const fresh = freshEvents(before,view);
  const bursts = constellationSignals(fresh,view.map);
  const key = (session,id) => JSON.stringify([session,id]);
  assert.equal(bursts.size,3);
  assert.equal(bursts.has(key('a','worker')),false,'stopped child and its return path leave Live together');
  assert.deepEqual(bursts.get(key('b','worker')), {at:now-25,parent:key('b','main'),returning:false});
  assert.equal(bursts.get(key('b','other')).parent,undefined);
  assert.equal(bursts.get(key('a','stranger')).parent,undefined);
  const worker = view.map.find(n => n.key === key('b','worker'));
  assert.deepEqual([...constellationSignals(fresh,[worker]).values()],[{at:now-25}]);
  assert.equal(constellationSignals(fresh,[{...worker,stale:true}]).size,0);
  assert.ok(motionState({selected:view.selected,now}).flash > 0,'most recent visible peer can flash');
  assert.equal(motionState({selected:view.selected,now:now-1000}).flash,0,'no future flash');
  assert.equal(constellationSignals(freshEvents(view,view),view.map).size,0);
});

test('Studio pins the same orbit after two equally named agents reorder in the same session', () => {
  const key = JSON.stringify(['web','A']);
  const records = [start('web','~/web'),start('api','~/api'),
    {type:'agent.start',sessionId:'web',agentId:'A',name:'Review',timestamp:now-1},
    {type:'agent.start',sessionId:'web',agentId:'B',name:'Review',timestamp:now-2},
    {type:'agent.start',sessionId:'api',agentId:'A',name:'Review',timestamp:now-3}];
  const first = liveView(reduceEvents(records,{now}),'',key);
  records.push({type:'tool.start',sessionId:'web',agentId:'B',toolId:'read',timestamp:now});
  const next = liveView(reduceEvents(records,{now}),'',key,now,'',first.map);
  assert.equal(next.agents[0].agent.id,'B');
  assert.deepEqual(next.map.map(a=>a.key),first.map.map(a=>a.key));
  assert.equal(next.map[0],next.selected);
  assert.equal(next.map[1].agent.toolCalls,1);
  assert.equal(next.selected.agent.toolCalls,0);
  const scoped = liveView(reduceEvents(records,{now}),'api',null,now,'',next.map);
  assert.deepEqual(scoped.map.map(a=>a.agent.id),['A']);
  assert.ok(scoped.map.every(item=>item.session.id==='api'));
});
