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
  emit(reduceEvents([])); step();
  assert.equal(nodes.empty.hidden,false);
  assert.equal(nodes['node-layer'].children.length,0);
  const now = Date.now();
  const real = reduceEvents([{type:'session.start',sessionId:'s',project:'Example',timestamp:now,name:'<tag> test'}]);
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
    {type:'session.start',sessionId:'s',project:'Example',timestamp:now,name:'<tag> test'},
    {type:'tool.start',id:'first',toolId:'r1',toolName:'Read',agentId:'main',sessionId:'s',timestamp:now,summary:'first-file'},
    {type:'tool.start',id:'second',toolId:'r2',toolName:'Read',agentId:'main',sessionId:'s',timestamp:now,summary:'second-file'},
    {type:'tool.error',id:'denied',toolId:'r1',toolName:'Read',agentId:'main',sessionId:'s',timestamp:now,status:'denied'},
  ]);
  emit(frameWithTools); step();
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
  emit(real); step();
  assert.equal(flashes,2);
  const push = (id,type = 'waiting') => {
    emit(reduceEvents([{id,type,sessionId:'s',timestamp:now}]));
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
  assert.equal(marker.dataset.state,'waiting');
  assert.equal(marker.dataset.glyph,'Ⅱ');
  document.hidden=true; actions.visibilitychange();
  push('hidden','tool.error');
  document.hidden=false; actions.visibilitychange();
  assert.notEqual(nodes.roster.firstElementChild,row);
  assert.equal(document.activeElement,nodes.roster.firstElementChild,'preserve focus within a rebuilt roster');
  assert.equal(marker.dataset.state,'error');
  assert.equal(marker.dataset.glyph,'!');
  nodes.refresh.onclick();
  push('reconnected');
  messages['source-error']({});
  push('recovered');
  assert.equal(flashes,2,'no buffered or recovery effects');
  push('new','turn.start');
  assert.equal(flashes,3,'subsequent new event is live');
  assert.equal(marker.dataset.state,'running');
  nodes.pause.onclick();
  emit(reduceEvents([])); step();
  assert.equal(nodes['node-layer'].children.length,1);
  assert.equal(frames.size,0);
  nodes.pause.onclick();
  assert.equal(nodes['node-layer'].children.length,0);
  document.hidden=true; actions.visibilitychange();
  emit(real); emit(createDemoSnapshot(now)); step();
  assert.equal(nodes['node-layer'].children.length,0);
  document.hidden=false; actions.visibilitychange();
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
  assert.equal(nodes['node-layer'].children.length,4);
});
