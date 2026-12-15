import { assertSnapshot, liveView, motionState, series, BIN_MS, BIN_COUNT } from './live-model.mjs';

const $ = id => document.getElementById(id);
function el(tag, value, css) {
  const n = document.createElement(tag);
  if (value != null) n.textContent = value;
  if (css) n.className = css;
  return n;
}
const format = n => Number.isFinite(n) ? n.toLocaleString('vi-VN') : '—';
const percent = n => Number.isFinite(n) ? format(n) + '%' : '—';
const timeFormat = new Intl.DateTimeFormat('vi-VN',{hour12:false,hour:'2-digit',minute:'2-digit',second:'2-digit'});
const clock = ts => ts ? timeFormat.format(new Date(ts)) : '—';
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
let current = null, pending = null, view = null, pinned = null, paused = false;
let failure = '', receivedAt = 0, sessionList = '', rosterKey = '', mapKey = '';
let animation, previousTick = 0, phase = 0, stream, request, pollTimer;
let mapVisible = true, queuedFrame = 0, nextAgeCheck = 0, frozenAt = null;
const panelKeys = new Map();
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
  modal.showModal();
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
      ['Lần cuối',new Date(agent.lastEventAt).toLocaleString('vi-VN')],
      ['Tool / lỗi',format(agent.toolCalls) + ' / ' + format(agent.errors)], ...tokens(agent)]),
    el('h3','Tệp đã ghi nhận'), rows(agent.files.map((file,i) => [i+1,file])),
    el('h3','Lịch sử công cụ'),rows(toolRows(agent)));
}

