# Mission Control: follow a session hierarchy

**Mission** groups agents by session and shows reported parent–child relationships. It is the default [office](virtual-office.md) view when no preference is saved. Choose it when you need to trace a delegation or find an agent waiting for input.

## Inspect a delegation

1. Open [Mission with sample data](http://127.0.0.1:47831/office?demo=1&view=mission) on a running server. For live activity, enter `/agents-office` in Claude Code and choose **Mission**.
2. Select a project and session. The header counts all matching agents and distinct sessions, including agents outside the diagram.
3. Select a child node. Use the inspector to compare its activity, tool history, and usage with its parent's. The **Technical Lead** label represents the local operator, not an extra agent.
4. Open **Cần chú ý** (needs attention) by selecting a listed agent. The strip shows up to three shortcuts for waiting or error states. Use the roster for additional agents, including those beyond the 12-node limit.
5. Switch to **Pixel** to see the same selection on the [office floor plan](office-pixel-studio.md). The view changes without resetting the filter or replay position.

The browser remembers the view. To choose an initial layout explicitly, use `/office?view=mission` or `/office?view=pixel`. With no saved theme, the office starts in dark mode. The light and dark theme setting is shared with the dashboard.

## What the lines mean

The [graph builder](../plugin/web/office-model.mjs) uses recorded parent keys within each visible session. It never infers a relationship from a title, location, timestamp, or tool call. A parent that is filtered out, unavailable, or off the map gets a distinct label. Cyclic links are isolated instead of drawing a misleading hierarchy.

A pulse indicates activity on a child, not a message, an internal thought, or a successful result. Pulses stop when paused, disconnected, stale, or inactive. Static accents, text, and symbols preserve status when motion is reduced. The inspector scrolls independently on wide screens; smaller screens provide links between the graph and inspector.

## Design and verification

A short visual reference informed the hierarchy, highlighted connections, and recent-event rail. The implementation uses original interface code and artwork, without distributing the reference footage, portraits, or personal metrics. The graph is a presentation of existing data and adds no permissions or agent commands.

The original Mission review exercised 68 Node tests and 34 Chromium assertions against the standalone synthetic replay. It covered the 14 frames, graph counts at frame 10, selection, attention shortcuts, filters, keyboard input, pause, theme, simulated disconnection, and layouts at 1024, 390, and 320 CSS pixels. This was neither a signed-in Claude Code test nor a formal accessibility audit. See the [verification record](verification.md) for other views.
