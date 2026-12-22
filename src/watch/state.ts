// What the live view shows: a read-only summary of a run, worked out from its board and its log.
// It is built while the engine is writing both, so a missing or half-written file is normal here.
import type { Board, Item, ItemStatus, LogEvent } from "../contracts.ts";
import { loadBoard } from "../engine/board.ts";
import { STEP_ORDER, type StepId } from "../engine/crew.ts";
import { readLogDetailed } from "../engine/log.ts";

export interface WatchStep {
  step: StepId;                         // in STEP_ORDER
  state: "waiting" | "running" | "done" | "failed";
  detail: string | null;                // the check's detail, when there is one
}

export interface MapEntry {
  id: string;
  file: string;
  chore: string;
  state: "queued" | "running" | "merged" | "saved" | "skipped" | "undone" | "reported";   // saved: skipped at "doubted"
}

export type WorkerName = "Scout" | "Planner" | "Skeptic" | "Tirion" | "Checker" | "SonarQube" | "Merger";

export interface CrewMember {
  name: WorkerName;
  role: string;
  state: "active" | "idle";
  line: string | null;                  // its most recent result, in plain words
}

export interface WatchState {
  generatedAt: string;                  // ISO 8601
  runId: string | null;
  target: string | null;
  startedAt: string | null;             // first event
  lastEventAt: string | null;
  lastHeartbeatAt: string | null;
  secondsSinceLastEvent: number | null;
  status: "waiting" | "running" | "stalled" | "finished";
  longestGapSeconds: number;            // between two consecutive events
  streak: { currentSeconds: number; bestSeconds: number; goalSeconds: number };   // stretches with no long gap
  damagedLines: number;
  processes: { started: number; resumed: number; crew: string | null; pid: number | null };
  counts: Record<ItemStatus, number>;
  total: number;
  savedBySkeptic: number;               // item.skipped events whose data.step is "doubted"
  byChore: Record<string, Record<ItemStatus, number>>;
  map: MapEntry[];                      // every item, in board order
  crew: CrewMember[];                   // always the seven workers, in order
  current: {
    id: string; chore: string; file: string; startLine: number; endLine: number;
    symbol: string | null; attempts: number; step: StepId | null; stepStartedAt: string | null;
    stepSeconds: number | null;         // null when no step is running
  } | null;
  steps: WatchStep[];                   // always the eight steps, for the current item
  planner: { chosen: number; fallback: number; lastReason: string | null };
  throughput: { finished: number; perHour: number | null; etaMinutes: number | null };
  recentItems: {                        // the most recently finished fix items, newest first
    id: string; chore: string; file: string; status: ItemStatus;
    reason: string | null; commit: string | null; step: string | null; at: string;
  }[];
  recentEvents: { at: string; kind: string; itemId: string | null; text: string }[];   // newest first
}

const STALLED_AFTER_SECONDS = 150;      // the heartbeat is every 60 seconds
const STREAK_GAP_SECONDS = 150;         // a longer silence ends a streak
const STREAK_GOAL_SECONDS = 21_600;     // the hackathon asks for six hours in a row
const MIN_HOURS_FOR_RATE = 5 / 60;
const MAX_TEXT = 200;
const MAX_ITEMS = 15;
const MAX_EVENTS = 40;
const MAX_MAP_FILE = 120;
const MAX_CREW_LINE = 160;
const MAX_COMMIT = 12;

const CREW: readonly { name: WorkerName; role: string }[] = [
  { name: "Scout", role: "finds work" },
  { name: "Planner", role: "chooses" },
  { name: "Skeptic", role: "doubts" },
  { name: "Tirion", role: "makes the change" },
  { name: "Checker", role: "proves it" },
  { name: "SonarQube", role: "judges" },
  { name: "Merger", role: "merges or undoes" }
];

const WORKER_OF: Record<StepId, WorkerName> = {
  found: "Checker",
  allowed: "Checker",
  doubted: "Skeptic",
  remove: "Tirion",
  "in-bounds": "Checker",
  proven: "Checker",
  judged: "SonarQube",
  merge: "Merger"
};

