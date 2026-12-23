# Night Janitor

**Team Moonlighters · WeMakeDevs Night Shift hackathon**

A planner and its crew of AI agents that find the routine chores a repository has, do the safe
ones overnight, and prove each one. You wake up to a one-page morning report.

> Status: under construction. Sections marked _to come_ are filled in as the build lands.

## The idea

A chore can join the night shift when it has three parts:

1. **Scout**: a tool that lists the work (SonarQube, a linter, a test run, a search). Never a guess.
2. **Fix**: one small, precise instruction that Tirion can carry out by itself.
3. **Proof**: a check code can run that says pass or fail (the tests, the linter, SonarQube).

All three: the crew fixes it overnight. No proof: the crew finds it, reports it, and changes nothing.

## How it works

- **Scouts** find chores with tools.
- The **Planner** keeps a board, hands out one item at a time, and re-plans after every result.
- The **Skeptic** tries to prove a change is unsafe.
- The **Remover** writes the instruction and **Tirion** edits the code.
- The **Checker** runs the tests and asks **SonarQube**.
- A change that passes all six checks is merged into our fork. A change that fails is undone and the reason is logged.
- The **Reporter** writes the morning report from the log.

**Omega** runs the loop, saves progress after every step, and resumes after a crash.

Architecture diagram: [docs/architecture.html](docs/architecture.html). Download it and open it in a browser; it has guided views, zoom and a dark theme.

## Team

| Name | Part |
|---|---|
| Yogesh | Engine and Planner, the six-hour run |
| Soumyadeep | Scouts, the target working copy |
| Aditya | Fix and prove, GitHub and SonarQube |
| Sahil | Skeptic, morning report, submission |

The full work plan is in [docs/WORKPLAN.md](docs/WORKPLAN.md).

## Run it

Requires Node.js 22.18 or later. The repository pins 22.22.2 in `.nvmrc`.

```sh
git clone https://github.com/AdityaKushwaha94/Moonlighters.git
cd Moonlighters
nvm use          # or any Node.js 22.18+
npm ci
npm test         # the whole test suite, no keys needed
```

### Try it without any keys

The stub crew touches nothing. It runs the real loop, board, log and Omega workflow with steps
that only wait, so you can watch a night in under a minute.

```sh
npm run night -- --crew stub --items 12 --step-delay-ms 500 --state-dir /tmp/janitor-demo
npm run report -- --state-dir /tmp/janitor-demo
```

The first command ends with a line like
`night run run-... finished (queue-empty): {"queued":0,"in_progress":0,"merged":12,...}`.
The second prints the morning report and writes it to `/tmp/janitor-demo/morning-report.md`.

To watch a run while it works, start `npm run watch -- --state-dir /tmp/janitor-demo` in another
terminal. It only reads the state folder.

### A real shift

The real crew needs a target working copy and three accounts. Copy `.env.example` to `.env` and
fill in:

| Variable | What it is |
|---|---|
| `JANITOR_TARGET_PATH` | A local clone of your fork of the target (we used mealie). |
| `JANITOR_TARGET_REMOTE` | The fork, as `owner/repo`. Pull requests are opened and merged there only. |
| `JANITOR_TARGET_BRANCH` | The fork's default branch. Ours is `mealie-next`. |
| `GITHUB_TOKEN` | Pushes branches and merges pull requests in the fork. Never given to Tirion. |
| `SONAR_TOKEN`, `SONAR_ORGANIZATION`, `SONAR_PROJECT_KEY_TARGET` | The fork's SonarQube Cloud project. Never given to Tirion. |
| `OMEGA_MODEL` | The model for the Omega agents, as `<provider>:<model>`, plus that provider's key if it needs one. The real crew refuses to start without it. |
| `JANITOR_TIRION_BIN`, `JANITOR_TIRION_ENV` | Where Tirion is, and the only extra variables it may see. |

The target machine also needs Tirion signed in to a model, and `uv` for the target's own tools.

```sh
npm run night -- --crew real --hours 6
npm run report
npm run save-run
```

`--hours 6` makes the crew work a whole shift: when the queue is empty it scouts again and waits,
and it stops by itself when the time is up. Add `--planner agent` to let the Planner agent choose
the order. Without it the order is fixed.

