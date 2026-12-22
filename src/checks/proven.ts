import type { Check, CheckResult, Item, RunContext, Scout } from "../contracts.ts";
import type { Exec, ExecResult } from "../fix/exec.ts";

export interface ProvenDeps {
  targetRoot: string;                               // already checked by safeRoot
  scouts: Scout[];                                  // the same finders that produced the items
  exec: Exec;                                       // from ../fix/exec.ts
  commands: { formatCheck: string[]; lint: string[]; test: string[] };   // "{file}" becomes item.file
  testTimeoutMs: number;
  knownFailures?: string[];                         // test ids that fail on untouched code
}

type Step = "scout" | "format" | "lint" | "tests";
type Verdict = { pass: boolean; detail: string };

const failed = (detail: string): Verdict => ({ pass: false, detail });

const TAIL_CHARS = 300;
const MAX_NAMED_FAILURES = 3;
const FAILED_PREFIX = "FAILED ";

function tail(result: ExecResult): string {
  const text = `${result.stdout}${result.stderr}`.trim();
  return text.length > TAIL_CHARS ? text.slice(-TAIL_CHARS) : text;
}

function failedIds(result: ExecResult): string[] {
  const ids: string[] = [];
  for (const line of `${result.stdout}\n${result.stderr}`.split("\n")) {
    if (!line.startsWith(FAILED_PREFIX)) continue;
    const id = line.slice(FAILED_PREFIX.length).trim().split(/\s/)[0];
    if (id) ids.push(id);
  }
  return ids;
}

function substitute(command: string[], file: string): string[] {
  return command.map((part) => part.replaceAll("{file}", file));
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function stillFound(item: Item, found: Item[]): Item | undefined {
  if (item.chore === "unused-code" && item.symbol !== undefined) {
    return found.find((f) => f.file === item.file && f.symbol === item.symbol);
  }
  return found.find((f) => f.id === item.id);
}

export function provenCheck(deps: ProvenDeps): Check {
  const known = new Set(deps.knownFailures ?? []);

  async function prove(item: Item, step: (s: Step, ok: boolean, started: number) => void): Promise<Verdict> {
    const started = Date.now();
    const scout = deps.scouts.find((s) => s.chore === item.chore);
    if (scout) {
      const stepStarted = Date.now();
      const found = await scout.find(deps.targetRoot);
      const hit = stillFound(item, found);
      step("scout", hit === undefined, stepStarted);
      if (hit) return failed(`${hit.source.tool} still reports ${hit.file}:${hit.startLine}`);
    }

    for (const [name, command] of [["format", deps.commands.formatCheck], ["lint", deps.commands.lint]] as const) {
      const stepStarted = Date.now();
      const argv = substitute(command, item.file);
      const result = await deps.exec(argv, { cwd: deps.targetRoot });
      const ok = result.code === 0;
      step(name, ok, stepStarted);
      if (!ok) return failed(`${argv.slice(0, 2).join(" ")} failed: ${tail(result)}`);
    }

    const stepStarted = Date.now();
    const result = await deps.exec(substitute(deps.commands.test, item.file), {
      cwd: deps.targetRoot,
      timeoutMs: deps.testTimeoutMs
    });
    let ignored = 0;
    let failure: string | undefined;
    if (result.timedOut) {
      failure = `tests timed out after ${Math.round(deps.testTimeoutMs / 1000)} s`;
    } else if (result.code !== 0) {
      const ids = failedIds(result);
      if (ids.length > 0 && ids.every((id) => known.has(id))) {
        ignored = ids.length;
      } else if (ids.length > 0) {
        failure = `tests failed: ${ids.slice(0, MAX_NAMED_FAILURES).join(", ")}`;
      } else {
        failure = `tests failed: ${tail(result)}`;
      }
    }
    step("tests", failure === undefined, stepStarted);
    if (failure) return failed(failure);

    const seconds = Math.round((Date.now() - started) / 1000);
    const detail = ignored > 0
      ? `finding gone; format and lint pass; tests pass except ${ignored} known failures, in ${seconds} s`
      : `finding gone; format, lint and tests pass in ${seconds} s`;
    return { pass: true, detail };
  }

  return {
    name: "proven",
    async run(item: Item, ctx: RunContext): Promise<CheckResult> {
      const step = (s: Step, ok: boolean, started: number): void => {
        ctx.log({
          at: new Date().toISOString(),
          runId: "",
          kind: "proof.step",
          itemId: item.id,
          data: { step: s, ok, seconds: (Date.now() - started) / 1000 }
        });
      };
      let verdict: Verdict;
      try {
        verdict = await prove(item, step);
      } catch (error) {
        verdict = failed(`proof error: ${message(error)}`);
      }
      return { check: "proven", pass: verdict.pass, detail: verdict.detail, at: new Date().toISOString() };
    }
  };
}
