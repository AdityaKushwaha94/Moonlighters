// The command behind `npm run night`: start the night run, or resume it after a kill.
import "./env.ts";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Crew } from "./crew.ts";
import { createRealCrew } from "./crew-real.ts";
import { createLogger, readLog } from "./log.ts";
import { loadBoard } from "./board.ts";
import { runNight } from "./loop.ts";
import { createPlanner } from "./planner.ts";
import { createStubCrew } from "./stubs.ts";

export interface NightArgs {
  crew: "stub" | "real";
  target: string;
  stateDir: string;
  items?: number;
  stepDelayMs?: number;
  planner: "fixed" | "agent";
  hours?: number;                 // length of the shift; with it the night waits out an empty queue
  model?: string;                 // set only with planner "agent", from OMEGA_MODEL
}

const USAGE = "usage: npm run night -- --crew <stub|real> [--target <path>] [--state-dir <path>] [--items <n>] [--step-delay-ms <n>] [--planner <fixed|agent>] [--hours <n>]";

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

  const rawHours = values.get("hours");
  const hours = rawHours === undefined ? undefined : Number(rawHours);
  if (hours !== undefined && !(Number.isFinite(hours) && hours > 0)) {
    throw new Error(`--hours must be a number above zero, got ${rawHours}\n${USAGE}`);
  }

  const planner = values.get("planner") ?? "fixed";
  if (planner !== "fixed" && planner !== "agent") throw new Error(`--planner must be fixed or agent\n${USAGE}`);
  // An empty value counts as missing: .env.example ships OMEGA_MODEL with nothing after the "=".
  const model = planner === "agent" ? env["OMEGA_MODEL"]?.trim() : undefined;
  if (planner === "agent" && !model) throw new Error("--planner agent needs the OMEGA_MODEL environment variable, as <provider>:<model>");

  return {
    crew,
    target: resolve(values.get("target") ?? env["JANITOR_TARGET_PATH"] ?? "."),
    stateDir: resolve(values.get("state-dir") ?? "state"),
    ...(items === undefined ? {} : { items }),
    ...(stepDelayMs === undefined ? {} : { stepDelayMs }),
    planner,
    ...(hours === undefined ? {} : { hours }),
    ...(model === undefined ? {} : { model })
  };
}

/**
 * When the shift ends. It starts at the first event in the run log, or at `now` when there is no
 * log yet, so a restart after a kill keeps the same end.
 */
export function shiftEnd(stateDir: string, hours: number, now: Date): Date {
  const first = readLog(stateDir)[0];
  const parsed = first === undefined ? Number.NaN : new Date(first.at).getTime();
  const start = Number.isNaN(parsed) ? now.getTime() : parsed;
  return new Date(start + hours * 3_600_000);
}

export function crewFor(args: NightArgs, env: Record<string, string | undefined>): Crew {
  if (args.crew === "real") return createRealCrew(env, args.target);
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
    crew = crewFor(args, process.env);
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
    const { model } = args;
    const result = await runNight({
      stateDir: args.stateDir,
      targetRoot: args.target,
      crew,
      ...(args.hours === undefined ? {} : { until: shiftEnd(args.stateDir, args.hours, new Date()) }),
      ...(model === undefined ? {} : { planner: (logger) => createPlanner({ model, logger }) })
    });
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
