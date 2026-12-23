import { mkdir, appendFile, readdir, stat, open } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

export const DEFAULT_PORT = 47831;
export function dataHome(env = process.env) {
  return env.AGENT_OBSERVATORY_HOME || join(homedir(), '.claude', 'agent-observatory');
}
export function serverPort(env = process.env) {
  const n = Number(env.AGENT_OBSERVATORY_PORT || DEFAULT_PORT);
  if (!Number.isInteger(n) || n < 1024 || n > 65535) throw new Error('AGENT_OBSERVATORY_PORT must be 1024–65535');
  return n;
}
export function keyFor(value) {
  return createHash('sha256').update(String(value)).digest('hex').slice(0, 32);
}
export async function prepareHome(home = dataHome()) {
  await mkdir(join(home, 'events'), { recursive: true, mode: 0o700 });
  await mkdir(join(home, 'usage'), { recursive: true, mode: 0o700 });
  return home;
}
export async function appendEvents(events, home = dataHome()) {
  if (!events.length) return;
  await prepareHome(home);
  for (const event of events) {
    if (!event.sessionId) continue;
    const file = join(home, 'events', `${keyFor(event.sessionId)}.jsonl`);
    // A single append per bounded record. No shared mutable state between hook processes.
    const line = JSON.stringify(event) + '\n';
    if (Buffer.byteLength(line) > 64 * 1024) throw new Error('Normalized event exceeds 64 KiB');
    await appendFile(file, line, { encoding: 'utf8', mode: 0o600 });
  }
}

// Apply a fair per-session share of both aggregate budgets so a single busy
// journal cannot crowd out all the others. Redistribute unused share to the
// remaining files (stable name order on equal mtime).
export function createEventReader(home = dataHome(), {
  maxFiles = 100, maxFileBytes = 8 * 1024 * 1024,
  maxTotalBytes = 32 * 1024 * 1024, maxEvents = 100_000,
} = {}) {
  const cache = new Map();
  return async function readEvents(knownRevision = null) {
    const warnings = [];
    let names;
    try { names = (await readdir(join(home, 'events'))).filter(n => /^[a-f0-9]{32}\.jsonl$/.test(n)); }
    catch (e) {
      if (e.code === 'ENOENT') { cache.clear(); return { events: [], warnings, revision: 'missing', unchanged: knownRevision === 'missing' }; }
      throw e;
    }
    // Avoid scheduling a stat promise for every historical session at once.
    const active = [];
    let fileCount = 0;
    for (let i = 0; i < names.length; i += 64) {
      const files = await Promise.all(names.slice(i, i + 64).map(async name => ({ name, stats: await stat(join(home, 'events', name)).catch(() => null) })));
      const valid = files.filter(f => f.stats?.isFile());
      fileCount += valid.length;
      active.push(...valid);
      active.sort((a,b) => b.stats.mtimeMs - a.stats.mtimeMs || a.name.localeCompare(b.name));
      active.splice(maxFiles);
    }
    if (fileCount > maxFiles) warnings.push(`Đang hiển thị ${maxFiles} phiên có dữ liệu mới nhất.`);
    const retained = new Set(active.map(f => f.name));
    for (const name of cache.keys()) if (!retained.has(name)) cache.delete(name);
    const items = [];
    let bytesLeft = maxTotalBytes, eventsLeft = maxEvents;
    for (const [index, { name, stats }] of active.entries()) {
      const remaining = active.length - index;
      const length = Math.min(stats.size, maxFileBytes, Math.floor(bytesLeft / remaining));
      const eventLimit = Math.floor(eventsLeft / remaining);
      const signature = `${stats.dev}:${stats.ino}:${stats.size}:${stats.mtimeMs}:${stats.ctimeMs}:${length}:${eventLimit}`;
      const previous = cache.get(name);
      if (previous?.signature !== signature) {
        let invalid = 0;
        let truncated = stats.size > length;
        let parsed = [];
        let prefixHash, completeBytes = 0, completeInvalid = 0;
        const identity = `${stats.dev}:${stats.ino}`;
        const file = join(home, 'events', name);
        if (length > 0 && eventLimit > 0) {
          const fd = await open(file, 'r');
          try {
            const start = stats.size - length;
            // Read the bounded window and one preceding byte to avoid losing
            // a complete first record when the window starts at a newline.
            const prefix = start > 0 ? 1 : 0;
            const buf = Buffer.alloc(length + prefix);
            const {bytesRead} = await fd.read(buf, 0, buf.length, start - prefix);
            let data = buf.subarray(prefix, bytesRead);
            if (prefix && buf[0] !== 10) {
              const newline = data.indexOf(10);
              data = newline === -1 ? data.subarray(0, 0) : data.subarray(newline + 1);
            }
            // A partial append is never a complete normalized record.
            const boundary = data.lastIndexOf(10) + 1;
            const partial = boundary !== data.length;
            const complete = data.subarray(0, boundary);
            const hash = bytes => createHash('sha256').update(bytes).digest('hex');
            // Verify the already parsed prefix against the bounded read.
            // Stat/inode alone cannot detect truncate-and-regrow between
            // snapshots. Only parse the appended complete records if the
            // prefix matches exactly and no retention limit was crossed.
            const append = !truncated && bytesRead === length &&
              previous && !previous.truncated && previous.identity === identity &&
              stats.size > previous.size && previous.completeBytes > 0 &&
              previous.completeBytes <= boundary && previous.events.length <= eventLimit &&
              hash(complete.subarray(0, previous.completeBytes)) === previous.prefixHash;
            if (append) {
              const added = [];
              let bad = 0, overflow = false;
              for (const line of complete.subarray(previous.completeBytes).toString('utf8').split('\n')) {
                if (!line.trim()) continue;
                if (previous.events.length + added.length === eventLimit) { overflow = true; break; }
                try { added.push(JSON.parse(line)); } catch { bad++; }
              }
              if (!overflow) {
                parsed = previous.events.concat(added);
                completeInvalid = previous.completeInvalid + bad;
              } else truncated = true;
            }
            if (!append || truncated) {
              const lines = complete.toString('utf8').split('\n');
              for (let i = lines.length - 1; i >= 0; i--) {
                const line = lines[i];
                if (!line.trim()) continue;
                if (parsed.length === eventLimit) { truncated = true; break; }
                try { parsed.push(JSON.parse(line)); } catch { completeInvalid++; }
              }
              parsed.reverse();
            }
            invalid = completeInvalid + Number(partial);
            if (!truncated && bytesRead === length) {
              completeBytes = boundary;
              prefixHash = hash(complete);
            }
          } finally { await fd.close(); }
        } else if (stats.size) truncated = true;
        cache.set(name, { signature, events: parsed, invalid, truncated, identity, size: stats.size, completeBytes, completeInvalid, prefixHash });
      }
      const item = cache.get(name);
      bytesLeft -= length;
      eventsLeft -= item.events.length;
      items.push(item);
      if (item.invalid) warnings.push('Một số bản ghi đang ghi dở hoặc không hợp lệ đã được bỏ qua.');
      if (item.truncated) warnings.push('Lịch sử phiên dài đã được giới hạn; số liệu phiên đó có thể chỉ gồm phần gần nhất.');
    }
    const notes = [...new Set(warnings)];
    const revision = JSON.stringify([active.map(({name}, i) => [name, items[i].signature]), notes]);
    const unchanged = revision === knownRevision;
    return { events: unchanged ? [] : items.flatMap(item => item.events), warnings: notes, revision, unchanged };
  };
}
