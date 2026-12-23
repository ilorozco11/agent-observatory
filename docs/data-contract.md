# Snapshot API, version 1

The [local server](../plugin/scripts/server.mjs) exposes read-only HTTP endpoints on `127.0.0.1:47831` by default. The native pane, dashboard, office, and Studio consume the same snapshot format. [Replay Lab](studio-replay.md) uses a different file format.

## Endpoints

| Request | Response |
| --- | --- |
| `GET /api/health` | Service name, package version, and server mode (`live` or `demo`). The mode describes the process, not an individual tab. |
| `GET /api/state` | One JSON snapshot. |
| `GET /api/events` | Server-sent events (SSE). A `snapshot` event contains the full state on connection and then approximately every two seconds. |
| `GET /api/events?transport=shared` | In live mode, an initial snapshot followed by changed snapshots and named `heartbeat` events. See [stream behavior](studio-performance.md). |
| `GET /api/office-demo` | Synthetic office replay only. The object has `mode: "demo"` and a `frames` array. Each frame contains `id`, `label`, and `snapshot`. |

Add `?demo=1` to the state or events endpoint for labeled synthetic data. A server started with `--demo` always serves sample data for those endpoints. Demo streams use the two-second schedule even when the shared transport is requested. Neither path writes samples to the live journal.

The server accepts only `GET` and `HEAD`, checks the local host and port, and rejects an unexpected `Origin` if present. It does not authenticate local users. Do not expose the server outside the machine.

## Snapshot structure

A live server with no observations can return this shape:

```json
{
  "schemaVersion": 1,
  "generatedAt": "2026-11-23T08:00:00.000Z",
  "source": {
    "mode": "live",
    "connected": true,
    "latestEventAt": null,
    "staleAfterMs": 90000,
    "warnings": []
  },
  "sessions": []
}
```

Timestamps are ISO 8601 strings in UTC. Display them in the viewer's local time zone. `generatedAt` identifies the snapshot, not the last agent activity. Use `source.latestEventAt` for the latest accepted observation and `agent.lastEventAt` for an individual agent. Unavailable metrics are `null`; zero is a reported or counted value.

| Record | Fields and meaning |
| --- | --- |
| Session | `id`, `project`, `cwd`, `status`, `startedAt`, `lastEventAt`, `endedAt`, `model`, usage, `agents`, `tasks`, and `events`. The main agent determines project and working directory; children may use other worktrees. |
| Agent | `id`, `parentId`, `name`, `type`, `task`, lifecycle timestamps and status, `model`, usage, `toolCalls`, `errors`, `files`, `tools`, `events`, and `modelActivity`. |
| Task | `id`, `subject`, `status`, `owner`, `blockedBy`. Deleted tasks are omitted; a missing dependency is not proof of completion. |
| Tool | `id`, `name`, `status`, `startedAt`, `endedAt`, `durationMs`, `summary`. An unmatched result can have no start. |
| Event | `id`, `type`, `timestamp`, `agentId`, `title`, `detail`, `status`, and a sanitized `toolId` or `requestId` for tool or model events when available. Waiting events carry `toolId` only when the hook provides a tool identifier; an identified permission wait is marked `permissionRequest: true` and an identifier-free permission notification is marked `permissionNotice: true`. The visualizer compares these IDs only within the same session, agent, and call type. Session-level usage has no agent ID. |

Treat each snapshot as a replacement, not a sequence of increments. The [reducer](../plugin/lib/model.mjs) deduplicates event IDs within each session and processes observations in timestamp order. Events appear newest first. A session's event history and an agent's event history can contain the same observation. Do not count it twice.

## Identity and lifecycle

- Identify an agent by `(session.id, agent.id)`. The coordinator uses `main`. A parent link belongs to the same session. A classic hook with no parent leaves the relationship unknown. The native `agent.spawn` adapter uses `main` when its host contract omits `parentAgentId`. Never guess from an agent name, tool, or timestamp.
- Session and agent states are `running`, `waiting`, `idle`, `completed`, `error`, and `unknown`. Waiting requires a recorded signal. Completion means the lifecycle ended, not that the work passed review. If a session ends without a final result for a child, that child can have `endedAt` with status `unknown`.
- Staleness and transport failure are display conditions, not lifecycle states. A `heartbeat` has an empty JSON object as its payload. A `source-error` indicates that the server could not read the source. Neither is agent activity.

## Tool identity and outcomes

Match `event.toolId` to `agent.tools[].id` within the same session and agent. When Claude Code provides `tool_use_id`, the [collector](../plugin/lib/ingest.mjs) uses it. Otherwise it creates a separate identifier for each observation. If an older normalized record has no tool identifier, the reducer falls back to the event ID. This keeps the observation linked to its own tool record without inventing a start–finish pair.

In Studio Live, a permission notification does not discard an earlier still-pending tool identity for the same agent. Only a later success for that exact tool can restore visibility without a new turn or tool start. An unidentified wait remains a wait; a tool name, timestamp, or another agent's result cannot resolve it.

Tool statuses are `running`, `success`, `error`, `denied`, `cancelled`, and `unknown`. The error counter includes errors and denials, not cancellations. A turn interruption can leave a tool outcome unknown; a late result may resolve that call without reopening the turn. Tool success describes the tool response, not a test verdict.

## Model activity and usage

`model.start` and `model.end` use an observed timestamp, session ID, agent ID, request ID, and optional model. Asynchronous writes can arrive out of order. The reducer tracks overlapping requests independently and suppresses orphan starts across lifecycle boundaries.

`agent.modelActivity` is `null` until a request is observed. It then exposes `requestId`, `startedAt`, `endedAt`, `lastEventAt`, `model`, `active`, and `activeCount`. The displayed request is the most recently started active request, or the most recently observed request when none is active. These fields contain no streamed content or internal reasoning.

- Both agents and sessions can report `tokens` (`input`, `output`, `cacheRead`, `cacheWrite`), `costUsd`, `costEstimated`, and `costIncomplete`. Usage updates are totals for their scope, not deltas. Never assign session totals to a child. Explicitly reported costs carry costEstimated: false; otherwise the value is an estimate. An unavailable cumulative transcript total has null token counters, not zero.
- Only the session reports `contextPercent` and `rateLimits`. A limit can include `kind`, `percentUsed`, and `resetsAt`. Context occupancy is not cumulative token consumption.
- An explicit `costUsd: null` clears a previous value. The native adapter suppresses cost when model pricing is unknown. An estimate is not an invoice.

## Retention and partial results

The [journal reader](../plugin/lib/storage.mjs) considers the 100 most recently modified journals and reads up to the last 8 MiB of each. The reducer returns up to 50 recently active sessions, 240 events per session and per agent, 120 tools per agent, and 200 file entries per agent. Tool totals can exceed the number of retained tool rows. Review `source.warnings` before treating counts as complete.

The [transcript reader](../plugin/lib/transcript.mjs) uses hashed message IDs to avoid counting repeated content blocks twice. Ordinary reads are throttled to one per 2.5 seconds per cache and capped at 8 MiB. `Stop`, `SubagentStop`, and `SessionEnd` allow up to 64 MiB per read. Large or incompatible transcripts can leave usage unavailable. See [privacy and configuration](../README.md#configuration-and-privacy) for the storage location and opt-out.
