# Pixel Studio — Office UI refactor

## Design intent

A map-first, read-only workspace for a technical lead who reviews and supervises agents. A restrained monochrome control shell surrounds original warm, top-down pixel artwork. The six observed activity zones and their existing seat coordinates remain unchanged. The waiting room is identified as the technical lead's attention desk; it is not an approval or orchestration feature.

- New original SVG floor plan, furniture, and deterministic pixel avatars; no external image or sprite dependencies.
- Explicit textual status, focused/selected state, error/waiting pin distinction, readable inspector and roster.
- Connection information remains visible at all supported viewport widths. Narrow screens use a local map scroll area and a stacked inspector.
- The bubble is a short preview of observed activity; the full text remains in the inspector and accessible agent label. Roster includes state even for overflow agents.
- Light/dark UI keeps the map's artwork palette. Reduced motion remains respected.

## Scope and verification

Only presentation files (office.html, office.css, office.js, office-scene.svg), documentation, and the rebuilt office preview changed. No change to collector, SSE, API contracts, phase mapping, stable agent identity, seat assignment, capacity, replay data, tool history, permissions, or dashboard business logic. Motion still illustrates transitions; it is not collision-aware pathfinding. Nothing is inferred from the room art.

The requested Threads share URL could not be retrieved in this environment. This design is therefore an independent pixel-office interpretation, inspired by the general map-first patterns of public projects such as Agent HQ and Pixel Agents Multi, not a verified recreation of that post. All artwork in this implementation is original.

Validation: existing 63 tests pass, static consistency and privacy scans pass, 49 original HTML IDs preserved, SVG XML parsed and artwork rasterized for inspection. Preview generation embeds all assets and synthetic replay data. Browser navigation to the local HTML was blocked by environment policy, so browser interaction, responsive rendering, rendered contrast and Claude Code runtime integration remain unverified. The privacy scan is heuristic, not a guarantee.

## Apply to an existing checkout

The patch is based on the Office source files from the public clean v0.2.0 baseline. Apply it, run the checks and rebuild the generated preview:

```sh
git apply /path/to/office-pixel-studio.patch
npm run privacy-check
npm run check
npm test
npm run preview
cp artifacts/agent-observatory-office-preview.html previews/agent-observatory-office-preview.html
```

For a public repository, verify author and committer identity before committing. Use a verified GitHub noreply address rather than a personal email. Do not push local agent journals or internal project data.
