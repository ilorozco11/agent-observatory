# Replay Lab: import a local recording

[Replay Lab](http://127.0.0.1:47831/studio/replay) plays a built-in simulation or a file you select. It does not discover Claude Code or Codex sessions, connect to an account, or subscribe to a live event stream. For automatic local observations, use [live Studio](studio.md).

Use **VI / EN** to change the interface language without resetting playback or discarding the file you opened. The language preference is shared with Studio in the same browser. Recorded names and data are not translated.

## Try the sample

1. Start the server with `npm run demo` or `npm start` from the repository root.
2. Open `/studio/replay` and select **Dữ liệu** (data).
3. Choose [sample-replay.json](../tools/studio/sample-replay.json). Play or scrub through the timeline. The file contains synthetic events.

An imported recording stays in the tab's memory. Reload or close the tab to discard it. Playback preferences may persist in browser storage. The data dialog can export the current recording. Review the exported file before sharing it.

## Convert a sanitized event log

Use a separate JSON object on each nonblank line of your input file. Each timestamp must include a UTC offset or `Z`. Put events in chronological order. Counters represent **increments**, not running totals.

```jsonl
{"timestamp":"2026-12-14T09:41:00Z","repo":"codex","stage":"scan","files":8}
{"timestamp":"2026-12-14T09:41:01.280Z","repo":"codex","stage":"plan","tokens":310}
```

| Field | Allowed values |
| --- | --- |
| `timestamp` | ISO 8601 timestamp with time zone. Equal timestamps are allowed. |
| `repo` | One of the 11 identifiers below. |
| `stage` | `scan`, `plan`, `code`, `test`, `route`, `finish`, or `error`. |
| `tokens`, `lines`, `files`, `calls`, `handoffs` | Optional integer increments from 0 through 10,000,000 each. |
| `model` | Optional: `gpt-oss-20b`, `gpt-oss-120b`, or `other`. |

The accepted repository IDs are `skills`, `openai-cookbook`, `codex`, `whisper`, `openai-python`, `gpt-oss`, `tiktoken`, `openai-node`, `openai-cs-agents-demo`, `openai-realtime-console`, and `openai-apps-sdk-examples`. These are replay categories, not a list of repositories required for live monitoring.

The optional [Python converter](../tools/studio/import_telemetry.py) reads standard input, discards unrecognized fields, and writes a single version 1 JSON document to standard output. With Python 3, run the following from the repository root in a POSIX shell:

```sh
python3 tools/studio/import_telemetry.py < tools/studio/input.example > replay.json
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tools/studio -v
```

Select `replay.json` in the data dialog, not the original [JSON Lines file](../tools/studio/input.example). The first event starts at `ms: 0` and the second example occurs at `ms: 1280`. The converter accepts 1 to 5,000 events spanning at most 24 hours. Keep input and output within 2 MiB each. On invalid input it reports the problem on standard error and exits with code 2. Fix the source before retrying.

## Interpret the replay

Counts, charts, and the log reflect the supplied events up to the playback position. File counts represent operations, not unique files. The auxiliary skill, handoff, transcription, and map examples remain illustrative even when you import a recording. They do not run commands or contact a model. Following a source link opens GitHub.

Use only deliberately prepared, sanitized events. Do not feed collector journals or raw transcripts to this converter. The format checks cannot establish that a source measurement is correct.
