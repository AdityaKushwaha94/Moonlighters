# Work plan

Written Tue 22 Dec, noon IST. Deadline: **Wed 23 Dec, 11:59 PM IST**. Read `AGENTS.md` first: it
holds the architecture and the shared contracts every part builds against.

## Where we stand

| Item | State |
|---|---|
| Team registered on WeMakeDevs | Done |
| Repo public, created during the hackathon | Done |
| Open-source license, `.gitignore`, `.env.example` | Done (MIT) |
| Omega kill and resume on published packages | **Verified.** `@future-agi/omega-core@1.9.0`, Node 22.22.2. Killed with SIGKILL mid-step, resumed in a new process, finished steps not repeated, in-flight step ran again. |
| mealie dependency install (`uv sync --group dev`) | **34 seconds** on an 8-core Mac, Python 3.14 |
| mealie full test run | **3 min 44 s** wall clock with `uv run pytest -n auto --dist loadfile` (sqlite): 3,974 passed, 18 skipped, 0 failed. `ruff check .` is clean. Under the 5-minute target, so about 40 items fit in a 7-hour night. |
| Tirion installed, headless run tried | Not yet |
| SonarQube Cloud projects (this repo, mealie fork) | Not yet |
| Model for the Omega agents chosen | Not yet |

## Rules that can disqualify us

- **Tirion is the main build tool.** Project code is written by Tirion. Record your screen while it
  builds: the video must show it. Every other AI tool goes in the README table.
- **Six hours in a row, untouched.** Answering an agent's question counts as touching it.
- **Pull the plug.** Kill it mid-job, start it again, it carries on. Judges repeat this themselves.
- **Quality gate green on `main`**, using the event's gate, unchanged.
- **No secrets in the repo.** No faked logs, no staged demo, no code or data from an employer.
- Code, agents and SonarQube project all created during the hackathon.

## Scope for tonight

Build the narrow version first. Widen only when it runs end to end.

1. **Must have:** commented-out code (row 1) and unused code with the Skeptic (row 2), all six checks,
   board, log with heartbeat, resume, morning report.
2. **Then:** safe SonarQube findings (row 3). Report-only scouts for switched-off tests and TODO notes.
3. **Only if ahead:** lint, type and failing-test path (rows 4 to 6), remaining report-only scouts.

The Planner starts as a fixed order (safest chore first, then files nothing imports) with an Omega
agent choosing among the next few candidates. If the agent's answer is invalid, fall back to the
fixed order. Never cut the board, the log or the resume.

## Who does what

Assign names today. Each person works only in their own folders and builds against fake data
until the checkpoint, using the types in `src/contracts.ts`.

### Person 1: engine and Planner. Owns the six-hour run.

- Folders: `src/engine/`, `test/engine/`, `package.json`, `src/contracts.ts` (bootstrap only).
- Builds: bootstrap skeleton, board with atomic writes, JSONL log with 60-second heartbeat, the
  per-item Omega workflow, checkpoint saver, resume on start, Planner agent, `npm run night`.
- Done when: `kill -9` at any step, restart, and the run continues with no item done twice.

First Tirion prompt (run this before anyone else starts, then push to `main`):

> Read AGENTS.md. Bootstrap the project: package.json (ES modules, Node >= 22.18, scripts from the
> Commands section, `@future-agi/omega-core` pinned to 1.9.0), tsconfig.json for type checking only,
> `src/contracts.ts` exactly as specified, and empty folders with a README line each per the layout.
> Add `node --test` with lcov coverage output. Add one passing test. Do not add other dependencies.

Second prompt:

> Read AGENTS.md. In `src/engine/`, implement the board store (atomic write, load, update item), the
> JSONL logger with a 60-second heartbeat, and the per-item Omega workflow using the verified pattern,
> with every step as a stub tool that calls an injected function. Implement resume: on start, load
> the board; if an item is in progress and a checkpoint exists, resume it; otherwise continue with the
> next queued item. Add a test that runs the loop in a child process, kills it with SIGKILL mid-step,
> restarts it, and asserts every item finished exactly once.

### Person 2: Scouts. Owns the target.

- Folders: `src/scouts/`, `src/checks/found.ts`, `src/checks/allowed.ts`, their tests.
- Does by hand first: fork `mealie-recipes/mealie`, confirm `uv sync --group dev` and the tests run.
- Builds: one Scout per chore returning `Item[]`, the import map, checks 1 and 2 in plain code.
- Done when: `node src/scouts/run.ts <target>` prints a board of real items from the fork.

First Tirion prompt:

