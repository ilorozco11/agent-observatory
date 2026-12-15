# Web dashboard

Open `/agents-web` in Claude Code to get the [local dashboard URL](http://127.0.0.1:47831/). The dashboard is useful when you need to compare agents on the same time scale. For the orbit and tool grid, open [Roy Agent Studio](studio.md).

## Trace an event to an agent

1. Choose a **project**, **session**, or **status**. Press `/` to search by agent name, type, ID, task, model, or project. Press **Esc** in the search field to clear the query.
2. Check **Cần chú ý** (needs attention). The count combines agents waiting for input and agents reporting errors. If the current selection no longer matches the filters, the dashboard prefers a waiting agent, then a running subagent, then the first matching row.
3. Select an agent from the hierarchy, timeline, or activity stream. The inspector shows the agent's reported work, tool calls, files, and usage. Use the left and right arrow keys or **Home** and **End** to move between inspector tabs.
4. Compare the agent's tool calls with the session's context occupancy, cost estimate, and rate-limit windows. The session total does not belong to the selected child. A dash (`—`) means the metric was not available.

Unlike Studio's roster search, dashboard filters apply to the counts, hierarchy, timeline, and activity stream together. The session count includes only sessions with at least one matching agent. The recent activity list shows up to 80 events, newest first.

## Read the timeline

All rows share a time axis. A thin line marks an agent's observed lifetime. Segments show tool calls. Very short calls have a minimum visible width; use the inspector for duration. A gap means the dashboard has no recorded tool for that interval. It does not prove the agent was idle. **Đã kết thúc** (ended) describes a lifecycle, not a passing test result.

Pause the display to inspect a snapshot. Claude Code keeps running, and the dashboard applies the newest buffered snapshot when you resume. If the connection fails, the display keeps the last available snapshot and marks the interruption. It never substitutes demo data.

Status symbols accompany the text in both themes. The inspector moves below the main panels at viewport widths of 890 CSS pixels or less. Use the keyboard focus indicator to track selection; reduced-motion preferences apply to the interface.

## Data and preview behavior

The [dashboard client](../plugin/web/app.js) reads `/api/state` and subscribes to `snapshot` events on `/api/events`. The [demo URL](http://127.0.0.1:47831/?demo=1) requests synthetic data on both endpoints. See the [snapshot contract](data-contract.md).

The [preview builder](../scripts/build-preview.mjs) embeds the stylesheet, script, and a sample from `createDemoSnapshot()`. It sets `window.__AGENT_OBSERVATORY_SNAPSHOT__` before loading the client, which skips the live connection and labels the preview as sample data. Open the [standalone HTML](../previews/agent-observatory-preview.html) locally after downloading the checkout.

For deterministic browser tests, `window.AgentObservatory.setSnapshot(snapshot)` updates the display, and `window.AgentObservatory.getState()` returns filters, selection, pause state, and view. These methods do not modify the journal or agent execution.

## Manual checks

In the demo, select a waiting agent, narrow the project, search a task, inspect tools and files, then clear all filters. Switch between timeline and activity views. Pause, provide another snapshot, and resume. Check theme changes and keyboard focus at 1440, 1024, and 390 CSS pixels. Repeat the empty and disconnected cases with an isolated server.

These steps are a test plan, not a claim of browser coverage. The [verification record](verification.md) distinguishes dashboard checks from the separate Studio and office reviews.
