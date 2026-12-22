Saved tool output and sample data that tests read. No network calls in tests.

## Saved tool output

Target: `mealie-recipes/mealie` at `210623eec` (branch `mealie-next`), Tue 22 Dec 2026.

| File | Command, run in the target root |
|---|---|
| `ruff-era001.json` | `uv run ruff check --select ERA001 --output-format json .` (ruff 0.17.7). The target root in `filename` is replaced with `/target`. |
| `vulture-min60.txt` | `uvx vulture@2.16 mealie --min-confidence 60` |
| `skeptic/examples.json` | 20 labelled symbols from `uvx vulture@2.16 mealie tests --min-confidence 60`: 10 alive, 10 unused. It holds names, files, lines and reasons, and no target source. The 10 unused were deleted together in a trial; the full test suite passed. |
| `sonar-issues.json` | One page of `GET /api/issues/search` from SonarQube Cloud for the fork, cut to 8 issues and to the fields the scout reads. No author fields. |
