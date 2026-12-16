import { assertSnapshot, retainedHistory, reportedCost, liveView, motionState, series, BIN_MS, BIN_COUNT, projectGroups, projectSessions, previousEvents, eventSeries, freshEvents, createStudioClock, taskDependencies, constellationSignals, callChart, callLinks,
  OUTCOME_COLS, ISSUE_LIMIT, toolOutcomes, toolEvidence, outcomeSignal, observedIssues, issueContext } from './live-model.mjs';

import { createLanguage } from './i18n.mjs';

const { t:tr, count, format, locale, warning, bind } = createLanguage();
const $ = id => document.getElementById(id);
function el(tag, value, css) {
  const n = document.createElement(tag);
  if (value != null) n.textContent = value;
  if (css) n.className = css;
  return n;
}
const percent = n => Number.isFinite(n) ? format(n) + '%' : '—';
let localClock = createStudioClock(locale());
let zoneOffset = new Date().getTimezoneOffset();
const clock = ts => localClock.time(ts);
function updateClock() {
  const now = new Date();
  // Reuse cached formatters, but pick up an OS offset change without a reload.
  if (now.getTimezoneOffset() !== zoneOffset) {
    localClock = createStudioClock(locale());
    zoneOffset = now.getTimezoneOffset();
    if (current) render();
  }
  const header = $('local-clock');
  header.textContent = clock(now);
  header.title = localClock.zone || tr('localTime');
}
const states = new Set(['running','waiting','idle','completed','unknown','error','success','cancelled','denied','pending','in_progress']);
const status = s => tr(states.has(s) ? s : 'unknown');
const label = item => item.stale ? tr('stale') : status(item.agent.status);
const demo = new URLSearchParams(location.search).get('demo') === '1';
const query = demo ? '?demo=1' : '';
const streamPath = '/api/events' + (demo ? query : '?transport=shared');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const modal = $('modal');
const orbit = window.orbitalMap($('orbital'), $('node-layer'), i => pin(view.map[i]), {live:true});
let baselineNeeded = true;
let current = null, pending = null, view = null, pinned = null, paused = false;
let failure = '', receivedAt = 0, sessionList = '', rosterKey = '', mapKey = '';
let animation, previousTick = 0, phase = 0, stream, request, pollTimer;
let mapVisible = true, queuedFrame = 0, nextAgeCheck = 0, frozenAt = null;
const panelKeys = new Map();
let projectKey = '', projectList = '', projectOptions = [], connectedAgent, connectedSignal, rosterChanged = true;
const data = () => view?.selected ?? {};
const num = n => n >= 100000 ? (n/1000).toFixed(0) + 'k' : format(n);
const tokens = item => [
  [tr('input'), format(item.tokens?.input)], [tr('output'),format(item.tokens?.output)],
  [tr('cacheRead'),format(item.tokens?.cacheRead)], [tr('cacheWrite'),format(item.tokens?.cacheWrite)],
];
function cost(item) {
  const {kind,value} = reportedCost(item,locale());
  if (kind === 'partial') return '— · ' + tr('historyPartial');
  if (!value) return '—';
  return (kind === 'estimate' ? '≈ ' : '') + value;
}

let updateRosterDialog;
function show(title, ...parts) {
  updateRosterDialog = null;
  $('modal-title').textContent = title;
  $('content').replaceChildren(...parts);
  if (!modal.open) modal.showModal();
  else $('close').focus?.({preventScroll:true});
  modal.scrollTop = 0;
  stopAnimation();
}
function rows(items, empty = tr('noRecords'), project = item => item) {
  if (!items.length) return el('p', empty);
  const box = el('div', null, 'records');
  let count = 0;
  const more = el('button', tr('more'), 'btn');
  function append() {
    more.remove();
    for (const [key, value] of items.slice(count, count + 50).map(project)) {
      const entry = el('div', null, 'record');
      entry.append(el('b', key), el('small', value ?? '—'));
      box.append(entry);
    }
    count += 50;
    if (items.length > count) box.append(more);
  }
  more.onclick = append;
  append();
  return box;
}

function detail({ agent, session } = data()) {
  if (!agent) return;
  show(agent.name, el('p', session.project + ' · ' + session.id),
    rows([['Agent ID',agent.id],[tr('recordedStatus'),status(agent.status)],
      ['Model',agent.model],[tr('tasks'),agent.task],[tr('parent'),agent.parentId],
      [tr('lastSeen'),localClock.detail(agent.lastEventAt)],
      [tr('toolErrors'),format(agent.toolCalls) + ' / ' + format(agent.errors)], ...tokens(agent)]),
    el('h3',tr('files')), rows(agent.files.map((file,i) => [i+1,file])),
    el('h3',tr('toolHistory')),rows(toolRows(agent)));
}

// The dialog is a snapshot. If new data arrives while open, re-select by
// exact id on the latest frame; never silently switch to a different agent.
function focusSession(session, key = null) {
  if (!view.frame.sessions.some(s => s.id === session.id)) {
    show(tr('absentAgent'),el('p',tr('pickOther')));
    return;
  }
  modal.close();
  projectKey = projectGroups(view.frame).find(g => g.sessions.some(s => s.id === session.id))?.key ?? '';
  const scope = $('scope');
  // The target may be in another project; rebuild options before selecting.
  scope.replaceChildren(new Option(session.project,session.id));
  scope.value = session.id;
  sessionList = '';
  pinned = key;
  $('search').value = '';
  render();
  if (key && view.selected?.key === key) detail();
  else if (key) show(tr('absentAgent'), el('p',tr('pickOther')));
}

function choices(items, empty) {
  if (!items.length) return el('p',empty);
  const box = el('div', null, 'search-list drill');
  for (const [title, subtitle, select] of items) {
    const button = el('button');
    button.append(el('b',title), el('small',subtitle));
    button.onclick = select;
    box.append(button);
  }
  return box;
}

function explore() {
  if (!view) return;
  const entries = view.sessions.map(s => [s.project + ' · ' + s.id,
    [status(s.status), count('countAgents',s.agents.length), tr('context') + ': ' + percent(s.contextPercent),
      tr('cost') + ': ' + cost(s), ...tokens(s).map(pair => pair.join(': '))].join(' · '), () => focusSession(s)]);
  show(tr('sessionSelection'), el('small',tr('scopeInfo')),
    choices(entries,tr('emptyScope')));
}

