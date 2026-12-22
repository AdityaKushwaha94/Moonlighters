import { isAbsolute } from "node:path";
import { cleanEnv, exec } from "./exec.ts";
import type { Exec } from "./exec.ts";

export type TirionOutcome =
  | { kind: "completed"; exitCode: 0; result: unknown; seconds: number }
  | { kind: "refused"; exitCode: number | null; detail: string; seconds: number }
  | { kind: "connection-lost"; exitCode: 75; detail: string; seconds: number }
  | { kind: "timeout"; exitCode: number | null; detail: string; seconds: number };

export interface TirionOptions {
  bin: string;
  timeoutSeconds: number;
  maxModelRequests: number;
  envNames: string[];
  source?: Record<string, string | undefined>;
  graceMs?: number;
  exec?: Exec;
}

const FORBIDDEN_ENV = ["ANTHROPIC_BASE_URL", "SONAR_TOKEN", "GITHUB_TOKEN"];
const DEFAULT_GRACE_MS = 30000;

function lastChars(text: string, count: number): string {
  return text.length > count ? text.slice(text.length - count) : text;
}

export function tirionArgs(instructionFile: string, workingCopy: string, options: TirionOptions): string[] {
  if (!isAbsolute(instructionFile)) throw new Error(`tirion: instruction file must be absolute: ${instructionFile}`);
  if (!isAbsolute(workingCopy)) throw new Error(`tirion: working copy must be absolute: ${workingCopy}`);
  return [
    "--prompt",
    "@" + instructionFile,
    "-C",
    workingCopy,
    "--format",
    "result-json",
    "--prompt-permission-mode",
    "fail-on-ask",
    "--timeout",
    String(options.timeoutSeconds),
    "--max-model-requests",
    String(options.maxModelRequests),
    "--no-subagents",
  ];
}

export function tirionEnv(options: TirionOptions): Record<string, string> {
  for (const name of options.envNames) {
    if (FORBIDDEN_ENV.includes(name)) throw new Error(`tirion: ${name} must never reach Tirion`);
  }
  const source = options.source ?? process.env;
  const extra: Record<string, string> = {};
  for (const name of options.envNames) {
    const value = source[name];
    if (value !== undefined) extra[name] = value;
  }
  return cleanEnv(extra, source);
}

export async function runTirionOnce(
  instructionFile: string,
  workingCopy: string,
  options: TirionOptions,
): Promise<TirionOutcome> {
  const args = tirionArgs(instructionFile, workingCopy, options);
  const env = tirionEnv(options);
  const run = options.exec ?? exec;
  const timeoutMs = options.timeoutSeconds * 1000 + (options.graceMs ?? DEFAULT_GRACE_MS);

  let result;
  try {
    result = await run([options.bin, ...args], { cwd: workingCopy, env, timeoutMs });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { kind: "refused", exitCode: null, detail, seconds: 0 };
  }

  const detail = lastChars(result.stderr.trim() === "" ? result.stdout : result.stderr, 500);
  if (result.timedOut || result.code === 143) {
    return { kind: "timeout", exitCode: result.code, detail, seconds: result.seconds };
  }
  if (result.code === 0) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(result.stdout);
    } catch {
      parsed = { raw: lastChars(result.stdout, 2000) };
    }
    return { kind: "completed", exitCode: 0, result: parsed, seconds: result.seconds };
  }
  if (result.code === 75) {
    return { kind: "connection-lost", exitCode: 75, detail, seconds: result.seconds };
  }
  return { kind: "refused", exitCode: result.code, detail, seconds: result.seconds };
}

export async function runTirion(
  instructionFile: string,
  workingCopy: string,
  options: TirionOptions,
): Promise<TirionOutcome> {
  const first = await runTirionOnce(instructionFile, workingCopy, options);
  if (first.kind !== "connection-lost") return first;
  return runTirionOnce(instructionFile, workingCopy, options);
}
