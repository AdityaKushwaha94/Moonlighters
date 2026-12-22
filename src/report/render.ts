// The morning report: Markdown rendered from the run log and the board. Pure: no file, clock,
// network or model. Every number comes from the events or the board; a missing one is printed as
// "not measured", never guessed.
import type { Board, Item, LogEvent } from "../contracts.ts";
import { counts } from "../engine/board.ts";

export interface ReportInput {
  events: LogEvent[];
  damagedLines: number;
  board: Board;
}

const NOT_MEASURED = "not measured";
const LIST_LIMIT = 10;
const SEVERITIES = ["BLOCKER", "CRITICAL", "MAJOR", "MINOR", "INFO"] as const;

const IST = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true
});

/** `22 Dec, 7:33 PM` in IST, or `not measured` for a missing or invalid time. */
export function formatTime(iso: string | undefined): string {
  if (iso === undefined) return NOT_MEASURED;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return NOT_MEASURED;
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    IST.formatToParts(date).find((p) => p.type === type)?.value ?? "";
  return `${part("day")} ${part("month")}, ${part("hour")}:${part("minute")} ${part("dayPeriod")}`;
}

export function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h} h ${m} min`;
  if (m > 0) return `${m} min ${s} s`;
  return `${s} s`;
}

/** Text that goes into a table cell: `|` escaped, kept on one line. */
export function cell(text: string): string {
  return text.replace(/\r?\n/g, " ").replace(/\|/g, "\\|");
}

/** The first 10 entries, then `... and N more` when there are more. */
export function capped(lines: string[]): string[] {
  if (lines.length <= LIST_LIMIT) return lines;
  return [...lines.slice(0, LIST_LIMIT), `... and ${lines.length - LIST_LIMIT} more`];
}

const str = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);
const num = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;
const shown = (value: string | number | undefined): string => (value === undefined ? NOT_MEASURED : String(value));
const timeOf = (event: LogEvent): number => new Date(event.at).getTime();

function byKind(events: LogEvent[], kind: string): LogEvent[] {
  return events.filter((event) => event.kind === kind);
}

/** One event per item, the last one logged. */
function lastPerItem(events: LogEvent[]): LogEvent[] {
  const result = new Map<string, LogEvent>();
  for (const event of events) result.set(event.itemId ?? "", event);
  return [...result.values()];
}

function lastFor(events: LogEvent[], kind: string, itemId: string, match?: (event: LogEvent) => boolean): LogEvent | undefined {
  return events.filter((event) => event.kind === kind && event.itemId === itemId && (match?.(event) ?? true)).at(-1);
}

function itemOf(board: Board, id: string | undefined): Item | undefined {
  return id === undefined ? undefined : board.items.find((item) => item.id === id);
}

const reasonOf = (event: LogEvent): string => str(event.data?.reason) ?? NOT_MEASURED;
const stepOf = (event: LogEvent): string => str(event.data?.step) ?? NOT_MEASURED;

function where(item: Item | undefined): string {
  return item === undefined ? NOT_MEASURED : `${item.file}:${item.startLine}-${item.endLine}`;
}

function table(header: string[], rows: string[][]): string[] {
  if (rows.length === 0) return ["None."];
  const line = (cells: string[]): string => `| ${cells.join(" | ")} |`;
  const body = rows.slice(0, LIST_LIMIT).map(line);
  const more = rows.length > LIST_LIMIT ? ["", `... and ${rows.length - LIST_LIMIT} more`] : [];
  return [line(header), line(header.map(() => "---")), ...body, ...more];
}

function titleSection({ events, board }: ReportInput): string[] {
  const first = events[0];
  const last = events.at(-1);
  const seconds = first === undefined || last === undefined ? undefined : (timeOf(last) - timeOf(first)) / 1000;
  const finished = byKind(events, "run.finished").at(-1);
  const stopped = byKind(events, "process.stopped").at(-1);
  let ended: string;
  if (finished !== undefined) ended = `run.finished, stopped by ${shown(str(finished.data?.stoppedBy))}`;
  else if (stopped !== undefined) ended = `process.stopped, signal ${shown(str(stopped.data?.signal))}`;
  else ended = "no stop event: the process ended without logging one";
  return [
    "# Night Janitor: morning report",
    "",
    `- Run: ${board.runId}`,
    `- Target: ${board.target.path} at ${board.target.baseCommit}`,
    `- From ${formatTime(first?.at)} to ${formatTime(last?.at)} IST`,
    `- Duration: ${seconds === undefined || Number.isNaN(seconds) ? NOT_MEASURED : formatDuration(seconds)}`,
    `- Ended: ${ended}`
  ];
}

interface Skips { saved: LogEvent[]; other: LogEvent[] }

function splitSkips(events: LogEvent[]): Skips {
  const skipped = lastPerItem(byKind(events, "item.skipped"));
  return {
    saved: skipped.filter((event) => event.data?.step === "doubted"),
    other: skipped.filter((event) => event.data?.step !== "doubted")
  };
}

function glanceSection({ board }: ReportInput, skips: Skips): string[] {
  const c = counts(board);
  return [
    "## At a glance",
    "",
    `- Merged: ${c.merged}`,
    `- Saved by the Skeptic: ${skips.saved.length}`,
    `- Skipped at other checks: ${skips.other.length}`,
    `- Undone: ${c.undone}`,
    `- Still queued: ${c.queued}`,
    `- Reported for a human: ${c.reported}`
  ];
}

function judgedDetail(events: LogEvent[], item: Item | undefined, itemId: string): { pass?: boolean; detail?: string } {
  const check = item?.checks.filter((c) => c.check === "judged").at(-1);
  if (check !== undefined) return { pass: check.pass, detail: check.detail };
  const event = lastFor(events, "check.finished", itemId, (e) => e.data?.check === "judged");
  if (event === undefined) return {};
  return { pass: typeof event.data?.pass === "boolean" ? event.data.pass : undefined, detail: str(event.data?.detail) };
}

function mergedSection({ events, board }: ReportInput, merged: LogEvent[]): string[] {
  const rows = merged.map((event) => {
    const id = event.itemId ?? "";
    const item = itemOf(board, event.itemId);
    const pr = lastFor(events, "pull-request.ready", id);
    const number = num(pr?.data?.number);
    const url = str(pr?.data?.url);
    let pull = NOT_MEASURED;
    if (number !== undefined) pull = url === undefined ? `#${number}` : `[#${number}](${url})`;
    const commit = str(event.data?.commit) ?? item?.commit;
    const tirion = num(lastFor(events, "tirion.finished", id)?.data?.seconds);
    const tests = num(lastFor(events, "proof.step", id, (e) => e.data?.step === "tests")?.data?.seconds);
    return [
      item?.chore ?? NOT_MEASURED,
      where(item),
      item?.symbol ?? "",
      pull,
      commit === undefined ? NOT_MEASURED : commit.slice(0, 7),
      shown(tirion),
      shown(tests),
      judgedDetail(events, item, id).detail ?? NOT_MEASURED
    ].map(cell);
  });
  return [
    "## Merged",
    "",
    ...table(["Chore", "Where", "Symbol", "Pull request", "Commit", "Tirion s", "Tests s", "Judged"], rows)
  ];
}

