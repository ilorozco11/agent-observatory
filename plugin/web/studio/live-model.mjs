// Projection only. Live mode does not load the Replay Lab engine, infer
// parentage, estimate missing tokens, or join two sessions by agent ID.
export const series = [
  ['toolStarts', '#ffcd77', e => e.type === 'tool.start'],
  ['success', '#6fd7b4', e => e.type === 'tool.end' && e.status === 'success'],
  ['modelStarts', '#b4a1ff', e => e.type === 'model.start'],
  ['agentStarts', '#87befb', e => e.type === 'agent.start'],
  ['waiting', '#ffa477', e => e.type === 'waiting'],
  ['toolFailures', '#ff8498', e => e.type.startsWith('tool.') && ['error','denied'].includes(e.status)],
];
export const BIN_COUNT = 30;
export const BIN_MS = 10000;
export const MAP_LIMIT = 11;
export const age = (v, now) => v ? Math.max(0, now - Date.parse(v)) : Infinity;

// Presentation only. The default time zone belongs to the viewing browser,
// not the collector, the locale or a hard-coded offset. The formatter applies
// the offset for each event's own date, including DST transitions.
export function createStudioClock(locale = 'vi-VN') {
  const options = {hourCycle:'h23', hour:'2-digit', minute:'2-digit', second:'2-digit'};
  const time = new Intl.DateTimeFormat(locale,options);
  const detail = new Intl.DateTimeFormat(locale,{...options,day:'2-digit',month:'2-digit',year:'numeric'});
  function display(formatter, value) {
    if (typeof value !== 'string' && typeof value !== 'number' && !(value instanceof Date)) return '—';
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? formatter.format(date) : '—';
  }
  return {
    zone:time.resolvedOptions().timeZone,
    time:value => display(time,value),
    detail:value => display(detail,value),
  };
}

export function assertSnapshot(snapshot, demoRequested = false) {
  if (snapshot?.schemaVersion !== 1 || !Number.isFinite(Date.parse(snapshot.generatedAt)) ||
      !['demo', 'live'].includes(snapshot.source?.mode) || !Array.isArray(snapshot.sessions) ||
      (snapshot.source.mode === 'demo') !== demoRequested ||
      !snapshot.sessions.every(s => typeof s.id === 'string' && Array.isArray(s.agents)
        && Array.isArray(s.events) && Array.isArray(s.tasks))) {
    throw new TypeError('Snapshot không hợp lệ.');
  }
  return snapshot;
}