const FINISHED_AS: ReadonlyMap<string, ItemStatus> = new Map([
  ["item.merged", "merged"],
  ["item.skipped", "skipped"],
  ["item.undone", "undone"]
]);

const cut = (text: string, max: number = MAX_TEXT): string => text.slice(0, max);
const textOf = (value: unknown): string | null => (typeof value === "string" ? cut(value) : null);
const stepOf = (value: unknown): StepId | undefined => STEP_ORDER.find((step) => step === value);
const noCounts = (): Record<ItemStatus, number> =>
  ({ queued: 0, in_progress: 0, merged: 0, undone: 0, skipped: 0, reported: 0 });

/** The board, or undefined when there is none or it cannot be read as one. */
function readBoard(stateDir: string): Board | undefined {
  try {
    return loadBoard(stateDir);
  } catch {
    return undefined;
  }
}

/** A line can be valid JSON and still not be an event. Such a line counts as damaged. */
const isEvent = (event: LogEvent | null): boolean =>
  typeof event?.kind === "string" && !Number.isNaN(Date.parse(event.at));

/** A worker's most recent result in plain words, or undefined when the event is not one. */
function resultOf({ kind, data }: LogEvent): { name: WorkerName; line: string } | undefined {
  switch (kind) {
    case "scout.finished":
      return { name: "Scout", line: `found ${Number(data?.found ?? 0)} ${textOf(data?.chore) ?? "chores"}` };
    case "scout.failed":
      return { name: "Scout", line: `${textOf(data?.chore) ?? "a"} scout failed${after(data?.error)}` };
    case "plan.changed":
      return { name: "Scout", line: `found ${Array.isArray(data?.added) ? data.added.length : 0} more after a merge` };
    case "plan.chosen":
      return { name: "Planner", line: textOf(data?.reason) ?? `chose ${textOf(data?.chosen) ?? "an item"}` };
    case "plan.fallback":
      return { name: "Planner", line: `used the fixed order${after(data?.why)}` };
    case "tirion.finished": {
      const seconds = typeof data?.seconds === "number" ? ` in ${Math.round(data.seconds)} s` : "";
      return { name: "Tirion", line: `${textOf(data?.outcome) ?? "finished"}${seconds}` };
    }
    case "check.finished": return checkResultOf(data);
    case "item.merged": {
      const commit = textOf(data?.commit);
      return { name: "Merger", line: commit === null ? "merged" : `merged as ${cut(commit, MAX_COMMIT)}` };
    }
    case "item.undone": return { name: "Merger", line: `undid the change${after(data?.reason)}` };
    default: return undefined;
  }
}

function checkResultOf(data: LogEvent["data"]): ReturnType<typeof resultOf> {
  const step = stepOf(data?.check);
  if (step === undefined) return undefined;
  const name = WORKER_OF[step];
  const passed = data?.pass === true;
  const detail = after(data?.detail);
  if (name === "Skeptic") return { name, line: `${passed ? "safe" : "blocked"}${detail}` };
  const verdict = passed ? "passed" : "failed";
  return { name, line: `${name === "Checker" ? `${step} ` : ""}${verdict}${detail}` };
}

/** Everything one pass over the log collects. */
class Tally {
  readonly #currentId: string | undefined;
  #previousMs: number | undefined;
  #streakStartMs = 0;
  #streakMs = 0;
  #bestStreakMs = 0;
  /** What the run as a whole is doing. Null before it starts and once it has stopped. */
  #phase: "scouting" | "choosing" | "working" | null = null;
  readonly #lines = new Map<WorkerName, string>();
  readonly savedIds = new Set<string>();
  longestGapMs = 0;
  lastHeartbeatAt: string | null = null;
  runFinished = false;
  readonly processes: WatchState["processes"] = { started: 0, resumed: 0, crew: null, pid: null };
  readonly planner: WatchState["planner"] = { chosen: 0, fallback: 0, lastReason: null };
  savedBySkeptic = 0;
  readonly finishedItems: LogEvent[] = [];
  // The current item only:
  step: StepId | null = null;
  stepStartedAt: string | null = null;
  readonly results = new Map<StepId, Omit<WatchStep, "step">>();