// Open on demand, not on each SSE tick. All controls below close over the
// same filtered frame, never the live selection or a global agent lookup.
function history() {
  if (!view) return;
  const sessions = view.historySessions;
  let selected = view.selected?.session.id;
  const search = el('input');
  search.type = 'search';
  search.placeholder = tr('historySearch');
  search.setAttribute('aria-label',search.placeholder);
  search.autocomplete = 'off';
  const ended = el('input');
  ended.type = 'checkbox';
  const toggle = el('label',null,'check');
  toggle.append(ended,el('span',tr('historyEnded')));
  const matches = el('small');
  matches.setAttribute('role','status');
  const list = el('div',null,'history-list');
  const side = el('div',null,'history-side');
  side.append(search,toggle,matches,list);
  const content = el('div',null,'history-pane');
  content.tabIndex = 0;
  content.setAttribute('role','region');
  content.setAttribute('aria-label',tr('recordedDetails'));
  const layout = el('div',null,'history-layout');
  layout.append(side,content);
  const stamp = [tr('historyScope'), localClock.detail(current.generatedAt),localClock.zone,
    $('notice').textContent].filter(Boolean).join(' · ');
  function filter() {
    const entries = retainedHistory(sessions,search.value,ended.checked);
    matches.textContent = count('historySessions',entries.length);
    list.replaceChildren();
    content.replaceChildren();
    let active;
    function choose({session,agents}, button) {
      active?.setAttribute('aria-pressed','false');
      active = button;
      active.setAttribute('aria-pressed','true');
      selected = session.id;
      historySession(content,session,agents);
    }
    for (const entry of entries) {
      const {session,agents} = entry;
      const button = el('button');
      button.append(el('b',session.project),el('small',session.id),
        el('small',localClock.detail(session.lastEventAt)),
        el('span',count('countAgents',agents.length) + ' · ' + cost(session)));
      button.setAttribute('aria-pressed','false');
      button.onclick = () => choose(entry,button);
      list.append(button);
      if (selected === session.id) choose(entry,button);
    }
    if (!entries.length) content.append(el('p',sessions.length ? tr('noResults') : tr('emptyScope')));
    else if (!active) choose(entries[0],list.firstElementChild);
    list.scrollTop = 0;
    active?.scrollIntoView?.({block:'nearest'});
  }
  search.oninput = ended.onchange = filter;
  filter();
  show(tr('historyTitle'),el('small',stamp,'history-stamp'),layout,
    el('small',tr('historyGuide') + ' ' + tr('historyLimits'),'history-notes'));
  list.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({block:'nearest'});
}

function historyTimes(item) {
  return el('small',[[tr('historyFirst'),item.startedAt],[tr('historyLast'),item.lastEventAt],
    [tr('endedAt'),item.endedAt]].map(([name,at]) => name + ': ' + localClock.detail(at)).join(' · '));
}

function historyUsage(item) {
  const grid = el('dl',null,'history-usage');
  for (const [name,value] of tokens(item)) {
    const column = el('div');
    column.append(el('dt',name),el('dd',value));
    grid.append(column);
  }
  return grid;
}

function historySession(content, session, agents) {
  const price = session.costEstimated === false ? tr('cost') : tr('historyCost');
  const summary = el('div',null,'history-summary');
  summary.append(el('b',session.project + ' · ' + status(session.status)),
    el('strong',price + ': ' + cost(session)));
  content.replaceChildren(summary,el('small',tr('session') + ' · ' + session.id +
    (session.model ? ' · ' + tr('historyModel') + ': ' + session.model : '')),
    historyTimes(session),el('b',tr('historyReported')),historyUsage(session),
    el('h3',tr('historyObserved') + ' · ' + format(agents.length)));
  content.scrollTop = 0;
  const more = el('button',tr('more'),'btn');
  let index = 0;
  function append() {
    const batch = agents.slice(index,index+20);
    more.remove();
    for (const agent of batch) {
      const card = el('div',null,'history-agent');
      const meta = [tr('historyModel') + ': ' + (agent.model || '—'),
        tr('toolErrors') + ': ' + format(agent.toolCalls) + ' / ' + format(agent.errors),
        tr('historyAgentCost') + ': ' + cost(agent)];
      card.append(el('b',agent.name + ' · ' + status(agent.status)),
        el('small','ID: ' + agent.id + (agent.parentId ? ' · ' + tr('parent') + ': ' + agent.parentId : '')),
        historyTimes(agent),el('small',meta.join(' · ')),historyUsage(agent));
      const log = el('details');
      log.append(el('summary',count('historyEvents',agent.events.length)));
      log.ontoggle = () => {
        if (log.open && log.children.length === 1) log.append(rows(agent.events,undefined,
          e => [localClock.detail(e.timestamp), e.type + (e.status ? ' · ' + status(e.status) : '')]));
      };
      card.append(log);
      content.append(card);
    }
    index += batch.length;
    if (!agents.length) content.append(el('small',tr('noAgents')));
    if (index < agents.length) content.append(more);
  }
  more.onclick = append;
  append();
}

function concerns() {
  const agents = view.historySessions.flatMap(session => session.agents
    .filter(agent => !agent.endedAt && ['waiting','error'].includes(agent.status))
    .map(agent => ({session,agent,stale:!demo && view.now - Date.parse(agent.lastEventAt) >
      (current.source.staleAfterMs ?? 90_000)})));
  const tasks = view.historySessions.flatMap(session => taskDependencies(session)
    .filter(t => t.waiting.length || t.unknown.length).map(t => ({session, ...t})));
  return {agents,tasks};
}

function dependencyText({waiting,unknown}, compact = false) {
  return [
    waiting.length ? tr('blocked') + ' ' + (compact ? waiting.length : waiting.map(t => '#' + t.id + ' ' + t.subject).join(', ')) : '',
    unknown.length ? tr('unknown') + ' ' + (compact ? unknown.length : unknown.map(id => '#' + id).join(', ')) : '',
  ].filter(Boolean).join(' · ');
}

function inspect() {
  if (!view) return;
  const {agents,tasks} = concerns();
  show(tr('attention'), el('small',tr('inspectGuide').replace('{time}', clock(current.generatedAt))),
    panelLink(tr('issues') + ' ↗', issues),
    el('h3',tr('agentsNeedingAttention')),
    choices(agents.map(item => [item.agent.name + ' · ' + status(item.agent.status),
      [item.session.project, item.session.id, item.stale ? tr('stale') : '', item.agent.task].filter(Boolean).join(' · '),
      () => detail(item)]),tr('noAttention')),
    el('h3',tr('dependencies')),
    choices(tasks.map(item => [item.task.subject,
      [item.session.project,item.session.id,dependencyText(item)].join(' · '),
      () => show(item.task.subject,el('p',item.session.project + ' · ' + item.session.id),
        el('small',dependencyText(item)),panelLink(tr('attention'),inspect))]),tr('noBlocked')));
}

function panelLink(text, action) {
  const button = el('button',text,'btn evidence-link');
  button.type = 'button';
  button.onclick = action;
  return button;
}

