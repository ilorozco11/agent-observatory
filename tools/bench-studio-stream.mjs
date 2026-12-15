import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { makeServer } from '../plugin/scripts/server.mjs';
import { appendEvents, prepareHome } from '../plugin/lib/storage.mjs';

const load = Number(process.argv[2] ?? 12);
if (!Number.isInteger(load) || load < 1 || load > 50) throw Error('Expected 1–50 sample events');

const home = await mkdtemp(join(tmpdir(), 'studio-bench-'));
await prepareHome(home);
const server = makeServer({ home, port: 0 });
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const local = 'http://127.0.0.1:' + server.address().port;
const controller = new AbortController();
const starts = new Map();
const results = { legacy: new Map(), shared: new Map() };
const initialized = new Set();
const poll = async (label, query) => {
  const res = await fetch(local + '/api/events' + query, { signal: controller.signal });
  if (!res.ok) throw Error('HTTP ' + res.status);
  const utf8 = new TextDecoder();
  let buffer = '';
  for await (const chunk of res.body) {
    buffer += utf8.decode(chunk, { stream: true });
    for (;;) {
      const boundary = buffer.indexOf('\n\n');
      if (boundary < 0) break;
      const frame = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      if (!frame.startsWith('event: snapshot\ndata: ')) continue;
      initialized.add(label);
      const snapshot = JSON.parse(frame.slice('event: snapshot\ndata: '.length));
      for (const { id } of snapshot.sessions) {
        if (starts.has(id) && !results[label].has(id)) results[label].set(id, performance.now() - starts.get(id));
      }
    }
  }
};
const readers = Promise.all([poll('legacy', ''), poll('shared', '?transport=shared')]).catch(e => { if (!controller.signal.aborted) throw e; });
try {
  const began = performance.now();
  while (initialized.size < 2) {
    if (performance.now() - began > 5000) throw Error('Streams did not initialize');
    await wait(25);
  }
  for (let i = 0; i < load; i++) {
    // Irregular offsets exercise different phases of the old two-second timer.
    await wait([124, 291, 563, 184, 831, 377][i % 6]);
    const id = 'synthetic-' + i;
    starts.set(id, performance.now());
    await appendEvents([{ type: 'session.start', sessionId: id, timestamp: new Date().toISOString(), project: 'Synthetic' }], home);
  }
  const deadline = performance.now() + 6000;
  while (Object.values(results).some(x => x.size < load)) {
    if (performance.now() >= deadline) throw Error('Not all events received');
    await wait(30);
  }
  for (const [label, entries] of Object.entries(results)) {
    const sorted = [...entries.values()].sort((a, b) => a - b);
    const pct = p => +sorted[Math.ceil(p * sorted.length) - 1].toFixed(1);
    console.log(JSON.stringify({ label, samples: sorted.length, p50_ms: pct(.50), p95_ms: pct(.95), min_ms: pct(0.001) }));
  }
} finally {
  controller.abort();
  server.closeStreams();
  server.closeAllConnections();
  await readers;
  await new Promise(resolve => server.close(resolve));
  await rm(home, { recursive: true, force: true });
}
