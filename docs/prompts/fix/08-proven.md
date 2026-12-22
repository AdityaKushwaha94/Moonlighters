# Fix task 08: check 5, proven

Read `AGENTS.md` ("The six checks", "The target, learned the hard way"), `src/contracts.ts` and
`src/fix/exec.ts`. Do not read `node_modules`. Write only `src/checks/proven.ts` and
`test/checks/proven.test.ts`. Imports of our files use the `.ts` extension, types with
`import type`. No enums, no parameter properties, no new dependencies.

SonarQube rules that already failed a pull request here: never call `.sort()` without a compare
function; no regular expression in which two neighbouring parts can match the same characters.

## Behaviour

The change is already in the target working copy. This check proves it: the finding is gone, and
the target's own format check, lint and full test suite still pass.

```ts
export interface ProvenDeps {
  targetRoot: string;                               // already checked by safeRoot
  scouts: Scout[];                                  // the same finders that produced the items
  exec: Exec;                                       // from ../fix/exec.ts
  commands: { formatCheck: string[]; lint: string[]; test: string[] };   // "{file}" becomes item.file
  testTimeoutMs: number;
  knownFailures?: string[];                         // test ids that fail on untouched code
}
export function provenCheck(deps: ProvenDeps): Check;     // name "proven"
```

`run(item, ctx)` does these in order and stops at the first failure. It never throws: an error
becomes `pass: false` with the message.

1. The chore's own proof. Find the scout whose `chore` equals `item.chore`. No such scout: skip
   this step. Call `scout.find(deps.targetRoot)`. For `unused-code`, fail if any found item has the
   same `file` and `symbol`. For every other chore, fail if any found item has the same `id`.
   Detail on failure: `<tool> still reports <file>:<startLine>`.
2. `commands.formatCheck`, then `commands.lint`, each with `cwd: deps.targetRoot`. Never use `ctx.targetRoot` here. Exit code 0
   passes. Otherwise fail with the command's first word pair (for example `ruff format`) and the
   last 300 characters of its output.
3. `commands.test` with `timeoutMs: testTimeoutMs`. `timedOut`: fail,
   `tests timed out after <seconds> s`. Exit code 0: pass. Any other code: collect the ids from
   lines that start with `FAILED ` (the id is the next word). If there is at least one id and
   every id is in `knownFailures`, pass and say how many known failures were ignored. Otherwise
   fail, naming up to three ids, or the last 300 characters of the output when there is no id.
4. Pass detail: `finding gone; format, lint and tests pass in <seconds> s`.

Replace `{file}` in every command part with `item.file`. After each step call
`ctx.log({ at: new Date().toISOString(), runId: "", kind: "proof.step", itemId: item.id, data: { step, ok, seconds } })`
with `step` one of `scout`, `format`, `lint`, `tests`.

## Tests

Use a fake `exec` that answers by the command it is given, a fake scout, and a `ctx` whose `log`
collects events.

- Everything clean: pass, and four `proof.step` events in order.
- The scout still returns the item's id: fail at `scout`, and no command ran.
- `unused-code`: a found item with the same file and symbol fails; the same symbol in another
  file passes this step.
- No scout for the chore: the commands still run.
- Format check exits 1: fail, and the tests did not run.
- Tests exit 1 with `FAILED tests/a.py::test_x - boom`: fail naming `tests/a.py::test_x`.
  With `knownFailures: ["tests/a.py::test_x"]`: pass.
- Tests time out: fail. A scout that throws: fail, not a rejection.
- `{file}` is replaced in the commands the fake `exec` received.

## Done when

`node --test test/checks/proven.test.ts` and `npm run typecheck` pass.
