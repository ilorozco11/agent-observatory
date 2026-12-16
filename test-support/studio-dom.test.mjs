// Contract smoke for the actual browser entry scripts, not pixel or browser QA.
// All data is synthetic. Tests run in Node's isolated per-file process.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createDemoSnapshot } from '../plugin/lib/demo.mjs';
import { reduceEvents } from '../plugin/lib/model.mjs';

class NodeStub {
  children = [];
  dataset = {};
  style = { setProperty() {} };
  classList = { contains:()=>false, toggle() {} };
  textContent = '';
  value = '';
  addEventListener(name,cb) { this["on"+name] = cb; }
  setAttribute(k,v) { this[k] = v; }
  append(...values) { this.children.push(...values); for (const v of values) v.parent = this; }
  remove() { if(this.parent) this.parent.children = this.parent.children.filter(x=>x!==this); }
  replaceChildren(...items) { this.children = []; this.append(...items); }
  querySelectorAll() { return this.children; }
  querySelector() { return this; }
  get parentElement() { return this.parent; }
  focus() { document.activeElement = this; }
  get firstElementChild() { return this.children[0]; }
  get lastElementChild() { return this.children.at(-1); }
  getContext() { return draw; }
  clientWidth = 500;
  clientHeight = 400;
  showModal() { this.open = true; }
  close() { this.open = false; this.onclose(); }
}
const draw = new Proxy({
  createRadialGradient:()=>({addColorStop(){}}),
  arc(...args) { assert.ok(args.every(Number.isFinite)); },
},{get:(object,key) => object[key] ?? (()=>{})});

