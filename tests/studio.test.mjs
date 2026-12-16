import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeServer, VERSION } from '../plugin/scripts/server.mjs';
import { reduceEvents } from '../plugin/lib/model.mjs';
import { createDemoSnapshot } from '../plugin/lib/demo.mjs';
import { assertSnapshot, liveView, eventSeries, motionState, MAP_LIMIT } from '../plugin/web/studio/live-model.mjs';
import '../plugin/web/studio/engine.js';

const NOW = Date.UTC(2026, 0, 1, 12);
const event = (type, extra = {}) => ({type, sessionId:'local', timestamp:NOW, ...extra});
const model = events => reduceEvents(events, {now:NOW});

test('Studio keeps live, demo and file input separate, including after a cold start', () => {
  const empty = model([]);
  assert.equal(assertSnapshot(empty), empty);
  assert.throws(() => assertSnapshot(empty, true));
  assert.throws(() => assertSnapshot({schemaVersion:1, sessions:null}));
  assert.throws(() => assertSnapshot(Studio.demo()));
  const view = liveView(empty);
  assert.equal(view.selected,null);
  assert.deepEqual(view.totals,[0,0,0,0,0]);
  assert.equal(view.map.length,0);
  const demo = createDemoSnapshot(NOW);
  assert.equal(assertSnapshot(demo,true).source.mode,'demo');
  assert.throws(() => Studio.parse(JSON.stringify(demo)));
  assert.throws(() => assertSnapshot(demo));
  assert.deepEqual(liveView(demo).agents,[]);
  const sample = liveView(demo,'',null,NOW,'',[],{demo:true});
  assert.deepEqual(sample.totals.slice(0,2),[2,8]);
});

test('Live binds IDs to sessions, keeps zero vs missing, and filters panels and history together', () => {
  const s = model([
    event('session.start',{project:'Alpha'}),
    event('session.start',{sessionId:'other',project:'Beta'}),
    event('usage',{scope:'session',tokens:{input:300},costUsd:0,contextPercent:0}),
    event('usage',{scope:'agent',agentId:'main',tokens:{input:120}}),
    event('tool.start',{toolName:'Read',toolId:'t1'}),
    event('tool.end',{toolName:'Read',toolId:'t1'}),
    event('waiting',{sessionId:'other'}),
  ]);
  const all = liveView(s);
  assert.equal(new Set(all.agents.map(a=>a.key)).size,1);
  assert.equal(all.historySessions.length,2);
  assert.deepEqual(all.totals,[1,1,1,0,1]);
  const a = liveView(s,'local');
  assert.deepEqual(a.totals,[1,1,1,0,1]);
  assert.equal(a.selected.agent.tokens.input,120);
  assert.equal(a.selected.agent.tokens.output,null);
  assert.equal(a.selected.session.tokens.input,300);
  assert.equal(a.selected.session.contextPercent,0);
  assert.equal(a.selected.session.costUsd,0);
  assert.equal(a.events.some(e => e.project === 'Beta'),false);
  assert.equal(liveView(s,'other',a.selected.key).selected,null);
  assert.deepEqual(liveView(s,'missing').totals,[0,0,0,0,0]);
  assert.equal(liveView(s,'local',null,NOW+90001).stale,true);
});

test('Pinned agent beyond the 11 visual slots remains reachable and does not change counts', () => {
  const s = model(Array.from({length:20},(_,i)=>event('agent.start',{agentId:'a'+i})));
  const initial = liveView(s);
  const last = initial.agents.at(-1);
  const pinned = liveView(s,'',last.key);
  assert.equal(pinned.map.length,MAP_LIMIT);
  assert.equal(pinned.map.at(-1).key,last.key);
  assert.equal(pinned.selected.agent.parentId,null);
  assert.equal(pinned.totals[1],20);
  assert.deepEqual(initial.totals,pinned.totals);
});

test('Crowded live map keeps a running coordinator and its active children visible without a finished selection', () => {
  const events = [
    event('turn.start',{timestamp:NOW-30000}),
    event('agent.start',{agentId:'old',parentId:'main',timestamp:NOW-120000}),
    event('agent.start',{agentId:'left',parentId:'main',timestamp:NOW-20000}),
    event('agent.start',{agentId:'right',parentId:'main',timestamp:NOW-15000}),
    ...Array.from({length:14},(_,i)=>event('agent.end',{agentId:'done'+i,parentId:'main',timestamp:NOW-i})),
  ];
  const view = liveView(model(events));
  assert.equal(view.agents[0].agent.id,'right','the roster sorts only fresh running agents');
  assert.ok(view.map.includes(view.selected));
  assert.deepEqual(view.map.filter(a=>a.agent.status==='running').map(a=>a.agent.id),['right','left','main']);
  assert.equal(view.runningOutside,0);
  assert.ok(!view.map.some(a=>a.agent.id==='old'),'stale children do not take priority');
  const extra = Array.from({length:10},(_,i)=>event('agent.start',{agentId:'new'+i,parentId:'main'}));
  const pinned = liveView(model([...events,...extra]),'',view.selected.key,NOW,'',view.map);
  assert.equal(pinned.map.length,MAP_LIMIT);
  assert.equal(pinned.map.indexOf(pinned.selected),view.map.indexOf(view.selected));
  assert.equal(pinned.runningOutside,13 - MAP_LIMIT,'exclude stale and ended children');
  assert.equal(pinned.agents.length,13,'the roster is not capped by the renderer');
});

