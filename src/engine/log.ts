// The run log: append-only JSONL, one event per line. A heartbeat every minute proves the run
// was alive and unattended for the whole night.
import { appendFileSync, closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync } from "node:fs";
import { join } from "node:path";
import type { LogEvent } from "../contracts.ts";
import type { Clock } from "./board.ts";

export type LogInput = Pick<LogEvent, "kind"> & Partial<Pick<LogEvent, "itemId" | "data">>;

export interface Logger {
  log(event: LogInput): void;
  startHeartbeat(intervalMs?: number, extra?: () => Record<string, unknown>): void;
  stop(): void;
}

export interface LoggerOptions {
  stateDir: string;
  runId: string;
  clock?: Clock;
}

export const logPath = (stateDir: string): string => join(stateDir, "run.log.jsonl");

export function createLogger({ stateDir, runId, clock = () => new Date() }: LoggerOptions): Logger {
  mkdirSync(stateDir, { recursive: true });
  const path = logPath(stateDir);
  // A kill can cut the last line short. Close it, so the next event starts on a line of its own.
  if (!endsWithNewline(path)) appendFileSync(path, "\n");
  const startedAt = clock().getTime();
  let timer: NodeJS.Timeout | undefined;

  const log = (event: LogInput): void => {
    const line: LogEvent = {
      at: clock().toISOString(),
      runId,
      kind: event.kind,
      ...(event.itemId === undefined ? {} : { itemId: event.itemId }),
      ...(event.data === undefined ? {} : { data: event.data })
    };
    appendFileSync(path, `${JSON.stringify(line)}\n`);
  };

  const beat = (extra?: () => Record<string, unknown>): void => {
    log({
      kind: "heartbeat",
      data: {
        pid: process.pid,
        uptimeSeconds: Math.round((clock().getTime() - startedAt) / 1000),
        ...extra?.()
      }
    });
  };

  return {
    log,
    startHeartbeat(intervalMs = 60_000, extra) {
      if (timer !== undefined) clearInterval(timer);
      beat(extra);
      timer = setInterval(() => beat(extra), intervalMs);
    },
    stop() {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
    }
  };
}

function endsWithNewline(path: string): boolean {
  if (!existsSync(path)) return true;
  const fd = openSync(path, "r");
  try {
    const { size } = fstatSync(fd);
    if (size === 0) return true;
    const last = Buffer.alloc(1);
    readSync(fd, last, 0, 1, size - 1);
    return last.toString() === "\n";
  } finally {
    closeSync(fd);
  }
}

export interface LogReadResult {
  events: LogEvent[];
  damagedLines: number[];   // 1-based line numbers that could not be parsed
}

/**
 * Reads the log and reports which lines could not be parsed. A kill can cut a line short, so a
 * damaged line is expected now and then; it is skipped, never repaired, and never hidden.
 */
export function readLogDetailed(stateDir: string): LogReadResult {
  const path = logPath(stateDir);
  const events: LogEvent[] = [];
  const damagedLines: number[] = [];
  if (!existsSync(path)) return { events, damagedLines };
  readFileSync(path, "utf8").split("\n").forEach((line, index) => {
    if (line.trim() === "") return;
    try {
      events.push(JSON.parse(line) as LogEvent);
    } catch {
      damagedLines.push(index + 1);
    }
  });
  return { events, damagedLines };
}

export const readLog = (stateDir: string): LogEvent[] => readLogDetailed(stateDir).events;
