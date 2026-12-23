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

_To come: setup, environment variables, `npm run night`, `npm run report`._

Requires Node.js 22.18 or later.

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
