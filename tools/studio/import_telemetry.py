#!/usr/bin/env python3
"""Build a Roy Agent Studio replay from explicit, sanitized JSON Lines."""
import argparse
import json
import sys
from datetime import datetime, timedelta, timezone

REPOS = set("skills openai-cookbook codex whisper openai-python gpt-oss tiktoken openai-node openai-cs-agents-demo openai-realtime-console openai-apps-sdk-examples".split())
STAGES = set("scan plan code test route finish error".split())
MODELS = {"gpt-oss-20b", "gpt-oss-120b", "other"}
DELTAS = "tokens lines files calls handoffs".split()
MAX_BYTES = 2 * 1024 * 1024


def normalize(lines):
    events, origin, previous, total_bytes = [], None, 0, 0
    for i, line in enumerate(lines, 1):
        total_bytes += len(line)
        if total_bytes > MAX_BYTES:
            raise ValueError("input exceeds 2 MiB")
        if not line.strip():
            continue
        try:
            row = json.loads(line)
            if not isinstance(row, dict):
                raise ValueError("expected a JSON object")
            ts = row.get("timestamp")
            if not isinstance(ts, str):
                raise ValueError("timestamp must be ISO 8601 with a UTC offset")
            try:
                dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
            except ValueError:
                raise ValueError("invalid ISO 8601 timestamp") from None
            if dt.tzinfo is None:
                raise ValueError("timestamp must have a UTC offset")
            dt = dt.astimezone(timezone.utc)
            if origin is None:
                origin = previous = dt
            if dt < previous:
                raise ValueError("timestamps must be chronological")
            previous = dt
            ms = (dt - origin) // timedelta(milliseconds=1)
            if ms > 86_400_000:
                raise ValueError("replay cannot span over 24 hours")
            repo, stage = row.get("repo"), row.get("stage")
            if not isinstance(repo, str) or not isinstance(stage, str) or repo not in REPOS or stage not in STAGES:
                raise ValueError("unknown repo or stage")
            event = {"ms": ms, "repo": repo, "stage": stage}
            for key in DELTAS:
                if key in row:
                    value = row[key]
                    if type(value) is not int or not 0 <= value <= 10_000_000:
                        raise ValueError(f"{key} must be a nonnegative integer no greater than 10000000")
                    event[key] = value
            if "model" in row:
                value = row["model"]
                if not isinstance(value, str) or value not in MODELS:
                    raise ValueError("unsupported model category")
                event["model"] = value
            events.append(event)
        except (ValueError, OverflowError, UnicodeError) as exc:
            if isinstance(exc, (json.JSONDecodeError, UnicodeError)):
                raise ValueError(f"line {i}: malformed JSON") from None
            raise ValueError(f"line {i}: {exc}") from None
        if len(events) > 5000:
            raise ValueError("at most 5000 events")
    if not events:
        raise ValueError("no events")
    result = json.dumps({"version": 1, "events": events}, ensure_ascii=True, separators=(",", ":"))
    if len(result) > MAX_BYTES:
        raise ValueError("output exceeds 2 MiB")
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.parse_args()
    try:
        print(normalize(sys.stdin.buffer))
    except ValueError as exc:
        print(f"Import rejected: {exc}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
