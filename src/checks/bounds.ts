import type { Check, CheckResult, Item } from "../contracts.ts";

export interface BoundsInput { item: Item; status: string; diff: string }
export interface BoundsLimits { maxDeletedLines: number }
export interface BoundsVerdict { pass: boolean; detail: string }

export interface BoundsDeps {
  changes(): Promise<{ status: string; diff: string }>;
  limits: BoundsLimits;
}

interface Line { n: number; text: string }
interface Hunks { removed: Line[]; added: number }

const HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;
const MODIFIED = new Set([" M", "M ", "MM"]);
const BLANK_MARGIN = 3;

function fail(detail: string): BoundsVerdict {
  return { pass: false, detail };
}

function unquote(path: string): string {
  return path.length >= 2 && path.startsWith('"') && path.endsWith('"') ? path.slice(1, -1) : path;
}

export function isTestFile(file: string): boolean {
  return (
    /(^|\/)tests?\//.test(file) ||
    /(^|\/)test_[^/]*\.py$/.test(file) ||
    /_test\.py$/.test(file) ||
    /(^|\/)conftest\.py$/.test(file)
  );
}

// Lines before the first hunk header are file headers; inside a hunk every
// "-" line is a removed line, even one whose text starts with "--".
function readHunks(diff: string): Hunks {
  const removed: Line[] = [];
  let added = 0;
  let oldLine = 0;
  let inHunk = false;
  for (const line of diff.split("\n")) {
    const header = HEADER.exec(line);
    if (header) {
      oldLine = Number(header[1]);
      inHunk = true;
      continue;
    }
    if (line.startsWith("diff --git ")) {
      inHunk = false;
      continue;
    }
    if (!inHunk) continue;
    if (line.startsWith("-")) {
      removed.push({ n: oldLine, text: line.slice(1) });
      oldLine++;
    } else if (line.startsWith("+")) {
      added++;
    } else if (line.startsWith(" ")) {
      oldLine++;
    }
  }
  return { removed, added };
}

function isBlank(text: string): boolean {
  return text.trim() === "";
}

function checkStatus(item: Item, status: string): BoundsVerdict | undefined {
  const lines = status.split("\n").filter((l) => l.trim() !== "");
  if (lines.length === 0) return fail("nothing changed");
  for (const line of lines) {
    const code = line.slice(0, 2);
    const path = unquote(line.slice(3));
    if (path !== item.file) return fail(`unexpected change to ${path} (status ${code.trim() || "?"})`);
    if (!MODIFIED.has(code)) return fail(`${path} is not a plain modification (status ${code})`);
  }
  return undefined;
}

function checkDeletionOnly(item: Item, hunks: Hunks, limits: BoundsLimits): BoundsVerdict {
  if (hunks.added > 0) return fail("a line was added");
  const lo = item.startLine;
  const hi = item.chore === "commented-code" ? item.endLine : item.startLine + limits.maxDeletedLines - 1;
  let nonBlank = 0;
  for (const { n, text } of hunks.removed) {
    const blank = isBlank(text);
    if (blank) {
      if (n < lo - BLANK_MARGIN || n > hi + BLANK_MARGIN) {
        return fail(`blank line ${n} is outside ${item.file}:${lo}-${hi}`);
      }
      continue;
    }
    if (n < lo || n > hi) return fail(`line ${n} is outside ${item.file}:${lo}-${hi}`);
    if (item.chore === "commented-code" && !text.trim().startsWith("#")) {
      return fail(`line ${n} is not a comment`);
    }
    nonBlank++;
  }
  if (nonBlank === 0) return fail("nothing was removed inside the flagged lines");
  if (hunks.removed.length > limits.maxDeletedLines) {
    return fail(`removed ${hunks.removed.length} lines, the limit is ${limits.maxDeletedLines}`);
  }
  return { pass: true, detail: removedDetail(item.file, hunks.removed) };
}

function removedDetail(file: string, removed: Line[]): string {
  const first = removed[0]?.n ?? 0;
  const last = removed[removed.length - 1]?.n ?? first;
  return `removed ${removed.length} lines in ${file}:${first}-${last}`;
}

export function checkBounds(input: BoundsInput, limits: BoundsLimits): BoundsVerdict {
  const { item, status, diff } = input;
  const statusFailure = checkStatus(item, status);
  if (statusFailure) return statusFailure;
  if (isTestFile(item.file)) return fail(`${item.file} is a test file`);

  const hunks = readHunks(diff);
  if (item.chore === "commented-code" || item.chore === "unused-code") {
    return checkDeletionOnly(item, hunks, limits);
  }

  const total = hunks.added + hunks.removed.length;
  if (total === 0) return fail("the diff has no changed lines");
  if (total > limits.maxDeletedLines) {
    return fail(`changed ${total} lines, the limit is ${limits.maxDeletedLines}`);
  }
  return { pass: true, detail: removedDetail(item.file, hunks.removed) };
}

export function boundsCheck(deps: BoundsDeps): Check {
  return {
    name: "in-bounds",
    async run(item: Item): Promise<CheckResult> {
      const { status, diff } = await deps.changes();
      const verdict = checkBounds({ item, status, diff }, deps.limits);
      return { check: "in-bounds", pass: verdict.pass, detail: verdict.detail, at: new Date().toISOString() };
    }
  };
}
