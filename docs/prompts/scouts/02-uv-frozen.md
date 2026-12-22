# Scouts 02: run target commands with UV_FROZEN=1

Read AGENTS.md. Do not read node_modules. Change only `src/scouts/exec.ts` and
`test/scouts/exec.test.ts`.

`exec` in `src/scouts/exec.ts` runs every scout command in the target working copy. Make it pass
the current environment plus `UV_FROZEN=1` to the child process, so `uv run` never rewrites the
target's `uv.lock`.

Add `test/scouts/exec.test.ts`:

- Run `node -e "process.stdout.write(process.env.UV_FROZEN ?? '')"` through `exec` and assert the
  output is `1`.
- Assert that a command whose exit code is not in `okCodes` rejects.

Prove it with `node --test test/scouts/exec.test.ts`, then `npm test` and `npm run typecheck`.