  constructor(currentId: string | undefined) {
    this.#currentId = currentId;
  }

  add(event: LogEvent): void {
    const time = Date.parse(event.at);
    const gapMs = time - (this.#previousMs ?? time);
    this.longestGapMs = Math.max(this.longestGapMs, gapMs);
    if (this.#previousMs === undefined || gapMs > STREAK_GAP_SECONDS * 1000) this.#streakStartMs = time;
    this.#streakMs = Math.max(0, time - this.#streakStartMs);
    this.#bestStreakMs = Math.max(this.#bestStreakMs, this.#streakMs);
    this.#previousMs = time;

    if (FINISHED_AS.has(event.kind)) {
      this.finishedItems.push(event);
      if (event.kind === "item.skipped" && event.data?.step === "doubted") {
        this.savedBySkeptic += 1;
        if (event.itemId !== undefined) this.savedIds.add(event.itemId);
      }
    }
    this.#addRunEvent(event);
    this.#addPhase(event);
    this.#addResult(event);
    if (this.#currentId !== undefined && event.itemId === this.#currentId) this.#addCurrentItemEvent(event);
  }

  #addRunEvent({ kind, at, data }: LogEvent): void {
    switch (kind) {
      case "heartbeat":
        this.lastHeartbeatAt = at;
        break;
      case "process.started":
        this.runFinished = false;
        this.processes.started += 1;
        this.processes.crew = textOf(data?.crew);
        this.processes.pid = typeof data?.pid === "number" ? data.pid : null;
        break;
      case "process.resumed":
        this.processes.resumed += 1;
        break;
      case "run.finished":
        this.runFinished = true;
        break;
      case "plan.chosen":
        this.planner.chosen += 1;
        this.planner.lastReason = textOf(data?.reason);
        break;
      case "plan.fallback":
        this.planner.fallback += 1;
        break;
    }
  }

  #addPhase({ kind, data }: LogEvent): void {
    switch (kind) {
      case "process.started":
        this.#phase = data?.resumed === true ? "choosing" : "scouting";
        break;
      case "board.created":
      case "item.merged":
      case "item.skipped":
      case "item.undone":
        this.#phase = "choosing";
        break;
      case "process.resumed":
      case "item.started":
      case "step.started":
        this.#phase = "working";
        break;
      case "process.stopped":
      case "run.finished":
        this.#phase = null;
        break;
    }
  }

  #addResult(event: LogEvent): void {
    const result = resultOf(event);
    if (result !== undefined) {
      this.#lines.set(result.name, result.line);
    } else if (event.kind === "step.finished" && event.data?.step === "remove" && !this.#lines.has("Tirion")) {
      this.#lines.set("Tirion", "change made");   // a crew that does not log tirion.finished, such as the stub
    }
  }

  #addCurrentItemEvent({ kind, at, data }: LogEvent): void {
    if (kind === "item.started") {
      this.step = null;
      this.stepStartedAt = null;
      this.results.clear();
      return;
    }
    const step = stepOf(kind === "check.finished" ? data?.check : data?.step);
    if (step === undefined) return;
    if (kind === "step.started") {
      this.step = step;
      this.stepStartedAt = at;
      this.results.delete(step);        // a step that was in flight at a kill runs again
    } else if (kind === "check.finished") {
      this.results.set(step, { state: data?.pass === true ? "done" : "failed", detail: textOf(data?.detail) });
    } else if (kind === "step.finished") {
      this.results.set(step, { state: "done", detail: null });
    }
  }

  streak(): WatchState["streak"] {
    return {
      currentSeconds: this.#streakMs / 1000,
      bestSeconds: this.#bestStreakMs / 1000,
      goalSeconds: STREAK_GOAL_SECONDS
    };
  }

  /** The step that has started and has no result yet. */
  runningStep(): StepId | null {
    return this.step === null || this.results.has(this.step) ? null : this.step;
  }

  crew(queued: number): CrewMember[] {
    const active = this.#activeWorker(queued);
    return CREW.map(({ name, role }) => {
      const line = this.#lines.get(name);
      return {
        name,
        role,
        state: name === active ? "active" : "idle",
        line: line === undefined ? null : cut(line.replace(/\s+/g, " "), MAX_CREW_LINE)
      };
    });
  }

  #activeWorker(queued: number): WorkerName | undefined {
    if (this.#phase === "scouting") return "Scout";
    if (this.#phase === "choosing") return queued > 0 ? "Planner" : undefined;
    const step = this.#phase === "working" ? this.runningStep() : null;
    return step === null ? undefined : WORKER_OF[step];
  }

  steps(): WatchStep[] {
    return STEP_ORDER.map((step) => ({
      step,
      ...(this.results.get(step) ?? { state: step === this.step ? "running" : "waiting", detail: null })
    }));
  }
}