test('One real agent has visual trails without synthetic events; motion stops when requested', () => {
  const snapshot = model([event('session.start'),event('turn.start')]);
  const original = JSON.stringify(snapshot);
  const view = liveView(snapshot);
  const options = {density:'dense', selected:view.selected, now:NOW};
  assert.deepEqual(motionState(options),{rich:true,moving:true,flash:1});
  assert.equal(motionState({...options,now:NOW+6001}).flash,0);
  for (const option of [{hidden:true},{reduced:true},{disconnected:true},{paused:true},{selected:null},{density:'off'}]) {
    const motion = motionState({...options,...option});
    assert.equal(motion.moving,false);
    assert.equal(motion.flash,0);
  }
  assert.equal(motionState({...options,density:'light'}).rich,false);
  assert.equal(view.map.length,1);
  assert.equal(view.events.length,2);
  assert.equal(JSON.stringify(snapshot),original);
});

test('Charts use bounded event windows, not repeated snapshots or simulated tool ticks', () => {
  const s = model([
    event('tool.start',{toolId:'1',timestamp:NOW-300000}),
    event('tool.end',{toolId:'1',timestamp:NOW-299999}),
    event('tool.error',{toolId:'2',timestamp:NOW-20000,status:'denied'}),
    event('tool.error',{toolId:'3',timestamp:NOW-10000,status:'cancelled'}),
    event('tool.start',{toolId:'4',timestamp:NOW+10,agentId:'future'}),
    event('turn.start',{timestamp:NOW}),
    event('model.start',{requestId:'r'}), event('waiting',{timestamp:NOW-1}),
  ]);
  const initial = liveView(s);
  assert.deepEqual(initial.bins.map(values => values.reduce((x,y)=>x+y,0)),[0,1,1,0,1,1]);
  assert.equal(initial.bins[1][0],1);
  assert.deepEqual(liveView(s).bins,initial.bins);
  assert.equal(eventSeries(initial.events,NOW+301000).flat().every(n=>!n),true);
});

test('Replay Lab retains 11-repository demo, validated import and deterministic scrubbing', async () => {
  const replay = Studio.demo();
  assert.equal(Studio.duration,24009);
  assert.equal(new Set(replay.events.map(e=>e.repo)).size,11);
  assert.equal(Studio.metrics.length,6);
  assert.deepEqual(Studio.parse(JSON.stringify(replay)),replay);
  const raw = await readFile('tools/studio/sample-replay.json','utf8');
  const input = Studio.parse(raw);
  assert.equal(input.source,'import');
  assert.equal(Studio.sum(input.events).tokens,770);
  assert.equal(Studio.sum(input.events).calls,3);
  assert.deepEqual(Studio.timeline(input.events,1200),Studio.timeline(input.events,1200));
  for (const bad of [{repo:'<img>'},{stage:'__proto__'},{tokens:-1},{prompt:'private'},{ms:10}]) {
    assert.throws(() => Studio.parse(JSON.stringify({version:1,events:[{ms:0,repo:'codex',stage:'scan',...bad}]})));
  }
  assert.throws(() => Studio.parse(' '.repeat(2097153)));
});

test('Server entry points supply all local Studio assets, strict origin checks and read-only data', async t => {
  const home = await mkdtemp(join(tmpdir(),'studio-assets-'));
  const server = makeServer({home,port:0});
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(async () => {
    server.closeStreams();
    await new Promise(resolve => server.close(resolve));
    await rm(home,{recursive:true,force:true});
  });
  const base = 'http://127.0.0.1:'+server.address().port;
  const get = (path, options) => fetch(base+path, options);
  assert.equal(VERSION,JSON.parse(await readFile('package.json','utf8')).version);
  for (const path of ['/studio','/studio/','/studio?demo=1','/studio/replay']) {
    const response = await get(path);
    assert.equal(response.status,200);
    assert.match(response.headers.get('content-security-policy'),/connect-src 'self'/);
    const html = await response.text();
    assert.match(html,/Roy Agent Studio/);
    if (path.includes('replay')) assert.doesNotMatch(html,/live\.mjs/);
    else assert.doesNotMatch(html,/engine\.js|replay\.js/);
    for (const [,src] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      const address = new URL(src,base+path);
      assert.equal(address.origin,base);
      assert.equal((await fetch(address,{method:'HEAD'})).status,200,address.href);
    }
  }
  const css = await (await get('/studio/style.css')).text();
  for (const [,src] of css.matchAll(/url\(([^)]+\.ttf)\)/g)) {
    const font = await get('/studio/'+src);
    assert.equal(font.headers.get('content-type'),'font/ttf');
    assert.ok((await font.arrayBuffer()).byteLength>1000);
  }
  const live = await (await get('/studio/live.mjs')).text();
  assert.match(live,/transport=shared/);
  assert.match(live,/addEventListener\('heartbeat'/);
  assert.doesNotMatch(live,/localStorage|sessionStorage|sendBeacon|innerHTML|https?:\/\/(?!www\.w3\.org)/);
  assert.equal((await get('/studio/live-model.mjs')).status,200);
  const language = await get('/studio/i18n.mjs');
  assert.equal(language.status,200);
  assert.match(language.headers.get('content-type'),/javascript/);
  assert.doesNotMatch(await language.text(),/fetch\(|sendBeacon|innerHTML|https?:\/\//);
  for (const script of ['replay-i18n.mjs','engine.js','orbit.js']) {
    const asset = await get('/studio/'+script);
    assert.equal(asset.status,200);
    assert.match(asset.headers.get('content-type'),/javascript/);
  }
  assert.equal((await get('/studio/assets/secrets.env')).status,404);
  assert.equal((await get('/studio',{method:'POST'})).status,405);
  assert.equal((await get('/studio',{headers:{Origin:'https://example.invalid'}})).status,403);
  assert.equal((await get('/api/events?transport=shared',{headers:{Origin:'https://example.invalid'}})).status,403);
});