function issues() {
  if (!view) return;
  const {items,total} = observedIssues(view.historySessions);
  show(tr('issues'), el('small',count('retained',total) +
    (total > ISSUE_LIMIT ? ' · ' + count('issueLimit',ISSUE_LIMIT) : '') + '. ' + tr('issueInfo')),
    panelLink(tr('backToAttention'), inspect),
    choices(items.map(item => {
      const {event,session,agent} = item;
      return [clock(event.timestamp) + ' · ' + status(event.status) + ' · ' + event.title,
        [session.project,agent?.name ?? event.agentId ?? tr('session'), event.detail].filter(Boolean).join(' · '),
        () => showIssue(item)];
    }), tr('noIssues')));
}

function showIssue(item) {
  const {session,agent,event} = item;
  show(tr('evidence') + ' · ' + event.title, el('small',session.project + ' · ' + session.id + ' · ' +
    (agent?.name ?? event.agentId ?? tr('session'))),
    rows([[tr('recordedAt'), localClock.detail(event.timestamp)], [tr('eventStatus'),status(event.status)],
      [tr('recordedDetails'),event.detail]]),
    el('h3',agent ? tr('agentContext') : tr('sessionContext')),
    rows(issueContext(item), tr('noContext'), e => [
      (e.id === event.id && e.agentId === event.agentId ? '▶ ' : '') + eventRow(e)[0],
      eventRow(e)[1],
    ]),
    panelLink(tr('backToIssues'), issues));
}

function selectedLog() {
  const {agent,session} = data();
  if (!agent) return;
  show(tr('log') + ' · ' + agent.name, el('small',session.project + ' · ' + session.id),
    rows(agent.events,undefined,e => eventRow({...e,project:session.project,sessionId:session.id})));
}

function listAgents(offMap = false) {
  if (!view) return;
  const stamp = el('small'), list = el('div',null,'search-list drill');
  show(tr(offMap ? 'offOrbit' : 'running'),stamp,list);
  let rendered;
  updateRosterDialog = () => {
    const entries = offMap ? view.agents.filter(item => !view.map.includes(item)) : view.agents;
    stamp.textContent = view.offline ? tr('offline') : count('countAgents',entries.length) + ' · ' + clock(view.now);
    const signature = JSON.stringify(entries.map(({key,agent,session}) => [key,agent.name,agent.model,session.project]));
    if (signature === rendered) return;
    rendered = signature;
    const focused = document.activeElement?.parentElement === list ? document.activeElement.dataset.key : null;
    const buttons = entries.map(({key,agent,session}) => {
      const button = el('button');
      button.dataset.key = key;
      button.append(el('b',agent.name),el('small',[session.project,session.id,agent.id,agent.model].filter(Boolean).join(' · ')));
      button.onclick = () => {
        const match = view.agents.find(item => item.key === key);
        if (!match) return;
        modal.close();
        $('search').value = '';
        pin(match);
      };
      return button;
    });
    list.replaceChildren(...buttons);
    if (focused) (buttons.find(button => button.dataset.key === focused) ?? $('close')).focus({preventScroll:true});
  };
  updateRosterDialog();
}
const kpiLabels = demo ? ['sessions','agents','active','waiting','calls']
  : ['sessions','running','onOrbit','offOrbit','calls'];
const kpis = kpiLabels.map(key => {
  const button = el('button',null,'kpi');
  const value = el('b','—'), name = el('span',tr(key));
  button.append(name, value);
  button.onclick = key === 'waiting' ? inspect : key === 'running' || key === 'offOrbit'
    ? () => listAgents(key === 'offOrbit') : explore;
  $('kpis').append(button);
  return {key,name,value,button};
});
function graph(bins, color) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox','0 0 240 44');
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('preserveAspectRatio','none');
  const peak = Math.max(...bins,1);
  const pts = bins.map((v,i) => [i*240/(bins.length-1), 41-38*v/peak].join(',')).join(' ');
  function path(d, fill, stroke='none') {
    const n = document.createElementNS(ns,'path');
    n.setAttribute('d',d);
    n.setAttribute('fill',fill);
    n.setAttribute('stroke',stroke);
    n.setAttribute('stroke-width','1.5');
    n.setAttribute('vector-effect','non-scaling-stroke');
    svg.append(n);
  }
  path('M0,22 H240','none','#ffffff0d');
  path('M0,44 L'+pts+' L240,44 Z',color+'20');
  path('M'+pts,'none',color);
  const i = bins.findLastIndex(n => n > 0);
  if (i >= 0) {
    const dot = document.createElementNS(ns,'circle');
    dot.setAttribute('cx',Math.min(237,Math.max(3,i*240/(bins.length-1))));
    dot.setAttribute('cy',41-38*bins[i]/peak);
    dot.setAttribute('r',2.5);
    dot.setAttribute('fill','#13151a');
    dot.setAttribute('stroke',color);
    dot.setAttribute('stroke-width','1.5');
    dot.setAttribute('vector-effect','non-scaling-stroke');
    svg.append(dot);
  }
  return svg;
}
const charts = series.map(([nameKey,color,accepts],i) => {
  const chart = el('button',null,'chart');
  const title = el('span',null,'line'), total = el('span','—'), spark = el('span',null,'graph');
  chart.style.setProperty('--accent', color);
  const name = el('span',tr(nameKey));
  title.append(name,total);
  chart.append(title,spark);
  $('graphs').append(chart);
  chart.onclick = () => {
    if (!view) return;
    const now = view.now;
    const ends = [];
    const results = view.events.filter(e => {
      const age = now - e.at;
      if (!(age >= 0 && age < BIN_MS*BIN_COUNT)) return false;
      if (accepts(e)) return true;
      if (callChart(e.type) === i) ends.push(e);
      return false;
    });
    const big = el('div',null,'graph');
    big.append(graph(view.bins[i],color));
    show(tr(nameKey), el('p', count('countChart',results.length)),big,rows(results,undefined,eventRow),
      ...(ends.length ? [el('p',tr('callEnds')),rows(ends,undefined,eventRow)] : []));
  };
  let previous = '', highlighted = false;
  function updateLabel() {
    name.textContent = tr(nameKey);
    chart.title = highlighted ? tr('chartTitle') : name.textContent;
  }
  function plot(bins, active) {
    if (active !== highlighted) {
      highlighted = active;
      chart.classList.toggle('active',active);
      updateLabel();
    }
    const key = bins?.join(',') ?? 'none';
    if (key === previous) return;
    previous = key;
    total.textContent = bins ? format(bins.reduce((a,b) => a+b,0)) : '—';
    spark.replaceChildren(...(bins ? [graph(bins,color)] : []));
  }
  updateLabel();
  return {chart, plot, relabel() { previous = ''; updateLabel(); }};
});

