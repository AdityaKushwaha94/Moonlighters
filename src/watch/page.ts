// The live view's page: one HTML document, with its style and script inline and nothing external.
// Reasons and file names come from model output and from the target repository, so the script puts
// every value on the page with `textContent`.

export const STYLE = `
:root {
  color-scheme: dark;
  --night: #070b1a; --panel: rgba(20, 28, 58, .72); --line: #27325c;
  --text: #eef2ff; --soft: #a3aed6; --dim: #7480ad;
  --green: #3ee6a0; --amber: #ffbe4d; --red: #ff6480; --blue: #62b0ff; --violet: #b79bff; --grey: #7b86ad;
}
* { box-sizing: border-box; margin: 0; }
html { font-size: clamp(13px, min(1.17vw, 2.08vh), 34px); }
body {
  height: 100vh; overflow: hidden; padding: .9rem 1.2rem; display: flex; flex-direction: column; gap: .8rem;
  color: var(--text); font: 1rem/1.35 system-ui, -apple-system, "Segoe UI", sans-serif;
  background:
    radial-gradient(1px 1px at 12% 18%, #fff, transparent), radial-gradient(1px 1px at 27% 62%, #cdd8ff, transparent),
    radial-gradient(2px 2px at 41% 9%, #cdd8ff, transparent), radial-gradient(1px 1px at 58% 38%, #fff, transparent),
    radial-gradient(2px 2px at 73% 14%, #fff, transparent), radial-gradient(1px 1px at 88% 52%, #cdd8ff, transparent),
    radial-gradient(1px 1px at 94% 82%, #fff, transparent), radial-gradient(1px 1px at 6% 88%, #fff, transparent),
    radial-gradient(70rem 34rem at 82% -12%, #26346f, transparent 70%),
    radial-gradient(50rem 30rem at 5% 110%, #2a1f58, transparent 70%), var(--night);
}
h2 { font-size: .8rem; font-weight: 700; letter-spacing: .13em; text-transform: uppercase; color: var(--soft); }
.mono { font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace; }
.panel { background: var(--panel); border: 1px solid var(--line); border-radius: .9rem; padding: .75rem .95rem; min-width: 0; }
.cut { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
[hidden] { display: none !important; }

header { display: flex; align-items: center; gap: 1.7rem; }
.brand { display: flex; align-items: center; gap: .7rem; font-size: 1.85rem; line-height: 1.1; white-space: nowrap; }
.moon { width: 1.7rem; height: 1.7rem; border-radius: 50%; box-shadow: inset -.5rem -.12rem 0 0 #ffe9ad; transform: rotate(-20deg); }
.fact { min-width: 0; }
.fact small { display: block; font-size: .78rem; color: var(--soft); white-space: nowrap; }
.fact b { display: block; font-size: 1.2rem; font-variant-numeric: tabular-nums; }
.beat { margin-left: auto; display: flex; align-items: center; gap: .8rem; text-align: right; white-space: nowrap; }
.beat b { display: block; font-size: 1.35rem; text-transform: capitalize; color: var(--tone); }
.beat span { color: var(--soft); font-variant-numeric: tabular-nums; }
.dot { width: 1.35rem; height: 1.35rem; border-radius: 50%; background: var(--tone); box-shadow: 0 0 1.1rem var(--tone); }
.beat { --tone: var(--grey); }
.beat[data-tone="green"] { --tone: var(--green); }
.beat[data-tone="amber"] { --tone: var(--amber); }
.beat[data-tone="red"] { --tone: var(--red); }
.beat[data-tone="blue"] { --tone: var(--blue); }
.beat[data-tone="green"] .dot { animation: pulse 1.4s ease-in-out infinite; }
@keyframes pulse { 50% { transform: scale(1.25); box-shadow: 0 0 2.2rem var(--tone); } }

.lost-note { background: #57172a; border: 1px solid var(--red); border-radius: .7rem; padding: .5rem .95rem; font-size: 1.1rem; }
.lost main { opacity: .35; filter: grayscale(1); }
.lost .fact { opacity: .35; }

main { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: .8rem; }
.counters { display: grid; grid-template-columns: repeat(6, 1fr); gap: .5rem; }
.counter { --tone: var(--soft); padding: 0 .3rem; }
.counter b { display: block; font-size: 3.4rem; line-height: 1; font-weight: 750; color: var(--tone); font-variant-numeric: tabular-nums; }
.counter span { font-size: 1.05rem; }
.counter small { color: var(--soft); font-size: .78rem; }
.t-merged { --tone: var(--green) !important; }
.t-saved { --tone: var(--violet) !important; }
.t-skipped { --tone: var(--amber) !important; }
.t-undone { --tone: var(--red) !important; }
.t-queued { --tone: #c6d0f5 !important; }
.t-reported { --tone: var(--blue) !important; }
.t-running { --tone: #fff !important; }
.bar { height: .5rem; display: flex; border-radius: 1rem; overflow: hidden; background: #1a2348; }
.bar i { flex: 0 0 0; background: var(--tone); transition: flex-grow .6s; }
.bar .t-queued { opacity: .2; }

.pipeline { padding: .9rem 1rem 1rem; }
.now { display: flex; align-items: baseline; gap: 1rem; height: 2.4rem; white-space: nowrap; }
.now .chore { font-size: 1.1rem; font-weight: 700; color: var(--violet); }
.now .place { font-size: 1.6rem; font-weight: 650; min-width: 0; }
.now .lines { flex: none; margin-left: -1rem; }
.now .extra { color: var(--soft); font-size: 1.05rem; }
.idle { font-size: 1.75rem; font-weight: 650; }
.steps { list-style: none; padding: 0; margin-top: .6rem; display: grid; grid-template-columns: repeat(8, 1fr); }
.step { position: relative; text-align: center; padding: 0 .35rem; min-width: 0; color: var(--dim); }
.step::before { content: ""; position: absolute; top: 1.95rem; right: 50%; width: 100%; height: .25rem; background: var(--line); }
.step:first-child::before { display: none; }
.ring { position: relative; z-index: 1; width: 4.1rem; height: 4.1rem; margin: 0 auto .45rem; border-radius: 50%; display: grid; place-items: center;
  font-size: 1.6rem; font-weight: 750; background: #111938; border: .2rem solid var(--line); }
.step b { display: block; font-size: 1.15rem; }
.step small { display: block; font-size: .85rem; height: 1.15rem; }
.detail { margin-top: .2rem; height: 3.3rem; font-size: .8rem; line-height: 1.1rem; color: var(--soft); overflow: hidden; overflow-wrap: anywhere;
  display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; }
.step[data-state="done"], .step[data-state="failed"], .step[data-state="running"] { color: var(--text); }
.step[data-state="done"] .ring { background: var(--green); border-color: var(--green); color: #04281a; }
.step[data-state="done"]::before { background: var(--green); }
.step[data-state="failed"] .ring { background: var(--red); border-color: var(--red); color: #33030e; box-shadow: 0 0 1.6rem var(--red); }
.step[data-state="failed"]::before { background: var(--red); }
.step[data-state="failed"] .detail { color: #ffb3c0; }
.step[data-state="running"] .ring { border-color: var(--blue); color: #fff; background: #17377a; box-shadow: 0 0 2rem var(--blue); }
.step[data-state="running"]::before { background: linear-gradient(90deg, var(--green), var(--blue)); }
body[data-status="running"]:not(.lost) .step[data-state="running"] .ring { animation: glow 1.5s ease-in-out infinite; }
body[data-status="running"]:not(.lost) .step[data-state="running"] .ring::after { content: ""; position: absolute; inset: -.55rem; border-radius: 50%;
  border: .2rem solid transparent; border-top-color: #cfe5ff; animation: turn 1.1s linear infinite; }
@keyframes glow { 50% { box-shadow: 0 0 3.4rem var(--blue); } }
@keyframes turn { to { transform: rotate(1turn); } }

.lower { flex: 1; min-height: 0; display: grid; grid-template-columns: 1fr 1.35fr 1.35fr; gap: .8rem; }
.lower > * { min-height: 0; }
.stack { display: flex; flex-direction: column; gap: .8rem; min-width: 0; }
.stack .planner { flex: 1; min-height: 0; overflow: auto; }
.lists { display: flex; flex-direction: column; }
.numbers { display: flex; gap: 1.4rem; margin: .3rem 0; }
.numbers div { font-size: .85rem; color: var(--soft); }
.numbers b { display: block; font-size: 1.5rem; line-height: 1.15; color: var(--text); font-variant-numeric: tabular-nums; }
.numbers .warn, .numbers .warn b { color: var(--amber); }
.quote { border-left: .2rem solid var(--violet); padding-left: .6rem; font-style: italic; overflow-wrap: anywhere; }
.rows { list-style: none; padding: 0; margin-top: .4rem; flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--line) transparent; }
.rows li { display: flex; gap: .65rem; align-items: baseline; padding: .32rem 0; border-top: 1px solid rgba(90, 108, 170, .22); font-size: .92rem; }
.rows li:first-child { border-top: 0; }
.rows .words { min-width: 0; overflow-wrap: anywhere; }
.rows .why { color: var(--soft); font-size: .85rem; }
.rows time { color: var(--soft); font-size: .82rem; font-variant-numeric: tabular-nums; }
.rows .empty { color: var(--soft); }
.chip { flex: 0 0 5.2rem; text-align: center; border-radius: 1rem; font-size: .8rem; font-weight: 700; padding: .08rem 0; color: #0a1028; background: var(--tone); }
.fresh { animation: arrive .7s ease-out; }
@keyframes arrive { from { background: rgba(98, 176, 255, .45); transform: translateY(-.5rem); } }

@media (max-width: 1000px) {
  body { height: auto; overflow: auto; }
  header { flex-wrap: wrap; }
  .counters { grid-template-columns: repeat(3, 1fr); }
  .steps { grid-template-columns: repeat(4, 1fr); row-gap: .8rem; }
  .step:nth-child(5)::before { display: none; }
  .now { height: auto; flex-wrap: wrap; }
  .lower { grid-template-columns: 1fr; }
  .rows { max-height: 24rem; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
`;

