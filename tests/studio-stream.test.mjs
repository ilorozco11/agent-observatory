import test from 'node:test';
import assert from 'node:assert/strict';
import { once, EventEmitter } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { makeServer } from '../plugin/scripts/server.mjs';
import { appendEvents, createEventReader, prepareHome } from '../plugin/lib/storage.mjs';
import { createStudioStream, createPollingStream } from '../plugin/lib/studio-stream.mjs';

const startEvent = (id, at = Date.now()) => ({
  type: 'session.start', sessionId: id, agentId: 'main', project: 'Synthetic Studio', timestamp: new Date(at).toISOString(),
});
function reader(res) {
  const stream = res.body.getReader();
  const decoder = new TextDecoder();
  let buffered = '';
  return {
    async next() {
      for (;;) {
        const end = buffered.indexOf('\n\n');
        if (end >= 0) {
          const event = buffered.slice(0, end);
          buffered = buffered.slice(end + 2);
          if (event.startsWith('event: ')) return event;
          continue;
        }
        const chunk = await stream.read();
        if (chunk.done) throw Error('SSE ended before expected frame');
        buffered += decoder.decode(chunk.value, { stream: true });
      }
    },
    close: () => stream.cancel(),
  };
}

test('Studio HTTP SSE: two peers see same synthetic journal update, heartbeat is not activity', { timeout: 15000 }, async () => {
  const home = await mkdtemp(join(tmpdir(), 'studio-http-'));
  await prepareHome(home);
  const server = makeServer({ home, port: 0 });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  try {
    const response = await fetch(url + '/api/events?transport=shared', { headers: { Origin: 'https://elsewhere.example' } });
    assert.equal(response.status, 403);
    const clients = (await Promise.all([1, 2].map(() => fetch(url + '/api/events?transport=shared')))).map(reader);
    const initial = await Promise.all(clients.map(c => c.next()));
    assert.match(initial[0], /"sessions":\[\]/);
    assert.deepEqual(initial, [initial[0], initial[0]]);
    await appendEvents([startEvent('synthetic-live-session')], home);
    const updated = await Promise.all(clients.map(c => c.next()));
    assert.match(updated[0], /synthetic-live-session/);
    assert.equal(updated[0], updated[1]);
    const idle = await Promise.all(clients.map(c => c.next()));
    assert.deepEqual(idle, ['event: heartbeat\ndata: {}', 'event: heartbeat\ndata: {}']);
    const demo = reader(await fetch(url + '/api/events?transport=shared&demo=1'));
    assert.match(await demo.next(), /"mode":"demo"/);
    await Promise.all([...clients, demo].map(c => c.close()));
  } finally {
    server.closeStreams();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await rm(home, { recursive: true, force: true });
  }
});

test('journal revision invalidates on new events even when timestamps tie', async () => {
  const home = await mkdtemp(join(tmpdir(), 'studio-revision-'));
  try {
    const read = createEventReader(home);
    const at = Date.now();
    await appendEvents([startEvent('first', at)], home);
    const before = await read();
    const same = await read(before.revision);
    assert.equal(same.unchanged, true);
    await appendEvents([startEvent('second', at)], home);
    const after = await read(before.revision);
    assert.equal(after.unchanged, false);
    assert.equal(after.events.length, 2);
    await rm(join(home, 'events'), { recursive: true, force: true });
    assert.equal((await read(after.revision)).unchanged, false);
  } finally { await rm(home, { recursive: true, force: true }); }
});

test('shared broker stays latest-only when one peer is backpressured', async () => {
  let trigger, state = { generatedAt: 'first', n: 0 };
  const watcher = new EventEmitter();
  watcher.close = () => {};
  const broker = createStudioStream('/synthetic', async () => state, {
    batchMs: 5, heartbeatMs: 1000, watchEvents: (_p, _o, callback) => { trigger = callback; return watcher; },
  });
  class Peer extends EventEmitter {
    constructor() { super(); this.sent = []; this.ready = false; }
    write(msg) { this.sent.push(msg); return this.ready; }
    end() { this.writableEnded = true; }
  }
  const slow = new Peer();
  try {
    broker.add(slow);
    await wait(20);
    for (let n = 1; n <= 3; n++) {
      state = { generatedAt: 'revised', n };
      trigger();
      await wait(15);
    }
    assert.equal(slow.sent.length, 1);
    slow.ready = true;
    slow.emit('drain');
    assert.equal(slow.sent.length, 2);
    assert.match(slow.sent[1], /"n":3/);
  } finally { broker.close(); }
});
test('shared broker recovers from a source error even when the cached snapshot is identical', { timeout: 5000 }, async () => {
  let trigger, failed = false, reads = 0;
  const state = { generatedAt: 'same', n: 1 };
  const watcher = new EventEmitter();
  watcher.close = () => {};
  const broker = createStudioStream('/synthetic', async () => {
    reads++;
    if (failed) throw Error('Synthetic source unavailable');
    return state;
  }, {
    batchMs: 1, heartbeatMs: 60_000,
    watchEvents: (_p, _o, callback) => { trigger = callback; return watcher; },
  });
  class Peer extends EventEmitter {
    sent = [];
    write(msg) { this.sent.push(msg); return true; }
    end() { this.writableEnded = true; }
  }
  const peer = new Peer();
  async function afterRead(n) {
    while (reads < n) await wait(1);
    await wait(1);
  }
  try {
    broker.add(peer);
    await afterRead(1);
    const initial = peer.sent[1];
    assert.match(initial, /^event: snapshot\n/);
    failed = true;
    trigger();
    await afterRead(2);
    assert.match(peer.sent[2], /^event: source-error\n/);
    failed = false;
    trigger();
    await afterRead(3);
    assert.equal(peer.sent[3], initial, 'recovery must resend the same frame');
    trigger();
    await afterRead(4);
    assert.equal(peer.sent.length, 4, 'subsequent unchanged frames stay deduplicated');
  } finally { broker.close(); }
});

test('periodic legacy polling does not buffer behind a slow peer', async () => {
  class Peer extends EventEmitter {
    sent = [];
    ready = false;
    write(message) { this.sent.push(message); return this.ready; }
  }
  const peer = new Peer();
  let reads = 0, n = 1;
  const stop = createPollingStream(peer, async () => { reads++; return {n}; }, {intervalMs: 5});
  try {
    await wait(30);
    assert.equal(peer.sent.length, 1);
    assert.equal(reads, 0);
    n = 2;
    peer.emit('drain');
    await wait(30);
    assert.equal(peer.sent.length, 2);
    assert.match(peer.sent[1], /"n":2/);
    assert.equal(reads, 1);
    peer.ready = true;
    n = 3;
    peer.emit('drain');
    await wait(1);
    assert.match(peer.sent[2], /"n":3/);
  } finally { stop(); }
});
