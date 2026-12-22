# Scouts 09: the board command only runs in the configured target

Read AGENTS.md. Do not read node_modules. Change only `src/scouts/run.ts` and
`test/scouts/run.test.ts` (new file).

SonarQube rule tssecurity:S8707 (path injection through command-line arguments) fails the quality
gate: `process.argv[2]` in `src/scouts/run.ts` reaches the `cwd` of `execFile` in
`src/scouts/exec.ts` with no validation. An agent that is tricked could point the scouts at any
folder and run git and uv there.

1. Export `safeTarget(arg: string | undefined, allowed = process.env.JANITOR_TARGET_PATH): string`
   from `src/scouts/run.ts`:
   - `allowed` missing or empty: throw an error that names `JANITOR_TARGET_PATH`.
   - `const base = realpathSync(allowed)` and `const resolved = realpathSync(arg ?? allowed)`.
   - If `resolved !== base && !resolved.startsWith(base + sep)`: throw
     `target '<arg>' is outside JANITOR_TARGET_PATH`.
   - Return `resolved`.
   Write the check in exactly this shape (canonical path, then `startsWith(base + sep)`), so
   SonarQube recognises it.
2. The command-line block calls `buildBoard(safeTarget(process.argv[2]))`. The argument is now
   optional: without it the command uses `JANITOR_TARGET_PATH`. On an error it prints the message
   and the usage line `usage: JANITOR_TARGET_PATH=<target> node src/scouts/run.ts [<target>]` to
   stderr and exits with code 2.
3. `buildBoard` itself does not change.

Tests in `test/scouts/run.test.ts`, with temporary folders that the test creates: the allowed
folder itself passes; a folder inside it passes; a sibling folder is rejected; a `..` path that
climbs out is rejected; a missing `allowed` is rejected with a message that names
`JANITOR_TARGET_PATH`; no argument returns the allowed folder.

Existing tests must still pass unchanged. Prove it with `node --test test/scouts/run.test.ts`,
then `npm test` and `npm run typecheck`.
