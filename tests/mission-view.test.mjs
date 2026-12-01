import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildMissionGroups, deriveOffice, officeKey } from '../plugin/web/office-model.mjs';
import { createOfficeDemoFrames } from '../plugin/lib/office-demo.mjs';
const actor=(sessionId,agentId,parentId,seat)=>({sessionId,agentId,project:'sample',key:officeKey(sessionId,agentId),parentId,parentKey:parentId?officeKey(sessionId,parentId):null,seat});

test('mission hierarchy uses observed parents and keeps sessions separate',()=>{
  const a=actor('one','main',null,0),b=actor('one','child','main',1),c=actor('one','grandchild','child',2),d=actor('two','main',null,3);
  const groups=buildMissionGroups([c,d,b,a]);
  assert.deepEqual(groups.map(g=>g.id),['one','two']);
  assert.deepEqual(groups[0].levels.map(level=>level.map(n=>n.key)),[[a.key],[b.key],[c.key]]);
  assert.deepEqual(groups[0].edges,[{from:a.key,to:b.key},{from:b.key,to:c.key}]);
  assert.equal(groups[1].edges.length,0);
});
test('mission does not invent an edge when a parent is missing or filtered',()=>{
  const a=actor('one','child','main',0),b=actor('two','main',null,1);
  const groups=buildMissionGroups([a,b]);
  assert.equal(groups[0].levels[0][0].relation,'unavailable');assert.equal(groups.flatMap(g=>g.edges).length,0);
});
test('cyclic and self references are isolated without losing agents',()=>{
  const a=actor('one','a','b',0),b=actor('one','b','a',1),c=actor('one','c','c',2),d=actor('one','d','a',3);
  const [g]=buildMissionGroups([a,b,c,d]);
  assert.equal(g.count,4);assert.equal(g.levels[0].filter(n=>n.relation==='cycle').length,3);assert.deepEqual(g.edges,[{from:a.key,to:d.key}]);
});
test('all demo frames and filters preserve exact visible population and true edges',()=>{
  const frames=createOfficeDemoFrames('2026-11-23T12:00:00Z');
  for(const {snapshot} of frames)for(const filter of [{},{search:'review'},{showCompleted:false},{capacity:1}]){
    const office=deriveOffice(snapshot,filter),groups=buildMissionGroups(office.agents),lookup=new Map(office.agents.map(a=>[a.key,a]));
    assert.equal(groups.reduce((sum,g)=>sum+g.count,0),office.agents.length);
    for(const g of groups)for(const e of g.edges){assert.equal(lookup.get(e.to).parentKey,e.from);assert.equal(lookup.get(e.to).sessionId,lookup.get(e.from).sessionId);}
  }
});
test('office keeps existing controls and adds explicit view and evidence labels',async()=>{
  const html=await readFile(new URL('../plugin/web/office.html',import.meta.url),'utf8');
  for(const id of ['mission-view-button','pixel-view-button','mission-groups','pixel-scene','agent-layer','agent-roster','inspector-content','connection-label','demo-range','pause-button','search-input','recent-events'])assert.match(html,new RegExp(`id="${id}"`));
  assert.match(html,/Đường sáng không biểu thị nội dung trao đổi/);
  const js=await readFile(new URL('../plugin/web/office.js',import.meta.url),'utf8');
  assert.match(js,/state\.missionNodes/);assert.match(js,/a\.animate&&state\.connected&&!state\.error&&!state\.paused/);
});
