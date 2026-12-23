import { watch as watchPath } from 'node:fs';
import { join } from 'node:path';

const HEARTBEAT = 'event: heartbeat\ndata: {}\n\n';
const SOURCE_ERROR = 'event: source-error\ndata: {"message":"Không đọc được dữ liệu cục bộ"}\n\n';

export function createStudioStream(home, snapshot, { batchMs = 75, heartbeatMs = 4000, watchEvents = watchPath } = {}) {
  const clients = new Set();
  let watcher, batch, heartbeat, inFlight, lastBody, lastState, frame, failed = false, stopped = false;
  let generation = 0, pending = false;
  function send(peer, msg) {
    if (peer.blocked || peer.res.destroyed || peer.res.writableEnded) return false;
    peer.blocked = !peer.res.write(msg);
    return true;
  }
  function sync(peer) {
    if (failed && !peer.error) {
      if (send(peer, SOURCE_ERROR)) peer.error = true;
    } else if (frame && !failed && (peer.error || peer.frame !== frame)) {
      if (send(peer, frame)) { peer.frame = frame; peer.error = false; }
    }
  }
  function refresh() {
    if (stopped || !clients.size) return;
    if (inFlight) { pending = true; return; }
    const round = generation;
    inFlight = Promise.resolve().then(snapshot).then(state => {
      if (round !== generation || stopped) return;
      if (state !== lastState || failed) {
        const { generatedAt, ...content } = state;
        const body = JSON.stringify(content);
        if (failed || body !== lastBody) {
          frame = 'event: snapshot\ndata: {"generatedAt":' + JSON.stringify(generatedAt ?? null) + ',' + body.slice(1) + '\n\n';
          lastBody = body;
        }
        lastState = state;
      }
      failed = false;
      for (const peer of clients) sync(peer);
    }).catch(() => {
      if (round !== generation || stopped) return;
      failed = true;
      for (const peer of clients) sync(peer);
    }).finally(() => {
      inFlight = null;
      if (pending) { pending = false; schedule(); }
    });
  }
  function schedule() {
    // A first-event window, not a debounce that can starve under sustained writes.
    if (batch || stopped || !clients.size) return;
    batch = setTimeout(() => { batch = null; refresh(); }, batchMs).unref();
  }
  function ensureWatch() {
    if (watcher) return;
    try {
      const w = watchEvents(join(home, 'events'), { persistent: false }, schedule);
      watcher = w;
      w.on('error', () => { if (watcher === w) watcher = null; w.close(); });
    } catch { /* Directory may be missing/replaced; periodic refresh and reattach still work. */ }
  }
  function stopTimers() {
    generation++;
    if (watcher) { watcher.close(); watcher = null; }
    if (heartbeat) { clearInterval(heartbeat); heartbeat = null; }
    if (batch) { clearTimeout(batch); batch = null; }
    lastBody = undefined; lastState = undefined; frame = undefined; failed = false;
  }
  return {
    add(res) {
      if (stopped) { res.end(); return; }
      const peer = { res, blocked: false, frame: null, error: false };
      clients.add(peer);
      res.once('close', () => {
        clients.delete(peer);
        if (!clients.size) stopTimers();
      });
      res.on('drain', () => { peer.blocked = false; sync(peer); });
      send(peer, 'retry: 1000\n\n');
      if (!heartbeat) {
        ensureWatch();
        heartbeat = setInterval(() => {
          ensureWatch();
          refresh();
          for (const p of clients) send(p, HEARTBEAT);
        }, heartbeatMs).unref();
      }
      if (inFlight && frame && !failed) sync(peer);
      else refresh();
    },
    close() {
      stopped = true;
      stopTimers();
      for (const peer of clients) peer.res.end();
      clients.clear();
    },
  };
}

// Legacy/demo streams remain periodic, but never enqueue frames behind a slow
// peer. Drain resumes with the latest snapshot instead of replaying old ones.
export function createPollingStream(res, snapshot, { intervalMs = 2000 } = {}) {
  let busy = false, blocked = false, closed = false;
  const active = () => !closed && !res.destroyed && !res.writableEnded;
  function send(message) {
    if (!active() || blocked) return;
    blocked = !res.write(message);
  }
  async function push() {
    if (!active() || busy || blocked) return;
    busy = true;
    try {
      const state = await snapshot();
      send(`event: snapshot\ndata: ${JSON.stringify(state)}\n\n`);
    } catch {
      send(SOURCE_ERROR);
    } finally { busy = false; }
  }
  function drain() { blocked = false; void push(); }
  res.on('drain', drain);
  send('retry: 3000\n\n');
  const timer = setInterval(push, intervalMs);
  function close() {
    closed = true;
    clearInterval(timer);
    res.off('drain', drain);
  }
  res.once('close', close);
  void push();
  return close;
}
