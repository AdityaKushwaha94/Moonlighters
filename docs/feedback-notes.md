# Feedback notes for Sonar and Future AGI

Everyone adds a line whenever something works well, breaks or is missing. Sahil fills the
hackathon's feedback form from this file on Wednesday.

## Tirion

### What worked

- Installer verified the release checksum and the Developer ID signature, needed no admin rights, and `--no-app --no-shell-update --dry-run` showed exactly what it would do first. (Yogesh, 22 Dec)
- `tirion doctor --json` and `tirion config validate` gave clear pass or fail answers, good for scripts. (Yogesh)
- Headless `--prompt @file --format result-json` with `--prompt-permission-mode fail-on-ask` ran with no questions on an Anthropic-compatible gateway and a custom model name. (Yogesh)
- Small, single-file tasks are fast: a test file for one module took 16 seconds and 3 tool calls headless, and passed first time. A pull-the-plug test (spawn a child, SIGKILL it at four chosen moments, assert on the result) took 6 minutes and passed four runs in a row. (Yogesh, 22 Dec)
- The per-session event log and trace on disk made it possible to see exactly where time went. (Yogesh)

### What broke

- With a custom provider profile (`service = "anthropic"`, own `base_url`), an `ANTHROPIC_BASE_URL` variable in the shell silently overrode the profile's `base_url`. The request went to the wrong path and failed with a bare `404 Not Found`. `tirion providers show` still printed the profile's URL, so nothing pointed at the variable. Fix: unset `ANTHROPIC_BASE_URL` when starting Tirion. (Yogesh)
- The error for that 404 did not print the URL it called. We had to point Tirion at a local echo server to find out no request was reaching the profile's address. (Yogesh)
- One large prompt (four source files and five test files) produced nothing in three runs. The model thought for 45 to 120 seconds before each step, with thinking blocks up to 181 KB. `--reasoning-effort low` was sent but made no difference on our gateway model; that part is the model's, not Tirion's. Splitting the work into one-file prompts fixed it. (Yogesh)
- `--prompt-permission-mode fail-on-ask` ends the whole run at the first command that needs approval, here a `node` call with an inline script. The run had done 21 useful steps. A way to deny that one command and let the model try another route would suit unattended runs better. (Yogesh)
- Four sessions in one working copy interfered: the completion check `npm run lint` saw the other sessions' half-written files, and one session ran `git stash -u` then `git stash pop`, which briefly removed everyone else's untracked files. (Yogesh)

### What is missing

- `tirion config schema` does not list `service` or `base_url` for a custom provider profile, so we wrote them from the docs and relied on `config validate`. (Yogesh)

## Omega

### What worked

- Kill and resume on the published packages, first try: SIGKILL mid-step, `runner.resume(workflow, input, { checkpoint })` in a new process, finished steps not repeated. (Yogesh, 22 Dec)
- `onCheckpoint` with `durability: "sync"` makes write-through checkpoints a one-liner. (Yogesh)
- A tool that throws gives a run with `status: "failed"` and the error on the step, without rejecting `run()`. Easy to turn into "undo this item and carry on". (Yogesh)
- `runAgent` with `anthropic:<model>` worked against an Anthropic-compatible gateway through `ANTHROPIC_BASE_URL`, tool call included, about 2 seconds. (Yogesh)

### What broke

- Docs and cookbook import from `@omega/core`, but the README says never to install `@omega/*`. The published name is `@future-agi/omega-core`; nothing in the docs maps one to the other. (Yogesh)
- Cookbook recipes import `../_shared/fixtures.mjs` and spawn the CLI by repo path, so none of them runs when copied into a project. (Yogesh)

### What is missing

- Omega does not save checkpoints itself, and `omega workflow run` saves only when the run returns, so surviving a kill needs your own saver. A built-in file checkpoint saver would remove the most error-prone part. (Yogesh)
- `@future-agi/omega-core` has over 6,700 named exports in one entry point. Finding the dozen needed for a durable workflow meant grepping the type files. (Yogesh)

## SonarQube Cloud

### What worked

### What broke

### What is missing