function boardCounts(items: readonly Item[]): Pick<WatchState, "counts" | "total" | "byChore"> {
  const counts = noCounts();
  const byChore: WatchState["byChore"] = {};
  for (const { chore, status } of items) {
    counts[status] += 1;
    const ofChore = (byChore[cut(chore)] ??= noCounts());
    ofChore[status] += 1;
  }
  return { counts, total: items.length, byChore };
}

function mapOf(items: readonly Item[], savedIds: ReadonlySet<string>): MapEntry[] {
  const stateOf = ({ id, status }: Item): MapEntry["state"] => {
    if (status === "in_progress") return "running";
    return status === "skipped" && savedIds.has(id) ? "saved" : status;
  };
  return items.map((item) => ({
    id: cut(item.id),
    file: cut(item.file, MAX_MAP_FILE),
    chore: cut(item.chore),
    state: stateOf(item)
  }));
}

function currentOf(item: Item | undefined, tally: Tally, now: Date): WatchState["current"] {
  if (item === undefined) return null;
  const runningSince = tally.runningStep() === null ? null : tally.stepStartedAt;
  return {
    id: cut(item.id),
    chore: cut(item.chore),
    file: cut(item.file),
    startLine: item.startLine,
    endLine: item.endLine,
    symbol: textOf(item.symbol),
    attempts: item.attempts,
    step: tally.step,
    stepStartedAt: tally.stepStartedAt,
    stepSeconds: runningSince === null ? null : Math.max(0, now.getTime() - Date.parse(runningSince)) / 1000
  };
}

function recentItemsOf(finished: readonly LogEvent[], items: readonly Item[]): WatchState["recentItems"] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const recent: WatchState["recentItems"] = [];
  for (const { kind, itemId, at, data } of finished.toReversed()) {
    if (recent.length === MAX_ITEMS) break;
    const item = byId.get(itemId ?? "");
    const status = FINISHED_AS.get(kind);
    if (item === undefined || status === undefined) continue;
    recent.push({
      id: cut(item.id),
      chore: cut(item.chore),
      file: cut(item.file),
      status,
      reason: textOf(data?.reason),
      commit: textOf(data?.commit),
      step: textOf(data?.step),
      at
    });
  }
  return recent;
}

function throughputOf(finished: number, hours: number, queued: number | undefined): WatchState["throughput"] {
  const perHour = hours < MIN_HOURS_FOR_RATE ? null : finished / hours;
  const etaMinutes = perHour === null || perHour === 0 || queued === undefined ? null : (queued / perHour) * 60;
  return { finished, perHour, etaMinutes };
}

/** ": <value>" when there is a value, so a missing field never prints as "undefined". */
const after = (value: unknown): string => {
  const text = textOf(value);
  return text === null || text === "" ? "" : `: ${text}`;
};

