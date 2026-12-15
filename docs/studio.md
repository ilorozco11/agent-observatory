# Roy Agent Studio

Use Studio to follow Claude Code activity on one desktop screen. The map shows which agents are active, the side panels explain what changed, and the tool grid lets you trace a result to its recorded events.

## Start Studio

Use Node.js 22 or later and a version of Claude Code with [mod support](https://code.claude.com/docs/en/plugins/mods/overview). The project recommends Claude Code 2.1.299 or later. From the [repository checkout](../README.md#quick-start), run:

```sh
node --version
claude --version
claude plugin validate ./plugin
claude --plugin-dir ./plugin
```

1. In Claude Code, open `/plugin`. Look for **mod active** under `agent-observatory`. Validation alone does not establish that the plugin loaded.
2. Enter `/agents-studio` and open the returned URL on the machine running Claude Code. The default is [Studio](http://127.0.0.1:47831/studio).
3. Ask Claude to read the README. Select the session and check for the `Read` event. An empty live view stays empty until the collector records activity.

If you installed the plugin through a marketplace, start a new session with that installation instead of passing `--plugin-dir`. To run the server in the foreground, start `npm start` in a separate terminal before step 2. The server reads the journal; it cannot enable hooks in another session.

To explore without real activity, open the [labeled demo](http://127.0.0.1:47831/studio?demo=1) on a running server. A server launched with `npm run demo` remains in demo mode until you stop it and start a live server.

## Change the language

Use **VI / EN** in the top bar. Vietnamese is the default. The preference applies to Studio, its sample mode, and Replay Lab in this browser. Changing it keeps your current filters and pinned agent. Names and source text stay as recorded. The Studio clock continues to use the browser’s local time zone.

## Follow tool and model calls

New calls from mapped agents can draw a short path to **Tool calls** (amber) or **Model calls** (violet), even when those agents are not selected. An observed result can travel back for the same recorded call. A return does not mean the call succeeded. The selected agent can still link to its exact tool cell.

Paths are capped at six in Dense mode and four in Light mode. Static mode and reduced motion suppress them. Studio leaves them out when the chart is not visible beside the map or source identity is unavailable. The charts still count starts only; their details list recorded results separately.

## Find an agent

1. **Filter by project and session.** Studio groups sessions only when their project names and recorded working directories match. Missing, redacted, or potentially truncated paths keep sessions separate. Choose **Xem … phiên** (view sessions) to compare sessions or narrow the whole view to one.
2. **Search the roster.** Press `/` and enter an agent, model, project, or session identifier. Search narrows the list only. It does not change the map, counters, or charts.
3. **Pin the agent.** Select an agent in the list or on the map. A gold outline marks your selection. Open the gold card or the name below the map to see model, relationships, files, usage, and tool history. On shorter screens the roster may take the card's place.
4. **Resume automatic selection.** Choose **Đã ghim** (pinned) to return to **Tự theo** (follow the most recently updated agent). Press **Esc** to exit the expanded map.

Open **Nhật ký** (log) to inspect the selected agent's events. A detail dialog holds the values from the moment it opened. Reopen it to see later changes.

## Review agent history and cost

Open **Lịch sử & chi phí** (History & cost) beside the event log. The dialog freezes a copy of the current project and session selection, not the roster search. It shows the snapshot time in the browser’s time zone. Close and reopen it for a newer reading.

1. Select a recent session on the left. Search by project, session ID, agent name, agent ID or last recorded model. **Ended agents only** includes agents that stopped with an error or an unknown outcome. It does not mean they succeeded.
2. On the right, compare the session estimate and its reported tokens with each agent’s **separate** readings. Filtering agents never changes session totals. Expand an agent’s event count for retained event types, times and recorded outcomes. IDs are scoped to the session. Resuming with the same ID does not produce a separate run in this view.
3. Read **First seen** as the earliest retained observation, not a guaranteed launch time. **Last event** is not the time the cost was measured. Measurements may lag or miss the final update. A session close can also end a child whose outcome is unknown.

Costs in USD are not invoices. The Claude Code adapter supplies a session estimate, not a per-agent price or a session token total. Agent token observations come from available transcript counters when enabled. The four columns are input, output, cache read and cache write. They are cumulative readings, not changes between snapshots. Do not add session and agent figures together or apply the last model’s price to earlier usage. A reported zero is distinct from missing data (`—`); explicitly incomplete estimates show `— · Partial`.

This is recent history, not a complete archive. The reader scans up to 100 recently modified journal files and at most the last 8 MiB of each. The snapshot includes at most 50 sessions, 240 events per session and per agent, and 120 tool records per agent. An agent’s call count can exceed its visible tool history. History uses the same local snapshot as the map and makes no additional requests.

## Read the orbit

A mint trail and halo identify **each** visible running agent with fresh data. For example, if a coordinator and four children are all running, all five can glow at once. Pinning one changes its outline, not the others' activity. An ended agent dims and loses its moving trail. An agent that ended with an error keeps its red exclamation mark.

| Symbol | Meaning |
| --- | --- |
| ▶ | Running |
| Ⅱ | Waiting for input |
| ! | Error reported |
| ◷ | Stale activity |
| ○ | Idle |
| □ | Ended |
| ? | Insufficient evidence |

The map holds 11 agents. It keeps the selection visible and gives priority to running agents with fresh data. The footer reports how many such agents are off the map. You can still select them from the roster. Compact layouts may hide some labels to prevent overlap.

**Điều phối** (coordination) shows up to five recorded parent–child links. Open its heading to inspect the other linked children in that session. A pulse toward a child marks a start; a return pulse marks an end, not a successful outcome. On the map, both agents must be visible for the link to appear.

Choose **Dày** (dense), **Nhẹ** (light), or **Tĩnh** (static) to change motion, not data. Studio respects the system's reduced-motion setting. Background particles are decorative. Event highlights use newly observed activity less than six seconds old. Initial load, reconnect, returning to a hidden tab, and resuming after a pause do not replay accumulated activity.

## Investigate a tool result

**Lượt tool** (tool calls) shows up to 24 recent calls for the selected agent, newest first. Use the arrow keys to move, **Home** or **End** to jump, and **Enter** to open a call. The detail view shows local timestamps, duration, a summary, and retained events that match the session, agent, and tool ID.

| Symbol | Recorded outcome |
| --- | --- |
| ✓ | Tool returned successfully. Check the actual test output before concluding that tests passed. |
| ! | Tool failed. |
| × | Permission was denied. |
| ■ | Tool was interrupted. |
| ▶ | A start was recorded and the call is still marked as running. |
| ? | No confirmed result is available. |

A fresh matching event can highlight its cell and draw a short path from the agent label. With no matching identifier, Studio does not pair calls by tool name or timestamp. An [Interrupt](https://code.claude.com/docs/en/hooks#interrupt) can end a turn without identifying the affected tool. Unresolved calls from that turn become unknown, not successful or denied.

Select **Mọi sự kiện** (all events) in the grid heading to see retained activity across the filtered sessions.

## Find work that needs attention

Open **Cần xem** (needs attention) to distinguish three kinds of evidence:

- **Current status:** agents that have not ended and whose last reported state is waiting or error. Look for a stale-data warning before acting.
- **Dependencies:** incomplete tasks with unmet or unknown prerequisites. A prerequisite clears only when that task is explicitly completed in the same session. Missing, deleted, or self-referencing IDs remain unknown. Select a task to focus its session.
- **History:** open **Lỗi đã thấy** (observed issues) to review up to 100 recent failures, denials, and interrupted tool calls. Select an entry to read nearby events. A later success does not erase an earlier failure. A retained issue does not tell you whether it remains unresolved.

## Check what each number covers

| Scope | Measurements |
| --- | --- |
| Filtered sessions | Header counts, recent tool frequencies, all-events log, and six signal charts |
| Selected agent | Tool trace, model activity, tokens, tool grid, and agent log |
| Selected agent's session | Tasks, relationships, context occupancy, estimated cost, and rate limits |

The header counts the latest reported running and waiting states, even if they are stale. Orbit highlights require fresh data. The six charts count tool starts, successful tool returns, model starts, agent starts, waits, and tool failures or denials over 30 ten-second intervals. The highlighted chart follows the selected agent's latest matching event in that five-minute window. The counts still cover the filtered sessions.

The browser displays local time without changing stored timestamps or event order. A dash (`—`) means unavailable. Session totals can include agent usage, so do not add them together. The snapshot retains up to 240 events per session and per agent, plus 120 tools per agent. Recent counts can therefore be lower than lifetime totals.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| No sessions | Clear the project and session filters. Verify that Claude Code loaded the plugin and that both processes share `AGENT_OBSERVATORY_HOME`, the port, and the same host or VM. |
| Unexpected sample data | Check [server health](http://127.0.0.1:47831/api/health). For this checkout, expect `version: 0.3.0` and `mode: live`. Stop a demo server or remove `?demo=1` from the page URL. |
| Port occupied or version mismatch | Stop the old foreground process with **Ctrl+C**. On the intended branch, update a clean checkout with `git pull --ff-only`, then restart both processes. Alternatively, set `AGENT_OBSERVATORY_PORT` to the same free port in both terminals, for example `47832`. Keep the existing journals. |
| Unsupported pane API | Compare the installed Claude Code types with the [mod interface](https://code.claude.com/docs/en/plugins/mods/interface). Update the CLI if necessary. |
| Stale or disconnected display | Check the last activity time and select **Kết nối lại** (reconnect). A heartbeat confirms connectivity, not agent activity. The last snapshot remains visible on disconnect. |

Keep the server on loopback. Studio reads snapshots, not transcript files, and does not write live session metadata to browser local storage. See [configuration and privacy](../README.md#configuration-and-privacy), the [data contract](data-contract.md), [stream performance](studio-performance.md), and [verification record](verification.md).
