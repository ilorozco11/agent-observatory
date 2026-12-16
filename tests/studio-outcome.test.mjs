import test from 'node:test';
import assert from 'node:assert/strict';
import {reduceEvents} from '../plugin/lib/model.mjs';
import {liveView, toolOutcomes, toolEvidence, outcomeSignal, observedIssues, issueContext,
  OUTCOME_LIMIT, ISSUE_LIMIT} from '../plugin/web/studio/live-model.mjs';

const now = Date.parse('2026-12-15T08:00:00Z');
const event = (kind, id, seq, extra={}) => ({
  type:kind, id, timestamp:now + seq, sessionId:'one', agentId:'main', ...extra,
});
const call = (kind, id, seq, extra={}) => event(kind,id + ':' + kind,seq,{
  toolName:'Read', toolId:id, ...extra,
});

test('outcome tiles cap at 24 recent real calls and link exact same-agent IDs', () => {
  const starts = Array.from({length:40}, (_,i) => call('tool.start','read-' + i,i));
  const snapshot = reduceEvents([...starts,
    call('tool.end','read-39',55),
    call('tool.error','read-38',54,{status:'denied'}),
    call('tool.start','read-39',52,{sessionId:'two',summary:'Other session'}),
    call('tool.end','read-39',53,{sessionId:'two',summary:'Other session'}),
  ],{now:now+55});
  const first = liveView(snapshot,'one'), second = liveView(snapshot,'two');
  const slots = toolOutcomes(first.selected), other = toolOutcomes(second.selected);
  assert.equal(slots.length,OUTCOME_LIMIT);
  assert.equal(OUTCOME_LIMIT,24);
  assert.deepEqual(slots.slice(0,3).map(x => [x.tool.id,x.tool.status]),[
    ['read-39','success'],['read-38','denied'],['read-37','running'],
  ]);
  assert.notEqual(slots[0].key,other[0].key);
  assert.deepEqual(toolEvidence(slots[0]).map(e => [e.toolId,e.type]),[['read-39','tool.end'],['read-39','tool.start']]);
  assert.equal(toolEvidence(slots[0]).some(e => e.detail === 'Other session'),false);
  assert.deepEqual(toolOutcomes(null),[]);
  assert.equal(outcomeSignal(first.events,slots),slots[0].key);
  assert.equal(outcomeSignal(second.events,slots),null);
  assert.equal(outcomeSignal([{...first.events[0],toolId:null}],slots),null);
  assert.equal(outcomeSignal([{...first.events[0],agentId:'different'}],slots),null);
});

test('interruption without outcome remains unknown and missing hook ID cannot merge two Read calls', () => {
  const snapshot = reduceEvents([
    event('tool.start','fallback-1',0,{toolName:'Read'}),
    event('tool.start','fallback-2',1,{toolName:'Read'}),
    event('turn.end','stop',2,{status:'cancelled'}),
    event('tool.end','fallback-3',3,{toolName:'Read'}),
  ]);
  const [session] = snapshot.sessions;
  const slots = toolOutcomes({session,agent:session.agents[0]});
  assert.equal(slots.length,3);
  assert.deepEqual(slots.map(x => x.tool.status),['success','unknown','unknown']);
  for (const item of slots) assert.deepEqual(toolEvidence(item).map(e => e.id),[item.tool.id]);
});

test('historical issues deduplicate rings, include evicted sibling events, and scope IDs by session', () => {
  const journal = [
    call('tool.start','r1',0),
    call('tool.error','r1',1,{status:'denied'}),
    call('tool.end','recovery',2),
    call('tool.error','r1',3,{sessionId:'two',status:'cancelled'}),
    ...Array.from({length:6},(_,i) => call('tool.end','sibling-' + i,10+i,{agentId:'noisy'})),
  ];
  const snapshot = reduceEvents(journal,{maxEvents:3});
  const one = snapshot.sessions.find(s => s.id === 'one');
  assert.equal(one.events.some(e => e.status === 'denied'),false);
  const result = observedIssues(snapshot.sessions);
  assert.equal(result.total,2);
  assert.deepEqual(result.items.map(x => [x.session.id,x.event.status]),[['two','cancelled'],['one','denied']]);
  assert.equal(observedIssues([one]).total,1);
  assert.deepEqual(issueContext(result.items[1]).map(e => e.id),['r1:tool.start','r1:tool.error','recovery:tool.end']);
});

test('ledger count is truthful when compact, with a bounded newest-first display', () => {
  const snapshot = reduceEvents(Array.from({length:ISSUE_LIMIT+10},(_,i) =>
    call('tool.error','failure-' + i,i)));
  const result = observedIssues(snapshot.sessions);
  assert.equal(result.total,ISSUE_LIMIT+10);
  assert.equal(result.items.length,ISSUE_LIMIT);
  assert.equal(result.items[0].event.id,'failure-' + (ISSUE_LIMIT+9) + ':tool.error');
});
