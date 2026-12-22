# Rehearsal with the real crew, Tue 22 Dec, 7:33 to 7:51 PM IST

The first time every part ran together: scouts, six checks, the Skeptic, Tirion, SonarQube and
the merge, against our mealie fork, with two hard kills. This is a rehearsal, not the six-hour
run that qualifies us.

**Result: the chain works end to end.** One item went through all six checks and was merged into
the fork, with two kills survived on the way. It also shows, with real numbers, that the queue is
too small for six hours.

Run id `run-20261222T140303609Z`. Command:

```sh
npm run night -- --crew real --planner agent --state-dir state/rehearsal-2
```

## The run in numbers

| | |
|---|---|
| Length | 18.8 minutes, stopped by hand with SIGTERM |
| Items handled | 152 of 368 fix items (365 from the scouts, 3 queued by the re-scan) |
| Merged | 1 |
| Skipped | 151 |
| Undone | 0 |
| Process starts, resumes | 3, 2 (two kills with SIGKILL) |
| Longest gap in the log | 58 seconds |
| Damaged log lines | 0 |
| Planner | 152 decisions, 0 fallbacks |
| SonarQube baseline on the fork | 144 bugs, 34 vulnerabilities, 93 code smells, 271 open issues |

## One item through every step

`tail_log` in `mealie/routes/admin/admin_maintenance.py`, an unused function found by vulture.

| Time | Step | Took | What happened |
|---|---|---|---|
| 7:35:31 | Planner | 3 s | Chose it from 5 candidates: "only 1 importer and the smallest scope" |
| 7:35:33 | Found | 1.4 s | "vulture still reports lines 55 to 62" |
| 7:35:33 | Allowed | 0 s | Not a protected file |
| 7:35:36 | Skeptic | 2.8 s | Model: "safe: a plain helper with no callers anywhere" |
| 7:35:48 | Tirion | 12 s | Completed, exit code 0 |
| 7:35:48 | In bounds | 0 s | "removed 10 lines", only in that file |
| 7:35:49 | Proven | | Scout, format and lint passed; tests started |
| **7:36:35** | **Kill 1** | | SIGKILL during the test run |
| 7:36:43 | Resume | | `from: checkpoint, next: janitor_proven`. Tests ran again: 89 s, passed |
| 7:38:18 | Judged | 5 s | Branch pushed, pull request #5 opened in the fork |
| **7:38:33** | **Kill 2** | | SIGKILL while waiting for SonarQube |
| 7:38:38 | Resume | | `from: checkpoint, next: janitor_judged`. Found the same pull request; opened no second one |
| 7:39:57 | Judged | 77 s | "quality gate OK, 0 new issues" |
| 7:40:04 | Merge | 7 s | Merged into `mealie-next`, commit `a1c55ab` |
| 7:40:05 | Re-scan | 2 s | Queued 3 follow-up items in that file |

Without the kills, one fixed item takes about 3 minutes 20 seconds.

Pull request in the fork: https://github.com/AdityaKushwaha94/mealie/pull/5. Its diff is the
eight lines of the function and its two blank lines, nothing else.

Note, 23 Dec: before the six-hour run the fork's `mealie-next` was reset to upstream mealie, so
that run starts from untouched code. The four test merges of 22 Dec, this one included (commit
`a1c55ab`), are kept on the fork's branch `archive/test-merges-2026-12-22`. Pull request #5 still
shows the change.

## What Tirion did

From its own session (`tirion-remove-tail_log.html`): 9.5 seconds, three actions.

1. Read the file.
2. Searched the whole repository for `tail_log` on its own initiative: 1 match in 1 file.
3. One edit, minus 10 lines.

It ran with only `PATH`, `HOME`, `USER`, `LANG` and the model key in its environment, under
`--prompt-permission-mode fail-on-ask`, and was never refused.

The instruction our code gave it:

```text
In the file `mealie/routes/admin/admin_maintenance.py`, delete the whole function `tail_log` that
starts at line 55, with its decorators and its docstring. Nothing uses it: flagged by vulture.
```

followed by the four rules from `src/fix/remover.ts`.

## Why the other 151 were skipped

| Reason | Count |
|---|---|
| Skeptic rule: registered by a decorator (routes, validators) | 117 |
| Skeptic: no rule yet for commented-out code | 14 |
| Allowed: protected file | 9 |
| Found: the tool no longer reports it (lines moved after the merge) | 6 |
| Skeptic model said unsafe | 2 |
| Skeptic rule: exported from the module | 2 |
| Skeptic rule: special method | 1 |

## What the trace exposes

| # | Finding | Evidence | Suggested owner |
|---|---|---|---|
| 1 | **Not enough work for six hours.** | 152 items in 19 minutes gave one fix; the whole queue would last about 45 minutes. | Everyone. Options: switch on fixing for safe SonarQube rules (the scout already reads 271 issues, all report-only); a Skeptic rule for commented-out code; a flaky-test patrol when the queue is empty. |
| 2 | The Planner is 56% of the run time. | 10.5 of 18.8 minutes, median 3.4 s per pick, one pick of 60 s, for items a rule then skips in 1.5 s. | Engine: run the cheap checks before asking the Planner. |
| 3 | The Skeptic's model is asked rarely and is not consistent. | 3 calls in 152 items. Two "unsafe" verdicts name a caller that the search evidence does not contain; the same items were "safe" in a test earlier today. | Skeptic: tell the model to cite only the evidence it was given. |
| 4 | A kill during the tests leaves orphaned test processes. | 2 `pytest` processes were still running after kill 1. | Fix and prove: start the test command in its own process group and clean up on resume. |
| 5 | After a merge, items lower in the same file go stale. | 4 skipped as "no longer reports", then re-added with new line numbers. It heals itself but adds noise. | Scouts or engine: drop stale items of a file when it is re-scanned. |
| 6 | A closed laptop lid ends the run. | Seen in the stub rehearsal earlier today: 15-minute hole in the log, then no network. | Whoever runs the night: lid open, on power, under `caffeinate`. |

## Files here

| File | What |
|---|---|
| `run.log.jsonl` | The run log, 1,383 events. A real log for building the morning report against. |
| `board.json` | The board when the run was stopped: 667 items (368 to fix, 299 report-only). |
| `SUMMARY.json` | Written by `npm run save-run`. |
| `tirion-remove-tail_log.html` | Tirion's session for the one change, exported with `tirion sessions export --html`. |

One edit was made to these four files before committing: the local home directory in file paths
is shortened to `~/`. They were checked for keys and tokens; none are in them.
