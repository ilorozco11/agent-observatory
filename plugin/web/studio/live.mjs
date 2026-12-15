import { assertSnapshot, liveView, motionState, series, BIN_MS, BIN_COUNT, projectGroups, projectSessions, eventSeries, freshEvents, createStudioClock, taskDependencies, constellationSignals,
  OUTCOME_COLS, ISSUE_LIMIT, toolOutcomes, toolEvidence, outcomeSignal, observedIssues, issueContext } from './live-model.mjs';

const $ = id => document.getElementById(id);
function el(tag, value, css) {
  const n = document.createElement(tag);
  if (value != null) n.textContent = value;
  if (css) n.className = css;
  return n;
}
const format = n => Number.isFinite(n) ? n.toLocaleString('vi-VN') : '—';
const percent = n => Number.isFinite(n) ? format(n) + '%' : '—';
let localClock = createStudioClock();
let zoneOffset = new Date().getTimezoneOffset();
const clock = ts => localClock.time(ts);
function updateClock() {
  const now = new Date();
  // Reuse cached formatters, but pick up an OS offset change without a reload.
  if (now.getTimezoneOffset() !== zoneOffset) {
    localClock = createStudioClock();
    zoneOffset = now.getTimezoneOffset();
    if (current) render();
  }
  const header = $('local-clock');
  header.textContent = clock(now);
  header.title = localClock.zone || 'Giờ địa phương';
}
const statusNames = new Map(Object.entries({
  running:'Đang chạy', waiting:'Chờ bạn', idle:'Tạm nghỉ', completed:'Kết thúc',
  unknown:'Chưa rõ', error:'Lỗi', success:'Thành công', cancelled:'Đã ngắt',
  denied:'Từ chối', pending:'Chưa làm', in_progress:'Đang làm',
}));
const status = s => statusNames.get(s) ?? 'Chưa rõ';
const label = item => item.stale ? 'Dữ liệu cũ' : status(item.agent.status);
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
  ['Đầu vào', format(item.tokens?.input)], ['Đầu ra',format(item.tokens?.output)],
  ['Đọc cache',format(item.tokens?.cacheRead)], ['Ghi cache',format(item.tokens?.cacheWrite)],
];
const cost = item => item.costIncomplete || !Number.isFinite(item.costUsd) ? '—' :
  '≈ ' + format(item.costUsd) + ' USD';

function show(title, ...parts) {
  $('modal-title').textContent = title;
  $('content').replaceChildren(...parts);
  if (!modal.open) modal.showModal();
  else $('close').focus?.({preventScroll:true});
  modal.scrollTop = 0;
  stopAnimation();
}
function rows(items, empty = 'Chưa ghi nhận dữ liệu.', project = item => item) {
  if (!items.length) return el('p', empty);
  const box = el('div', null, 'records');
  let count = 0;
  const more = el('button', 'Xem thêm', 'btn');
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

function detail() {
  const { agent, session } = data();
  if (!agent) return;
  show(agent.name, el('p', session.project + ' · ' + session.id),
    rows([['Agent ID',agent.id],['Trạng thái ghi nhận',status(agent.status)],
      ['Model',agent.model],['Nhiệm vụ',agent.task],['Agent cha',agent.parentId],
      ['Lần cuối',localClock.detail(agent.lastEventAt)],
      ['Tool / lỗi',format(agent.toolCalls) + ' / ' + format(agent.errors)], ...tokens(agent)]),
    el('h3','Tệp đã ghi nhận'), rows(agent.files.map((file,i) => [i+1,file])),
    el('h3','Lịch sử công cụ'),rows(toolRows(agent)));
}

// The dialog is a snapshot. If new data arrives while open, re-select by
// exact id on the latest frame; never silently switch to a different agent.
function focusSession(session, key = null) {
  modal.close();
  projectKey = projectGroups(current).find(g => g.sessions.some(s => s.id === session.id))?.key ?? '';
  const scope = $('scope');
  if (!projectSessions(current, projectKey).some(s => s.id === session.id)) {
    projectKey = '';
    scope.replaceChildren(new Option('Phiên ngoài phạm vi', session.id));
  }
  scope.value = session.id;
  sessionList = '';
  pinned = key;
  $('search').value = '';
  render();
  if (key && view.selected?.key === key) detail();
  else if (key) show('Agent không còn trong snapshot', el('p','Chọn agent khác trong danh sách.'));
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
    [status(s.status), s.agents.length + ' agent', 'Context: ' + percent(s.contextPercent),
      'Chi phí: ' + cost(s), ...tokens(s).map(pair => pair.join(': '))].join(' · '), () => focusSession(s)]);
  show('Các phiên đã chọn', el('small','Chọn một phiên để lọc toàn bộ Studio. Chỉ nhóm các phiên có cùng tên dự án và thư mục được ghi nhận.'),
    choices(entries,'Không có phiên trong phạm vi này.'));
}