const kpis = ['Phiên','Agent','Chạy','Chờ bạn','Tool'].map(title => {
  const button = el('button',null,'kpi');
  const value = el('b','—');
  button.append(el('span', title), value);
  button.onclick = () => show('Các phiên đã chọn',
    rows((view?.sessions ?? []).map(s => [s.project + ' · ' + s.id,
      [status(s.status), s.agents.length + ' agent', 'Context: ' + percent(s.contextPercent),
        'Chi phí: ' + cost(s), ...tokens(s).map(pair => pair.join(': '))].join(' · ')])));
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
  path('M0,44 L'+pts+' L240,44 Z',color+'20');
  path('M'+pts,'none',color);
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
  let previous = '';
  return bins => {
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
    const focused = document.activeElement?.dataset.key;
    const buttons = filtered.map(item => {
      const { agent, session } = item;
      const button = el('button',null,'repo');
      button.dataset.key = item.key;
      button.title = [agent.name,session.project,session.id,label(item)].join(' · ');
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
    [clock(t.startedAt || t.endedAt), t.durationMs == null ? null : format(t.durationMs)+' ms', t.summary].filter(Boolean).join(' · '),
  ]);
}
function eventRow(e) {
  return [clock(e.timestamp) + ' · ' + e.title,
    [e.project, e.sessionId, e.agentId, e.status, e.detail].filter(Boolean).join(' · ')];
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
function panels() {
  const { agent:a, session:s } = data();
  const allTools = new Map();
  for (const {agent} of view.agents) for (const t of agent.tools)
    allTools.set(t.name, (allTools.get(t.name) ?? 0)+1);
  const ranked = [...allTools].sort((a,b) => b[1]-a[1]);
  panel('calls',ranked.map(([k,v]) => [k,format(v),v/ranked[0][1]]),'Chưa ghi nhận lần gọi công cụ nào.');
  const tasks = s?.tasks ?? [];
  panel('tasks',tasks.map(t => [t.subject,status(t.status)]),'Phiên chưa có nhiệm vụ được ghi nhận.',
    () => rows(tasks.map(t => [t.subject,[status(t.status),t.owner,t.blockedBy.length ? 'Chờ: '+t.blockedBy.join(', ') : null].filter(Boolean).join(' · ')])));
  panel('trace',a?.tools.map(t => [t.name, status(t.status)]) ?? [],'Agent chưa gọi công cụ.',() => rows(a ? toolRows(a) : []));
  const model = a?.modelActivity;
  panel('models',a ? [['Agent',a.name],['Model',a.model ?? '—'],['Trạng thái',label(view.selected)],
    ['Yêu cầu mở',format(model?.activeCount)],['Lần cuối',clock(a.lastEventAt)]] : [],'Chưa có agent.');
  panel('tokens',a ? tokens(a) : [],'Chưa có dữ liệu token.');
  const names = new Map(s?.agents.map(agent => [agent.id,agent.name]));
  const links = s?.agents.filter(agent => agent.parentId).map(agent => [names.get(agent.parentId) ?? agent.parentId,'→ '+agent.name]) ?? [];
  panel('links',links,'Chưa ghi nhận quan hệ cha – con.');
  panel('events',view.events.slice(0,5).map(e => [e.title,clock(e.timestamp)]),'Chưa có sự kiện.',() => rows(view.events,undefined,eventRow));
  panel('limits',s ? [['Dự án',s.project],['Context',percent(s.contextPercent)],['Chi phí',cost(s)],
    ...s.rateLimits.map(r => [r.kind,percent(r.percentUsed)])] : [],'Chưa có dữ liệu phiên.');
}

function render() {
  if (!current) return;
  const signature = JSON.stringify(current.sessions.map(s => [s.id, s.project]));
  const scope = $('scope');
  if (signature !== sessionList) {
    sessionList = signature;
    const selected = scope.value;
    scope.replaceChildren(new Option('Tất cả phiên',''), ...current.sessions.map(s =>
      new Option(s.project + ' · ' + s.id.slice(0,10), s.id)));
    if (selected && !current.sessions.some(s => s.id === selected)) {
      scope.add(new Option('Phiên ngoài phạm vi · ' + selected.slice(0,10), selected));
    }
    scope.value = selected;
  }
  const now = current.source.mode === 'demo' ? Date.parse(current.generatedAt) : frozenAt ?? Date.now();
  view = liveView(current,scope.value,pinned,now);
  nextAgeCheck = Date.now() + 4000;
  if (pinned && pinned !== view.selected?.key) pinned = null;
  kpis.forEach((k,i) => { k.textContent = num(view.totals[i]); k.title = format(view.totals[i]); });
  roster();
  panels();
  charts.forEach((plot,i) => plot(view.sessions.length ? view.bins[i] : null));
  const labels = view.map.map(({agent,session}) => ({
    label:agent.name.length > 17 ? agent.name.slice(0,16)+'…' : agent.name,
    id:agent.name + ' · ' + session.project + ' · ' + session.id,
  }));
  const key = JSON.stringify(labels);
  if (mapKey !== key) { mapKey = key; orbit.entries(labels); }
  $('current').firstElementChild.textContent = view.selected?.agent.name ?? '—';
  $('current').lastElementChild.textContent = view.selected
    ? label(view.selected)+' · '+view.selected.session.project+' · '+view.selected.agent.toolCalls+' tool' : 'Chưa có agent';
  $('follow').textContent = pinned ? 'Đã ghim' : 'Tự theo';
  $('follow').setAttribute('aria-pressed',String(!pinned));
  $('follow').disabled = $('current').disabled = !view.selected;
  $('prev').disabled = $('next').disabled = view.agents.length < 2;
  $('empty').hidden = Boolean(view.selected);
  $('empty-title').textContent = !view.sessions.length && scope.value ? 'Phiên không còn trong snapshot' : 'Đang chờ Claude Code';
  $('empty-body').textContent = scope.value ? 'Chọn Tất cả phiên để hiện lại dữ liệu.' :
    'Nạp plugin với claude --plugin-dir ./plugin rồi yêu cầu Claude đọc README. Agent sẽ tự xuất hiện tại đây.';
  $('meter').textContent = view.map.length + '/' + view.agents.length + ' agent trên bản đồ · Vệt sáng nền là hiệu ứng';
  $('received').textContent = 'Cập nhật: ' + clock(current.generatedAt);
  connection();
  animate();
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
  $('mode').textContent = sample ? 'Về trực tiếp' : 'Xem mẫu';
  const notes = [
    sample && 'Dữ liệu minh họa, không phải phiên Claude Code thật.',
    sample && !demo && 'Server đang chạy --demo. Để xem trực tiếp, dừng demo và chạy npm start.',
    paused && 'Đang giữ màn hình. Agent vẫn tiếp tục làm việc.',
    offline && (failure || 'Collector đã ngắt kết nối.'),
    !paused && view?.stale && 'Chưa có sự kiện mới. Đang hiển thị dữ liệu cuối cùng.',
    ...(!sample && current ? current.source.warnings : []),
  ].filter(Boolean).join(' ');
  if ($('notice').textContent !== notes) $('notice').textContent = notes;
  $('notice').hidden = !notes;
}
function stopAnimation() {
  cancelAnimationFrame(animation);
  previousTick = 0;
}
function animate() {
  stopAnimation();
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
  if (!options.hidden) draw(performance.now());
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
  render();
}
function accept(data) {
  receivedAt = Date.now();
  pending = data;
  if (document.hidden || (paused && current)) return;
  if (!queuedFrame) queuedFrame = requestAnimationFrame(flush);
}
function resume() {
  if (document.hidden) { stopAnimation(); return; }
  if (pending && !paused) flush();
  else if (current) render();
  else animate();
}
function fail(message) {
  // Do not clear an error from an older queued snapshot after a disconnect.
  pending = null;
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
setInterval(() => {
  if (document.hidden) return;
  // The model's time window keeps aging even with no data changes.
  if (!paused && current?.source.mode === 'live' && Date.now() >= nextAgeCheck) render();
  $('utc').textContent = new Date().toISOString().slice(11,19);
  if (stream && Date.now()-receivedAt > 12000) { fail('Chưa nhận được snapshot mới.'); connect(); }
},1000);
$('pause').onclick = () => {
  paused = !paused;
  $('pause').textContent = paused ? '▷ Tiếp tục' : 'Ⅱ Tạm dừng';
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
$('search').oninput = roster;
$('prev').onclick = () => step(-1);
$('next').onclick = () => step(1);
$('current').onclick = detail;
$('follow').onclick = () => { pinned = pinned ? null : view?.selected?.key; render(); };
$('density').onchange = animate;
$('close').onclick = () => modal.close();
modal.onclose = animate;
$('help').onclick = () => show('Cách đọc Studio',
  el('p','Mỗi nhãn quỹ đạo là một agent trong phiên. Chọn tên để ghim, nhấn tên dưới bản đồ để xem chi tiết. “Tự theo” bám theo sự kiện agent mới nhất.'),
  el('p','Số liệu trên đầu trang, công cụ và biểu đồ theo bộ lọc phiên; các bảng còn lại theo agent đã chọn hoặc phiên của agent đó. Ô tìm kiếm chỉ thu gọn danh sách.'),
  el('p','Vệt sáng và vòng nền là hiệu ứng, không phải agent hay lệnh gọi mới. Vòng lóe tại nhãn dựa trên lần cập nhật gần nhất. Chọn Tĩnh để dừng chuyển động.'),
  el('p','Biểu đồ đếm sự kiện còn trong snapshot, không phải số đo mỗi giây. “—” là chưa có thông tin. Chi phí do Claude ước tính, không cộng token của phiên và agent.'),
  el('small','/ tìm kiếm · Esc thoát bản đồ. Hộp chi tiết giữ số liệu tại thời điểm mở. Demo & JSON chạy riêng, không đọc dữ liệu live.'));
function expand() {
  const on = document.body.classList.toggle('full');
  for (const node of document.querySelectorAll('main > :not(.mission)')) node.inert = on;
  $('expand').title = on ? 'Thu nhỏ bản đồ' : 'Mở rộng bản đồ';
  $('expand').setAttribute('aria-label',$('expand').title);
  $('expand').focus();
  orbit.resize();
}
$('expand').onclick = expand;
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