test('Studio DOM entry projects real-shaped frames, pauses, resumes, shows disconnect and demo without accumulating data', async () => {
  const html = await readFile('plugin/web/studio/index.html','utf8');
  const nodes = Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new NodeStub()]));
  const panels = Object.fromEntries([...html.matchAll(/data-panel="([^"]+)"/g)].map(m=>[m[1],new NodeStub()]));
  nodes.current.append(new NodeStub(),new NodeStub());
  nodes.density.value = 'dense';
  const actions = {}, messages = {}, frames = new Map();
  let sequence = 0, endpoint;
  class EventSource {
    constructor(path) { endpoint=path; }
    addEventListener(name,cb) { messages[name] = cb; }
    close() {}
  }
  Object.assign(globalThis,{
    window:{addEventListener(){},EventSource},EventSource,
    location:{search:''},innerWidth:1200,devicePixelRatio:1,
    matchMedia:()=>({matches:false,addEventListener(){}}),
    requestAnimationFrame(fn){ frames.set(++sequence,fn); return sequence; },
    cancelAnimationFrame(id){ frames.delete(id); },
    setInterval(){},ResizeObserver: class { observe() {} },Option:NodeStub,
    document:{
      documentElement:{}, querySelectorAll:()=>[],
      getElementById:id=>nodes[id], createElement:()=>new NodeStub(),createElementNS:()=>new NodeStub(),
      querySelector:text=>panels[text.match(/"(.+)"/)[1]], body:new NodeStub(),hidden:false,
      addEventListener(name,cb){ actions[name]=cb; },
    },
  });
  function step() {
    for (const [id,fn] of [...frames]) if(frames.delete(id)) fn(performance.now());
  }
  const emit = s => messages.snapshot({data:JSON.stringify(s)});
  let flashes = 0;
  nodes.headline.animate = () => { flashes++; return {cancel(){}}; };
  await import('../plugin/web/studio/orbit.js');
  await import('../plugin/web/studio/live.mjs');
  assert.equal(endpoint,'/api/events?transport=shared');
  assert.equal(document.documentElement.lang,'vi');
  assert.equal(nodes.language.value,'vi');
  emit(reduceEvents([])); step();
  assert.equal(nodes.empty.hidden,false);
  assert.equal(nodes['node-layer'].children.length,0);
  const now = Date.now();
  const start = {type:'session.start',sessionId:'s',project:'Example',timestamp:now-2,name:'<tag> test'};
  const turn = {type:'turn.start',sessionId:'s',timestamp:now};
  emit(reduceEvents([start])); step();
  assert.equal(nodes['node-layer'].children.length,0,'idle is not live');
  const real = reduceEvents([start, turn]);
  emit(real); step();
  assert.equal(nodes.source.textContent,'Trực tiếp');
  assert.equal(nodes['node-layer'].children.length,1);
  assert.equal(nodes.current.firstElementChild.textContent,'<tag> test');
  assert.equal(nodes.graphs.children.length,6);
  const first = nodes.graphs.children[0].lastElementChild.firstElementChild;
  emit(real); step();
  assert.equal(nodes.graphs.children[0].lastElementChild.firstElementChild,first);
  assert.equal(flashes,1);
  const frameWithTools = reduceEvents([
    start,
    {type:'tool.start',id:'first',toolId:'r1',toolName:'Read',agentId:'main',sessionId:'s',timestamp:now-1,summary:'first-file'},
    {type:'tool.start',id:'second',toolId:'r2',toolName:'Read',agentId:'main',sessionId:'s',timestamp:now-1,summary:'second-file'},
    {type:'tool.error',id:'denied',toolId:'r1',toolName:'Read',agentId:'main',sessionId:'s',timestamp:now-1,status:'denied'},
    turn,
  ]);

  const original = JSON.stringify(frameWithTools);
  messages.snapshot({data:frameWithTools}); step();
  assert.equal(nodes['tool-grid'].children.length,2);
  const denied = nodes['tool-grid'].children.find(button => button.dataset.state === 'denied');
  assert.equal(denied.textContent,'×');
  denied.onclick();
  assert.equal(nodes['modal-title'].textContent,'Read · Từ chối');
  const details = nodes.content.children[4].children.flatMap(row => row.children).map(item => item.textContent).join(' ');
  assert.match(details,/first-file/);
  assert.doesNotMatch(details,/second-file/);
  nodes.close.onclick();
  nodes.inspect.onclick();
  nodes.content.children[1].onclick();
  assert.equal(nodes['modal-title'].textContent,'Lỗi đã thấy');
  nodes.close.onclick();
  // Relabel while paused, retaining filter, keyboard position, data and effects.
  const switchTo = code => { nodes.language.value = code; nodes.language.onchange(); };
  nodes.pause.onclick();
  denied.focus(); denied.onfocus();
  nodes.search.value = '<tag>';
  const counters = () => nodes.kpis.children.map(node => node.lastElementChild.textContent);
  const before = counters();
  switchTo('en');
  assert.equal(document.documentElement.lang,'en');
  assert.equal(nodes.pause.textContent,'Resume');
  assert.equal(nodes.search.value,'<tag>');
  assert.equal(nodes.current.firstElementChild.textContent,'<tag> test');
  assert.equal(document.activeElement,denied);
  assert.equal(denied.tabIndex,0);
  assert.match(denied['aria-label'],/Denied/);
  assert.equal(nodes.graphs.children[0].firstElementChild.firstElementChild.textContent,'Tool starts');
  assert.equal(nodes['node-layer'].firstElementChild['aria-label'].startsWith('Select <tag> test'), true);
  assert.deepEqual(counters(),before);
  denied.onclick();
  assert.equal(nodes['modal-title'].textContent,'Read · Denied');
  nodes.close.onclick();
  nodes.inspect.onclick();
  nodes.content.children[1].onclick();
  assert.equal(nodes['modal-title'].textContent,'Recorded issues');
  nodes.close.onclick();
  nodes.graphs.children[0].onclick();
  assert.match(nodes.content.firstElementChild.textContent,/2 retained events/);
  nodes.close.onclick();
  switchTo('vi');
  assert.equal(nodes.pause.textContent,'Tiếp tục');
  assert.equal(nodes.graphs.children[0].firstElementChild.firstElementChild.textContent,'Gọi tool');
  assert.match(denied['aria-label'],/Từ chối/);
  assert.equal(flashes,2);
  assert.equal(JSON.stringify(frameWithTools),original);
  nodes.search.value = '';
  nodes.pause.onclick();
  emit(real); step();
  assert.equal(flashes,2);
  const push = (id,type = 'turn.start', name = 'Worker') => {
    emit(reduceEvents([{id,type,sessionId:'s',timestamp:now,name}]));
    step();
  };
  const marker = nodes['node-layer'].children[0];
  marker.focus();
  nodes.pause.onclick();
  push('paused');
  nodes.pause.onclick();
  assert.equal(document.activeElement,marker,'a roster update must not steal map focus');
  const row = nodes.roster.firstElementChild;
  row.focus();
  document.hidden=true; actions.visibilitychange();
  push('hidden','turn.start','Renamed');
  document.hidden=false; actions.visibilitychange();
  assert.notEqual(nodes.roster.firstElementChild,row);
  assert.equal(document.activeElement,nodes.roster.firstElementChild,'preserve focus within a rebuilt roster');
  nodes.refresh.onclick();
  push('reconnected');
  messages['source-error']({});
  assert.equal(nodes['node-layer'].children.length,0);
  assert.deepEqual(counters(),Array(5).fill('—'));
  assert.equal(nodes.history.disabled,false);
  push('recovered');
  assert.equal(flashes,2,'no buffered or recovery effects');
  push('new');
  assert.equal(flashes,3,'subsequent new event is live');
  assert.equal(nodes['node-layer'].firstElementChild.dataset.state,'running');
  nodes.follow.onclick();
  assert.equal(nodes.follow['aria-pressed'],'false');
  push('prompt','waiting');
  assert.equal(nodes['node-layer'].children.length,0);
  assert.equal(nodes.follow['aria-pressed'],'true');
  assert.equal(nodes.inspect.disabled,false);
  nodes.inspect.onclick();
  nodes.content.children[3].children[0].onclick();
  assert.equal(nodes['modal-title'].textContent,'Worker');
  nodes.close.onclick();
  push('failure','tool.error');
  assert.equal(nodes['node-layer'].children.length,0);
  push('newer');
  nodes.kpis.children[1].onclick();
  assert.equal(nodes.content.children[1].children.length,1);
  push('done','agent.end');
  assert.equal(nodes.content.children[1].children.length,0,'open running roster updates in place');
  push('restart');
  assert.equal(nodes.content.children[1].children.length,1);
  nodes.close.onclick();
  nodes.pause.onclick();
  assert.equal(document.documentElement.lang,'vi');
  assert.equal(nodes.language.value,'vi');
  emit(reduceEvents([{type:'agent.end',status:'error',sessionId:'s',agentId:'main',timestamp:now}]));
  step();
  assert.equal(nodes['node-layer'].children.length,1,'paused snapshot remains frozen');
  assert.equal(frames.size,0);
  nodes.pause.onclick();
  assert.equal(nodes['node-layer'].children.length,0,'ended agent vanishes on resume');
  assert.equal(nodes['focus-name'].textContent,'');
  assert.equal(nodes.history.disabled,false);
  document.hidden=true; actions.visibilitychange();
  emit(real); emit(createDemoSnapshot(now)); step();
  assert.equal(nodes['node-layer'].children.length,0);
  document.hidden=false; actions.visibilitychange();
  assert.equal(nodes['node-layer'].children.length,0,'no sample agents on the live route');
  assert.match(nodes.notice.textContent,/--demo/);
  location.search = '?demo=1';
  await import('../plugin/web/studio/live.mjs?explicit-demo');
  assert.equal(endpoint,'/api/events?demo=1');
  emit(createDemoSnapshot(now)); step();
  assert.equal(nodes['node-layer'].children.length,8);
  assert.equal(nodes.source.textContent,'Dữ liệu mẫu');
  panels.events.onclick();
  assert.equal(nodes.modal.open,true);
  assert.equal(frames.size,0);
  nodes.close.onclick();
  nodes.scope.value='demo-web-session';
  nodes.scope.onchange();
  assert.equal(nodes['node-layer'].children.length,4);
  nodes.density.value='off'; nodes.density.onchange(); step();
  assert.equal(frames.size,0);
  messages['source-error']({});
  messages.heartbeat({});
  assert.equal(nodes.source.textContent,'Mất kết nối');
  switchTo('en');
  assert.equal(nodes.source.textContent,'Disconnected');
  assert.match(nodes.notice.textContent,/collector could not read the data/);
  assert.match(nodes.notice.textContent,/Retrying/);
  assert.equal(nodes.scope.value,'');
  assert.equal(nodes.density.value,'off');
  assert.equal(nodes['node-layer'].children.length,0);
});

