import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { normalizeHook, toolSummary } from '../plugin/lib/ingest.mjs';
import { reduceEvents } from '../plugin/lib/model.mjs';
import { createEventReader } from '../plugin/lib/storage.mjs';

const start = Date.UTC(2026, 0, 1);
function hook(at, name, extra = {}) {
  return normalizeHook({ session_id: 'one', cwd: '/work/app', hook_event_name: name, ...extra }, { now: start + at });
}
const tool = { tool_name: 'Bash', tool_use_id: 'call-a' };
const main = events => reduceEvents(events).sessions.find(s => s.id === 'one').agents[0];

test('Interrupt closes the observed turn, never inventing a tool outcome or cancelling a child', () => {
  const waiting = [
    ...hook(0, 'UserPromptSubmit'),
    ...hook(1, 'PostToolUse', { ...tool, tool_use_id: 'earlier' }),
    ...hook(2, 'PreToolUse', tool),
    ...hook(3, 'PreToolUse', { ...tool, agent_id: 'worker' }),
    ...hook(4, 'PreToolUse', { ...tool, session_id: 'other' }),
    { type: 'model.start', agentId: 'main', sessionId: 'one', requestId: 'r', timestamp: new Date(start + 5).toISOString() },
    ...hook(6, 'PermissionRequest', { tool_name: 'Bash' }),
  ];
  assert.equal(main(waiting).status, 'waiting');
  const interrupted = [...waiting, ...hook(7, 'Interrupt', { reason: 'permission_denied' })];
  const state = reduceEvents([...interrupted].reverse());
  const [actor, worker] = state.sessions.find(s => s.id === 'one').agents;
  assert.equal(actor.status, 'idle');
  assert.equal(actor.endedAt, null);
  assert.equal(actor.modelActivity.active, false);
  assert.equal(actor.events[0].status, 'cancelled');
  assert.equal(actor.errors, 0);
  assert.equal(actor.toolCalls, 2);
  assert.equal(actor.tools.find(t => t.id === 'earlier').status, 'success');
  const pending = actor.tools.find(t => t.id === tool.tool_use_id);
  assert.equal(pending.status, 'unknown');
  assert.equal(pending.endedAt, null);
  assert.equal(pending.durationMs, null);
  assert.equal(worker.tools[0].status, 'running');
  assert.equal(state.sessions.find(s => s.id === 'other').agents[0].status, 'running');
  assert.equal(main([...interrupted, ...hook(8, 'PreToolUse', tool)]).status, 'idle');
  const late = main([...interrupted, ...hook(8, 'PostToolUse', tool)]);
  assert.equal(late.status, 'idle');
  assert.equal(late.tools[0].status, 'success');
  const next = [...interrupted, ...hook(9, 'UserPromptSubmit'), ...hook(10, 'PreToolUse', { ...tool, tool_use_id: 'call-b' })];
  assert.equal(main(next).status, 'running');
  assert.equal(main(next).tools[0].status, 'running');
  const denied = main([...next, ...hook(11, 'PermissionRequest', { tool_name: 'Bash' }), ...hook(12, 'PermissionDenied', tool)]);
  assert.equal(denied.status, 'waiting');
  assert.equal(denied.tools.find(t => t.id === tool.tool_use_id).status, 'denied');
});

test('Idle reminders do not create permission waits, and child worktrees do not rename the project', () => {
  assert.deepEqual(hook(1, 'Notification', { notification_type: 'idle_prompt' }), []);
  assert.equal(hook(2, 'Notification', { notification_type: 'elicitation_url_dialog' })[0].type, 'waiting');
  for (const name of ['SubagentStart', 'SubagentStop', 'TeammateIdle']) assert.deepEqual(hook(3, name), []);
  const [session] = reduceEvents([
    ...hook(0, 'SessionStart'), ...hook(1, 'SubagentStart', { agent_id: 'worker', cwd: '/work/other' }),
    ...hook(2, 'Stop', { cwd: undefined }),
  ]).sessions;
  assert.equal(session.project, 'app');
  assert.equal(session.cwd, '/work/app');
  const [partial] = reduceEvents(hook(3, 'SubagentStart', { agent_id: 'worker', cwd: '/work/other' })).sessions;
  assert.equal(partial.project, 'Unknown project');
  assert.equal(partial.cwd, null);
});

test('MCP arbitrary fields and secret-like command prefixes are not stored', () => {
  const input = { file_path: 'PRIVATE', notebook_path: 'PRIVATE', path: 'PRIVATE' };
  assert.equal(toolSummary('mcp__sample__reader', input), 'MCP tool');
  const events = hook(1, 'PreToolUse', { tool_name: 'mcp__sample__reader', tool_input: input });
  assert.doesNotMatch(JSON.stringify(events), /PRIVATE/);
  assert.equal(toolSummary('Bash', { command: 'ghp_' + 'a'.repeat(24) + ' PRIVATE' }), 'Chạy [redacted]');
});

test('registered Interrupt command silently observes metadata, including on write failure', async () => {
  const config = JSON.parse(await readFile('plugin/hooks/hooks.json', 'utf8'));
  assert.deepEqual(config.hooks.Interrupt, config.hooks.StopFailure);
  const home = await mkdtemp(join(tmpdir(), 'observatory-interrupt-'));
  try {
    const observe = path => spawnSync(process.execPath, ['plugin/scripts/collect.mjs'], {
      env: { ...process.env, AGENT_OBSERVATORY_HOME: path, AGENT_OBSERVATORY_DEBUG: '0', AGENT_OBSERVATORY_TRANSCRIPTS: '0' },
      encoding: 'utf8', input: JSON.stringify({ session_id: 's', hook_event_name: 'Interrupt', source: 'user', reason: 'stop', prompt: 'PRIVATE' }),
    });
    const bad = join(home, 'not-a-directory');
    await writeFile(bad, '');
    for (const result of [observe(home), observe(bad)]) {
      assert.equal(result.status, 0);
      assert.equal(result.stdout, '');
      assert.equal(result.stderr, '');
    }
    const { events } = await createEventReader(home)();
    assert.equal(events.length, 1);
    assert.equal(events[0].type, 'turn.end');
    assert.equal(events[0].status, 'cancelled');
    assert.doesNotMatch(JSON.stringify(events), /PRIVATE/);
  } finally { await rm(home, { recursive: true, force: true }); }
});
