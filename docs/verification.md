# Verification record

This record distinguishes checks on the 0.3.0 Studio branch from earlier office reviews. A simulated hook exercises the local data path, but it cannot confirm what a signed-in Claude Code installation will emit.

## Run the checks

From the repository root with Node.js 22 or later:

```sh
npm run privacy-check
npm run check
npm test
npm run preview
```

The [CI workflow](../.github/workflows/verify.yml) runs the first three commands on Ubuntu with Node.js 22. Preview generation is a separate local check. The HTTP tests require loopback access, and the collector tests need a writable temporary directory. No npm install or model credentials are required.

For the optional Python [replay converter](studio-replay.md), run:

```sh
python3 -m unittest discover -s tools/studio -v
```

## What has been checked

| Area | Evidence | Boundary |
| --- | --- | --- |
| Source and manifests | JavaScript syntax, JSON parsing, package versions, hook paths, selected HTML IDs and labels, and checks for unsafe rendering patterns. | Static checks do not confirm host compatibility. |
| Local data path | Synthetic hooks through the collector process, a real temporary journal, HTTP state, and SSE. Tests cover malformed records, concurrent writes, session isolation, host and origin restrictions, unsupported methods, and asset routes. | No real project journal or account is required. |
| Lifecycle and usage | Event ordering, duplicate IDs, missing parents, task patches, overlapping model requests, interruptions, late results, unknown metrics, transcript boundaries, and usage deduplication. | Incomplete input can still produce incomplete history. |
| Native pane | Simulated host checks for registration, launch arguments, selection, scope, polling cleanup, headless behavior, session reset, stream forwarding, and measurement throttling. Windows paths with spaces were simulated. | No signed-in pane or native Windows run. |
| Claude Code startup | An earlier isolated Linux x64 check with Claude Code 2.1.347 ran `claude plugin validate ./plugin` and initialized with `--init-only`. The journal recorded session start and end. | No sign-in, interactive task, or pane rendering. |
| Studio browser | The Orbit review ran 233 Chromium checks with a synthetic journal and local SSE. Separate checks covered the tool outcome grid. | Applies to [Studio](studio.md), not every dashboard, office, or native pane interaction. |
| Replay and previews | A six-event conversion matched the supplied replay JSON. The preview builder produced standalone dashboard and office HTML with 14 synthetic office steps. | Creating an HTML file does not test browser layout or accessibility. |

The 0.3.0 Orbit snapshot passed 103 Node tests on Linux with Node.js 24.24.0 and five Python converter tests. Both `npm start` and `npm run demo` served the documented views and API on isolated loopback ports. A synthetic `Read` start and finish produced one successful tool record with two matching events. These observations apply to the tested snapshot; rerun the checks after changes.

The privacy scanner checks common credential and machine-path patterns. It cannot certify that content is safe to publish. Review the [privacy guidance](../README.md#configuration-and-privacy) and inspect every file intended for sharing.

## Earlier checks

- **November 23, 2026, version 0.2.0:** 63 Node tests passed on Node.js 24.22.3. Static checks covered 22 JavaScript modules. Additional checks covered recovery of an abandoned usage lock and a terminal read of a 9 MiB transcript, beyond the ordinary 8 MiB limit. The office SVG was rendered and inspected separately. This run did not establish browser interaction or a real Claude Code installation.
- **Pixel and Mission:** the [Pixel review](office-pixel-studio.md) checked the original artwork and HTML structure. The later [Mission review](office-mission-control.md#design-and-verification) exercised the standalone synthetic office replay in Chromium. These results do not establish full end-to-end coverage of the [main dashboard](ui-notes.md#manual-checks).

## First-run checklist for a target machine

1. Start `npm run demo` and check that Studio, the dashboard, and the office identify sample data. Try the dashboard filters, timeline, inspector, keyboard navigation, and theme switch. Step through all 14 office frames and switch views while an agent is selected.
2. Stop the demo. [Load the plugin](../README.md#monitor-a-live-session) in a signed-in Claude Code session. Confirm `/plugin` reports an active mod. Open `/agents-board` and ask Claude to read the README. Check the same tool call in `/agents-web` and `/agents-studio`.
3. Start a subagent. Verify its start and end and, if available, its parent link. Compare its activity in `/agents-office` with the dashboard. A short call may appear in history without an animation.
4. In Studio, pin one running agent and confirm the other active agents stay highlighted. Check that ended agents dim. Open a tool cell and compare its timestamps and result with the source. Check that missing values remain unavailable.
5. Test a normal permission request. Confirm that the wait appears and clears after the next relevant activity. Check the distinction between the current status and retained issue history.
6. Pause a view, trigger activity, and resume. Check that the newest snapshot appears without replaying old highlights. Close the native pane and confirm the session continues. On a test server, verify that disconnecting retains the last snapshot and reconnecting restores updates.
7. At 100% zoom, inspect Studio at 1280 × 720, 1366 × 768, 1440 × 900, and 1920 × 1080. Check all eight panels, the roster, map, six charts, and controls. Long lists should scroll inside their panels. Test static and reduced-motion modes.

Real signed-in pane behavior, native Windows and macOS compatibility, and performance on a specific workstation require separate checks. See the [benchmark procedure](studio-performance.md) for transport measurements.