function pin(item) {
  if (!item) return;
  pinned = item.key;
  render();
}
function step(by) {
  if (view?.agents.length) {
    const i = view.agents.indexOf(view.selected);
    pin(view.agents[(i+by+view.agents.length) % view.agents.length]);
  }
}
function roster() {
  if (!view) return;
  const q = $('search').value.trim().toLocaleLowerCase('vi');
  const filtered = view.agents.filter(({agent:a,session:s}) =>
    !q || [a.name,a.id,a.model,s.project,s.id].some(v => v?.toLocaleLowerCase('vi').includes(q)));
  $('agentCount').textContent = view.offline ? '—' : format(filtered.length) + ' / ' + format(view.agents.length);
  const key = JSON.stringify(filtered.map(a => [a.key,a.agent.name,a.session.project,label(a)]));
  const box = $('roster');
  if (key !== rosterKey) {
    rosterKey = key;
    rosterChanged = true;
    const focused = document.activeElement?.parentElement === box ? document.activeElement.dataset.key : undefined;
    const buttons = filtered.map(item => {
      const { agent, session } = item;
      const button = el('button',null,'repo');
      button.dataset.key = item.key;
      button.title = [agent.name,session.project,session.id,agent.id,label(item)].join(' · ');
      button.setAttribute('aria-label',button.title);
      const dot = el('i',null,'live');
      dot.dataset.s = item.stale ? 'stale' : agent.status;
      const name = el('span',null,'name');
      name.append(el('span',agent.name,'clip'),el('small',session.project+' · '+session.id.slice(0,8),'clip'));
      button.append(dot,name,el('small',label(item),'clip'));
      button.onclick = () => pin(item);
      return button;
    });
    box.replaceChildren(...(buttons.length ? buttons : [el('small', q ? tr('noResults') : tr('noAgents'), 'muted')]));
    buttons.find(b => b.dataset.key === focused)?.focus({preventScroll:true});
  }
  for (const button of box.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.key === view.selected?.key));
  }
}

function toolRows(agent) {
  return agent.tools.map(t => [
    t.name + ' · ' + status(t.status),
    [clock(t.startedAt ?? t.endedAt), t.durationMs == null ? null : format(t.durationMs)+' ms', t.summary].filter(Boolean).join(' · '),
  ]);
}
function eventRow(e) {
  return [clock(e.timestamp) + ' · ' + e.title,
    [e.project, e.sessionId, e.agentId, states.has(e.status) ? status(e.status) : e.status, e.detail].filter(Boolean).join(' · ')];
}
const outcomeGlyphs = {
  success:'✓', error:'!', denied:'×', cancelled:'■', running:'▶', unknown:'?',
};
let outcomeSlots = [], outcomeNodes = new Map(), outcomeTab;

function showTool(item) {
  const {session,agent,tool} = item;
  show(tool.name + ' · ' + status(tool.status), el('small',session.project + ' · ' + session.id + ' · ' + agent.name),
    rows([[tr('startedAt'),localClock.detail(tool.startedAt)], [tr('endedAt'),localClock.detail(tool.endedAt)],
      [tr('duration'), Number.isFinite(tool.durationMs) ? format(tool.durationMs) + ' ms' : null],
      [tr('recordedDetails'),tool.summary]]),
    el('p',tool.status === 'success' ? tr('returned') :
      tool.status === 'unknown' ? tr('unconfirmed') : tr('asRecorded')),
    el('h3',tr('matching')),
    rows(toolEvidence(item), tr('notMatched'), eventRow));
}

function setOutcomeTab(key, focus = false) {
  outcomeTab = key;
  for (const [id,button] of outcomeNodes) button.tabIndex = id === key ? 0 : -1;
  if (focus) outcomeNodes.get(key)?.focus();
}

function outcomeGrid() {
  const {agent} = data();
  const grid = $('tool-grid'), caption = $('outcome-caption');
  outcomeSlots = toolOutcomes(view.selected);
  caption.textContent = agent && outcomeSlots.length
    ? count('countRecent',outcomeSlots.length) + ' · ' + agent.name
    : agent ? tr('noTools') + ' · ' + agent.name : tr('unselected');
  caption.title = caption.textContent;
  const signature = JSON.stringify(outcomeSlots.map(({key}) => key));
  const layoutChanged = panelKeys.get('tool-grid') !== signature;
  const restore = layoutChanged && !modal.open && Array.from(outcomeNodes.values()).includes(document.activeElement);
  if (layoutChanged) {
    stopOutcomeEffect();
    panelKeys.set('tool-grid',signature);
    const nodes = new Map();
    for (const {key} of outcomeSlots) {
      const button = outcomeNodes.get(key) ?? el('button',null,'outcome-tile');
      button.type = 'button';
      button.onfocus = () => setOutcomeTab(key);
      button.onclick = () => {
        const item = outcomeSlots.find(item => item.key === key);
        if (item) showTool(item);
      };
      button.onkeydown = e => {
        const i = outcomeSlots.findIndex(item => item.key === key);
        const last = outcomeSlots.length-1;
        const move = {ArrowRight:i+1, ArrowLeft:i-1, ArrowDown:i+OUTCOME_COLS, ArrowUp:i-OUTCOME_COLS, Home:0, End:last};
        if (!Object.hasOwn(move,e.key)) return;
        e.preventDefault();
        const target = outcomeSlots[Math.min(last,Math.max(0,move[e.key]))];
        if (target) setOutcomeTab(target.key,true);
      };
      nodes.set(key,button);
    }
    outcomeNodes = nodes;
    grid.replaceChildren(...nodes.values());
    grid.hidden = !nodes.size;
    const retained = nodes.has(outcomeTab);
    setOutcomeTab(retained ? outcomeTab : outcomeSlots[0]?.key, restore && retained);
    if (restore && !retained) document.querySelector('[data-panel="events"]').focus();
  }
  for (const {key,tool} of outcomeSlots) {
    const button = outcomeNodes.get(key);
    const state = Object.hasOwn(outcomeGlyphs,tool.status) ? tool.status : 'unknown';
    const desc = [tool.name,status(state),clock(tool.startedAt ?? tool.endedAt),tool.summary].filter(Boolean).join(' · ');
    if (button.dataset.state !== state) {
      button.dataset.state = state;
      button.textContent = outcomeGlyphs[state];
    }
    if (button.title !== desc) { button.title = desc; button.setAttribute('aria-label', desc); }
  }
  // Open the existing broad log separately. The tile grid always describes
  // one agent; the link and the six charts continue to respect session filters.
  const source = document.querySelector('[data-panel="events"]');
  source.onclick = () => show(tr('allEvents'), el('small', tr('filteredSessions') + ' · ' +
    clock(current?.generatedAt)), rows(view.events,undefined,eventRow));
}