State lands in `state/` (or the folder given with `--state-dir`): `board.json` is the board,
`run.log.jsonl` is the append-only run log, `checkpoint.json` is Omega's checkpoint of the item
in progress. `npm run report` adds `morning-report.md`. `npm run save-run` copies the run into
`runs/<run id>/` with a `SUMMARY.json`, ready to commit unchanged.

### Pull the plug

Kill the process in the middle of an item and start it again. It picks up at the step it was on.
These are the exact steps we ran on 23 Dec, with the stub crew so they need no keys.

Terminal 1:

```sh
npm run night -- --crew stub --items 12 --step-delay-ms 500 --state-dir /tmp/janitor-plug
```

Terminal 2, a few seconds later:

```sh
# the process id is in the log
grep '"kind":"process.started"' /tmp/janitor-plug/run.log.jsonl
kill -9 <that pid>
```

Terminal 1 again, the same command as before:

```sh
npm run night -- --crew stub --items 12 --step-delay-ms 500 --state-dir /tmp/janitor-plug
grep -E '"kind":"process\.(started|resumed)"' /tmp/janitor-plug/run.log.jsonl
```

What we saw: the kill landed while item 10 was in its `proven` step. The second start logged
`process.started` with `"resumed":true`, then `process.resumed` with
`"from":"checkpoint","next":["janitor_proven"]`. The run kept its run id and finished with
12 merged and 0 undone. The log holds 97 `step.started` events for 96 steps: the one interrupted
step ran again, and no finished step was repeated.

The same test runs in the test suite (`test/engine/kill.test.ts`), and on the real crew it is
pull request 4 in the Evidence section below.

## Safety

- Changes are merged into our own fork only. Nothing is posted or merged upstream.
- Tirion runs without GitHub or SonarQube tokens. Our code commits and merges.
- Tests are never edited, skipped or deleted to get a pass.
- Authentication, payments, migrations and CI files are never touched.

## Evidence

[![Quality gate](https://sonarcloud.io/api/project_badges/measure?project=AdityaKushwaha94_Moonlighters&metric=alert_status)](https://sonarcloud.io/summary/overall?id=AdityaKushwaha94_Moonlighters)

- This repository on SonarQube Cloud: <https://sonarcloud.io/project/overview?id=AdityaKushwaha94_Moonlighters>.
  Every push to `main` and every pull request is analysed with its test coverage
  (`.github/workflows/ci.yml`).
- The target, our fork of mealie, on SonarQube Cloud: <https://sonarcloud.io/project/overview?id=AdityaKushwaha94_mealie>.
  Every change the night crew makes is a pull request there, and its quality gate decides.

- The first real items through the real crew, on 22 Dec before the night run, all in our fork:
  [pull request 2](https://github.com/AdityaKushwaha94/mealie/pull/2) merged after all six checks;
  [pull request 3](https://github.com/AdityaKushwaha94/mealie/pull/3) was failed at check 6 on
  purpose (a one-second limit) and undone, with its branch deleted;
  [pull request 4](https://github.com/AdityaKushwaha94/mealie/pull/4) survived a `kill -9` while
  it waited for SonarQube, and merged after the restart without repeating a finished step.

_To come: the six-hour run log, the morning report, the demo video._

## AI tools used

| Tool | Used for |
|---|---|
| **Tirion** (Sonar) | The build tool for this project, and at night the tool that makes every code change in the target repository. So far it has written the engine's test suite in `test/engine/`, including the pull-the-plug test. Session records are in `docs/tirion-sessions/`. |
| **Omega** (Future AGI) | Agent runtime: runs the crew, checkpoints, resumes. |
| **SonarQube Cloud** | Finds work, judges every change, gates `main`. |
| **Claude Code** (Anthropic) | Planning, reading the hackathon rules and tool docs, `AGENTS.md`, `docs/WORKPLAN.md`, this README, the task prompts given to Tirion, and code review. It also wrote the project bootstrap (`package.json`, `tsconfig.json`, `src/contracts.ts`) and the engine source in `src/engine/`, and the CI workflow and SonarQube configuration. |

## License

MIT. See [LICENSE](LICENSE).
