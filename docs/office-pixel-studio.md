# Pixel: follow agents across the office

Choose **Pixel** in the [virtual office](virtual-office.md) to see each agent at a workstation. Unlike the [Mission hierarchy](office-mission-control.md), this view emphasizes the type of activity rather than who delegated it.

## Read the floor plan

Open the [Pixel replay](http://127.0.0.1:47831/office?demo=1&view=pixel) on a running server. Pause the replay, select a character, and step forward. The avatar stays recognizable as its activity changes.

- **Desk, library, terminal, and coordination board** represent model requests or edits, reading, tool use, and delegation. See the [phase table](virtual-office.md#interpret-activity) for the exact mapping.
- **Waiting area** marks requests for input and reported errors with distinct symbols. Resolve permission requests in Claude Code; selecting an agent only opens its inspector.
- **Lounge** separates idle, ended, and unknown states with text labels.

The activity bubble is a short preview. The inspector and accessible agent label provide more context. The roster retains agents outside the 12-character map limit. A walk between rooms illustrates a phase change, not a physical location, precise duration, or collision-aware route.

The light and dark themes change the controls while preserving the artwork palette. On narrow screens, scroll the map within its panel and read the inspector below it. With reduced motion enabled, rely on labels and markers rather than movement.

## Maintain the view

The [floor plan](../plugin/web/office-scene.svg) and [generated avatars](../plugin/web/office.js) are original. The design uses a fixed top-down map and six existing activity zones. A supplied Threads reference was unavailable during the design review; the layout is an independent interpretation, not a verified reproduction.

Pixel is already included in this checkout. No separate patch is required. After editing the artwork or controls, regenerate the standalone preview from the repository root:

```sh
npm run privacy-check
npm run check
npm test
npm run preview
```

Inspect `artifacts/agent-observatory-office-preview.html` before replacing the [tracked preview](../previews/agent-observatory-office-preview.html). Use synthetic data only. To refresh the tracked file after review, run this in a POSIX shell:

```sh
cp artifacts/agent-observatory-office-preview.html previews/agent-observatory-office-preview.html
```

The original Pixel review checked 63 Node tests, 49 HTML IDs, SVG parsing, and a rasterized copy of the artwork. Those checks alone did not validate browser interaction, contrast, or a live Claude Code session. The later [Mission review](office-mission-control.md#design-and-verification) covered switching views with sample data.