// History is a projection of one already-filtered frame. Keep each agent
// attached to its exact session, even if another session has the same IDs.
// Search narrows the rows; it must never change or rebuild a session total.
export function retainedHistory(sessions, query = '', endedOnly = false) {
  const term = query.trim().toLowerCase();
  const matches = value => typeof value === 'string' && value.toLowerCase().includes(term);
  const result = [];
  for (const session of sessions) {
    const includeSession = !term || matches(session.project) || matches(session.id) || matches(session.model);
    const agents = session.agents.filter(a => (!endedOnly || a.endedAt) &&
      (includeSession || matches(a.name) || matches(a.id) || matches(a.model)));
    if (!agents.length && (endedOnly || !includeSession)) continue;
    agents.sort((a,b) => Date.parse(b.lastEventAt) - Date.parse(a.lastEventAt)
      || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    result.push({session, agents});
  }
  return result;
}

// Never turn missing/partial pricing into a zero bill, or round a small
// non-zero model cost to zero. Inputs are the latest snapshot, not deltas.
export function reportedCost(item, locale) {
  if (item.costIncomplete) return {kind:'partial', value:null};
  const usd = item.costUsd;
  if (!Number.isFinite(usd) || usd < 0) return {kind:'unknown', value:null};
  const tiny = usd > 0 && usd < 0.000001;
  const amount = (tiny ? 0.000001 : usd).toLocaleString(locale,{maximumFractionDigits:6});
  return {kind:item.costEstimated === false ? 'reported' : 'estimate',
    value:(tiny ? '< ' : '') + amount + ' USD'};
}

export function eventSeries(events, now) {
  // Retained events only. Count once per event, not once per SSE snapshot.
  const bins = series.map(() => Array(BIN_COUNT).fill(0));
  for (const e of events) {
    const ms = now - (e.at ?? Date.parse(e.timestamp));
    if (!Number.isFinite(ms) || ms < 0 || ms >= BIN_COUNT * BIN_MS) continue;
    const i = BIN_COUNT - 1 - Math.floor(ms / BIN_MS);
    series.forEach(([, , accepts], j) => { if (accepts(e)) bins[j][i]++; });
  }
  return bins;
}

const indices = new WeakMap();
function recent(snapshot) {
  if (!indices.has(snapshot)) {
    const events = snapshot.sessions.flatMap(s => s.events.map(e => ({
      ...e, project:s.project, sessionId:s.id, at:Date.parse(e.timestamp),
    }))).sort((a,b) => b.at - a.at);
    indices.set(snapshot, events);
  }
  return indices.get(snapshot);
}

// A collector may report identical project names for unrelated directories.
// Match only an exact, untruncated working directory. Unidentified sessions
// remain separate. Keys are internal: never place paths in DOM, URLs or logs.
const groups = new WeakMap();
export function projectGroups(snapshot) {
  if (groups.has(snapshot)) return groups.get(snapshot);
  const byKey = new Map();
  for (const session of snapshot.sessions) {
    const {cwd, project, id} = session;
    const key = typeof cwd === 'string' && cwd.trim() && cwd.length < 300 && !cwd.includes('[redacted]')
      ? JSON.stringify(['cwd', project, cwd]) : JSON.stringify(['session', id]);
    if (!byKey.has(key)) byKey.set(key, {key, project, sessions:[]});
    byKey.get(key).sessions.push(session);
  }
  const projects = [...byKey.values()];
  const names = new Map();
  for (const group of projects) names.set(group.project, (names.get(group.project) ?? 0) + 1);
  for (const group of projects) {
    const suffix = names.get(group.project) > 1 ? ' · ' + group.sessions[0].id : '';
    group.label = group.project + suffix + ' (' + group.sessions.length + ')';
  }
  groups.set(snapshot, projects);
  return projects;
}

export function projectSessions(snapshot, key) {
  return key ? projectGroups(snapshot).find(g => g.key === key)?.sessions ?? [] : snapshot.sessions;
}

// The highlighted sparkline follows the selected agent's latest *measured*
// matching event in the chart window, not the node's orbit position.
export function activeSignal(events, selected, now) {
  if (!selected) return -1;
  for (const event of events) {
    if (now - event.at >= BIN_COUNT * BIN_MS) break;
    if (event.sessionId !== selected.session.id || event.agentId !== selected.agent.id ||
        !Number.isFinite(event.at) || event.at > now) continue;
    const index = series.findIndex(([, , accepts]) => accepts(event));
    if (index !== -1) return index;
  }
  return -1;
}

// The roster sorts by recency. Orbits are identities, not ranks: let an
// incoming agent take a vacated position, never displace a retained peer.
function stableSlots(visible, previous) {
  if (!previous?.length) return visible;
  const incoming = new Map(visible.map(item => [item.key,item]));
  const slots = visible.map((_,i) => {
    const item = incoming.get(previous[i]?.key);
    if (item) incoming.delete(item.key);
    return item;
  });
  const free = incoming.values();
  return slots.map(item => item ?? free.next().value);
}

const runBoundaries = new Set(['session.start','turn.start','agent.start','tool.start',
  'turn.end','agent.end','session.end','waiting']);
const isPermissionNotice = event => event.type === 'waiting' && event.permissionNotice === true && !event.toolId;

function waitResolved(records, latest) {
  // Some runtimes send an ID-less permission notice after the identified
  // wait. It can refer to the nearest still-pending tool permission request for this agent,
  // but an anonymous input wait or lifecycle boundary breaks that chain.
  const fromNotice = isPermissionNotice(records[latest]);
  const candidate = fromNotice
    ? records.findIndex((event,i) => i > latest && runBoundaries.has(event.type) && !isPermissionNotice(event))
    : latest;
  const wait = records[candidate];
  const id = wait?.toolId;
  if (wait?.type !== 'waiting' || !id || id.includes('[redacted]') ||
      (fromNotice && !wait.permissionRequest)) return false;

  // At equal timestamps, event-ID order cannot tell different waits apart.
  for (let i = candidate+1; i < records.length && records[i].timestamp === wait.timestamp; i++) {
    const event = records[i];
    if (event.type === 'waiting' && !isPermissionNotice(event) && event.toolId !== id) return false;
  }
  let result;
  for (let i = 0; i < candidate; i++) {
    const event = records[i];
    if (event.toolId !== id || (event.type !== 'tool.end' && event.type !== 'tool.error')) continue;
    // A call that already settled before the notice cannot resolve it.
    if (i > latest) return false;
    result ??= event;
  }
  return result?.type === 'tool.end' && result.status === 'success';
}

// Running is a per-agent fact. A waiting sibling can determine the session
// status; a parent can finish before its child. Keep a separate projection
// rather than mutate the collector snapshot needed by History and Review.
function runningFrame(snapshot, now, disconnected) {
  const sessions = [];
  const ttl = snapshot.source.staleAfterMs ?? 90_000;
  let stale = false, expires = Infinity;
  if (!disconnected) for (const session of snapshot.sessions) {
    if (session.endedAt || session.status === 'completed') continue;
    const running = [];
    for (const agent of session.agents) {
      if (agent.endedAt || agent.status !== 'running') continue;
      // Metadata and cumulative billing readings are not proof of work.
      // Do not light an old agent if the ring contains only passive updates.
      const records = agent.events ?? [];
      const activity = records.length
        ? records.find(e => !['usage','agent.metadata','task.update'].includes(e.type))?.timestamp
        : agent.lastEventAt;
      // A delayed tool result can flip the raw status back to running
      // after Stop. Require new work, not just a result after a boundary.
      const boundary = records.findIndex(e => runBoundaries.has(e.type));
      const type = records[boundary]?.type;
      if (type === 'session.start' || type?.endsWith('.end')) continue;
      if (type === 'waiting' && !waitResolved(records,boundary)) continue;
      const at = Date.parse(activity);
      if (!Number.isFinite(at) || at > now || now - at > ttl) {
        stale = true;
        continue;
      }
      expires = Math.min(expires, at + ttl + 1);
      running.push({...agent, lastEventAt:activity});
    }
    if (!running.length) continue;
    const ids = new Set(running.map(a => a.id));
    for (const agent of running) if (!ids.has(agent.parentId)) agent.parentId = null;
    const tasks = session.tasks.filter(t => t.status === 'in_progress' && (!t.owner || ids.has(t.owner)));
    const visible = {...session, status:'running', agents:running, tasks,
      events:session.events.filter(e => ids.has(e.agentId))};
    // Resolve prerequisites against the complete task set first. A hidden
    // completed prerequisite isn't an unknown blocker.
    taskSources.set(visible,session);
    sessions.push(visible);
  }
  return {sessions, stale:stale && !sessions.length, expires};
}

// Remember prior evidence even while a peer was filtered out. Otherwise a
// quick wait → resume or automatic scope reset can replay old activity.
const taskSources = new WeakMap();
const observations = new WeakMap();
export const previousEvents = view => observations.get(view) ?? view.events;

export function liveView(snapshot, sessionId = '', pinned = null, now = Date.parse(snapshot.generatedAt),
  projectKey = '', previousMap = [], {demo = false, disconnected = false, followScope = false} = {}) {
  const sample = snapshot.source.mode === 'demo';
  const offline = disconnected || snapshot.source.connected === false || sample !== demo;
  const frame = sample && !offline ? snapshot : runningFrame(snapshot, now, offline);
  if (followScope) {
    if (projectKey && !projectSessions(frame,projectKey).length) projectKey = '';
    if (sessionId && !projectSessions(frame,projectKey).some(s => s.id === sessionId)) sessionId = '';
  }
  const scoped = data => projectSessions(data,projectKey).filter(s => !sessionId || s.id === sessionId);
  const sessions = scoped(frame);
  const historySessions = sample === demo ? scoped(snapshot) : [];
  const agents = sessions.flatMap(session => session.agents.map(agent => ({
    key: JSON.stringify([session.id, agent.id]), session, agent, stale:false,
  })));
  agents.sort((a, b) => Date.parse(b.agent.lastEventAt) - Date.parse(a.agent.lastEventAt)
    || a.key.localeCompare(b.key));
  const allEvents = offline ? [] : recent(snapshot);
  const included = new Map(sessions.map(s => [s.id,new Set(s.agents.map(a => a.id))]));
  const events = allEvents.filter(e => demo ? included.has(e.sessionId) : included.get(e.sessionId)?.has(e.agentId));
  const selected = agents.find(a => a.key === pinned) ?? agents[0] ?? null;
  const visible = agents.slice(0,MAP_LIMIT);
  if (selected && !visible.includes(selected)) visible[MAP_LIMIT - 1] = selected;
  const map = stableSlots(visible, previousMap);
  const count = status => agents.filter(a => !a.agent.endedAt && a.agent.status === status).length;
  const runningOutside = agents.length - map.length;
  const calls = agents.reduce((sum, a) => sum + a.agent.toolCalls, 0);
  const totals = sample && demo
    ? [sessions.length, agents.length, count('running'), count('waiting'), calls]
    : [sessions.length, agents.length, map.length, runningOutside, calls];
  const view = {
    now, frame, projectKey, sessionId, historySessions, sessions, agents, selected, map,
    runningOutside, totals, events, bins:eventSeries(events,now),
    signal:activeSignal(events, selected, now), stale:!!frame.stale, offline,
  };
  observations.set(view,allEvents);
  return view;
}

// blockedBy records are additive. Keep the source untouched, resolving only
// explicitly completed prerequisites in THIS session. Missing is not done.
export function taskDependencies(session) {
  const tasks = session?.tasks ?? [];
  const byId = new Map((taskSources.get(session)?.tasks ?? tasks).map(task => [task.id,task]));
  return tasks.map(task => {
    const waiting = [], unknown = [];
    if (task.status !== 'completed') {
      for (const id of task.blockedBy) {
        const dependency = byId.get(id);
        if (!dependency || dependency === task || dependency.status === 'deleted') unknown.push(id);
        else if (dependency.status !== 'completed') waiting.push(dependency);
      }
    }
    return {task, waiting, unknown};
  });
}

// One burst per visible identity, not per tool. An unrelated session can
// reuse every agent ID; neither parent links nor bursts may cross sessions.
export function constellationSignals(events, map) {
  const visible = new Map(map.map(item => [item.key,item]));
  const bursts = new Map();
  for (const e of events) {
    if (!e.agentId || e.type === 'agent.metadata' || e.type === 'usage') continue;
    const key = JSON.stringify([e.sessionId,e.agentId]);
    const item = visible.get(key);
    if (!item || item.stale) continue;
    // freshEvents is newest first. Keep the latest lifecycle even if tool
    // activity followed it within this one collector frame.
    if (!bursts.has(key)) bursts.set(key,{at:e.at});
    const burst = bursts.get(key);
    if (burst.parent || !item.agent.parentId || !['agent.start','agent.end'].includes(e.type)) continue;
    const parent = JSON.stringify([e.sessionId,item.agent.parentId]);
    if (parent === key || !visible.has(parent)) continue;
    burst.parent = parent;
    burst.returning = e.type === 'agent.end';
  }
  return bursts;
}

// The two call charts still count starts only. End records are evidence for
// inbound motion, not extra samples or an inference that the call succeeded.
export function callChart(type) {
  if (type === 'tool.start' || type === 'tool.end' || type === 'tool.error') return 0;
  if (type === 'model.start' || type === 'model.end') return 2;
  return -1;
}

// One short-lived lane per sender and target. A matching start and end in a
// single collector frame can show a round trip; never pair by name or timing.
export function callLinks(fresh, map, previous = []) {
  const visible = new Set(map.filter(a => !a.stale && !a.agent.endedAt).map(a => a.key));
  const calls = new Map();
  function observe(e, prior) {
    const chart = callChart(e.type);
    if (chart < 0 || !e.agentId || !e.sessionId) return;
    const key = JSON.stringify([e.sessionId,e.agentId]);
    if (!visible.has(key)) return;
    const id = chart === 0 ? e.toolId : e.requestId;
    if (typeof id !== 'string' || !id || id.includes('[redacted]')) return;
    const identity = JSON.stringify([key,chart,id]);
    let call = calls.get(identity);
    if (!call) {
      if (prior) return;
      call = {key,chart};
      calls.set(identity,call);
    }
    if (series[chart][2](e)) {
      if (prior) call.seenStart = true;
      else call.started = true;
    } else if (prior) call.seenEnd = true;
    else call.ended = true;
  }
  for (const event of fresh) observe(event,false);
  if (calls.size) for (const event of previous) observe(event,true);
  const lanes = new Map();
  for (const {key,chart,started,ended,seenStart,seenEnd} of calls.values()) {
    // A late start must not send an already ended call back out.
    if (seenEnd || (!ended && seenStart)) continue;
    const lane = JSON.stringify([key,chart]);
    if (!lanes.has(lane)) lanes.set(lane, {key,chart,color:series[chart][1],
      returning:!!ended, roundTrip:!!(started && ended && !seenStart)});
  }
  return lanes;
}

export function motionState({ density, reduced, hidden, paused, disconnected, selected, now }) {
  const rich = density === 'dense';
  const moving = Boolean(selected && density !== 'off' && !reduced && !hidden && !paused && !disconnected);
  const elapsed = now - Date.parse(selected?.agent.lastEventAt);
  const flash = moving && !selected.stale && elapsed >= 0 ? Math.max(0, 1 - elapsed / 6000) : 0;
  return { moving, rich, flash };
}

// A fresh snapshot can include overlapping events and reordered sessions.
// Animate only newly observed, recent collector records, never a heartbeat,
// elapsed chart bin, user selection, initial load or old history on reconnect.
export function freshEvents(before, after) {
  if (!before || !after || before.events === after.events) return [];
  const key = e => JSON.stringify([e.sessionId, e.id]);
  const known = new Set();
  for (const e of previousEvents(before)) {
    if (after.now - e.at >= 6000) break;
    known.add(key(e));
  }
  const fresh = [];
  for (const e of after.events) {
    if (after.now - e.at >= 6000) break; // liveView.events is newest first
    if (!e.id || !Number.isFinite(e.at) || e.at > after.now) continue;
    const id = key(e);
    if (known.has(id)) continue;
    known.add(id);
    fresh.push(e);
  }
  return fresh;
}

export const OUTCOME_COLS = 6;
export const OUTCOME_LIMIT = 4 * OUTCOME_COLS;
export const ISSUE_LIMIT = 100;

const outcomeKey = (sessionId, agentId, toolId) => JSON.stringify([sessionId,agentId,toolId]);

export function toolOutcomes(selected) {
  const {session,agent} = selected ?? {};
  return (agent?.tools ?? []).slice(0, OUTCOME_LIMIT).map(tool => ({
    key: outcomeKey(session.id,agent.id,tool.id), session, agent, tool,
  }));
}

export function outcomeSignal(fresh, outcomes) {
  const keys = new Set(outcomes.map(item => item.key));
  // Caller only supplies new, unplayed hooks. No timestamps or tool names are
  // used to infer matching identities (two concurrent Read calls can overlap).
  for (const e of fresh) {
    if (!e.type.startsWith('tool.') || !e.agentId || !e.toolId) continue;
    const key = outcomeKey(e.sessionId,e.agentId,e.toolId);
    if (keys.has(key)) return key;
  }
  return null;
}

export function toolEvidence({agent,tool}) {
  return agent.events.filter(e => e.agentId === agent.id && e.toolId === tool.id);
}

const issueEvent = e =>
  (e.type.startsWith('tool.') && ['error','denied','cancelled'].includes(e.status)) ||
  (['turn.end','agent.end','session.end'].includes(e.type) && e.status === 'error');

export function observedIssues(sessions) {
  const found = [];
  for (const session of sessions) {
    const seen = new Set();
    const agents = new Map(session.agents.map(agent => [agent.id,agent]));
    // The separate per-agent rings can retain failures that a busy sibling
    // has displaced from the session ring. Count overlap only once.
    for (const events of [session.events,...session.agents.map(agent => agent.events)]) {
      for (const e of events) {
        if (!issueEvent(e)) continue;
        const key = JSON.stringify([e.agentId,e.id]);
        if (seen.has(key)) continue;
        seen.add(key);
        found.push({event:e, session, agent:agents.get(e.agentId)});
      }
    }
  }
  found.sort((a,b) => Date.parse(b.event.timestamp) - Date.parse(a.event.timestamp));
  return {total:found.length, items:found.slice(0,ISSUE_LIMIT)};
}

export function issueContext({event,agent,session}, radius = 3) {
  const stream = agent?.events ?? session.events;
  const index = stream.findIndex(e => e.id === event.id && e.agentId === event.agentId);
  return index < 0 ? [] : stream.slice(Math.max(0,index-radius),index+radius+1).reverse();
}
