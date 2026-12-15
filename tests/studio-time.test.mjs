import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createStudioClock } from '../plugin/web/studio/live-model.mjs';

// Node runs test files in separate processes. Set only the local display zone
// for each test; the production formatter receives no explicit timeZone.
function clockIn(zone) {
  const saved = process.env.TZ;
  try {
    process.env.TZ = zone;
    return createStudioClock();
  } finally {
    if (saved == null) delete process.env.TZ;
    else process.env.TZ = saved;
  }
}

test('Studio clock uses the viewer’s zone for every date and displays midnight as 00:00:00', () => {
  const {time, detail} = clockIn('Asia/Ho_Chi_Minh');
  const stamp = '2026-12-31T17:00:00.000Z';
  assert.equal(time(stamp),'00:00:00');
  assert.equal(time(Date.parse(stamp)),'00:00:00');
  assert.equal(time(new Date('2027-01-01T00:00:00+07:00')),'00:00:00');
  assert.match(detail(stamp),/01\/01\/2027/);
  assert.match(detail(stamp),/00:00:00/);
  assert.equal(clockIn('Etc/UTC').time(0),'00:00:00');
});

test('Historical records use date-specific offsets, including both New York DST transitions', () => {
  const {time} = clockIn('America/New_York');
  assert.equal(time('2026-03-08T06:59:59Z'),'01:59:59');
  assert.equal(time('2026-03-08T07:00:00Z'),'03:00:00');
  assert.equal(time('2026-11-01T05:59:59Z'),'01:59:59');
  assert.equal(time('2026-11-01T06:00:00Z'),'01:00:00');
});

test('Bad and missing dates do not break the Studio UI or appear as epoch zero', () => {
  const {time, detail} = createStudioClock();
  for (const value of [undefined,null,false,NaN,Infinity,'','invalid',new Date(NaN),{}]) {
    assert.equal(time(value),'—');
    assert.equal(detail(value),'—');
  }
});

test('The live header, tool log, details and update status use the same local clock', async () => {
  const html = await readFile('plugin/web/studio/index.html','utf8');
  const js = await readFile('plugin/web/studio/live.mjs','utf8');
  assert.match(html,/id="local-clock".*Giờ địa phương/);
  assert.doesNotMatch(html,/UTC \/ SYSTEM|id="utc"/);
  assert.doesNotMatch(js,/toISOString\(|getUTC|toUTCString\(/);
  assert.match(js,/header\.textContent = clock\(now\)/);
  assert.match(js,/clock\(e\.timestamp\)/);
  assert.match(js,/localClock\.detail\(agent\.lastEventAt\)/);
  assert.match(js,/clock\(current\.generatedAt\)/);
});

test('Replay wall time is local without converting duration counters into dates', async () => {
  const html = await readFile('plugin/web/studio/replay.html','utf8');
  const js = await readFile('plugin/web/studio/replay.js','utf8');
  assert.match(html,/id="local-clock".*Giờ địa phương/);
  assert.doesNotMatch(html,/UTC \/ SYSTEM|id="utc"/);
  assert.match(js,/toLocaleTimeString\(locale\(\)/);
  assert.match(js,/\$\('elapsed'\)\.textContent=time\(ms\)/);
});
