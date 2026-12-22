# Fix task 14: the target may live outside the start folder

Read `src/fix/index.ts`, `src/fix/config.ts` (`safeRoot`) and `test/fix/index.test.ts`. Do not read
`node_modules`. Do not open `.env` or `.env.example`. Change only `src/fix/index.ts` and
`test/fix/index.test.ts`.

SonarQube rules that already failed a pull request here: never call `.sort()` without a compare
function; no regular expression in which two neighbouring parts can match the same characters.

## Behaviour

`createFixParts` checks the target path with `safeRoot(targetRoot)`, whose base is the current
folder. On the machine that runs the night, the target working copy may sit somewhere else. The
operator names it in the variable `JANITOR_TARGET_PATH`, so that folder becomes the base:

```ts
const configured = env["JANITOR_TARGET_PATH"]?.trim();
const root = safeRoot(targetRoot, configured === undefined || configured === "" ? process.cwd() : configured);
```

So a target path is accepted when it is the configured folder or inside it, and without the
variable the old rule holds: the current folder or inside it. Everything else stays as it is.

## Tests

Add to `test/fix/index.test.ts`, keeping the existing tests green:

- With `JANITOR_TARGET_PATH` set to a `mkdtempSync` folder under `os.tmpdir()` (outside the current
  folder), `createFixParts(env, thatFolder)` returns the parts.
- With the same variable, a different temporary folder as `targetRoot` throws.
- Remove the temporary folders afterwards.

## Done when

`node --test test/fix/index.test.ts` and `npm run typecheck` pass.
