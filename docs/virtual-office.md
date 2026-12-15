# Virtual office

The office translates Claude Code activity into two views. Use [Mission](office-mission-control.md) to follow the hierarchy of a session, or [Pixel](office-pixel-studio.md) to see what agents are doing by the rooms they occupy. Both use the same [snapshot](data-contract.md), filters, and inspector. Neither view controls agents.

## Open the office

- **Live:** [load the plugin](../README.md#monitor-a-live-session), enter `/agents-office`, and open the returned URL. The default is [http://127.0.0.1:47831/office](http://127.0.0.1:47831/office).
- **From the dashboard:** choose **Văn phòng ảo** (virtual office). The link opens a separate window when the browser permits it. Otherwise, use the link directly. In a server-backed view, the link can carry the project, session, and search text in its query string. Check the URL before sharing it.
- **Sample:** run `npm run demo` and open the [office replay](http://127.0.0.1:47831/office?demo=1). Pause, step, or seek through 14 synthetic snapshots. The [offline office preview](../previews/agent-observatory-office-preview.html) contains the same kind of sample data.

Select a node, character, or roster entry to inspect its task, activity evidence, tool calls, and usage. Filter by project or session, search the roster, or hide ended agents. Switching views keeps the selection, filters, and replay position.

## Interpret activity

Office phases describe the best evidence available at the current snapshot. They can be more specific than the underlying lifecycle state.

| Phase | Evidence | Pixel location |
| --- | --- | --- |
| Model request | A `turn.step` interval is open. | Desk |
| Processing | A turn is running with no observed open model request or tool. This is an inference. | Desk |
| Reading or searching | An open `Read`, `Glob`, `Grep`, `LS`, `WebSearch`, or `WebFetch` call. | Library |
| Editing | An open `Edit`, `Write`, `MultiEdit`, or `NotebookEdit` call. | Desk |
| Running a command or another tool | An open `Bash` call or a tool without a more specific phase. | Terminal |
| Delegating | An open `Agent` or `Task` call. | Coordination board |
| Waiting | A permission request, input request, or `AskUserQuestion` call. | Waiting area |
| Error | An error reported by the runtime. | Waiting area |
| Idle, ended, or unknown | A recorded stop, a lifecycle end, or insufficient evidence to identify the activity. Each has its own label. | Lounge |

An explicit wait or lifecycle end takes precedence over an orphaned start. A newer model request can take precedence over an earlier idle or error phase without rewriting the stored status. Check the inspector for the underlying evidence.

A model interval measures a request and its response stream. It does not reveal what the model is thinking. The [function hook](../plugin/hooks/register.mjs) forwards the stream with `yield* next(e)` and records timing, session, agent, request ID, and model metadata when available. It does not inspect response chunks. See Claude Code's [Follow a turn](https://code.claude.com/docs/en/plugins/mods/events#follow-a-turn).

For shell activity, the collector keeps at most the first program name from a command, not its arguments. The office cannot infer whether a command built, tested, or deployed software. A task may come from the agent's recorded description or an in-progress task assigned by ID or unique name.

## Capacity and updates

The map shows up to **12 agents**. Waiting and error phases take priority, followed by active work. The roster includes agents outside the map and reports how many are omitted. Counts use the full filtered set, not just the visible characters.

The office receives a snapshot about every two seconds. A quick tool call can finish between snapshots and appear only in history. Stale or disconnected data stops activity animation and leaves the last known state visible. Pausing the display does not pause Claude Code. Resuming applies the latest buffered update.

## Implementation and design references

The [office model](../plugin/web/office-model.mjs) derives phases, evidence, stable identities, and graph relationships. [Office rendering](../plugin/web/office.js) uses the [HTML layout](../plugin/web/office.html), [styles](../plugin/web/office.css), and [original SVG floor plan](../plugin/web/office-scene.svg). The [replay generator](../plugin/lib/office-demo.mjs) constructs sample frames separately from live journals.

The design review on November 23, 2026, drew on these interaction patterns:

| Reference | Design decision |
| --- | --- |
| [Pixel Agents](https://github.com/pixel-agents-hq/pixel-agents) | Keep avatars recognizable across activity changes and make requests for input easy to spot. |
| [Star Office UI](https://github.com/ringhyacinth/Star-Office-UI/blob/master/README.en.md) | Map activity to rooms while keeping status readable in text. Use original artwork. |
| [Agents Office](https://github.com/cernadasjuan/agents-office) | Associate tools with workstations. Use a fixed 2D view so users do not need to operate a camera. |

The office does not bundle code, sprites, audio, or artwork from these projects. See the [verification record](verification.md) for the distinction between sample replay checks and live runtime testing.