export const SCRIPT = `
"use strict";
const POLL_MS = 2000;
const FETCH_TIMEOUT_MS = 5000;
const LATE_AFTER_SECONDS = 90;
const GAP_WARNING_SECONDS = 150;
const NONE = "–";
const STEPS = {
  "found": ["Found", ""],
  "allowed": ["Allowed", ""],
  "doubted": ["Doubted", "Skeptic"],
  "remove": ["Remove", "Tirion"],
  "in-bounds": ["In bounds", ""],
  "proven": ["Proven", "tests"],
  "judged": ["Judged", "SonarQube"],
  "merge": ["Merge", ""]
};

const byId = (id) => document.getElementById(id);
const put = (id, value) => {
  const node = byId(id);
  const text = String(value);
  if (node.textContent !== text) node.textContent = text;
};
const make = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const two = (number) => String(number).padStart(2, "0");
const clock = (iso) => {
  const date = new Date(iso);
  return [date.getHours(), date.getMinutes(), date.getSeconds()].map(two).join(":");
};
const duration = (seconds) => {
  const whole = Math.max(0, Math.round(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor(whole / 60) % 60;
  if (hours > 0) return hours + "h " + two(minutes) + "m";
  return minutes > 0 ? minutes + "m " + two(whole % 60) + "s" : whole + "s";
};

const stepNodes = Object.entries(STEPS).map(([step, [label, who]], index) => {
  const node = make("li", "step");
  const ring = make("div", "ring", String(index + 1));
  const detail = make("div", "detail");
  node.append(ring, make("b", "", label), make("small", "", who), detail);
  byId("steps").append(node);
  return { step, node, ring, detail, number: String(index + 1) };
});

let state = null;        // the last answer
let receivedAt = 0;      // performance.now() when it arrived
let lost = false;

// Everything that moves between two answers: ages and running times.
function tick() {
  if (state === null || lost) return;
  const waited = (performance.now() - receivedAt) / 1000;
  const now = Date.parse(state.generatedAt) / 1000 + waited;
  const age = state.secondsSinceLastEvent === null ? null : state.secondsSinceLastEvent + waited;
  const running = state.status === "running";

  let tone = { waiting: "grey", running: "green", stalled: "red", finished: "blue" }[state.status];
  if (running && age > LATE_AFTER_SECONDS) tone = "amber";
  byId("beat").dataset.tone = tone;
  put("status", state.status);
  put("age", age === null ? "no events yet" : "last event " + (age < 120 ? Math.floor(age) + "s" : duration(age)) + " ago");

  // A run that finished or went silent stopped at its last event.
  const end = running ? now : Date.parse(state.lastEventAt) / 1000;
  put("running-for", state.startedAt === null ? NONE : duration(end - Date.parse(state.startedAt) / 1000));

  for (const { step, detail } of stepNodes) {
    const shown = state.steps.find((each) => each.step === step);
    if (shown.state !== "running" || shown.detail || !state.current.stepStartedAt) continue;
    const seconds = duration(end - Date.parse(state.current.stepStartedAt) / 1000);
    detail.textContent = running ? "running for " + seconds : "no news since it started";
  }
}

function idleText() {
  if (state.status === "waiting") return "waiting for a run";
  if (state.status === "finished") return "finished";
  if (state.status === "stalled") return "stalled: the log has gone quiet";
  return state.target === null ? "Scouts are looking for chores" : "Planner is choosing";
}

function renderPipeline() {
  const { current } = state;
  byId("item").hidden = current === null;
  byId("idle").hidden = current !== null;
  if (current === null) {
    put("idle", idleText());
  } else {
    const lines = current.startLine === current.endLine ? current.startLine : current.startLine + "–" + current.endLine;
    put("chore", current.chore);
    put("place", current.file);
    put("lines", ":" + lines);
    byId("place").title = current.file;
    put("symbol", current.symbol ?? "");
    put("attempt", "attempt " + current.attempts);
  }
  for (const { step, node, ring, detail, number } of stepNodes) {
    const shown = state.steps.find((each) => each.step === step);
    node.dataset.state = shown.state;
    ring.textContent = { done: "✓", failed: "✕" }[shown.state] ?? number;
    detail.textContent = shown.detail ?? "";
    detail.title = shown.detail ?? "";
  }
}

function renderNumbers() {
  const { counts, savedBySkeptic, throughput, planner, processes, longestGapSeconds, damagedLines } = state;
  put("run", state.runId ?? NONE);
  byId("run").title = state.runId ?? "";
  put("per-hour", throughput.perHour === null ? NONE : throughput.perHour.toFixed(1));
  const eta = state.status === "running" ? throughput.etaMinutes : null;
  put("eta", eta === null ? NONE : "about " + duration(Math.round(eta) * 60));

  for (const status of ["merged", "skipped", "undone", "queued", "reported"]) put("n-" + status, counts[status]);
  put("n-saved", savedBySkeptic);

  const parts = {
    merged: counts.merged,
    saved: Math.min(savedBySkeptic, counts.skipped),
    skipped: Math.max(0, counts.skipped - savedBySkeptic),
    undone: counts.undone,
    reported: counts.reported,
    running: counts.in_progress,
    queued: counts.queued
  };
  for (const [name, count] of Object.entries(parts)) byId("bar-" + name).style.flexGrow = String(count);
  const settled = state.total - counts.queued - counts.in_progress;
  byId("bar").setAttribute("aria-label", settled + " of " + state.total + " items settled");

  put("chosen", planner.chosen);
  put("fallback", planner.fallback);
  put("reason", planner.lastReason ?? "No decision with a reason yet.");

  put("starts", processes.started);
  put("resumes", processes.resumed);
  put("gap", duration(longestGapSeconds));
  const longGap = longestGapSeconds > GAP_WARNING_SECONDS;
  byId("gap-box").classList.toggle("warn", longGap);
  put("gap-label", longGap ? "⚠ longest gap" : "longest gap");
  byId("damaged-box").hidden = damagedLines === 0;
  put("damaged", damagedLines);
}

// Rebuilds a list only when it changed, so scrolling is left alone. New rows are lit up briefly.
const seen = new Map();
function renderList(id, entries, emptyText, rowOf) {
  const key = JSON.stringify(entries);
  const before = seen.get(id);
  if (before !== undefined && before.key === key) return;
  const rows = entries.map((entry) => {
    const row = rowOf(entry);
    if (before !== undefined && entry.at > before.newest) row.classList.add("fresh");
    return row;
  });
  byId(id).replaceChildren(...(rows.length > 0 ? rows : [make("li", "empty", emptyText)]));
  seen.set(id, { key, newest: entries[0]?.at ?? "" });
}

function itemRow({ status, step, file, reason, commit }) {
  const saved = status === "skipped" && step === "doubted";
  const row = make("li");
  const words = make("div", "words");
  words.append(make("div", "mono", file), make("div", "why", reason ?? (commit ? "commit " + commit : "")));
  row.append(make("span", "chip t-" + (saved ? "saved" : status), saved ? "saved" : status), words);
  return row;
}

function eventRow({ at, text }) {
  const row = make("li");
  row.append(make("time", "mono", clock(at)), make("div", "words", text));
  return row;
}

function render() {
  document.body.dataset.status = state.status;
  renderPipeline();
  renderNumbers();
  renderList("items", state.recentItems, "Nothing finished yet.", itemRow);
  renderList("events", state.recentEvents, "No events yet.", eventRow);
}

function showLost(error) {
  lost = true;
  document.body.classList.add("lost");
  byId("lost").hidden = false;
  byId("beat").dataset.tone = "grey";
  put("status", "connection lost");
  put("age", "trying again");
  const since = state === null ? "" : " The numbers below are from " + clock(state.generatedAt) + ".";
  put("lost", "connection lost: " + error.message + "." + since);
}

async function poll() {
  try {
    const response = await fetch("/api/state", { cache: "no-store", signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    const answer = await response.json();
    if (!response.ok) throw new Error(answer.error ?? "status " + response.status);
    state = answer;
    receivedAt = performance.now();
    render();
    lost = false;
    document.body.classList.remove("lost");
    byId("lost").hidden = true;
    tick();
  } catch (error) {
    showLost(error);
  }
  setTimeout(poll, POLL_MS);
}

setInterval(tick, 1000);
poll();
`;

