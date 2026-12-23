# Agent Observatory

Agent Observatory is a local, read-only Claude Code plugin. Use **Roy Agent Studio** to follow several agents at once, see which ones need input, and inspect the tool calls behind a status change. The native pane, web dashboard, and virtual office use the same local event journal.

The server runs on the machine that runs Claude Code. It does not start agents, approve requests, retry tools, or send observations to an external service. The interface defaults to Vietnamese. These guides include the original control labels where they help you find a feature.

## Quick start

You need Node.js 22 or later and access to this repository. There are no npm packages to install. For live monitoring, use a Claude Code build that supports [mods](https://code.claude.com/docs/en/plugins/mods/overview) and function hooks. The project recommends Claude Code 2.1.299 or later for the pane's `ui.close` API. Check the type definitions shipped with your installation if a command is missing.

```sh
git clone https://github.com/ilorozco11/agent-observatory.git
cd agent-observatory
node --version
```

### Monitor a live session

From the checkout, run:

```sh
claude plugin validate ./plugin
claude --plugin-dir ./plugin
```

In Claude Code, enter `/agents-studio` and open the URL it returns in a browser on the same machine. The default is [http://127.0.0.1:47831/studio](http://127.0.0.1:47831/studio). Ask Claude to read the README and look for the `Read` call in Studio.

**The server alone cannot discover sessions.** Each session you want to monitor must load the plugin and write to the same data directory. To work in another project, start Claude Code from that project and pass the absolute path to this checkout's `plugin` directory. No JSON import, database, or separate API key is required.

### Try the demo without Claude Code

```sh
npm run demo
```

Open [Studio](http://127.0.0.1:47831/studio?demo=1), the [dashboard](http://127.0.0.1:47831/?demo=1), or the [office](http://127.0.0.1:47831/office?demo=1). The dashboard sample contains eight agents across two projects. The office replay has 14 steps. Look for **Dữ liệu mẫu** (sample data).

The demo server always returns synthetic activity. Stop it with **Ctrl+C** before starting a live server on the same port. On a live server, append `?demo=1` to a view's URL to preview samples in that tab. A failed live connection never switches to demo data.

For an offline preview, open the [dashboard HTML](previews/agent-observatory-preview.html) or [office HTML](previews/agent-observatory-office-preview.html) from the checkout. Keep both files together so their links work. They contain sample data and do not connect to the collector.

## Choose a view

Enter these commands in Claude Code, not in your shell.

| Command | Result |
| --- | --- |
| `/agents-studio` | Returns the [Studio](docs/studio.md) URL. Pin an agent, inspect its tool outcomes, or find work that needs attention. |
| `/agents-web` | Returns the [dashboard](docs/ui-notes.md) URL. Compare agent timelines, files, and usage. |
| `/agents-office` | Returns the [virtual office](docs/virtual-office.md) URL. Switch between the [Mission hierarchy](docs/office-mission-control.md) and the [Pixel floor plan](docs/office-pixel-studio.md). |
| `/agents-board` | Opens the native pane for the current session by default. Use the scope control to change sessions. |
| `/agents-board all` | Shows all sessions available in the local snapshot. |
| `/agents-board close` | Closes the pane and stops its polling. Collection and the server continue. |

The commands start a background server if needed. To control its lifetime, run `npm start` in a separate terminal **before** opening a view, then press **Ctrl+C** in that terminal to stop it. Pausing a view freezes that display only.

[Replay Lab](docs/studio-replay.md) is a separate browser tool for playing a sample or a sanitized event file. It does not import collector journals into Studio.

## Install the plugin for repeated use

Choose **one** installation method. Do not combine a marketplace installation with `--plugin-dir` in the same session.

**GitHub marketplace.** Authenticate to GitHub first if the repository requires access.

```sh
claude plugin marketplace add ilorozco11/agent-observatory
claude plugin install agent-observatory@agent-observatory
```

**Local marketplace.** Keep the checkout in a stable location and replace the example path with its absolute path.

```sh
claude plugin marketplace add /absolute/path/agent-observatory
claude plugin install agent-observatory@agent-observatory
```

Start a new session or enter `/reload-plugins`. Check `/plugin` for the active mod. Validation checks the package structure; it cannot confirm that hooks are running in your session.

**Upgrading from 0.1.x or 0.2.x?** Stop the old server, update the checkout or installed plugin, and restart Claude Code and the server. Keep existing journals. New observations, such as model request intervals, appear only after the updated plugin loads. See [Studio troubleshooting](docs/studio.md#troubleshooting) for port conflicts and missing data.

## Interpret the data

- **Running, waiting, and ended** describe observed lifecycle events. Waiting requires evidence of a permission or input request. An ended agent may have failed. A successful tool call does not prove that the task or its tests passed.
- **Stale** means activity has not changed within the freshness window (90 seconds by default). It does not establish that an agent is stuck. A disconnected view keeps its last snapshot.
- **Relationships and tasks** come from hook metadata and successful `TaskCreate` or `TaskUpdate` calls. The UI does not infer parentage from names. Missing metadata can leave a relationship unknown.
- **Usage** is reported separately for the session and the agent. Do not add session totals to agent totals. Context occupancy, rate limits, and cumulative token counts measure different things. Costs default to estimates unless their source explicitly marks them reported; neither is an invoice. A dash (`—`) means unavailable, including when Claude reports unknown model pricing.

The pane polls every two seconds. The dashboard and office receive snapshots over server-sent events (SSE) every two seconds. Studio uses a shared, change-driven stream with a four-second heartbeat. Session measurements are throttled separately. See the [snapshot contract](docs/data-contract.md) and [performance notes](docs/studio-performance.md) for limits and timing.

## Configuration and privacy

Set environment variables **before** starting Claude Code and the server. Both processes must use the same port and data directory.

| Variable | Default | Purpose |
| --- | --- | --- |
| `AGENT_OBSERVATORY_HOME` | `~/.claude/agent-observatory` | Directory for journals, usage caches, and the background server log. |
| `AGENT_OBSERVATORY_PORT` | `47831` | Loopback port, from 1024 through 65535. |
| `AGENT_OBSERVATORY_TRANSCRIPTS` | Enabled | Set to `0` to disable local transcript reads for usage. |
| `AGENT_OBSERVATORY_DEBUG` | Disabled | Set to `1` for a generic collector error on standard error when an observation is skipped. |
| `CLAUDE_CONFIG_DIR` | `~/.claude` | Claude configuration root. The transcript reader accepts files under its `projects` directory only. It does not set the journal directory. |

The collector stores one normalized JSON Lines journal per session in `events/`. The `usage/` cache holds read offsets, hashed message IDs, model names, and token counters. The launcher writes background server output to `server.log`. There is no automatic retention policy. The dashboard reads the newest 100 journals, at most 8 MiB per journal, 32 MiB total and 100,000 retained events per snapshot; truncated history is warned about, not reconstructed. On growing, fully retained journals, the reader verifies the prior prefix within the bounded byte window and parses only the appended complete records. It still reads the bounded bytes to detect truncate-and-regrow safely; this is an incremental JSON parsing optimization, not a promise of delta-only disk reads. Retention-limit truncation, replacement, shrinkage or prefix mismatch cause a full bounded replay. A transcript record exceeding 8 MiB is skipped without storing its contents; cumulative token counters for that transcript become unavailable rather than presenting a false total. Archive or remove old runtime data according to your own policy.

The collector omits raw prompts, assistant replies, full tool inputs and outputs, environment variables, and shell arguments. It can retain project and task names, agent identifiers, abbreviated paths, and the first shell program name. **Treat the entire runtime directory as private.** Redaction cannot guarantee that every metadata field is safe to share.

The HTTP server binds to `127.0.0.1` and checks the host and any supplied origin. It has no user authentication. Do not expose it through port forwarding or a public proxy. There is no cross-machine aggregation. Each command hook starts a Node process with a five-second timeout; the collector skips failed observations without issuing a permission decision.

## Development and verification

```sh
npm run privacy-check
npm run check
npm test
npm run preview
```

The last command builds two standalone HTML previews in `artifacts/`. The other commands check common privacy risks, source consistency, and behavior. Review the diff, sample data, screenshots, logs, commit identity, and history before publishing. If a credential entered Git history, revoke or rotate it first and remove it from history. Deleting the latest copy is insufficient.

The [verification record](docs/verification.md) separates synthetic Chromium tests of Studio, isolated Claude Code initialization, and checks that still require a signed-in host. It also includes a first-run checklist.

| Path | Contents |
| --- | --- |
| [Marketplace](.claude-plugin/marketplace.json) and [plugin manifest](plugin/.claude-plugin/plugin.json) | Package identity and version |
| [plugin/hooks](plugin/hooks) | Command hooks, function hooks, and native pane |
| [plugin/lib](plugin/lib) | Event normalization, storage, usage, snapshot reduction, and demo data |
| [plugin/scripts](plugin/scripts) | Collector, server, and launcher |
| [plugin/web](plugin/web) | Dashboard, office, Studio, and Replay Lab |
| [scripts](scripts) and [tools](tools) | Checks, preview builder, benchmark, and replay converter |
| [tests](tests) and [test-support](test-support) | Integration tests, model tests, and simulated host and browser contracts |

## References and license

The hierarchy and timeline draw on interaction patterns in the [ClaudeMod catalog](https://www.claudemod.com/browse?category=mod). The implementation is original.

- Claude Code: [Create a mod](https://code.claude.com/docs/en/plugins/mods/create), [function hooks](https://code.claude.com/docs/en/plugins/mods/reference), [UI interface](https://code.claude.com/docs/en/plugins/mods/interface), [mod API](https://code.claude.com/docs/en/plugins/mods/api), and [command hooks](https://code.claude.com/docs/en/hooks).
- [Claude Code type declarations](https://github.com/anthropics/claude-code/blob/main/mods/types/claude-code.d.ts), originally checked against blob `4f87f5e4d649cd1da725c99d30019ae921a25f0c`.

The project uses the [MIT license](LICENSE). The bundled [font files](plugin/web/studio/assets) include their own SIL Open Font License notices.