> Read AGENTS.md. In `src/scouts/`, implement the `Scout` interface for `commented-code` (run
> `ruff check --select ERA001 --output-format json` in the target and map results to `Item`) and
> `unused-code` (run `vulture --min-confidence 60` and parse its output). Implement
> `src/checks/found.ts` and `src/checks/allowed.ts`: allowed fails for any path matching auth, login,
> security, payment, migration, alembic, `.github` or test files. Unit-test the parsers against
> fixture output committed under `test/fixtures/`. No network calls.

### Person 3: fix and prove. Owns SonarQube.

- Folders: `src/fix/`, `src/checks/bounds.ts`, `src/checks/proven.ts`, `src/checks/judged.ts`, tests.
- Does by hand first: create both SonarQube Cloud projects (this repo, the fork). Add CI analysis
  with the lcov report to this repo straight away, and confirm what the event's gate requires:
  a coverage condition fails if no coverage report is uploaded.
- Builds: the headless Tirion call with no tokens, git branch per item, the bounds guard on the
  diff, the test runner, the SonarQube poll, merge or undo.
- Done when: one hand-picked commented-out block goes through checks 4 to 6 and merges in the fork.

First Tirion prompt:

> Read AGENTS.md. In `src/fix/`, implement `runTirion(instructionFile, workingCopy, options)` that
> spawns the headless command from the "Tirion at night" section with an environment containing only
> PATH, HOME and the model provider variable named in options, enforces the timeout, parses the
> result-json, and maps exit codes to a typed outcome. Implement `src/checks/bounds.ts`: given a
> unified diff and an Item, pass only if every changed file is the item's file, no test file changed,
> and for deletion chores no line was added. Unit-test both with a fake executable and fixture diffs.

### Person 4: Skeptic, morning report, submission.

- Folders: `src/skeptic/`, `src/report/`, tests, `README.md`.
- Builds: the Skeptic agent (given the symbol, its file, and every text hit for its name across the
  target, answer safe or unsafe with a reason, as validated JSON), the morning report from the log.
- Also owns: demo video, feedback form, social posts, the submission itself.
- Done when: the Skeptic rejects a FastAPI route handler and a SQLAlchemy callback from mealie's
  vulture list and accepts a truly unused helper; the report renders from a fixture log.

First Tirion prompt:

> Read AGENTS.md. In `src/report/`, implement `renderReport(logPath, boardPath)` that reads the
> JSONL log and the board and returns a plain-text morning report: run window, counts of merged,
> saved by the Skeptic, undone (each with its reason), crashes resumed, SonarQube issue count before
> and after, then a NEEDS YOU section listing report-only items ranked by age or severity. Every
> number must come from the log or the board; if a number is missing print "not measured". Unit-test
> against a fixture log and board.

## Timeline (IST)

| When | What |
|---|---|
| Tue 12:00 to 13:00 | Everyone: Node 22, Tirion installed and signed in to a model. P1 pushes the bootstrap. P2 forks mealie. P3 creates both SonarQube projects. |
| Tue 13:00 to 17:00 | Each person builds in their own folders against fake data. Merge to `main` often. |
| **Tue 17:00** | **Checkpoint.** One commented-out block passes all six checks and merges in the fork. If not, drop everything except row 1 and the resume. |
| Tue 17:00 to 21:00 | Add unused code and the Skeptic. Rehearse: 30-minute run with two kills. |
| Tue 21:30 | Freeze. Tag the commit. Laptop on power, sleep disabled, stable network. |
| **Tue 22:00** | **The real run.** Seven to eight hours. Nobody touches it. |
| Wed 06:00 | Check the log. If the run failed, fix and restart by 11:00 (ends 17:00). |
| Wed morning | Morning report, README, pull-the-plug recording, demo video. |
| **Wed 21:00** | **Submit.** Three hours of margin. |

## Decisions needed today

1. **Names** against Person 1 to 4.
2. **Model** for the Omega agents and for Tirion: paid key, free tier, or local Ollama. A local
   model costs nothing but must handle tool calls and a 10,000-token prompt.
3. **Whose machine** runs the night. It needs Tirion, Node 22.18 or later, Python 3.14 with `uv`.
4. **Pitch wording.** The rules say "pick a boring developer chore". Lead with one: dead code
   cleanup. Present the other chores as the same loop extended.

## Submission checklist

- [ ] Public repo, README: what the agents do, how to run them, every AI tool used
- [ ] Open-source license, no secrets committed
- [ ] SonarQube Cloud project link, gate passing on `main`
- [ ] Run log: at least six unattended hours in a row
- [ ] Demo video, three minutes or less: Tirion building, agents working, pull-the-plug test
- [ ] Feedback form on Tirion and Omega
- [ ] All four registered on WeMakeDevs; Omega starred on GitHub
- [ ] Optional: X and LinkedIn posts before the deadline, tagging Sonar, Future AGI, WeMakeDevs