export const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Night Janitor</title>
<style>${STYLE}</style>
</head>
<body data-status="waiting">
<header>
  <h1 class="brand"><span class="moon" aria-hidden="true"></span>Night Janitor</h1>
  <div class="fact"><small>run</small><b class="mono cut" id="run">–</b></div>
  <div class="fact"><small>time running</small><b id="running-for">–</b></div>
  <div class="fact"><small>items per hour</small><b id="per-hour">–</b></div>
  <div class="fact"><small>time left</small><b id="eta">–</b></div>
  <div class="beat" id="beat" data-tone="grey">
    <div><b id="status">connecting</b><span id="age">no events yet</span></div>
    <div class="dot" aria-hidden="true"></div>
  </div>
</header>
<div class="lost-note" id="lost" role="alert" hidden></div>
<main>
  <section aria-label="Counters">
    <div class="counters">
      <div class="counter t-merged"><b id="n-merged">–</b><span>merged</span></div>
      <div class="counter t-saved"><b id="n-saved">–</b><span>saved by the Skeptic</span></div>
      <div class="counter t-skipped"><b id="n-skipped">–</b><span>skipped</span> <small>incl. saved</small></div>
      <div class="counter t-undone"><b id="n-undone">–</b><span>undone</span></div>
      <div class="counter t-queued"><b id="n-queued">–</b><span>queued</span></div>
      <div class="counter t-reported"><b id="n-reported">–</b><span>reported</span></div>
    </div>
  </section>
  <div class="bar" id="bar" role="img" aria-label="No items yet">
    <i class="t-merged" id="bar-merged"></i><i class="t-saved" id="bar-saved"></i><i class="t-skipped" id="bar-skipped"></i>
    <i class="t-undone" id="bar-undone"></i><i class="t-reported" id="bar-reported"></i><i class="t-running" id="bar-running"></i>
    <i class="t-queued" id="bar-queued"></i>
  </div>
  <section class="panel pipeline" aria-label="Current item">
    <div class="now" id="item" hidden>
      <span class="chore" id="chore"></span><span class="place mono cut" id="place"></span><span class="place lines mono" id="lines"></span>
      <span class="extra mono cut" id="symbol"></span><span class="extra" id="attempt"></span>
    </div>
    <div class="now idle" id="idle">connecting</div>
    <ol class="steps" id="steps"></ol>
  </section>
  <div class="lower">
    <div class="stack">
      <section class="panel planner">
        <h2>Planner</h2>
        <div class="numbers"><div><b id="chosen">–</b>decisions</div><div><b id="fallback">–</b>fallbacks</div></div>
        <p class="quote" id="reason"></p>
      </section>
      <section class="panel">
        <h2>Survived</h2>
        <div class="numbers">
          <div><b id="starts">–</b>starts</div><div><b id="resumes">–</b>resumes</div>
          <div id="gap-box"><b id="gap">–</b><span id="gap-label">longest gap</span></div>
          <div class="warn" id="damaged-box" hidden><b id="damaged">0</b>damaged lines</div>
        </div>
      </section>
    </div>
    <section class="panel lists"><h2>Recent items</h2><ul class="rows" id="items"></ul></section>
    <section class="panel lists"><h2>Events</h2><ul class="rows" id="events"></ul></section>
  </div>
</main>
<script>${SCRIPT}</script>
</body>
</html>
`;
