# Fix task 10: the Remover

Read `AGENTS.md` (hard rules 4 and 7, "Tirion at night", "The target, learned the hard way"),
`src/contracts.ts`, `src/engine/crew.ts`, `src/fix/git.ts`, `src/fix/tirion.ts` and
`src/fix/exec.ts`. Do not read `node_modules`. Write only `src/fix/remover.ts` and
`test/fix/remover.test.ts`. Imports of our files use the `.ts` extension, types with
`import type`. No enums, no parameter properties, no new dependencies.

SonarQube rules that already failed a pull request here: never call `.sort()` without a compare
function; no regular expression in which two neighbouring parts can match the same characters.

## Behaviour

The Remover is the only step that changes the target, and it does so by handing Tirion one
instruction. Our code prepares the branch before and runs the formatter after.

```ts
export function instructionFor(item: Item): string;

export interface RemoverDeps {
  targetRoot: string;             // already checked by safeRoot
  git: Pick<TargetGit, "startBranch">;
  runTirion: (instructionFile: string, workingCopy: string) => Promise<TirionOutcome>;
  exec: Exec;
  formatCommand: string[];        // "{file}" becomes item.file
}
export function createRemover(deps: RemoverDeps): Remover;     // Remover is in ../engine/crew.ts
```

`remove(item, ctx)`:

1. `git.startBranch(branchFor(item))`. This resets the working copy first, so running the step a
   second time starts clean.
2. Write `instructionFor(item)` to `<ctx.stateDir>/instructions/<branch with "/" replaced by "_">.md`,
   creating the folder. Use absolute paths (`resolve`). The file is outside the target on purpose.
3. `outcome = await runTirion(<that file>, deps.targetRoot)`. Log
   `{ kind: "tirion.finished", itemId, data: { outcome: outcome.kind, exitCode: outcome.exitCode, seconds: outcome.seconds } }`
   through `ctx.log` (with `at` and `runId: ""`). Any kind other than `completed` throws
   `Tirion <kind>: <detail>`.
4. Run `formatCommand` through `exec` with `cwd: deps.targetRoot`. Never use `ctx.targetRoot` here. A non-zero exit code or a
   timeout throws `formatter failed: <last 300 characters of output>`.

`instructionFor(item)` returns plain text for Tirion:

- For `commented-code`: "In the file `<file>`, delete lines <startLine> to <endLine>, both
  included. They are commented-out code, flagged by <tool> rule <rule>."
- For `unused-code`: "In the file `<file>`, delete the whole <rule> `<symbol>` that starts at line
  <startLine>, with its decorators and its docstring. Nothing uses it: flagged by <tool>."
- For any other chore: "In the file `<file>`, fix this finding at line <startLine>: <message>."

Then, for every chore, these rules as a list:

- Change only this one file. Do not create, rename or delete any file.
- Delete only what is named above. Do not add, move or rewrite any other line.
- Do not run any command: no tests, no git, no formatter, no package manager.
- If what you find at those lines is not what is described, change nothing and say why.

## Tests

Fakes for `git`, `runTirion` and `exec` record their calls; `ctx.stateDir` is a `mkdtempSync` folder.

- A completed run: the order is startBranch, runTirion, formatter. The instruction file exists
  under `<stateDir>/instructions/`, its path is absolute, and it holds the file name and both
  line numbers.
- The formatter command received has `{file}` replaced.
- Outcome `refused`, `timeout` and `connection-lost` each throw, and the formatter did not run.
- The formatter exits 1: throws.
- Calling `remove` twice calls `startBranch` twice and overwrites the instruction file.
- `instructionFor` for an `unused-code` item names the symbol; every instruction holds
  "Do not run any command".

## Done when

`node --test test/fix/remover.test.ts` and `npm run typecheck` pass.
