// Projection only. Live mode does not load the Replay Lab engine, infer
// parentage, estimate missing tokens, or join two sessions by agent ID.
export const series = [
  ['Gọi tool', '#ffcd77', e => e.type === 'tool.start'],
  ['Thành công', '#6fd7b4', e => e.type === 'tool.end' && e.status === 'success'],
  ['Gọi model', '#b4a1ff', e => e.type === 'model.start'],
  ['Mở agent', '#87befb', e => e.type === 'agent.start'],
  ['Chờ bạn', '#ffa477', e => e.type === 'waiting'],
  ['Lỗi / từ chối', '#ff8498', e => e.type.startsWith('tool.') && ['error','denied'].includes(e.status)],
];
export const BIN_COUNT = 30;
export const BIN_MS = 10000;
export const MAP_LIMIT = 11;
export const age = (v, now) => v ? Math.max(0, now - Date.parse(v)) : Infinity;

export function assertSnapshot(snapshot, demoRequested = false) {
  if (snapshot?.schemaVersion !== 1 || !Number.isFinite(Date.parse(snapshot.generatedAt)) ||
      !['demo', 'live'].includes(snapshot.source?.mode) || !Array.isArray(snapshot.sessions) ||
      (demoRequested && snapshot.source.mode !== 'demo') ||
      !snapshot.sessions.every(s => typeof s.id === 'string' && Array.isArray(s.agents)
        && Array.isArray(s.events) && Array.isArray(s.tasks))) {
    throw new TypeError('Snapshot không hợp lệ.');
  }
  return snapshot;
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
function recent(snapshot, sessions) {
  if (!indices.has(snapshot)) {
    const events = snapshot.sessions.flatMap(s => s.events.map(e => ({
      ...e, project:s.project, sessionId:s.id, at:Date.parse(e.timestamp),
    }))).sort((a,b) => b.at - a.at);
    indices.set(snapshot, events);
  }
  const all = indices.get(snapshot);
  if (sessions.length === snapshot.sessions.length) return all;
  return sessions.length ? all.filter(e => e.sessionId === sessions[0].id) : [];
}

export function liveView(snapshot, sessionId = '', pinned = null, now = Date.parse(snapshot.generatedAt)) {
  const sessions = snapshot.sessions.filter(s => !sessionId || s.id === sessionId);
  const agents = sessions.flatMap(session => session.agents.map(agent => ({
    key: JSON.stringify([session.id, agent.id]), session, agent,
    stale: snapshot.source.mode === 'live' && !agent.endedAt &&
      age(agent.lastEventAt, now) > (snapshot.source.staleAfterMs ?? 90_000),
  })));
  agents.sort((a, b) => Date.parse(b.agent.lastEventAt) - Date.parse(a.agent.lastEventAt)
    || a.key.localeCompare(b.key));
  const events = recent(snapshot,sessions);
  const selected = agents.find(a => a.key === pinned) ?? agents[0] ?? null;
  const map = agents.slice(0, MAP_LIMIT);
  if (selected && !map.includes(selected)) map[MAP_LIMIT - 1] = selected;
  const count = status => agents.filter(a => !a.agent.endedAt && a.agent.status === status).length;
  const totals = [sessions.length, agents.length, count('running'), count('waiting'),
    agents.reduce((sum, a) => sum + a.agent.toolCalls, 0)];
  const newest = sessions.reduce((max, s) => Math.max(max, Date.parse(s.lastEventAt)), 0);
  return {
    now, sessions, agents, selected, map, totals, events, bins: eventSeries(events, now),
    stale: snapshot.source.mode === 'live' && sessions.length > 0 &&
      now - newest > (snapshot.source.staleAfterMs ?? 90_000),
  };
}

export function motionState({ density, reduced, hidden, paused, disconnected, selected, now }) {
  const rich = density === 'dense';
  const moving = Boolean(selected && density !== 'off' && !reduced && !hidden && !paused && !disconnected);
  const flash = moving && !selected.stale ? Math.max(0, 1 - age(selected.agent.lastEventAt, now) / 6000) : 0;
  return { moving, rich, flash };
}
