# Skeptic task 01: the plain-code rules

Read `AGENTS.md` (hard rules and "The six checks") and `src/contracts.ts`. Do not read
`node_modules`; this task uses no library.

Write `src/skeptic/rules.ts` and `test/skeptic/rules.test.ts`. Do not change any other file.
Imports of our files use the `.ts` extension. No enums, no parameter properties.

## Why

The Skeptic is check 3 ("doubted") for `unused-code` items. It can only block. Before any model is
asked, these plain rules block the cases where code is clearly alive. Every rule that matches saves
a model call and cannot be talked round by text in the code.

## Exports

```ts
import type { Item } from "../contracts.ts";

export interface TextHit { file: string; line: number; text: string }   // line is 1-based

export interface Evidence {
  item: Item;            // item.file, item.startLine, item.endLine (1-based, inclusive), item.symbol
  fileLines: string[];   // the whole file, split on "\n"; fileLines[0] is line 1
  hits: TextHit[];       // every text hit for item.symbol across the target
}

/** The reason to block, or undefined if no rule matches. Pure; never throws. */
export function blockReason(evidence: Evidence): string | undefined;

/** The definition's own lines, startLine..endLine. Empty array if the range is invalid. */
export function definitionLines(evidence: Evidence): string[];
```

## Rules, checked in this order; the first match wins

1. **missing evidence**: `item.symbol` is missing or empty, `fileLines` is empty, or the range is
   invalid (`startLine < 1`, `endLine < startLine`, or `endLine > fileLines.length`).
   Reason: `missing evidence: <what is missing>`.
2. **dunder**: the symbol matches `/^__.+__$/`. Reason: `rule dunder: <symbol> is a special method`.
3. **export**: `item.file` ends with `__init__.py`, or any line of the file contains `__all__` and
   the file contains the symbol in quotes (`"<symbol>"` or `'<symbol>'`).
   Reason: `rule export: <symbol> is exported from <file>`.
4. **decorator**: the symbol is registered by a decorator. Block if any of:
   - a line from `startLine` up to and including the first line whose trimmed text starts with
     `def `, `async def ` or `class ` starts (trimmed) with `@`;
   - walking upward from `startLine - 1`, skipping blank lines, the first non-blank line starts
     (trimmed) with `@`;
   - that first non-blank line ends with `)` or `,`, and a line starting (trimmed) with `@` appears
     above it before any line starting with `def `, `async def ` or `class ` (a decorator call
     spread over several lines).
   Reason: `rule decorator: <symbol> is registered by <the decorator line, trimmed>`.
5. **reference**: any hit that is not inside the definition itself. A hit is inside the definition
   only if `hit.file === item.file` and `startLine <= hit.line <= endLine`.
   Reason: `rule reference: <symbol> appears at <file>:<line>` (the first such hit).

Truncate every reason to 300 characters.

## Tests, with no network

Build items with `stubItem(n, overrides)` from `../../src/engine/stubs.ts`, setting
`chore: "unused-code"`, `symbol`, `file`, `startLine`, `endLine`. Use small inline Python sources.

Cover: each rule 1 to 5 blocks with the reason prefix above; the multi-line decorator case
(`@router.get(` on one line, `"/x",` on the next, `)` on the next, then `def`); a hit inside the
definition alone does not block; a plain unused helper with no decorator, no export and only its
own definition hit returns `undefined`; rule order (a dunder that is also referenced reports
`dunder`); `definitionLines` returns the right slice and `[]` for an invalid range.

## Done when

`node --test test/skeptic/rules.test.ts` passes and `npm run typecheck` passes.