function panel(id, values, empty, expanded = () => rows(values,empty)) {
  // Bind details to the newest snapshot even when its five visible rows match.
  const button = document.querySelector('[data-panel="'+id+'"]');
  button.onclick = () => show(button.querySelector('b').textContent,
    el('small', tr('asOf') + ' ' + clock(current?.generatedAt) + ' · ' + (['calls','events'].includes(id) ?
      tr('sessionSelection') : data().session?.project ?? tr('sessionUnset'))),expanded());
  const visible = values.slice(0,5);
  const signature = JSON.stringify([visible,empty]);
  if (panelKeys.get(id) === signature) return;
  panelKeys.set(id, signature);
  const items = visible.map(([key,value,ratio]) => {
    const row = el('div',null,'line');
    row.title = key + ' · ' + value;
    row.append(el('span',key));
    if (ratio != null) {
      const bar = el('span', null,'bar'), fill = el('i');
      fill.style.width = (Math.min(1,ratio)*100)+'%';
      bar.append(fill);
      row.append(bar,el('b', value));
    } else row.append(el('span',value));
    return row;
  });
  $(id).replaceChildren(...(items.length ? items : [el('p',empty,'blank')]));
}
// Bin heights come only from retained counts. An empty bin has no mark.
function ticks(id, bins, title) {
  const box = $(id);
  const signature = title + bins.join(',');
  if (panelKeys.get(id) === signature) return;
  panelKeys.set(id,signature);
  const peak = Math.max(0,...bins);
  box.hidden = peak === 0;
  box.title = title;
  box.setAttribute('aria-label',title + ': ' + bins.reduce((a,b) => a+b,0));
  box.setAttribute('role','img');
  box.replaceChildren(...(peak ? bins.map(n => {
    const bar = el('i');
    bar.style.height = n/peak*100+'%';
    return bar;
  }) : []));
}

function signals() {
  const {agent,session} = data();
  const latest = agent?.events[0];
  const focus = $('agent-focus');
  focus.hidden = !agent;
  focus.dataset.dense = String(view.agents.length > 6);
  if (!agent) {
    $('focus-name').textContent = $('focus-session').textContent = $('focus-tool').textContent = '';
    focus.title = '';
    focus.setAttribute('aria-label',tr('noAgent'));
  } else {
    const tool = agent.tools[0];
    const toolLabel = tool ? tool.name + ' · ' + status(tool.status) : label(view.selected);
    $('focus-name').textContent = agent.name;
    $('focus-session').textContent = session.project + ' · ' + session.id;
    $('focus-tool').textContent = tool?.name ?? label(view.selected);
    focus.title = [agent.name, session.project, session.id, agent.id, toolLabel].join(' · ');
    focus.setAttribute('aria-label', tr('detail') + ' ' + focus.title);
  }
  $('headline').textContent = latest ? [clock(latest.timestamp),session.project,agent.name,latest.title].join('  ·  ') : tr('noEvent');
  $('latest').disabled = !latest;
  $('history').disabled = false;
  $('explore').disabled = !view.sessions.length;
  $('explore').textContent = view.offline ? tr('browse') : count('countSessions',view.sessions.length);
  // Waiting/error evidence belongs to an explicit review, never live totals.
  $('inspect').disabled = !view.historySessions.length;
  $('inspect').textContent = tr('inspectLink');
  const model = agent ? eventSeries(agent.events,view.now)[2] : [];
  ticks('requests',model,tr('modelTicks'));
  const combined = view.bins[0].map((n,i) => n + view.bins[1][i] + view.bins[5][i]);
  ticks('activity',combined,tr('activityTicks'));
  $('pulse').hidden = $('activity').hidden;
  $('pulse-count').textContent = format(combined.reduce((a,b) => a+b,0));
  $('pulse').title = $('activity').title;
}