function concerns() {
  const agents = view.agents.filter(({agent}) => !agent.endedAt && ['waiting','error'].includes(agent.status));
  const tasks = view.sessions.flatMap(session => taskDependencies(session)
    .filter(t => t.waiting.length || t.unknown.length).map(t => ({session, ...t})));
  return {agents,tasks};
}

function dependencyText({waiting,unknown}, compact = false) {
  return [
    waiting.length ? 'Chờ ' + (compact ? waiting.length : waiting.map(t => '#' + t.id + ' ' + t.subject).join(', ')) : '',
    unknown.length ? 'Chưa rõ ' + (compact ? unknown.length : unknown.map(id => '#' + id).join(', ')) : '',
  ].filter(Boolean).join(' · ');
}

function inspect() {
  if (!view) return;
  const {agents,tasks} = concerns();
  show('Cần xem', el('small','Theo trạng thái cuối cùng trong snapshot lúc ' + clock(current.generatedAt) +
    '. Chọn agent để xem chi tiết, hoặc chọn nhiệm vụ để lọc theo phiên.'),
    panelLink('Lỗi đã thấy ↗', issues),
    el('h3','Agent chờ bạn hoặc báo lỗi'),
    choices(agents.map(item => [item.agent.name + ' · ' + status(item.agent.status),
      [item.session.project, item.session.id, item.stale ? 'Dữ liệu cũ' : '', item.agent.task].filter(Boolean).join(' · '),
      () => focusSession(item.session,item.key)]),'Không có agent đang chờ hoặc báo lỗi.'),
    el('h3','Nhiệm vụ có phụ thuộc'),
    choices(tasks.map(item => [item.task.subject,
      [item.session.project,item.session.id,dependencyText(item)].join(' · '),
      () => focusSession(item.session)]),'Không có nhiệm vụ chờ phụ thuộc.'));
}

function panelLink(text, action) {
  const button = el('button',text,'btn evidence-link');
  button.type = 'button';
  button.onclick = action;
  return button;
}

function issues() {
  if (!view) return;
  const {items,total} = observedIssues(view.sessions);
  show('Lỗi đã thấy', el('small',format(total) + ' sự kiện còn trong lịch sử' +
    (total > ISSUE_LIMIT ? ' · Hiện ' + ISSUE_LIMIT + ' mục gần nhất' : '') +
    '. Đây là kết quả ở thời điểm ghi nhận, không xác nhận còn lỗi hay đã xử lý.'),
    panelLink('Quay lại Cần xem', inspect),
    choices(items.map(item => {
      const {event,session,agent} = item;
      return [clock(event.timestamp) + ' · ' + status(event.status) + ' · ' + event.title,
        [session.project,agent?.name ?? event.agentId ?? 'Phiên', event.detail].filter(Boolean).join(' · '),
        () => showIssue(item)];
    }), 'Không thấy lỗi, từ chối hoặc gián đoạn trong lịch sử giữ lại. Không có dữ liệu không có nghĩa mọi lượt đều tốt.'));
}

