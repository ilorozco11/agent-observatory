# Agent Observatory

- Preserve the local-only, read-only Claude Code observer. Do not record raw prompts, tool arguments/results, secrets, or private transcript text. Tests and demos must use synthetic events in a temporary home; never read actual user sessions.
- Live contains only genuinely active agents; history retains completed agents. Never invent lifecycle events, parent links, usage, or costs. Keep session and agent usage separate, show unavailable data explicitly, and label estimates. Store timestamps in UTC and format in the viewing browser's local timezone.
- Keep zero external runtime dependencies and bounded journal/stream work. Preserve native hooks, local loopback/same-origin restrictions, accessibility and desktop layout.
- Validate with Node 22+: `npm run privacy-check`, `npm run check`, `npm test`. Include a focused synthetic regression for behavioral changes; report untested real Claude Code or Windows paths.
- Use an isolated branch/PR for changes. No deployment, merge, or real-session interaction without the user's request.
