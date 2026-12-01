# Mission Control Office

This presentation refactor was based on a nine-second user-provided video of a dark agent-organization dashboard. The visual reference used hierarchical agent nodes, luminous relation lines, status counters, portraits, a dark navy canvas and a recent-event rail. The implementation is original UI code; it includes no video frames, copied portraits, external artwork, external fonts, or reference-specific personal metrics.

## What changed

- **Mission** is the default Office view. **Pixel** retains the existing illustrated room layout and movements. View choice is local to the browser. The same selected agent, filters, demo timeline and underlying snapshot are shared across both views. `?view=mission` or `?view=pixel` can choose the initial view.
- Agent nodes are grouped by actual session and organized by observed `parentKey`. Edges are not inferred from job titles, proximity, timestamps or tool calls. A missing/filtered parent is labeled rather than replaced by a fabricated parent. Cyclic metadata is isolated. The existing maximum of 12 visible agents remains; overflow agents remain available in the existing roster.
- Activity pulses visualize the observed child activity only, not a message stream, hidden reasoning, or a guarantee that a task has succeeded. Pulses stop for paused, disconnected, stale and inactive data; reduced-motion mode uses static accents. Color is paired with explicit status text and symbols. The Technical Lead label represents the local operator, not a new runtime agent.
- The attention shortcut uses existing waiting/error phases, including overflow actors. It opens the existing inspector. Counts use the current filtered population; represented sessions count distinct session IDs. Unknown usage remains unknown.
- The dark canvas, stable node/edge identity, responsive layout, visible connection status, sticky/scrollable inspector and small-screen detail navigation are presentation changes. No new permissions, agent commands, API routes, external network requests or persistence of work data were introduced. The shared light/dark control remains available; new users without a theme preference start in dark mode.

## Verification scope

- All 68 Node tests (63 existing + 5 new presentation/contract tests), source consistency check, preview generation and privacy scan were exercised locally.
- Chromium standalone HTML loaded directly via Playwright; 34 assertions covered all 14 replay frames, exact frame-10 graph counts, attention/inspector, view switching with selection, filters, keyboard, pause, theme, responsive overflow/connection at 1024/390/320 CSS px and a simulated disconnected source. Screenshots were visually inspected. This is sample-data UI validation, not validation on a live Claude Code installation or a formal accessibility conformance audit.
- The original collector, event normalization, reducer, transcript reader, storage, server, native pane, main dashboard, and the preexisting `deriveOffice` function remain unchanged. `buildMissionGroups` is an additional presentation-only function. No actual company names, contact details or uploaded reference clip are distributed.

## Try it

Run `npm run demo` with Node.js 22+ and open `http://127.0.0.1:47831/office?demo=1`. Or open `previews/agent-observatory-office-preview.html` in a local browser. Select Mission or Pixel; the existing demo controls can pause or seek. Live use is unchanged: load the plugin and open `/agents-office`.