// Group only explicit parent relationships within this session. The compact
// view is bounded; opening the panel always exposes the full list of children.
let linkKey, branches = new Map();
function handoffs(session, selected) {
  const names = new Map(session?.agents.map(a => [a.id, a.name]));
  const children = session?.agents.filter(a => a.parentId) ?? [];
  const parent = a => names.get(a.parentId) ?? a.parentId;
  const empty = tr('noLinks');
  const button = document.querySelector('[data-panel="links"]');
  button.onclick = () => show(tr('handoffs'), el('small',session?.project),
    choices(children.map(child => [
      parent(child) + ' → ' + child.name, [child.id,status(child.status),child.task].filter(Boolean).join(' · '),
      () => focusSession(session, JSON.stringify([session.id,child.id])),
    ]),empty));
  const visible = children.slice(0,5);
  if (selected?.parentId && !visible.includes(selected)) visible[4] = selected;
  const key = JSON.stringify([session?.id,selected?.id,visible.length ? '' : empty,visible.map(a => [a.id,a.name,a.parentId,parent(a)])]);
  if (key === linkKey) return;
  linkKey = key;
  branches.clear();
  const box = $('links');
  box.replaceChildren();
  if (!visible.length) { box.append(el('p',empty,'blank')); return; }
  const parents = [...new Set(visible.map(a => a.parentId))];
  const label = (name,x,y,active) => {
    const n = el('span',name,'clip' + (active ? ' selected' : ''));
    n.title = name;
    n.style.gridColumn = x;
    n.style.gridRow = y;
    box.append(n);
  };
  function svg(tag, attrs) {
    const node = document.createElementNS('http://www.w3.org/2000/svg',tag);
    for (const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
    return node;
  }
  const diagram = svg('svg',{viewBox:'0 0 100 100',preserveAspectRatio:'none','aria-hidden':'true'});
  box.style.gridTemplateRows = 'repeat('+visible.length+',minmax(0,1fr))';
  box.append(diagram);
  visible.forEach((child,i) => {
    const p = parents.indexOf(child.parentId);
    const row = Math.floor((p+.5)*visible.length/parents.length);
    const a = 100*(row+.5)/visible.length, b = 100*(i+.5)/visible.length;
    if (visible.find(c => c.parentId === child.parentId) === child)
      label(parent(child),1,row+1,child.parentId === selected?.id);
    label(child.name,3,i+1,child.id === selected?.id);
    const active = child.id === selected?.id || child.parentId === selected?.id;
    const d = 'M 6 '+a+' C 50 '+a+' 50 '+b+' 94 '+b;
    const path = svg('path',{d,stroke:active?'#eeb467':'#735942'});
    const bead = svg('path',{d,pathLength:1,stroke:'#fff4ca','stroke-width':4,'stroke-linecap':'round',
      'stroke-dasharray':'.02 1',opacity:0});
    if (child.id !== child.parentId && names.has(child.parentId)) branches.set(child.id,bead);
    diagram.append(path,svg('circle',{cx:6,cy:a,r:3}),svg('circle',{cx:94,cy:b,r:3}),bead);
  });
}

const effects = new Map();
let highlightedTile;
function play(node, keys, duration) {
  if (!node?.animate) return;
  effects.get(node)?.cancel();
  const fx = node.animate(keys,{duration,easing:'ease-out'});
  effects.set(node,fx);
  fx.onfinish = () => { if (effects.get(node) === fx) effects.delete(node); };
}
function stopOutcomeEffect() {
  for (const node of [highlightedTile,$('outcome-trail')]) {
    effects.get(node)?.cancel();
    effects.delete(node);
  }
  highlightedTile = null;
}
function stopEffects() {
  orbit.clearSignals?.();
  for (const fx of effects.values()) fx.cancel();
  effects.clear();
  highlightedTile = null;
}
function traceOutcome(tile) {
  const route = $('outcome-trail');
  const node = Array.from($('node-layer').children)
    .find(button => !button.hidden && button.dataset.key === view.selected?.key);
  if (view.selected?.stale || !route?.animate || !node || !document.elementFromPoint ||
      document.body.classList.contains('full')) return;
  const center = element => {
    const box = element.getBoundingClientRect();
    const x = box.left + box.width/2, y = box.top + box.height/2;
    const top = document.elementFromPoint(x,y);
    return box.width && box.height && element.contains(top) ? [x,y] : null;
  };
  const start = center(node), end = center(tile);
  if (!start || !end) return;
  const [a,b] = start, [x,y] = end, m = (b+y)/2;
  route.setAttribute('d','M '+a+' '+b+' C '+a+' '+m+' '+x+' '+m+' '+x+' '+y);
  play(route,[{strokeDashoffset:0,opacity:.85},
    {strokeDashoffset:-.87,opacity:.85,offset:.85},
    {strokeDashoffset:-.99,opacity:0}],520);
}
function changedSignals(previous) {
  const events = freshEvents(previous,view);
  if (!events.length) return;
  orbit.signal?.(constellationSignals(events,view.map));
  const links = callLinks(events,view.map,previousEvents(previous));
  for (const i of orbit.link?.(links) ?? []) {
    const color = series[i][1];
    play(charts[i].chart,[{boxShadow:'inset 3px 0 0 '+color+', inset 18px 0 26px '+color+'38'},
      {boxShadow:'inset 3px 0 0 transparent, inset 18px 0 26px transparent'}],950);
  }
  const {agent,session} = data();
  const sameAgent = e => e.agentId === agent?.id && e.sessionId === session?.id;
  if (events.some(sameAgent))
    play($('headline'),[{opacity:.35,transform:'translateY(7px)'},{opacity:1,transform:'none'}],320);
  const tile = outcomeNodes.get(outcomeSignal(events,outcomeSlots));
  if (tile) {
    stopOutcomeEffect();
    highlightedTile = tile;
    traceOutcome(tile);
    play(tile,[{boxShadow:'inset 0 0 0 2px #ffdb91'},
      {boxShadow:'inset 0 0 0 2px #ffdb9100'}],460);
  }
  if (events.some(e => [0,1,5].some(i => series[i][2](e)))) {
    play($('pulse-count'),[
      {boxShadow:'0 0 0 0 #ff8498b3, 0 0 0 1px #ff849880'},
      {boxShadow:'0 0 0 4px #ff849857, 0 0 0 7px #ff849846',offset:.55},
      {boxShadow:'0 0 0 6px #ff849800, 0 0 0 10px #ff849800'}
    ],950);
  }
  const played = new Set();
  for (const e of events) {
    if (e.sessionId !== session?.id || !branches.has(e.agentId) || played.has(e.agentId) ||
        !['agent.start','agent.end'].includes(e.type)) continue;
    played.add(e.agentId);
    const returning = e.type === 'agent.end';
    play(branches.get(e.agentId),[{strokeDashoffset:returning ? -.97 : 0,opacity:1},
      {strokeDashoffset:returning ? 0 : -.97,opacity:1}],1100);
  }
  const currentEvent = events.find(sameAgent);
  const panelId = currentEvent && (currentEvent.type.startsWith('model.') ? 'models' :
    currentEvent.type.startsWith('tool.') ? 'trace' : ['agent.start','agent.end'].includes(currentEvent.type) ? 'links' :
    currentEvent.type === 'task.update' ? 'tasks' : currentEvent.type === 'usage' ? 'tokens' : 'tool-grid');
  if (panelId) play($(panelId)?.parentElement,
    [{boxShadow:'inset 0 0 0 1px #ffcd77cc, inset 0 0 28px #ffcd771b'},
      {boxShadow:'inset 0 0 0 1px #ffcd7700, inset 0 0 28px #ffcd7700'}],1250);
}

function panels() {
  const { agent:a, session:s } = data();
  const allTools = new Map();
  for (const {agent} of view.agents) for (const t of agent.tools)
    allTools.set(t.name, (allTools.get(t.name) ?? 0)+1);
  const ranked = [...allTools].sort((a,b) => b[1]-a[1]);
  panel('calls',ranked.map(([k,v]) => [k,format(v),v/ranked[0][1]]),tr('noCalls'));
  const tasks = taskDependencies(s);
  panel('tasks',tasks.map(t => [t.task.subject,dependencyText(t,true) || status(t.task.status)]),tr('noTasks'),
    () => rows(tasks.map(t => ['#' + t.task.id + ' ' + t.task.subject,
      [status(t.task.status),t.task.owner,dependencyText(t)].filter(Boolean).join(' · ')])));
  panel('trace',a?.tools.map(t => [t.name, status(t.status)]) ?? [],tr('noTrace'),() => rows(a ? toolRows(a) : []));
  const model = a?.modelActivity;
  panel('models',a ? [['Agent',a.name],['Model',a.model ?? '—'],[tr('status'),label(view.selected)],
    [tr('activeRequests'),format(model?.activeCount)],[tr('lastSeen'),clock(a.lastEventAt)]] : [],tr('noAgents'));
  const usage = ['input','output','cacheRead','cacheWrite'].map(key => a?.tokens?.[key]);
  const scale = Math.max(0,...usage.filter(Number.isFinite));
  panel('tokens',a ? tokens(a).map(([name,value],i) => [name,value,
    scale > 0 && Number.isFinite(usage[i]) ? usage[i]/scale : null]) : [],tr('noTokens'));
  handoffs(s,a);
  outcomeGrid();
  const limitRow = (name,n) => [name,percent(n),Number.isFinite(n) ? n/100 : null];
  panel('limits',s ? [[tr('project'),s.project],limitRow(tr('context'),s.contextPercent),[tr('cost'),cost(s)],
    ...s.rateLimits.map(r => limitRow(r.kind,r.percentUsed))] : [],tr('noSessions'));
}

function render(incoming = false, relabel = false) {
  const previous = incoming ? view : null;
  if (!current) return;
  const scope = $('scope');
  if (!relabel) {
    const now = demo ? Date.parse(current.generatedAt) : frozenAt ?? Date.now();
    view = liveView(current,scope.value,pinned,now,projectKey,view?.map,
      {demo, disconnected:!!failure, followScope:true});
    nextAgeCheck = Math.min(Date.now()+4000, view.frame.expires ?? Infinity);
    if (pinned && pinned !== view.selected?.key) pinned = null;
    if (view.sessionId !== scope.value || view.projectKey !== projectKey) {
      $('search').value = '';
      stopEffects();
    }
    projectKey = view.projectKey;
  }
  const projects = projectGroups(view.frame);
  const filter = $('project');
  const groupSignature = JSON.stringify(projects.map(g => [g.key,g.label]));
  if (groupSignature !== projectList) {
    projectList = groupSignature;
    projectOptions = projects.map(g => g.key);
    filter.replaceChildren(new Option(tr('allProjects'),''),...projects.map((g,i) => new Option(g.label,String(i+1))));
  }
  filter.value = projectKey ? String(projectOptions.indexOf(projectKey)+1) : '';
  const available = projectSessions(view.frame,projectKey);
  const signature = JSON.stringify(available.map(s => [s.id, s.project]));
  if (signature !== sessionList) {
    sessionList = signature;
    scope.replaceChildren(new Option(tr('allSessions'),''), ...available.map(s =>
      new Option(s.project + ' · ' + s.id.slice(0,10), s.id)));
  }
  scope.value = view.sessionId;
  kpis.forEach(({button,value:k},i) => {
    k.textContent = view.offline ? '—' : num(view.totals[i]);
    k.title = view.offline ? tr('offline') : format(view.totals[i]);
    button.disabled = view.offline || !view.totals[i];
  });
  roster();
  if (modal.open) updateRosterDialog?.();
  panels();
  signals();
  charts.forEach(({plot},i) => plot(view.sessions.length ? view.bins[i] : null,view.signal === i));
  const labels = view.map.map(({key,agent,session,stale},i) => {
    const duplicate = view.map.some((other,j) => i !== j && other.agent.name === agent.name);
    const cap = duplicate ? 12 : 17;
    const name = agent.name.length > cap ? agent.name.slice(0,cap-1)+'…' : agent.name;
    const id = [agent.name,session.project,session.id,agent.id,stale ? tr('stale') : status(agent.status)].join(' · ');
    return {key, ended:Boolean(agent.endedAt), label:duplicate ? name+' · '+(i+1) : name, state:stale ? 'stale' : agent.status,
      id, ariaLabel:tr('select') + ' ' + id};
  });
  const key = JSON.stringify(labels);
  if (mapKey !== key) { mapKey = key; orbit.entries(labels); }
  align();
  $('current').firstElementChild.textContent = view.selected?.agent.name ?? '—';
  $('current').lastElementChild.textContent = view.selected
    ? label(view.selected)+' · '+view.selected.session.project+' · '+count('countTools',view.selected.agent.toolCalls) : tr('noAgent');
  $('follow').textContent = pinned ? tr('pin') : tr('follow');
  $('follow').setAttribute('aria-pressed',String(!pinned));
  $('follow').disabled = $('current').disabled = !view.selected;
  $('prev').disabled = $('next').disabled = view.agents.length < 2;
  $('empty').hidden = Boolean(view.selected);
  $('empty-title').textContent = view.offline ? tr('offline') :
    current.sessions.length ? tr('noRunning') : tr('emptyStudio');
  $('empty-body').textContent = view.offline ? tr('retrying') :
    current.sessions.length ? tr('seeHistory') : tr('connectHelp');
  const overflow = view.runningOutside ? ' · ' + format(view.runningOutside) + ' ' + tr('overflow') : '';
  $('meter').textContent = view.offline ? tr('offline') : format(view.map.length) + '/' + count('onMap',view.agents.length) + overflow + ' · ' + tr('visuals');
  $('received').textContent = tr('updated') + ': ' + clock(current.generatedAt);
  connection();
  if (!relabel && animate() && previous) changedSignals(previous);
}

function align() {
  const selectionMoved = rosterChanged || connectedAgent !== view?.selected?.key;
  if (!selectionMoved && connectedSignal === view?.signal) return;
  connectedAgent = view?.selected?.key;
  connectedSignal = view?.signal;
  rosterChanged = false;
  if (selectionMoved) {
    const box = $('roster');
    const row = box.querySelector('button[aria-pressed="true"]');
    if (row && box.scrollHeight > box.clientHeight) {
      const bounds = box.getBoundingClientRect(), item = row.getBoundingClientRect();
      if (item.top < bounds.top) box.scrollTop -= bounds.top - item.top;
      else if (item.bottom > bounds.bottom) box.scrollTop += item.bottom - bounds.bottom;
    }
  }
  orbit.align?.();
}

function connection() {
  const sample = current?.source.mode === 'demo' || demo;
  const source = $('source');
  const offline = failure || current?.source.connected === false;
  source.dataset.kind = offline ? 'error' : sample || !current || view?.stale ? 'note' : 'live';
  source.textContent = offline ? tr('offline') : sample ? tr('sample') : !current ? tr('connecting') :
    paused ? tr('paused') : view.stale ? tr('stale') : tr('live');
  $('dashboard').href = sample ? '/?demo=1' : '/';
  $('office').href = sample ? '/office?demo=1' : '/office';
  $('mode').href = sample ? '/studio' : '/studio?demo=1';
  $('mode').textContent = sample ? tr('goLive') : tr('seeDemo');
  const sampleNotice = tr('sampleInfo');
  const notes = [
    sample && sampleNotice,
    sample && !demo && tr('demoInfo'),
    paused && tr('hold'),
    offline && (failure ? [tr(failure),current && tr('retaining'),tr('retrying')].filter(Boolean).join(' ') : tr('disconnected')),
    !paused && view?.stale && tr('staleInfo'),
    ...(!sample && current ? current.source.warnings.map(warning) : []),
  ].filter(Boolean).join(' ');
  if ($('notice').textContent !== notes) $('notice').textContent = notes;
  $('notice').hidden = !notes;
  $('notice').dataset.sampleOnly = String(notes === sampleNotice);
  if (!current && failure) {
    $('empty').hidden = false;
    $('empty-title').textContent = tr('offline');
    $('empty-body').textContent = tr(failure);
  }
}
function stopAnimation() {
  stopEffects();
  cancelAnimationFrame(animation);
  previousTick = 0;
}
function animate() {
  cancelAnimationFrame(animation);
  previousTick = 0;
  const options = {
    density:$('density').value, reduced:reduce.matches, hidden:document.hidden || modal.open || !mapVisible,
    paused, disconnected:!!failure || current?.source.connected === false, selected:view?.selected,
  };
  const index = Math.max(0,view?.map.indexOf(view.selected) ?? 0);
  function draw(now) {
    const motion = motionState({...options, now:Date.now()});
    if (previousTick) phase += Math.min(100, now-previousTick);
    previousTick = now;
    orbit.update(index,phase,options.reduced || options.density === 'off',motion.rich,motion.flash);
    if (motion.moving) animation = requestAnimationFrame(draw);
  }
  const moving = motionState({...options,now:Date.now()}).moving;
  if (!moving) stopEffects();
  if (!options.hidden) draw(performance.now());
  return moving;
}

// A hidden or paused tab retains just one latest frame. Never replay backlog.
// A heartbeat tells us the connection is healthy, not that an agent is busy.
function flush() {
  queuedFrame = 0;
  if (document.hidden || !pending || (paused && current)) return;
  try {
    const value = typeof pending === 'string' ? JSON.parse(pending) : pending;
    if (!demo && value?.source?.mode === 'demo') { fail('demoInfo'); return; }
    current = assertSnapshot(value, demo);
  } catch {
    fail('badSnapshot');
    return;
  }
  pending = null;
  failure = '';
  render(!baselineNeeded && current.source.connected !== false);
  baselineNeeded = current.source.connected === false;
}
function accept(data) {
  receivedAt = Date.now();
  pending = data;
  if (document.hidden || (paused && current)) { baselineNeeded = true; return; }
  if (!queuedFrame) queuedFrame = requestAnimationFrame(flush);
}
function resume() {
  if (document.hidden) { if (pending) baselineNeeded = true; stopAnimation(); return; }
  if (pending && !paused) flush();
  else if (current) render();
  else animate();
}
function fail(message) {
  // Do not clear an error from an older queued snapshot after a disconnect.
  pending = null;
  baselineNeeded = true;
  failure = message;
  if (current) render();
  else connection();
  stopAnimation();
}
function disconnect() {
  stream?.close();
  stream = null;
  clearTimeout(pollTimer);
  request?.abort();
  request = null;
}
async function poll() {
  const controller = new AbortController();
  request = controller;
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const response = await fetch('/api/state'+query,{cache:'no-store', signal:controller.signal});
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (request === controller) accept(data);
  } catch {
    if (request === controller) fail('badSnapshot');
  } finally {
    clearTimeout(timeout);
    if (request === controller) pollTimer = setTimeout(poll, 2000);
  }
}
function connect() {
  disconnect();
  pending = null;
  baselineNeeded = true;
  stopEffects();
  if (!window.EventSource) { void poll(); return; }
  const s = new EventSource(streamPath);
  stream = s;
  s.addEventListener('snapshot', e => {
    if (stream === s) accept(e.data);
  });
  s.addEventListener('heartbeat', () => { if (stream === s) receivedAt = Date.now(); });
  s.addEventListener('source-error', () => { if (stream === s) fail('collectorRead'); });
  s.onerror = () => { if (stream === s) fail('collectorLost'); };
  receivedAt = Date.now();
}
updateClock();
setInterval(() => {
  if (document.hidden) return;
  // The model's time window keeps aging even with no data changes.
  if (!paused && current?.source.mode === 'live' && Date.now() >= nextAgeCheck) render();
  updateClock();
  if (stream && Date.now()-receivedAt > 12000) { fail('timeout'); connect(); }
},1000);
$('pause').onclick = () => {
  paused = !paused;
  if (paused && pending) baselineNeeded = true;
  $('pause').textContent = paused ? tr('resume') : tr('pause');
  $('pause').setAttribute('aria-pressed',String(paused));
  frozenAt = paused ? view?.now ?? Date.now() : null;
  connection();
  resume();
};
$('source').onclick = () => show(tr('source'),el('p',$('source').textContent),
  el('p',$('notice').textContent || tr('localInfo')),
  el('small', tr('collector') + ' ' + (stream ? 'SSE ' + streamPath : 'GET /api/state') + (stream && !demo ? ' · ' + tr('onChange') : ' · ' + tr('everyTwo'))));
