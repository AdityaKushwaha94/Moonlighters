// The command behind `npm run night`: start the night run, or resume it after a kill.
import "./env.ts";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Crew } from "./crew.ts";
import { createLogger } from "./log.ts";
import { loadBoard } from "./board.ts";
import { runNight } from "./loop.ts";
import { createStubCrew } from "./stubs.ts";

export interface NightArgs {
  crew: "stub" | "real";
  target: string;
  stateDir: string;
  items?: number;
  stepDelayMs?: number;
}

const USAGE = "usage: npm run night -- --crew <stub|real> [--target <path>] [--state-dir <path>] [--items <n>] [--step-delay-ms <n>]";

export function parseNightArgs(argv: readonly string[], env: Record<string, string | undefined>): NightArgs {
  const values = new Map<string, string>();
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index];
    const value = argv[index + 1];
    if (flag === undefined || !flag.startsWith("--") || value === undefined) throw new Error(USAGE);
    values.set(flag.slice(2), value);
  }

  const crew = values.get("crew");
  if (crew !== "stub" && crew !== "real") throw new Error(`--crew must be stub or real\n${USAGE}`);

  const number = (flag: string): number | undefined => {
    const raw = values.get(flag);
    if (raw === undefined) return undefined;
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 0) throw new Error(`--${flag} must be a whole number, got ${raw}`);
    return parsed;
  };
  const items = number("items");
  const stepDelayMs = number("step-delay-ms");

  return {
    crew,
    target: resolve(values.get("target") ?? env["JANITOR_TARGET_PATH"] ?? "."),
    stateDir: resolve(values.get("state-dir") ?? "state"),
    ...(items === undefined ? {} : { items }),
    ...(stepDelayMs === undefined ? {} : { stepDelayMs })
  };
}

export function crewFor(args: NightArgs): Crew {
  if (args.crew === "real") throw new Error("the real crew is wired in at the checkpoint; use --crew stub until then");
  return createStubCrew({
    ...(args.items === undefined ? {} : { items: args.items }),
    ...(args.stepDelayMs === undefined ? {} : { stepDelayMs: args.stepDelayMs })
  });
}

async function main(): Promise<void> {
  let args: NightArgs;
  let crew: Crew;
  try {
    args = parseNightArgs(process.argv.slice(2), process.env);
    crew = crewFor(args);
  } catch (error) {
    console.error((error as Error).message);
    process.exit(2);
  }

  for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143]] as const) {
    process.once(signal, () => {
      const runId = loadBoard(args.stateDir)?.runId ?? "unknown";
      createLogger({ stateDir: args.stateDir, runId }).log({ kind: "process.stopped", data: { signal, pid: process.pid } });
      process.exit(code);
    });
  }

  try {
    const result = await runNight({ stateDir: args.stateDir, targetRoot: args.target, crew });
    console.log(`night run ${result.runId} finished (${result.stoppedBy}): ${JSON.stringify(result.counts)}`);
    process.exit(0);
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