/** Groups by a key, keeping first-seen order: key -> events. */
function groupBy(events: LogEvent[], key: (event: LogEvent) => string): Map<string, LogEvent[]> {
  const groups = new Map<string, LogEvent[]>();
  for (const event of events) {
    const k = key(event);
    groups.set(k, [...(groups.get(k) ?? []), event]);
  }
  return groups;
}

function ruleName(reason: string): string {
  if (reason.startsWith("missing evidence")) return "missing evidence";
  return /^rule ([^\s:]+)/.exec(reason)?.[1] ?? "rule";
}

function savedSection({ board }: ReportInput, saved: LogEvent[]): string[] {
  const byModel = saved.filter((e) => reasonOf(e).startsWith("unsafe:"));
  const byRule = saved.filter((e) => reasonOf(e).startsWith("rule ") || reasonOf(e).startsWith("missing evidence"));
  const notJudged = saved.filter((e) => reasonOf(e).startsWith("not judged"));
  const otherwise = saved.filter((e) => !byModel.includes(e) && !byRule.includes(e) && !notJudged.includes(e));

  const modelRows = byModel.map((e) => {
    const item = itemOf(board, e.itemId);
    return [item?.file ?? NOT_MEASURED, item?.symbol ?? "", reasonOf(e)].map(cell);
  });
  const ruleRows = [...groupBy(byRule, (e) => ruleName(reasonOf(e)))].map(([rule, group]) =>
    [rule, String(group.length), group[0] === undefined ? "" : reasonOf(group[0])].map(cell)
  );
  const choreRows = [...groupBy(notJudged, (e) => itemOf(board, e.itemId)?.chore ?? NOT_MEASURED)].map(
    ([chore, group]) => [chore, String(group.length)].map(cell)
  );
  const lines = [
    "## Saved by the Skeptic",
    "",
    "### By the model",
    "",
    ...table(["File", "Symbol", "Reason"], modelRows),
    "",
    "### By a rule",
    "",
    ...table(["Rule", "Count", "Example"], ruleRows),
    "",
    "### Not judged",
    "",
    ...table(["Chore", "Count"], choreRows)
  ];
  if (otherwise.length > 0) {
    lines.push("", "### Other reasons", "", ...capped(otherwise.map((e) => `- ${e.itemId ?? ""}: ${reasonOf(e)}`)));
  }
  return lines;
}