$('refresh').onclick = connect;
$('scope').onchange = () => { stopEffects(); pinned = null; $('search').value = ''; render(); };
$('project').onchange = () => {
  projectKey = projectOptions[Number($('project').value)-1] ?? '';
  $('scope').value = '';
  $('scope').onchange();
};
$('search').oninput = () => { roster(); align(); };
$('explore').onclick = explore;
$('history').onclick = history;
$('inspect').onclick = inspect;
$('latest').onclick = selectedLog;
$('prev').onclick = () => step(-1);
$('next').onclick = () => step(1);
$('current').onclick = $('agent-focus').onclick = () => detail();
$('follow').onclick = () => { pinned = pinned ? null : view?.selected?.key; render(); };
$('density').onchange = animate;
$('close').onclick = () => modal.close();
modal.onclose = () => {
  if (!modal.open) updateRosterDialog = null;
  // Release captured records and controls when the dialog closes.
  if (!modal.open) $('content').replaceChildren();
  animate();
};
$('help').onclick = () => show(tr('guide'),
  el('p',tr('intro')),
  el('p',tr('filters')),
  el('p',tr(demo ? 'legend' : 'liveLegend')),
  el('p',tr(demo ? 'motion' : 'liveMotion')),
  el('p',tr('callGuide')),
  el('p',tr('chartGuide')),
  el('p',tr('gridGuide')),
  el('p',tr('signalGuide')),
  el('small',tr('shortcuts')));
