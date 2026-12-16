import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createLanguage } from '../plugin/web/studio/i18n.mjs';
import { createStudioClock, liveView, series } from '../plugin/web/studio/live-model.mjs';
import { reduceEvents } from '../plugin/lib/model.mjs';

function page(host) {
  const picker = {};
  const label = {dataset:{i18n:'tools',aria:'projectFilter',hint:'focusInfo',placeholder:'searchHint'},
    setAttribute(k,v) { this[k] = v; }};
  const doc = {documentElement:{}, getElementById:() => picker, querySelectorAll:() => [label]};
  const i18n = createLanguage(host);
  let changes = 0;
  i18n.bind(doc,()=>changes++);
  function set(value) { picker.value = value; picker.onchange(); }
  return {picker,doc,label,i18n,set,changes:()=>changes};
}

test('Studio defaults to Vietnamese, persists only the language, restores English and switches back', () => {
  const values = new Map();
  const host = {localStorage:{getItem:key=>values.get(key),setItem:(k,v)=>values.set(k,v)}};
  const first = page(host);
  assert.equal(first.doc.documentElement.lang,'vi');
  assert.equal(first.picker.value,'vi');
  assert.equal(first.label.textContent,'Công cụ');
  assert.equal(first.i18n.format(12345.5),'12.345,5');
  assert.equal(values.size,0);
  first.set('en');
  assert.equal(first.changes(),1);
  assert.equal(first.doc.documentElement.lang,'en');
  assert.equal(first.label['aria-label'],'Filter by project');
  assert.equal(first.label.title,'Show agent details');
  assert.match(first.label.placeholder,/Agent, session/);
  assert.equal(first.i18n.format(12345.5),'12,345.5');
  assert.equal(first.i18n.count('countSessions',1),'View 1 session ↗');
  assert.equal(first.i18n.count('countSessions',2),'View 2 sessions ↗');
  assert.deepEqual([...values],[['roy.studio.language','en']]);
  const next = page(host);
  assert.equal(next.picker.value,'en');
  assert.equal(next.label.textContent,'Tools');
  next.set('vi');
  assert.equal(page(host).doc.documentElement.lang,'vi');
  values.set('roy.studio.language','unsupported');
  assert.equal(page(host).picker.value,'vi');
});

test('Blocked storage, unknown journal warnings and source strings do not break the switch', () => {
  const {i18n,set} = page({get localStorage() { throw new Error('Blocked'); }});
  const now = Date.now();
  const snapshot = reduceEvents([{id:'s',type:'session.start',sessionId:'test',name:'Công cụ',
    project:'Tạm dừng',model:'Đang chạy',timestamp:now},{type:'turn.start',sessionId:'test',timestamp:now}],{now});
  const before = JSON.stringify(snapshot);
  const original = liveView(snapshot);
  set('en');
  assert.equal(i18n.warning('Đang hiển thị 3 phiên có dữ liệu mới nhất.'),'Showing the 3 most recent sessions.');
  assert.equal(i18n.warning('Tạm dừng'),'Tạm dừng');
  assert.equal(i18n.t('running'),'Running');
  for (const [key] of series) assert.ok(i18n.t(key));
  const next = liveView(snapshot);
  assert.deepEqual(next,original);
  assert.equal(next.selected.agent.name,'Công cụ');
  assert.equal(next.selected.session.project,'Tạm dừng');
  assert.equal(next.selected.agent.model,'Đang chạy');
  assert.equal(JSON.stringify(snapshot),before);
  set('vi');
  assert.match(i18n.warning('1 invalid or unsupported event(s) skipped.'),/bỏ qua 1/);
});

test('Language changes local date conventions, not the viewer’s zone or elapsed time', () => {
  const saved = process.env.TZ;
  try {
    process.env.TZ = 'Asia/Ho_Chi_Minh';
    const {i18n,set} = page({});
    const vi = createStudioClock(i18n.locale());
    set('en');
    const en = createStudioClock(i18n.locale());
    const at = '2026-12-14T17:05:07Z';
    assert.equal(en.zone,vi.zone);
    assert.equal(en.time(at),'00:05:07');
    assert.equal(vi.time(at),en.time(at));
    assert.match(vi.detail(at),/15\/12\/2026/);
    assert.match(en.detail(at),/12\/15\/2026/);
  } finally {
    if (saved == null) delete process.env.TZ;
    else process.env.TZ = saved;
  }
});

test('All marked static labels and literal message keys resolve in both languages', async () => {
  const {i18n,set} = page({});
  const read = path => readFile('plugin/web/studio/'+path,'utf8');
  const keys = [...(await read('index.html')).matchAll(/data-(?:i18n|hint|aria|placeholder)="([^"]+)"/g),
    ...(await read('live.mjs')).matchAll(/(?:tr|count|fail)\('([^']+)'/g)].map(m => m[1]);
  assert.ok(keys.length > 100);
  for (const lang of ['vi','en']) {
    set(lang);
    for (const key of keys) assert.ok(i18n.t(key),key);
  }
});

test('Replay labels cover all repositories, stages, controls and chart descriptions without changing data', async () => {
  await import('../plugin/web/studio/engine.js');
  const {replayMessages,replayLabels,replayError} = await import('../plugin/web/studio/replay-i18n.mjs');
  const engine = globalThis.Studio;
  const raw = JSON.stringify(engine.demo());
  const snapshot = JSON.stringify([engine.repos,engine.stages,engine.metrics]);
  const file = engine.parse(raw);
  const stats = engine.sum(file.events);
  const read = path => readFile('plugin/web/studio/'+path,'utf8');
  const keys = [...(await read('replay.html')).matchAll(/data-(?:i18n|hint|aria|placeholder)="([^"]+)"/g),
    ...(await read('replay.js')).matchAll(/copy\('([^']+)'\)/g)].map(m => m[1]);
  assert.ok(keys.length > 100);
  for (const code of ['vi','en']) {
    const lang = createLanguage({localStorage:{getItem:()=>code}},replayMessages);
    for (const key of keys) assert.ok(lang.t(key),key);
    const {repos,metrics,stages} = replayLabels(engine,lang);
    assert.deepEqual(repos.map(r=>r.id),engine.repos.map(r=>r.id));
    assert.deepEqual(Object.keys(stages),Object.keys(engine.stages));
    assert.ok(metrics.every(m=>m.description));
    assert.equal(repos[2].detail,code==='en'?'Terminal coding assistant':'Trợ lý lập trình trong terminal');
    assert.equal(stages.test,code==='en'?'Test':'Kiểm thử');
    assert.throws(()=>engine.parse('{"version":1,"events":[{"repo":"unsupported","ms":0}]}'),e=>{
      assert.equal(replayError(e.message,lang.locale()),code==='en'?'Event 1: unsupported repository.':e.message);
      return true;
    });
    assert.equal(JSON.stringify([engine.repos,engine.stages,engine.metrics]),snapshot);
    assert.deepEqual(file,JSON.parse(raw));
    assert.deepEqual(engine.sum(file.events),stats);
  }
});
