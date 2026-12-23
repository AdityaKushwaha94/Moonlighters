Committed evidence. After each night run, copy state/run.log.jsonl and the morning report into runs/<runId>/ and commit them unchanged.

## Runs

Two crews ran Night Janitor in the night of 23 Dec 2026, each on its own laptop and its own fork
of mealie, so that their work branches could not collide.

| Run | When (IST, 23 Dec 2026) | Length | Target fork | Merged pull requests |
|---|---|---|---|---|
| [`run-20261222T185533644Z`](run-20261222T185533644Z/) | 00:25:33 to 08:27:55 | 8 h 2 min | [`YOGESH256/mealie`](https://github.com/YOGESH256/mealie) | 149 |
| [`run-20261222T195453739Z`](run-20261222T195453739Z/) | 01:24:53 to 07:26:53 | 6 h 1 min 59 s | [`soumyadeep423/mealie`](https://github.com/soumyadeep423/mealie) | 90 |

Both run logs show one process start, no resume and no gap longer than 60 seconds. Each folder
holds `run.log.jsonl` (the log, byte-identical to the file the engine wrote), `board.json`,
`morning-report.md`, `SUMMARY.json` and a `README.md` that says how the shift was run, what went
wrong, and how to check the files.