function skippedSection(other: LogEvent[]): string[] {
  const rows = [...groupBy(other, stepOf)].map(([step, group]) =>
    [step, String(group.length), group[0] === undefined ? "" : reasonOf(group[0])].map(cell)
  );
  return ["## Skipped at other checks", "", ...table(["Step", "Count", "Example reason"], rows)];
}

function undoneSection(events: LogEvent[]): string[] {
  const undone = lastPerItem(byKind(events, "item.undone"));
  const rows = undone.map((e) => [e.itemId ?? NOT_MEASURED, stepOf(e), reasonOf(e)].map(cell));
  return ["## Undone", "", ...table(["Item", "Step", "Reason"], rows)];
}

function longestGap(events: LogEvent[]): number | undefined {
  const times = events.map(timeOf).filter((t) => !Number.isNaN(t)).sort((a, b) => a - b);
  let gap: number | undefined;
  for (let i = 1; i < times.length; i += 1) {
    const d = ((times[i] ?? 0) - (times[i - 1] ?? 0)) / 1000;
    if (gap === undefined || d > gap) gap = d;
  }
  return gap;
}

function unattendedSection({ events, damagedLines }: ReportInput): string[] {
  const starts = byKind(events, "process.started");
  const resumes = byKind(events, "process.resumed").map((e) => {
    const next = e.data?.next;
    const from = Array.isArray(next) && next.length > 0 ? `steps ${next.map(String).join(", ")}` : "start";
    return `- ${e.itemId ?? NOT_MEASURED} resumed from ${from}`;
  });
  const gap = longestGap(events);
  return [
    "## Ran unattended",
    "",
    `- Heartbeats: ${byKind(events, "heartbeat").length}`,
    `- Longest gap between two events: ${gap === undefined ? NOT_MEASURED : `${Math.round(gap)} s`}`,
    `- Process starts: ${starts.length}`,
    `- Resumes: ${starts.filter((e) => e.data?.resumed === true).length}`,
    `- Damaged log lines: ${damagedLines}`,
    ...(resumes.length === 0 ? [] : ["", ...capped(resumes)])
  ];
}

const METRICS: [string, string, string][] = [
  ["bugs", "Bugs", ""],
  ["vulnerabilities", "Vulnerabilities", ""],
  ["code_smells", "Code smells", ""],
  ["duplicated_lines_density", "Duplicated lines", " %"]
];

