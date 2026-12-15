# Studio stream performance

Studio only needs updates from the local server. Node.js serves HTTP, the browser receives server-sent events (SSE) through `EventSource`, and Canvas 2D draws the orbit. Controls and charts use the DOM and SVG. This path needs no WebSocket service, external database, or npm runtime packages.

## From journal write to screen

1. Claude Code hooks pass metadata to the collector, which appends normalized events to a local journal.
2. The [shared stream](../plugin/lib/studio-stream.mjs) watches the journal directory. The first notification opens a 75 ms batch window. Later writes do not restart the timer, so sustained activity cannot postpone a refresh indefinitely.
3. The [reader](../plugin/lib/storage.mjs) reuses parsed journals when file signatures match. The [server](../plugin/scripts/server.mjs) shares a read and reduction across tabs. A new subscriber receives a full snapshot. Existing subscribers get another only when the state changes or the source recovers. A change to `generatedAt` alone does not trigger a broadcast.
4. Every four seconds the stream checks for missed changes and sends a named `heartbeat`. This confirms transport availability without changing agent timestamps. If a client falls behind, the stream waits for its response buffer to drain and sends the latest state instead of queuing every intermediate update.
5. The browser renders the latest snapshot. Motion density changes only the presentation. Pausing the display or reducing motion does not alter collection.

Live Studio uses `/api/events?transport=shared`. Browsers without `EventSource` fall back to polling. The dashboard, office, and sample streams use the two-second schedule. The native pane also polls every two seconds. Session measurement writes are throttled to one per five seconds; [transcript reads](data-contract.md#retention-and-partial-results) have separate limits.

## Reproduce the transport benchmark

From the repository root, run:

```sh
node tools/bench-studio-stream.mjs 20
```

The [benchmark](../tools/bench-studio-stream.mjs) opens two loopback connections to the same local server and writes synthetic session starts at irregular intervals. It measures from immediately before each journal append until a client parses the first snapshot containing that session. The argument accepts 1 to 50 samples.

A reference run on a Linux cloud host with Node.js 24 and 20 samples produced:

| Stream | Median | 95th percentile |
| --- | ---: | ---: |
| Two-second SSE schedule | 1,004 ms | 1,862 ms |
| Shared Studio stream | 78 ms | 79 ms |

These are journal-to-client measurements, not end-to-end latency targets. They exclude Claude Code execution, usage reporting, browser rendering, and display refresh. A missed file notification can delay an update until the next periodic check. A small loopback test cannot predict CPU use or frame rate on another machine.

## Profile before changing the transport

On the target desktop, compare 1, 5, and 50 sessions. Record journal-to-client time separately from browser paint time. Measure CPU, GPU, and dropped frames for 30 seconds each while idle, during a burst, and after returning to a hidden tab. Use synthetic fixtures when sharing results.

If serialization dominates, measure per-session updates. If drawing dominates, profile the canvas before considering `OffscreenCanvas`. A bidirectional socket would make sense for sustained two-way interaction; it would not remove time spent reading journals or rendering charts.

## References

- [WHATWG: Server-sent events](https://html.spec.whatwg.org/multipage/server-sent-events.html)
- [Node.js: File system watchers](https://nodejs.org/api/fs.html#fswatchfilename-options-listener)
- [Node.js: HTTP response backpressure](https://nodejs.org/api/http.html#responsewritechunk-encoding-callback)
- [MDN: Page Visibility API](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API)
