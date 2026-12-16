import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeHook } from '../plugin/lib/ingest.mjs';
import { reduceEvents } from '../plugin/lib/model.mjs';
import { assertSnapshot, freshEvents, liveView, MAP_LIMIT, projectGroups, taskDependencies } from '../plugin/web/studio/live-model.mjs';

const now = Date.parse('2026-12-16T03:00:00Z');
const ev = (type, ms, data = {}) => ({sessionId:'A', agentId:'main', type, timestamp:now + ms, ...data});
const frame = (events, options = {}) => reduceEvents(events, {now, ...options});
const live = events => liveView(frame(events));

test('a waiting parent and a stopped namesake cannot hide or contaminate a running child', () => {
  const data = frame([
    ev('turn.start',-20), ev('waiting',-10),
    ev('agent.start',-7,{agentId:'worker',parentId:'main'}),
    ev('agent.start',-5,{sessionId:'B',agentId:'worker'}),
    ev('agent.end',-4,{sessionId:'B',agentId:'worker'}),
    ev('turn.start',-2,{sessionId:'B'}),
  ]);
  const before = JSON.stringify(data);
  const view = liveView(data);
  assert.deepEqual(view.agents.map(a => [a.session.id,a.agent.id,a.agent.parentId]),
    [['B','main',null],['A','worker',null]]);
  assert.deepEqual(view.events.map(e => [e.sessionId,e.agentId]),[['B','main'],['A','worker']]);
  assert.equal(view.historySessions[0].agents.length,2);
  assert.equal(JSON.stringify(data),before);
});

test('passive records cannot light up expired agents or reset their expiry', () => {
  const passive = [ev('usage',-3,{scope:'agent'}),ev('task.update',-2),ev('agent.metadata',-1)];
  const data = frame([ev('turn.start',-100),...passive],{staleAfterMs:100});
  assert.equal(liveView(data).frame.expires,now+1);
  assert.equal(liveView(data,'',null,now+1).agents.length,0);
  assert.equal(liveView(frame([ev('turn.start',-5),...passive],{maxEvents:3})).agents.length,0);
  assert.equal(live([ev('turn.start',10)]).agents.length,0);
});

test('delayed tool outcomes do not reopen stopped, interrupted or failed turns', () => {
  for (const status of ['idle','error','cancelled']) {
    const events = [ev('turn.start',-40), ev('tool.start',-30,{toolId:'x'}),
      ev('turn.end',-20,{status}), ev('tool.end',-10,{toolId:'x',status:'success'})];
    assert.equal(live(events).agents.length,0);
    assert.equal(live([...events,ev('turn.start',0)]).agents.length,1);
  }
});

test('only a matching tool completion resolves a wait, without replaying prior bursts', () => {
  for (const [name,hook] of [['Read','PermissionRequest'],['AskUserQuestion','PreToolUse']]) {
    const signal = (hook_event_name,tool_use_id,offset) => normalizeHook({
      session_id:'A',tool_name:name,hook_event_name,tool_use_id,
    },{now:now+offset});
    const waiting = [ev('turn.start',-100), ...signal(hook,'x',-50), ...signal('PostToolUse','y',-30)];
    const before = live(waiting);
    assert.equal(before.agents.length,0);
    const after = live([...waiting,...signal('PostToolUse','x',-20)]);
    assert.equal(after.agents.length,1);
    assert.deepEqual(freshEvents(before,after).map(e => e.toolId),['x']);
  }
});

test('the complete roster outlives its map budget, expired scope and pin', () => {
  const count = MAP_LIMIT+5;
  const peers = Array.from({length:count},(_,i) => ev('turn.start',-i,{sessionId:String(i)}));
  const before = live(peers);
  assert.deepEqual(before.totals,[count,count,MAP_LIMIT,5,0]);
  const pin = before.agents.at(-1).key;
  const active = liveView(frame(peers),'',pin);
  assert.ok(active.map.some(a => a.key === pin));
  const scope = projectGroups(active.frame).at(-1).key;
  const next = liveView(frame(peers.slice(0,-1)),String(count-1),pin,now,scope,active.map,{followScope:true});
  assert.equal(next.sessionId,'');
  assert.equal(next.projectKey,'');
  assert.notEqual(next.selected.key,pin);
  assert.equal(next.agents.length,count-1);
});

test('History retains disconnected sessions; demo frames require explicit opt-in', () => {
  const records = [ev('turn.start',-100)];
  const disconnected = liveView(frame(records,{connected:false}));
  assert.equal(disconnected.offline,true);
  assert.equal(disconnected.historySessions.length,1);
  assert.deepEqual(disconnected.agents,[]);
  const demo = frame(records,{mode:'demo'});
  assert.throws(() => assertSnapshot(demo),TypeError);
  assert.equal(liveView(demo).agents.length,0);
  assert.equal(liveView(demo,'',null,now,'',[],{demo:true}).agents.length,1);
});

test('completed prerequisites are hidden, not unknown; pending prerequisites remain blockers', () => {
  const view = live([
    ev('turn.start',-10),
    ev('task.update',-5,{taskRecord:{id:'done',status:'completed'}}),
    ev('task.update',-4,{taskRecord:{id:'pending',status:'pending'}}),
    ev('task.update',-3,{taskRecord:{id:'active',status:'in_progress',owner:'main',blockedBy:['done','pending']}}),
  ]);
  const dependencies = taskDependencies(view.sessions[0]);
  assert.deepEqual(dependencies.map(item => item.task.id),['active']);
  assert.deepEqual(dependencies[0].unknown,[]);
  assert.deepEqual(dependencies[0].waiting.map(task => task.id),['pending']);
});