function metric(event: LogEvent | undefined, key: string, unit: string): string {
  const value = event?.data?.[key];
  if (typeof value === "number" || (typeof value === "string" && value !== "")) return `${value}${unit}`;
  return NOT_MEASURED;
}

function sonarSection({ events, board }: ReportInput, merged: LogEvent[]): string[] {
  const baselines = events.map((event, index) => ({ event, index })).filter(({ event }) => event.kind === "run.baseline");
  const before = baselines[0]?.event;
  const firstMerge = events.findIndex((event) => event.kind === "item.merged");
  const after = firstMerge === -1 ? undefined : baselines.filter(({ index }) => index > firstMerge).at(-1)?.event;
  const rows = METRICS.map(([key, label, unit]) => [label, metric(before, key, unit), metric(after, key, unit)]);
  const passed = merged.filter((e) => judgedDetail(events, itemOf(board, e.itemId), e.itemId ?? "").pass === true);
  return [
    "## SonarQube",
    "",
    ...table(["Metric", "Before", "After"], rows),
    "",
    `${passed.length} of ${merged.length} merged pull requests passed the quality gate.`
  ];
}

export function severityOf(message: string | undefined): { severity: string | undefined; text: string } {
  const match = /^([A-Z]+): /.exec(message ?? "");
  const severity = match?.[1];
  if (severity === undefined || !(SEVERITIES as readonly string[]).includes(severity)) {
    return { severity: undefined, text: message ?? "" };
  }
  return { severity, text: (message ?? "").slice(match?.[0].length ?? 0) };
}

const rank = (severity: string | undefined): number =>
  severity === undefined ? SEVERITIES.length : (SEVERITIES as readonly string[]).indexOf(severity);

const byFileLine = (a: Item, b: Item): number => a.file.localeCompare(b.file) || a.startLine - b.startLine;

function needsYouSection({ board }: ReportInput): string[] {
  const report = board.items.filter((item) => item.mode === "report");
  if (report.length === 0) return ["## Needs you", "", "None."];
  const groups = new Map<string, Item[]>();
  for (const item of report) groups.set(item.chore, [...(groups.get(item.chore) ?? []), item]);
  const lines = ["## Needs you", ""];
  for (const [chore, items] of groups) {
    lines.push(`### ${chore} (${items.length})`, "");
    if (chore === "sonar-finding") {
      const ranked = items
        .map((item) => ({ item, ...severityOf(item.source.message) }))
        .sort((a, b) => rank(a.severity) - rank(b.severity) || byFileLine(a.item, b.item));
      const rows = ranked.map(({ item, severity, text }) =>
        [severity ?? NOT_MEASURED, item.source.rule ?? "", `${item.file}:${item.startLine}`, text].map(cell)
      );
      lines.push(...table(["Severity", "Rule", "Where", "Message"], rows));
    } else {
      const sorted = [...items].sort(byFileLine);
      lines.push(...capped(sorted.map((item) => `- ${item.file}:${item.startLine}: ${item.source.message ?? ""}`)));
    }
    lines.push("");
  }
  lines.pop();
  return lines;
}

function plannerSection({ events }: ReportInput): string[] {
  return [
    "## Planner",
    "",
    `- Chosen by the Planner: ${byKind(events, "plan.chosen").length}`,
    `- Fell back to the fixed order: ${byKind(events, "plan.fallback").length}`
  ];
}

export function renderReport(input: ReportInput): string {
  const skips = splitSkips(input.events);
  const merged = lastPerItem(byKind(input.events, "item.merged"));
  const sections = [
    titleSection(input),
    glanceSection(input, skips),
    mergedSection(input, merged),
    savedSection(input, skips.saved),
    skippedSection(skips.other),
    undoneSection(input.events),
    unattendedSection(input),
    sonarSection(input, merged),
    needsYouSection(input),
    plannerSection(input)
  ];
  return `${sections.map((lines) => lines.join("\n")).join("\n\n")}\n`;
}
