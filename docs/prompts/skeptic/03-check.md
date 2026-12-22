# Skeptic task 03: check 3 ("doubted") for the crew

Read `AGENTS.md`, `src/contracts.ts`, `src/engine/crew.ts`, `src/skeptic/rules.ts` and
`src/skeptic/agent.ts`. Do not read `node_modules`.

Write `src/skeptic/check.ts` and `test/skeptic/check.test.ts`. Do not change any other file.
Imports of our files use the `.ts` extension. No enums, no parameter properties.

## Behaviour

```ts
import type { Check } from "../contracts.ts";
import type { TextHit } from "./rules.ts";
import type { SkepticOptions } from "./agent.ts";

export interface SkepticCheckOptions extends SkepticOptions {
  /** Every text hit for a name across the target. Built by the Scouts; tests pass a fake. */
  searchName: (name: string, targetRoot: string) => Promise<TextHit[]>;
}

export function createSkepticCheck(options: SkepticCheckOptions): Check;   // name: "doubted"
```

`run(item, ctx)` returns a `CheckResult` with `check: "doubted"`, `at: new Date().toISOString()`
and a `detail` of at most 300 characters. It never throws; any thrown error becomes
`pass: false, detail: "error: <message>"`.

1. `item.chore !== "unused-code"`: pass, detail `not applicable: <chore>`. No file read, no search,
   no model call. (Commented-out code is proven by the bounds check, not by the Skeptic.)
2. Read `join(ctx.targetRoot, item.file)` as UTF-8 and split on `"\n"`. If it cannot be read:
   block, detail `missing evidence: cannot read <file>`.
3. If `item.symbol` is set, call `searchName(item.symbol, ctx.targetRoot)`. If it throws: block,
   detail `error: name search failed: <message>`.
4. `blockReason({ item, fileLines, hits })`: if it returns a reason, block with that reason as the
   detail. No model call.
5. Otherwise `askSkeptic(evidence, options)`, and return its `pass` and `detail`.

This works the same for `mode: "report"` items, so the engine can run the Skeptic over remaining
candidates without changing anything.

## Tests, with no key and no network

Write a small Python file into a `mkdtempSync` directory and use it as `ctx.targetRoot`. Use a fake
`searchName` that returns fixed hits (or throws), a `ctx.log` that records events, and a scripted
model as in `test/skeptic/agent.test.ts`. Count model calls with a scripted model whose turn
increments a counter.

Cover: a `commented-code` item passes as not applicable with zero searches and zero model calls; a
missing file blocks; a throwing search blocks; a decorated route handler blocks by rule with zero
model calls; a plain unused helper reaches the model, and passes when the model says "safe" and
blocks when it says "unsafe"; a check whose model throws returns `pass: false` and does not throw.

## Done when

`node --test test/skeptic/check.test.ts` passes, `npm test` passes and `npm run typecheck` passes.