function expand() {
  stopOutcomeEffect();
  const on = document.body.classList.toggle('full');
  for (const node of document.querySelectorAll('main > :not(.mission)')) node.inert = on;
  $('expand').title = on ? tr('collapse') : tr('expand');
  $('expand').setAttribute('aria-label',$('expand').title);
  $('expand').focus();
  orbit.resize();
}
$('expand').onclick = expand;
window.addEventListener('resize', stopOutcomeEffect,{passive:true});
window.addEventListener('scroll', stopOutcomeEffect,{capture:true,passive:true});
document.addEventListener('keydown', e => {
  if (modal.open || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape' && document.body.classList.contains('full')) expand();
  else if (e.key === '/' && !document.body.classList.contains('full') && !e.target.matches('input,select')) {
    e.preventDefault(); $('search').focus();
  }
});
reduce.addEventListener('change', animate);
if ('IntersectionObserver' in window) {
  new IntersectionObserver(([entry]) => {
    mapVisible = entry.isIntersecting;
    animate();
  }).observe($('sky'));
}
document.addEventListener('visibilitychange', resume);
window.addEventListener('pagehide', () => { disconnect(); stopAnimation(); });
window.addEventListener('pageshow', e => { if (e.persisted) { connect(); animate(); } });
bind(document, () => {
  // Repaint presentation only. Keep the same analytic frame, map slots,
  // selected tile, search, pending SSE buffer and motion timeline.
  localClock = createStudioClock(locale());
  updateClock();
  $('pause').textContent = paused ? tr('resume') : tr('pause');
  for (const {key,name} of kpis) name.textContent = tr(key);
  for (const chart of charts) chart.relabel();
  sessionList = projectList = rosterKey = '';
  if (current) render(false,true);
  else connection();
});
connection();
connect();