function describe({ kind, itemId, data }: LogEvent): string {
  const item = textOf(itemId) ?? "item";
  switch (kind) {
    case "process.started": return `process started${data?.resumed === true ? " (resumed)" : ""}`;
    case "process.resumed": return `resumed ${item} from ${textOf(data?.from) ?? "its last step"}`;
    case "process.stopped": return `process stopped${after(data?.signal)}`;
    case "scout.finished": return `scout ${textOf(data?.chore) ?? "?"} found ${Number(data?.found ?? 0)}`;
    case "scout.failed": return `scout ${textOf(data?.chore) ?? "?"} failed${after(data?.error)}`;
    case "board.created": return "board created";
    case "plan.chosen": return `Planner chose ${textOf(data?.chosen) ?? "?"}${after(data?.reason)}`;
    case "plan.fallback": return `Planner fell back to ${textOf(data?.chosen) ?? "the fixed order"}${after(data?.why)}`;
    case "plan.changed": return `plan changed: ${Array.isArray(data?.added) ? data.added.length : 0} added by ${item}`;
    case "item.started": return `started ${item}`;
    case "step.started": return `step ${textOf(data?.step) ?? "?"} started`;
    case "step.finished": return `step ${textOf(data?.step) ?? "?"} finished`;
    case "check.finished":
      return `check ${textOf(data?.check) ?? "?"} ${data?.pass === true ? "passed" : "failed"}${after(data?.detail)}`;
    case "item.merged": return `merged ${item}`;
    case "item.skipped": return `skipped ${item}${after(data?.reason)}`;
    case "item.undone": return `undone ${item}${after(data?.reason)}`;
    case "rescan.failed": return `rescan failed${after(data?.error)}`;
    case "undo.failed": return `undo failed${after(data?.error)}`;
    case "resume.failed": return `resume failed${after(data?.error)}`;
    case "run.finished": return `run finished${after(data?.stoppedBy)}`;
    default: return kind;               // "heartbeat", and any kind added later
  }
}

const recentEventsOf = (events: readonly LogEvent[]): WatchState["recentEvents"] =>
  events.slice(-MAX_EVENTS).reverse().map((event) => ({
    at: event.at,
    kind: cut(event.kind),
    itemId: textOf(event.itemId),
    text: cut(describe(event).replace(/\s+/g, " "))
  }));

function statusOf(secondsSinceLastEvent: number | null, runFinished: boolean): WatchState["status"] {
  if (secondsSinceLastEvent === null) return "waiting";
  if (runFinished) return "finished";
  return secondsSinceLastEvent <= STALLED_AFTER_SECONDS ? "running" : "stalled";
}

export function buildWatchState(stateDir: string, now: Date = new Date()): WatchState {
  // The board first: the log is then at least as new, so the current item's events are in it.
  const board = readBoard(stateDir);
  const log = readLogDetailed(stateDir);
  const events = log.events.filter(isEvent);

  const items = board?.items ?? [];
  const currentItem = items.find((item) => item.id === board?.currentItemId);
  const tally = new Tally(currentItem?.id);
  for (const event of events) tally.add(event);

  const first = events[0];
  const last = events.at(-1);
  const hours = first === undefined || last === undefined ? 0 : (Date.parse(last.at) - Date.parse(first.at)) / 3_600_000;
  const secondsSinceLastEvent = last === undefined ? null : Math.max(0, now.getTime() - Date.parse(last.at)) / 1000;
  const onBoard = boardCounts(items);

  return {
    generatedAt: now.toISOString(),
    runId: textOf(board?.runId ?? last?.runId),   // the log has it while the scouts are still running
    target: textOf(board?.target?.path),
    startedAt: first?.at ?? null,
    lastEventAt: last?.at ?? null,
    lastHeartbeatAt: tally.lastHeartbeatAt,
    secondsSinceLastEvent,
    status: statusOf(secondsSinceLastEvent, tally.runFinished),
    longestGapSeconds: tally.longestGapMs / 1000,
    streak: tally.streak(),
    damagedLines: log.damagedLines.length + log.events.length - events.length,
    processes: tally.processes,
    ...onBoard,
    savedBySkeptic: tally.savedBySkeptic,
    map: mapOf(items, tally.savedIds),
    crew: tally.crew(onBoard.counts.queued),
    current: currentOf(currentItem, tally, now),
    steps: tally.steps(),
    planner: tally.planner,
    throughput: throughputOf(tally.finishedItems.length, hours, board === undefined ? undefined : onBoard.counts.queued),
    recentItems: recentItemsOf(tally.finishedItems, items),
    recentEvents: recentEventsOf(events)
  };
}