function showIssue(item) {
  const {session,agent,event} = item;
  show('Bằng chứng · ' + event.title, el('small',session.project + ' · ' + session.id + ' · ' +
    (agent?.name ?? event.agentId ?? 'Phiên')),
    rows([['Ghi nhận lúc', localClock.detail(event.timestamp)], ['Trạng thái lúc xảy ra',status(event.status)],
      ['Chi tiết đã ghi nhận',event.detail]]),
    el('h3',agent ? 'Nhật ký quanh sự kiện · Cùng agent' : 'Nhật ký quanh sự kiện · Phiên'),
    rows(issueContext(item), 'Không còn bối cảnh trong bản chụp đã mở.', e => [
      (e.id === event.id && e.agentId === event.agentId ? '▶ ' : '') + eventRow(e)[0],
      eventRow(e)[1],
    ]),
    panelLink('Quay lại Lỗi đã thấy', issues));
}

function selectedLog() {
  const {agent,session} = data();
  if (!agent) return;
  show('Nhật ký · ' + agent.name, el('small',session.project + ' · ' + session.id),
    rows(agent.events,undefined,e => eventRow({...e,project:session.project,sessionId:session.id})));
}

const kpis = ['Phiên','Agent','Chạy','Chờ bạn','Tool'].map(title => {
  const button = el('button',null,'kpi');
  const value = el('b','—');
  button.append(el('span', title), value);
  button.onclick = title === 'Chờ bạn' ? inspect : explore;
  $('kpis').append(button);
  return value;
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
const charts = series.map(([name,color,accepts],i) => {
  const chart = el('button',null,'chart');
  const title = el('span',null,'line'), count = el('span','—'), spark = el('span',null,'graph');
  chart.style.setProperty('--accent', color);
  title.append(el('span',name),count);
  chart.append(title,spark);
  $('graphs').append(chart);
  chart.onclick = () => {
    if (!view) return;
    const now = view.now;
    const results = view.events.filter(e => {
      const age = now - Date.parse(e.timestamp);
      return age >= 0 && age < BIN_MS*BIN_COUNT && accepts(e);
    });
    const big = el('div',null,'graph');
    big.append(graph(view.bins[i],color));
    show(name, el('p', format(results.length) + ' sự kiện còn trong lịch sử của 5 phút gần nhất. Mỗi khoảng rộng 10 giây.'),big,rows(results,undefined,eventRow));
  };
  let previous = '', highlighted = false;
  return (bins, active) => {
    if (active !== highlighted) {
      highlighted = active;
      chart.classList.toggle('active',active);
      chart.title = active ? 'Tín hiệu gần nhất của agent đã chọn · Số liệu theo bộ lọc' : name;
    }
    const key = bins?.join(',') ?? 'none';
    if (key === previous) return;
    previous = key;
    count.textContent = bins ? format(bins.reduce((a,b) => a+b,0)) : '—';
    spark.replaceChildren(...(bins ? [graph(bins,color)] : []));
  };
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
  $('agentCount').textContent = filtered.length + ' / ' + view.agents.length;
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
    box.replaceChildren(...(buttons.length ? buttons : [el('small', q ? 'Không có kết quả.' : 'Chưa có agent.', 'muted')]));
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
    [e.project, e.sessionId, e.agentId, e.status, e.detail].filter(Boolean).join(' · ')];
}
const outcomeGlyphs = {
  success:'✓', error:'!', denied:'×', cancelled:'■', running:'▶', unknown:'?',
};
let outcomeSlots = [], outcomeNodes = new Map(), outcomeTab;

function showTool(item) {
  const {session,agent,tool} = item;
  show(tool.name + ' · ' + status(tool.status), el('small',session.project + ' · ' + session.id + ' · ' + agent.name),
    rows([['Bắt đầu',localClock.detail(tool.startedAt)], ['Kết thúc',localClock.detail(tool.endedAt)],
      ['Thời lượng', Number.isFinite(tool.durationMs) ? format(tool.durationMs) + ' ms' : null],
      ['Chi tiết đã ghi nhận',tool.summary]]),
    el('p',tool.status === 'success' ? 'Công cụ đã trả kết quả thành công. Không phải xác nhận bài test đậu.' :
      tool.status === 'unknown' ? 'Chưa có kết quả được xác nhận cho lượt này.' : 'Theo kết quả công cụ được ghi nhận.'),
    el('h3','Sự kiện khớp mã lượt tool'),
    rows(toolEvidence(item), 'Không còn hoặc chưa có sự kiện mang đúng mã lượt này.', eventRow));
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
    ? outcomeSlots.length + ' lượt gần nhất · ' + agent.name
    : agent ? 'Chưa ghi nhận tool · ' + agent.name : 'Chưa chọn agent';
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
  source.onclick = () => show('Mọi sự kiện', el('small', 'Các phiên trong bộ lọc · ' +
    clock(current?.generatedAt)), rows(view.events,undefined,eventRow));
}

function panel(id, values, empty, expanded = () => rows(values,empty)) {
  // Bind details to the newest snapshot even when its five visible rows match.
  const button = document.querySelector('[data-panel="'+id+'"]');
  button.onclick = () => show(button.querySelector('b').textContent,
    el('small', 'Tại ' + clock(current?.generatedAt) + ' · ' + (['calls','events'].includes(id) ?
      'Các phiên đã chọn' : data().session?.project ?? 'Chưa chọn phiên')),expanded());
  const visible = values.slice(0,5);
  const signature = JSON.stringify(visible);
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
  const signature = bins.join(',');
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
  if (agent) {
    const tool = agent.tools[0];
    const toolLabel = tool ? tool.name + ' · ' + status(tool.status) : label(view.selected);
    $('focus-name').textContent = agent.name;
    $('focus-session').textContent = session.project + ' · ' + session.id;
    $('focus-tool').textContent = tool?.name ?? label(view.selected);
    focus.title = [agent.name, session.project, session.id, agent.id, toolLabel].join(' · ');
    focus.setAttribute('aria-label', 'Chi tiết ' + focus.title);
  }
  $('headline').textContent = latest ? [clock(latest.timestamp),session.project,agent.name,latest.title].join('  ·  ') : 'Chưa có sự kiện';
  $('latest').disabled = !latest;
  $('explore').disabled = !view.sessions.length;
  $('explore').textContent = 'Xem ' + format(view.sessions.length)+' phiên ↗';
  const {agents,tasks} = concerns();
  $('inspect').disabled = !view.sessions.length;
  $('inspect').textContent = 'Cần xem · ' + (agents.length+tasks.length) + ' ↗';
  $('inspect').dataset.hot = String(agents.length + tasks.length > 0);
  const model = agent ? eventSeries(agent.events,view.now)[2] : [];
  ticks('requests',model,'Lượt gọi model của agent trong 5 phút · 10 giây mỗi cột');
  const combined = view.bins[0].map((n,i) => n + view.bins[1][i] + view.bins[5][i]);
  ticks('activity',combined,'Sự kiện bắt đầu, thành công, lỗi hoặc bị từ chối của công cụ trong 5 phút');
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
  const empty = 'Chưa ghi nhận quan hệ cha – con.';
  const button = document.querySelector('[data-panel="links"]');
  button.onclick = () => show('Điều phối', el('small',session?.project),
    choices(children.map(child => [
      parent(child) + ' → ' + child.name, [child.id,status(child.status),child.task].filter(Boolean).join(' · '),
      () => focusSession(session, JSON.stringify([session.id,child.id])),
    ]),empty));
  const visible = children.slice(0,5);
  if (selected?.parentId && !visible.includes(selected)) visible[4] = selected;
  const key = JSON.stringify([session?.id,selected?.id,visible.map(a => [a.id,a.name,a.parentId,parent(a)])]);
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
  panel('calls',ranked.map(([k,v]) => [k,format(v),v/ranked[0][1]]),'Chưa ghi nhận lần gọi công cụ nào.');
  const tasks = taskDependencies(s);
  panel('tasks',tasks.map(t => [t.task.subject,dependencyText(t,true) || status(t.task.status)]),'Phiên chưa có nhiệm vụ được ghi nhận.',
    () => rows(tasks.map(t => ['#' + t.task.id + ' ' + t.task.subject,
      [status(t.task.status),t.task.owner,dependencyText(t)].filter(Boolean).join(' · ')])));
  panel('trace',a?.tools.map(t => [t.name, status(t.status)]) ?? [],'Agent chưa gọi công cụ.',() => rows(a ? toolRows(a) : []));
  const model = a?.modelActivity;
  panel('models',a ? [['Agent',a.name],['Model',a.model ?? '—'],['Trạng thái',label(view.selected)],
    ['Yêu cầu mở',format(model?.activeCount)],['Lần cuối',clock(a.lastEventAt)]] : [],'Chưa có agent.');
  const usage = ['input','output','cacheRead','cacheWrite'].map(key => a?.tokens?.[key]);
  const scale = Math.max(0,...usage.filter(Number.isFinite));
  panel('tokens',a ? tokens(a).map(([name,value],i) => [name,value,
    scale > 0 && Number.isFinite(usage[i]) ? usage[i]/scale : null]) : [],'Chưa có dữ liệu token.');
  handoffs(s,a);
  outcomeGrid();
  const limitRow = (name,n) => [name,percent(n),Number.isFinite(n) ? n/100 : null];
  panel('limits',s ? [['Dự án',s.project],limitRow('Context',s.contextPercent),['Chi phí',cost(s)],
    ...s.rateLimits.map(r => limitRow(r.kind,r.percentUsed))] : [],'Chưa có dữ liệu phiên.');
}

function render(incoming = false) {
  const previous = incoming ? view : null;
  if (!current) return;
  const projects = projectGroups(current);
  const filter = $('project');
  const index = projects.findIndex(g => g.key === projectKey);
  const missing = projectKey && index === -1;
  const groupSignature = JSON.stringify([projects.map(g => [g.key,g.label]),Boolean(missing)]);
  if (groupSignature !== projectList) {
    projectList = groupSignature;
    projectOptions = projects.map(g => g.key);
    filter.replaceChildren(new Option('Tất cả dự án',''),...projects.map((g,i) => new Option(g.label,String(i+1))));
    if (missing) filter.add(new Option('Dự án ngoài phạm vi','missing'));
  }
  filter.value = missing ? 'missing' : projectKey ? String(index+1) : '';
  const available = projectSessions(current,projectKey);
  const signature = JSON.stringify(available.map(s => [s.id, s.project]));
  const scope = $('scope');
  if (signature !== sessionList) {
    sessionList = signature;
    const selected = scope.value;
    scope.replaceChildren(new Option('Tất cả phiên',''), ...available.map(s =>
      new Option(s.project + ' · ' + s.id.slice(0,10), s.id)));
    if (selected && !available.some(s => s.id === selected)) {
      scope.add(new Option('Phiên ngoài phạm vi · ' + selected.slice(0,10), selected));
    }
    scope.value = selected;
  }
  const now = current.source.mode === 'demo' ? Date.parse(current.generatedAt) : frozenAt ?? Date.now();
  view = liveView(current,scope.value,pinned,now,projectKey,view?.map);
  nextAgeCheck = Date.now() + 4000;
  if (pinned && pinned !== view.selected?.key) pinned = null;
  kpis.forEach((k,i) => { k.textContent = num(view.totals[i]); k.title = format(view.totals[i]); });
  roster();
  panels();
  signals();
  charts.forEach((plot,i) => plot(view.sessions.length ? view.bins[i] : null,view.signal === i));
  const labels = view.map.map(({key,agent,session,stale},i) => {
    const duplicate = view.map.some((other,j) => i !== j && other.agent.name === agent.name);
    const cap = duplicate ? 12 : 17;
    const name = agent.name.length > cap ? agent.name.slice(0,cap-1)+'…' : agent.name;
    return {key, ended:Boolean(agent.endedAt), label:duplicate ? name+' · '+(i+1) : name, state:stale ? 'stale' : agent.status,
      id:[agent.name,session.project,session.id,agent.id,stale ? 'Dữ liệu cũ' : status(agent.status)].join(' · ')};
  });
  const key = JSON.stringify(labels);
  if (mapKey !== key) { mapKey = key; orbit.entries(labels); }
  align();
  $('current').firstElementChild.textContent = view.selected?.agent.name ?? '—';
  $('current').lastElementChild.textContent = view.selected
    ? label(view.selected)+' · '+view.selected.session.project+' · '+view.selected.agent.toolCalls+' tool' : 'Chưa có agent';
  $('follow').textContent = pinned ? 'Đã ghim' : 'Tự theo';
  $('follow').setAttribute('aria-pressed',String(!pinned));
  $('follow').disabled = $('current').disabled = !view.selected;
  $('prev').disabled = $('next').disabled = view.agents.length < 2;
  $('empty').hidden = Boolean(view.selected);
  $('empty-title').textContent = missing ? 'Dự án không còn trong snapshot' :
    !view.sessions.length && scope.value ? 'Phiên không còn trong snapshot' :
    view.sessions.length ? 'Chưa có agent cho phiên này' : 'Đang chờ Claude Code';
  $('empty-body').textContent = (projectKey || scope.value) ? 'Chọn Tất cả dự án và Tất cả phiên để hiện lại dữ liệu.' :
    'Nạp plugin với claude --plugin-dir ./plugin rồi yêu cầu Claude đọc README. Agent sẽ tự xuất hiện tại đây.';
  const overflow = view.runningOutside ? ' · ' + view.runningOutside + ' đang chạy ngoài bản đồ' : '';
  $('meter').textContent = view.map.length + '/' + view.agents.length + ' agent trên bản đồ' + overflow + ' · Vệt sáng nền là hiệu ứng';
  $('received').textContent = 'Cập nhật: ' + clock(current.generatedAt);
  connection();
  if (animate() && previous) changedSignals(previous);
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
  source.textContent = offline ? 'Mất kết nối' : sample ? 'Dữ liệu mẫu' : !current ? 'Đang kết nối' :
    paused ? 'Đang dừng' : view.stale ? 'Dữ liệu cũ' : 'Trực tiếp';
  $('dashboard').href = sample ? '/?demo=1' : '/';
  $('office').href = sample ? '/office?demo=1' : '/office';
  $('mode').href = sample ? '/studio' : '/studio?demo=1';
  $('mode').textContent = sample ? 'Về trực tiếp' : 'Xem dữ liệu mẫu';
  const sampleNotice = 'Dữ liệu minh họa, không phải phiên Claude Code thật.';
  const notes = [
    sample && sampleNotice,
    sample && !demo && 'Server đang chạy --demo. Để xem trực tiếp, dừng demo và chạy npm start.',
    paused && 'Đang giữ màn hình. Agent vẫn tiếp tục làm việc.',
    offline && (failure || 'Collector đã ngắt kết nối.'),
    !paused && view?.stale && 'Chưa có sự kiện mới. Đang hiển thị dữ liệu cuối cùng.',
    ...(!sample && current ? current.source.warnings : []),
  ].filter(Boolean).join(' ');
  if ($('notice').textContent !== notes) $('notice').textContent = notes;
  $('notice').hidden = !notes;
  $('notice').dataset.sampleOnly = String(notes === sampleNotice);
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
    current = assertSnapshot(value, demo);
  } catch {
    fail('Không đọc được snapshot.');
    return;
  }
  pending = null;
  failure = '';
  render(!baselineNeeded);
  baselineNeeded = false;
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
  failure = message + (current ? ' Giữ lại ảnh chụp cuối.' : '') + ' Đang thử lại.';
  connection();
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
    if (request === controller) fail('Không đọc được snapshot.');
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
  s.addEventListener('source-error', () => { if (stream === s) fail('Collector chưa đọc được dữ liệu.'); });
  s.onerror = () => { if (stream === s) fail('Mất kết nối với collector.'); };
  receivedAt = Date.now();
}
updateClock();
setInterval(() => {
  if (document.hidden) return;
  // The model's time window keeps aging even with no data changes.
  if (!paused && current?.source.mode === 'live' && Date.now() >= nextAgeCheck) render();
  updateClock();
  if (stream && Date.now()-receivedAt > 12000) { fail('Chưa nhận được snapshot mới.'); connect(); }
},1000);
$('pause').onclick = () => {
  paused = !paused;
  if (paused && pending) baselineNeeded = true;
  $('pause').textContent = paused ? 'Tiếp tục' : 'Tạm dừng';
  $('pause').setAttribute('aria-pressed',String(paused));
  frozenAt = paused ? view?.now ?? Date.now() : null;
  connection();
  resume();
};
$('source').onclick = () => show('Nguồn Claude Code',el('p',$('source').textContent),
  el('p',$('notice').textContent || 'Dữ liệu lấy từ plugin trên cùng máy. Không cần nhập JSON.'),
  el('small', 'Collector → nhật ký cục bộ → ' + (stream ? 'SSE ' + streamPath : 'GET /api/state') + (stream && !demo ? ' · Theo thay đổi nhật ký.' : ' · Mỗi 2 giây.')));
$('refresh').onclick = connect;
$('scope').onchange = () => { pinned = null; $('search').value = ''; render(); };
$('project').onchange = () => {
  projectKey = projectOptions[Number($('project').value)-1] ?? '';
  $('scope').value = '';
  $('scope').onchange();
};
$('search').oninput = () => { roster(); align(); };
$('explore').onclick = explore;
$('inspect').onclick = inspect;
$('latest').onclick = selectedLog;
$('prev').onclick = () => step(-1);
$('next').onclick = () => step(1);
$('current').onclick = $('agent-focus').onclick = detail;
$('follow').onclick = () => { pinned = pinned ? null : view?.selected?.key; render(); };
$('density').onchange = animate;
$('close').onclick = () => modal.close();
modal.onclose = animate;
$('help').onclick = () => show('Cách đọc Studio',
  el('p','Mỗi nhãn quỹ đạo là một agent trong phiên. Chọn tên để ghim, nhấn tên dưới bản đồ để xem chi tiết. “Tự theo” bám theo sự kiện agent mới nhất.'),
  el('p','Số liệu trên đầu trang, công cụ và biểu đồ theo bộ lọc dự án và phiên; các bảng còn lại theo agent đã chọn hoặc phiên của agent đó. Ô tìm kiếm chỉ thu gọn danh sách.'),
  el('p','▶ đang chạy · Ⅱ chờ bạn · ! lỗi · ◷ dữ liệu cũ · ○ nghỉ · □ kết thúc · ? chưa rõ. Quỹ đạo xanh ngọc là agent đang chạy, quỹ đạo mờ là agent đã kết thúc. Viền vàng đánh dấu agent đang chọn.'),
  el('p','Một chấm sáng chạy từ cha sang con khi mở agent, ngược lại khi agent kết thúc. Kết thúc không đồng nghĩa thành công. Các vòng lóe theo sự kiện mới; vệt sáng nền chỉ là hiệu ứng. Chọn Tĩnh để dừng chuyển động.'),
  el('p','Biểu đồ đếm sự kiện còn trong snapshot, không phải số đo mỗi giây. “—” là chưa có thông tin. Chi phí do Claude ước tính, không cộng token của phiên và agent.'),
  el('p','Lượt tool: tối đa 24 công cụ của agent đang chọn, mới nhất trước. ▶ chạy · ✓ trả kết quả · ! lỗi · × từ chối · ■ gián đoạn · ? chưa rõ. Dùng phím mũi tên để đi giữa các ô và Enter để đọc chi tiết. Mở tiêu đề để xem mọi sự kiện trong bộ lọc. “Lỗi đã thấy” không xác nhận lỗi vẫn còn.'),
  el('p','Đường sáng nối tới biểu đồ có tín hiệu gần nhất của agent đang chọn trong 5 phút. Cột ở Model đếm lượt gọi model của agent; ở Sự kiện đếm các sự kiện bắt đầu, thành công, lỗi và từ chối công cụ của bộ lọc. Mỗi cột là 10 giây, không phải âm thanh.'),
  el('small','/ tìm kiếm · Esc thoát bản đồ. Hộp chi tiết giữ số liệu tại thời điểm mở. Dữ liệu mẫu là các phiên minh họa riêng, không dùng nhật ký thật.'));
function expand() {
  stopOutcomeEffect();
  const on = document.body.classList.toggle('full');
  for (const node of document.querySelectorAll('main > :not(.mission)')) node.inert = on;
  $('expand').title = on ? 'Thu nhỏ bản đồ' : 'Mở rộng bản đồ';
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
connection();
connect();