test('Orbit lights all concurrent live tracks, caches them across selection and dims only ended agents', async () => {
  const tracks = [], markers = [];
  let curve = false;
  const plate = Object.assign(Object.create(draw), {
    beginPath() { curve=false; },
    ellipse() { curve=true; },
    stroke() { if (curve) tracks.push(this.strokeStyle); },
  });
  const scene = Object.assign(Object.create(draw), {
    clearRect() { markers.length=0; },
    fill() { if (this.fillStyle==='#c5ffeb') markers.push(this.fillStyle); },
  });
  Object.assign(globalThis,{
    window:{}, devicePixelRatio:1, ResizeObserver:class { observe() {} },
    document:{getElementById:()=>null,createElement:tag=>tag==='canvas'?{getContext:()=>plate}:new NodeStub()},
  });
  await import('../plugin/web/studio/orbit.js?track-test');
  const canvas = Object.assign(new NodeStub(),{getContext:()=>scene});
  const layer = new NodeStub();
  const map = window.orbitalMap(canvas,layer,()=>{}, {live:true});
  const items = ['running','running','running','waiting','idle','stale','error','completed','unknown']
    .map((state,i)=>({state,key:String(i),label:'Agent '+i,id:String(i)}));
  tracks.length=0;
  map.entries(items);
  const mint = () => tracks.filter(c=>c==='#6fd7b4bb').length;
  const dim = () => tracks.filter(c=>c==='#8d9bb429').length;
  assert.equal(mint(),3);
  assert.equal(dim(),1);
  for (const [i,reduced,rich] of [[0,false,true],[7,false,false],[1,true,false],[7,true,false]]) {
    map.update(i,1000+i*100,reduced,rich);
    assert.equal(markers.length,3,'all running dots remain visible, including when a finished agent is selected');
    assert.equal(mint(),3,'density and selection never rebuild the cached tracks');
  }
  tracks.length=0;
  items[1]={...items[1],state:'error',ended:true};
  map.entries(items);
  assert.equal(mint(),2);
  assert.equal(dim(),2);
  assert.equal(markers.length,2,'static mode updates on a new snapshot');
  assert.equal(layer.children[1].dataset.glyph,'!');
  map.entries([]);
  assert.equal(markers.length,0);
});
