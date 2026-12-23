# Night run `run-20261222T195453739Z`

The six-hour unattended shift of 23 Dec 2026 against the fork
[`soumyadeep423/mealie`](https://github.com/soumyadeep423/mealie), in the form that
`npm run save-run` writes under `runs/`.

| File | What it is |
|---|---|
| `run.log.jsonl` | The run log, 6,097 events, 0 damaged lines. Byte-identical to the file the engine wrote. |
| `board.json` | The board at the end of the run, 922 items. One line differs from the engine's file, see below. |
| `morning-report.md` | The report `npm run report` builds from the two files above. One line differs, see below. |
| `SUMMARY.json` | The numbers `save-run` works out from the log and the board. Not edited. |

sha256 of `run.log.jsonl`: `ea35b645729ee3a3c00808a7b65874f83f946c13e2729d54dfbc53b26d1f6227`

## The run in numbers

- From 01:24:53 to 07:26:53 IST, 6 h 1 min 59 s. Ended by itself (`shift-ended`).
- 1 process start, 0 resumes. 362 heartbeats. Longest silence in the log: 60 s.
- Nothing was typed into the run, and no agent asked a question or was given an answer. The
  machine's power log (kept with the run's raw files, outside the repo) shows the power source
  switching to battery at 01:33 and back to mains at 02:17 IST, and no sleep or wake entry.
  Neither switch went to the run.
- 90 merged (87 lint, 3 unused code), 4 undone, 449 skipped, 78 still queued, 301 reported only.
- All 90 merged items have all 8 steps in the log: found, allowed, doubted, remove, in-bounds,
  proven, judged, merge.

## How it was run

| | |
|---|---|
| Engine | this repo at `87beaec`, plus local changes that are not merged into this repo |
| Omega | `@future-agi/omega-core` 1.9.0 |
| Tirion | model Claude Sonnet 5.6 for the fixes, one headless call per item |
| Skeptic | Omega agent on `qwen3:8b`, served on the same laptop by Ollama |
| Planner | fixed order, no Planner agent |

The Skeptic's model name is recorded in the run's raw files, not in the run log.

## The two lines that changed

`board.json` line 5 and `morning-report.md` line 4 hold the folder path of the target working copy
on the machine that ran the shift. The local part of that path was shortened before saving:

```
"path": "~/.../moonlighters/mealie",
```

Nothing else in the board or the report was touched, and the run log was not touched at all.

## Check it yourself

```sh
# the log is whole: every line is valid JSON
python3 -c "import json; print(sum(1 for l in open('run.log.jsonl') if json.loads(l)))"

# merges in the log, to compare with the fork's merged pull requests #2 to #93
grep -c '"kind":"item.merged"' run.log.jsonl

# the log is the file the engine wrote
shasum -a 256 run.log.jsonl
```
