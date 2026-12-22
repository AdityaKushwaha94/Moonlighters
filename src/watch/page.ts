// The live view's page: one HTML document, with its style and script inline and nothing external.
// Reasons and file names come from model output and from the target repository, so the script puts
// every value on the page with `textContent` or `setAttribute`.

export const STYLE = `
:root {
  color-scheme: dark;
  --night: #070b1a; --panel: rgba(20, 28, 58, .72); --line: #2c3868;
  --text: #eef2ff; --soft: #a9b4da; --dim: #8490bb; --gap: .7rem;
  --green: #3ee6a0; --amber: #ffbe4d; --red: #ff6480; --blue: #62b0ff; --violet: #b79bff; --grey: #7b86ad;
}
* { box-sizing: border-box; margin: 0; }
html { font-size: clamp(13px, min(1.17vw, 2.08vh), 34px); }
body {
  height: 100vh; overflow: hidden; padding: .8rem 1.2rem; display: flex; flex-direction: column; gap: .75rem;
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
.panel { background: var(--panel); border: 1px solid var(--line); border-radius: .9rem; padding: .65rem .95rem; min-width: 0; }
.cut { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
[hidden] { display: none !important; }
[data-state="queued"] { --tone: #34406f; }
[data-state="running"] { --tone: #fff; }
[data-state="merged"] { --tone: var(--green); }
[data-state="saved"] { --tone: var(--violet); }
[data-state="skipped"] { --tone: var(--amber); }
[data-state="undone"] { --tone: var(--red); }
[data-state="reported"] { --tone: var(--blue); }

header { display: flex; gap: 1.5rem; }
.intro { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: space-between; }
.brand { display: flex; align-items: center; gap: .7rem; font-size: 1.85rem; line-height: 1.1; white-space: nowrap; }
.moon { width: 1.7rem; height: 1.7rem; border-radius: 50%; box-shadow: inset -.5rem -.12rem 0 0 #ffe9ad; transform: rotate(-20deg); }
.now { display: flex; align-items: baseline; gap: 1rem; height: 2.8rem; white-space: nowrap; }
.now .chore { font-size: 1.15rem; font-weight: 700; color: var(--violet); }
.now .place { font-size: 1.85rem; font-weight: 650; min-width: 0; }
.now .lines { flex: none; margin-left: -1rem; }
.now .extra { color: var(--soft); font-size: 1.05rem; }
.idle { font-size: 1.85rem; font-weight: 650; }
.facts { display: flex; gap: 2rem; }
.fact { min-width: 0; }
.fact small { display: block; font-size: .78rem; color: var(--soft); white-space: nowrap; }
.fact b { display: block; font-size: 1.2rem; white-space: nowrap; font-variant-numeric: tabular-nums; }
.fact.warn b { color: var(--amber); }

.streak { flex: none; width: 15rem; text-align: center; font-size: .82rem; color: var(--soft); font-variant-numeric: tabular-nums; }
.dial { position: relative; width: 9.6rem; height: 9.6rem; margin: 0 auto .2rem; --tone: var(--blue); }
.dial[data-done="true"] { --tone: var(--green); }
.dial svg { width: 100%; height: 100%; transform: rotate(-90deg); overflow: visible; }
.dial circle { fill: none; stroke: #1b2550; stroke-width: 9; }
.dial .done { stroke: var(--tone); stroke-linecap: round; filter: drop-shadow(0 0 5px var(--tone)); transition: stroke-dashoffset .8s, stroke .8s; }
.dial .middle { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.dial b { font-size: 1.95rem; line-height: 1.1; color: var(--text); }
.restarted { color: var(--amber); }
.beat { --tone: var(--grey); display: flex; align-items: center; justify-content: center; gap: .5rem; white-space: nowrap; }
.beat[data-tone="green"] { --tone: var(--green); }
.beat[data-tone="amber"] { --tone: var(--amber); }
.beat[data-tone="red"] { --tone: var(--red); }
.beat[data-tone="blue"] { --tone: var(--blue); }
.beat b { color: var(--tone); }
.dot { width: .75rem; height: .75rem; border-radius: 50%; background: var(--tone); box-shadow: 0 0 .7rem var(--tone); }
.beat[data-tone="green"] .dot { animation: pulse 1.4s ease-in-out infinite; }
@keyframes pulse { 50% { transform: scale(1.3); box-shadow: 0 0 1.4rem var(--tone); } }

.notes { position: fixed; z-index: 5; top: .8rem; left: 50%; transform: translateX(-50%); display: grid; gap: .4rem; width: max-content; max-width: 52vw; }
.note { border-radius: .7rem; padding: .5rem 1.1rem; font-size: 1.1rem; font-weight: 600; box-shadow: 0 .4rem 2rem rgba(0, 0, 0, .6); }
.note.lost-note { background: #57172a; border: 1px solid var(--red); }
.note.resumed-note { background: #0f4a38; border: 1px solid var(--green); animation: arrive .6s ease-out; }
.lost main { opacity: .35; filter: grayscale(1); }
.lost header { opacity: .45; filter: grayscale(1); }

main { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: .75rem; }
.rail { position: relative; height: 1.35rem; --edge: calc((100% - 6 * var(--gap)) / 14); --pitch: calc((100% + var(--gap)) / 7); }
.rail i { position: absolute; top: .55rem; height: 2px; }
.rail .wire { left: var(--edge); right: var(--edge);
  background: repeating-linear-gradient(90deg, #4a5a9c 0 .5rem, transparent .5rem 1rem); background-size: 1rem 100%; }
.rail .trail { left: calc(var(--edge) + var(--pitch) * var(--from, 0)); width: calc(var(--pitch) * var(--span, 0));
  background: var(--blue); box-shadow: 0 0 .6rem var(--blue); transition: left .9s, width .9s; }
.rail .comet { left: calc(var(--edge) + var(--pitch) * var(--at, 0)); top: calc(.55rem + 1px); width: .9rem; height: .9rem; margin: -.45rem 0 0 -.45rem;
  border-radius: 50%; background: #fff; box-shadow: 0 0 1rem .2rem var(--blue); transition: left .9s cubic-bezier(.5, 0, .2, 1), opacity .4s; }
.rail[data-active="false"] .comet { opacity: .3; }
.rail[data-active="false"] .trail { opacity: 0; }
body[data-status="running"]:not(.lost) .wire { animation: flow 1.2s linear infinite; }
@keyframes flow { to { background-position: 1rem 0; } }

.crew { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: var(--gap); }
.worker { position: relative; height: 8.7rem; padding: .6rem .7rem; border-radius: .8rem; border: 1px solid var(--line); background: var(--panel);
  transition: transform .4s, box-shadow .4s, border-color .4s, background .4s; }
.worker::before { content: ""; position: absolute; left: 50%; bottom: 100%; width: 2px; height: .75rem; background: var(--line); }
.who { display: flex; align-items: center; gap: .55rem; margin-bottom: .4rem; }
.who svg { flex: none; width: 1.9rem; height: 1.9rem; fill: none; stroke: var(--soft); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.who b { display: block; font-size: 1.05rem; line-height: 1.15; }
.who small { display: block; font-size: .75rem; line-height: 1.2; color: var(--soft); }
.doing { font-size: .8rem; line-height: 1.07rem; color: var(--soft); overflow: hidden; overflow-wrap: anywhere;
  display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; }
.worker[data-active="true"] { transform: translateY(-.25rem); background: #17306b; border-color: var(--blue); box-shadow: 0 .5rem 1.6rem rgba(98, 176, 255, .45); }
.worker[data-active="true"]::before { background: var(--blue); }
.worker[data-active="true"] .who svg { stroke: #fff; }
.worker[data-active="true"] .who small { color: #cfe0ff; }
.worker[data-active="true"] .doing { font-size: .95rem; line-height: 1.22rem; font-weight: 600; color: #fff; -webkit-line-clamp: 3; }
body[data-status="running"]:not(.lost) .worker[data-active="true"] { animation: glow 1.8s ease-in-out infinite; }
body[data-status="running"]:not(.lost) .worker[data-active="true"] svg { animation: work 1.2s ease-in-out infinite; }
@keyframes glow { 50% { box-shadow: 0 .5rem 2.6rem rgba(98, 176, 255, .8); } }
@keyframes work { 25% { transform: rotate(-9deg); } 75% { transform: rotate(9deg); } }

.steps { list-style: none; padding: 0; margin-top: .65rem; display: flex; gap: .45rem; font-size: .88rem; }
.step { flex: 1 1 0; min-width: 0; height: 1.9rem; display: flex; align-items: center; justify-content: center; gap: .4rem; padding: 0 .6rem;
  border-radius: 1rem; border: 1px solid var(--line); color: var(--dim); white-space: nowrap; }
.step .mark { flex: none; font-weight: 800; }
.step b { flex: none; font-weight: 650; }
.step .more { font-variant-numeric: tabular-nums; }
.step .more:empty { display: none; }
.step[data-step="done"] { color: var(--green); border-color: rgba(62, 230, 160, .45); background: rgba(62, 230, 160, .1); }
.step[data-step="running"] { color: #fff; border-color: var(--blue); background: #17306b; }
.step[data-step="running"] .mark { width: .95rem; height: .95rem; border-radius: 50%; border: .15rem solid rgba(255, 255, 255, .3); border-top-color: #fff; }
body[data-status="running"]:not(.lost) .step[data-step="running"] .mark { animation: turn 1s linear infinite; }
.step[data-step="failed"] { flex-grow: 5; color: #ffc0ca; border-color: var(--red); background: rgba(255, 100, 128, .18); }
.steps[data-last="true"] .step:not([data-step="failed"]) { opacity: .6; }
@keyframes turn { to { transform: rotate(1turn); } }

.map-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: .2rem 1.3rem; margin-bottom: .5rem; }
.legend { display: flex; flex-wrap: wrap; gap: .2rem 1.2rem; list-style: none; padding: 0; margin-left: auto; font-size: .9rem; color: var(--soft); }
.legend li { display: flex; align-items: center; gap: .4rem; }
.legend i { width: .8rem; height: .8rem; border-radius: .2rem; background: var(--tone); }
.legend b { color: var(--text); font-size: 1.1rem; font-variant-numeric: tabular-nums; }
.map { display: flex; flex-wrap: wrap; gap: 2px; align-content: flex-start; min-height: 1.5rem; }
.map i { width: var(--size, 1rem); height: var(--size, 1rem); border-radius: 18%; background: var(--tone); transition: background .8s; }
.map i[data-state="running"] { box-shadow: 0 0 .7rem #fff; }
body[data-status="running"]:not(.lost) .map i[data-state="running"] { animation: beacon 1.2s ease-in-out infinite; }
@keyframes beacon { 50% { opacity: .45; box-shadow: 0 0 .2rem #fff; } }

.lower { flex: 1; min-height: 0; display: grid; grid-template-columns: 1fr 1fr; gap: .75rem; }
.lists { display: flex; flex-direction: column; min-height: 0; }
.rows { list-style: none; padding: 0; margin-top: .25rem; flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--line) transparent; }
.rows li { display: flex; gap: .65rem; align-items: baseline; padding: .22rem 0; border-top: 1px solid rgba(90, 108, 170, .22); font-size: .85rem; }
.rows li:first-child { border-top: 0; }
.rows .file { flex: 0 1 auto; max-width: 50%; }
.rows .why { flex: 1 1 0; min-width: 0; color: var(--soft); }
.rows time { color: var(--soft); font-size: .8rem; font-variant-numeric: tabular-nums; }
.rows .empty { color: var(--soft); }
.chip { flex: 0 0 4.8rem; text-align: center; border-radius: 1rem; font-size: .76rem; font-weight: 700; padding: .05rem 0; color: #0a1028; background: var(--tone); }
.fresh { animation: arrive .7s ease-out; }
@keyframes arrive { from { background: rgba(98, 176, 255, .45); transform: translateY(-.5rem); } }

@media (max-width: 1000px) {
  body { height: auto; overflow: auto; }
  header { flex-wrap: wrap; }
  .intro { flex-basis: 24rem; gap: .8rem; }
  .now { height: auto; flex-wrap: wrap; }
  .facts { flex-wrap: wrap; gap: .8rem 1.6rem; }
  .rail, .worker::before { display: none; }
  .crew { grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr)); }
  .steps { flex-wrap: wrap; }
  .step { flex-basis: 8rem; }
  .lower { grid-template-columns: minmax(0, 1fr); }
  .rows { max-height: 20rem; }
  .notes { max-width: 92vw; }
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
const RESUMED_NOTE_MS = 10000;
const MAP_GAP = 2;
const MAP_MAX_SQUARE = 26;
const NONE = "–";
const STEPS = {
  "found": "Found", "allowed": "Allowed", "doubted": "Doubted", "remove": "Remove",
  "in-bounds": "In bounds", "proven": "Proven", "judged": "Judged", "merge": "Merge"
};
const LEGEND = {
  merged: "merged", saved: "saved by the Skeptic", skipped: "skipped", undone: "undone",
  reported: "reported", running: "running", queued: "queued"
};
const DELETIONS = ["commented-code", "unused-code"];

const byId = (id) => document.getElementById(id);
const setText = (node, value) => {
  const text = String(value);
  if (node.textContent !== text) node.textContent = text;
};
const put = (id, value) => setText(byId(id), value);
const make = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
/** A long path loses its start: the file name at the end is what tells two paths apart. */
const shortPath = (path, most) => (path.length > most ? "…" + path.slice(1 - most) : path);
const two = (number) => String(number).padStart(2, "0");
const clockMinutes = (time) => {
  const date = new Date(time);
  return two(date.getHours()) + ":" + two(date.getMinutes());
};
const clock = (time) => clockMinutes(time) + ":" + two(new Date(time).getSeconds());
const duration = (seconds) => {
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor(whole / 60) % 60;
  if (hours > 0) return hours + "h " + two(minutes) + "m";
  return minutes > 0 ? minutes + "m " + two(whole % 60) + "s" : whole + "s";
};

const workers = [...document.querySelectorAll("[data-worker]")].map((card) => ({ card, doing: card.querySelector(".doing") }));
const chips = Object.entries(STEPS).map(([step, label]) => {
  const node = make("li", "step");
  const mark = make("span", "mark");
  const more = make("span", "more cut");
  node.append(mark, make("b", "", label), more);
  byId("steps").append(node);
  return { step, node, mark, more };
});
const legend = Object.entries(LEGEND).map(([name, label]) => {
  const node = make("li");
  const count = make("b", "", "0");
  node.dataset.state = name;
  node.append(make("i"), count, make("span", "", label));
  byId("legend").append(node);
  return { name, count };
});

let state = null;        // the last answer
let receivedAt = 0;      // performance.now() when it arrived
let lost = false;
let lastActive = -1;     // the card the dot is at
let lastResumeAt = null; // the newest resume seen, null before the first answer
let resumedTimer = 0;

/** What the active worker is doing, and to which file. */
function doingText(name, seconds) {
  if (name === "Scout") return "looking for chores";
  if (name === "Planner") return "choosing the next item";
  const { current } = state;
  if (current === null) return "working";
  const file = current.file.split("/").pop();
  const lines = current.startLine === current.endLine ? "line " + current.startLine : "lines " + current.startLine + " to " + current.endLine;
  const time = seconds === null ? "" : ", " + duration(seconds);
  switch (current.step) {
    case "found": return "confirming the finding in " + file;
    case "allowed": return "checking that " + file + " may be changed";
    case "doubted": return "looking for a reason to keep " + lines + " of " + file;
    case "remove": return (DELETIONS.includes(current.chore) ? "deleting " : "fixing ") + lines + " of " + file;
    case "in-bounds": return "checking that only " + file + " changed";
    case "proven": return "running the tests" + time;
    case "judged": return "waiting for SonarQube" + time;
    case "merge": return "merging the change to " + file;
    default: return "working on " + file;
  }
}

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

  const stepSeconds = running && typeof state.current?.stepSeconds === "number" ? state.current.stepSeconds + waited : null;
  for (const { node, more } of chips) {
    if (node.dataset.step === "running") setText(more, stepSeconds === null ? "no news" : duration(stepSeconds));
  }
  state.crew.forEach(({ name, state: activity, line }, index) => {
    const { doing } = workers[index];
    if (activity !== "active") setText(doing, line ?? "no result yet");
    else setText(doing, (running ? "" : "no news since: ") + doingText(name, stepSeconds));
  });
}

function idleText() {
  if (state.status === "waiting") return "Waiting for a run";
  if (state.status === "finished") return "The run has finished";
  if (state.status === "stalled") return "Stalled: the log has gone quiet";
  return state.crew[0].state === "active" ? "Scouts are looking for chores" : "Choosing the next item";
}

function renderCurrent() {
  const { current } = state;
  byId("item").hidden = current === null;
  byId("between").hidden = current !== null;
  if (current === null) {
    const last = state.recentItems[0];
    put("idle", idleText());
    put("last", last === undefined ? "" : "last item: " + shortPath(last.file, 44));
    return;
  }
  put("chore", current.chore);
  put("place", shortPath(current.file, 38));
  byId("place").setAttribute("title", current.file);
  put("lines", ":" + (current.startLine === current.endLine ? current.startLine : current.startLine + "–" + current.endLine));
  put("symbol", current.symbol ?? "");
  put("attempt", current.attempts > 1 ? "attempt " + current.attempts : "");
}

function renderStreak() {
  const { currentSeconds, bestSeconds, goalSeconds } = state.streak;
  const share = Math.min(1, currentSeconds / goalSeconds);
  put("streak", duration(currentSeconds));
  put("best", "best streak " + duration(bestSeconds));
  byId("dial").dataset.done = String(share === 1);
  byId("arc").setAttribute("stroke-dashoffset", String(100 - share * 100));
  byId("arc").setAttribute("visibility", share > 0 ? "visible" : "hidden");
  // The streak ends at the last event. One that began after the run did was restarted by a gap.
  const began = Date.parse(state.lastEventAt) - currentSeconds * 1000;
  const broken = state.startedAt !== null && began > Date.parse(state.startedAt);
  byId("restarted").hidden = !broken;
  if (broken) put("restarted", "streak restarted at " + clockMinutes(began));
}

function renderCrew() {
  const active = state.crew.findIndex((worker) => worker.state === "active");
  workers.forEach(({ card, doing }, index) => {
    card.dataset.active = String(index === active);
    doing.setAttribute("title", state.crew[index].line ?? "");
  });
  const rail = byId("rail");
  rail.dataset.active = String(active !== -1);
  if (active === -1 || active === lastActive) return;
  const from = lastActive === -1 ? active : lastActive;
  rail.style.setProperty("--at", active);
  rail.style.setProperty("--from", Math.min(from, active));
  rail.style.setProperty("--span", Math.abs(active - from));
  lastActive = active;
}

// Between two items the chips keep showing how the last one ended.
function lastItemSteps() {
  const last = state.recentItems[0];
  if (last === undefined) return state.steps;
  const failedAt = state.steps.findIndex(({ step }) => step === last.step);
  return state.steps.map(({ step }, index) => {
    if (last.status === "merged" || index < failedAt) return { step, state: "done", detail: null };
    return index === failedAt ? { step, state: "failed", detail: last.reason } : { step, state: "waiting", detail: null };
  });
}

function renderSteps() {
  const steps = state.current === null ? lastItemSteps() : state.steps;
  byId("steps").dataset.last = String(state.current === null);
  chips.forEach(({ node, mark, more }, index) => {
    const { state: shown, detail } = steps[index];
    node.dataset.step = shown;
    node.setAttribute("title", detail ?? "");
    setText(mark, { done: "✓", failed: "✕", running: "" }[shown] ?? "·");
    if (shown !== "running") setText(more, shown === "failed" ? detail ?? "failed" : "");
  });
}

/** The largest square with which the whole map fits the height it may use. */
function fitMap() {
  const map = byId("map");
  const count = map.childElementCount;
  const width = map.clientWidth;
  const height = window.innerHeight * 0.13;
  let size = MAP_MAX_SQUARE * Math.max(1, window.innerHeight / 720);
  while (size > 4) {
    const columns = Math.floor((width + MAP_GAP) / (size + MAP_GAP));
    if (Math.ceil(count / columns) * (size + MAP_GAP) <= height) break;
    size -= 0.5;
  }
  map.style.setProperty("--size", size + "px");
}

function renderMap() {
  const map = byId("map");
  const { map: entries } = state;
  const counts = {};
  const before = map.childElementCount;
  while (map.childElementCount > entries.length) map.lastElementChild.remove();
  while (map.childElementCount < entries.length) map.append(make("i"));
  entries.forEach((entry, index) => {
    const square = map.children[index];
    counts[entry.state] = (counts[entry.state] ?? 0) + 1;
    if (square.dataset.state !== entry.state) square.dataset.state = entry.state;
    if (square.getAttribute("title") !== entry.file) square.setAttribute("title", entry.file);
  });
  if (before !== entries.length) fitMap();
  for (const { name, count } of legend) setText(count, counts[name] ?? 0);
  const open = (counts.queued ?? 0) + (counts.running ?? 0);
  const summary = entries.length - open + " of " + entries.length + " items settled";
  put("settled", entries.length === 0 ? "no items yet" : summary);
  map.setAttribute("aria-label", summary);
}

function renderFacts() {
  const { throughput, processes, damagedLines } = state;
  put("run", state.runId ?? NONE);
  byId("run").setAttribute("title", state.runId ?? "");
  const unknown = state.status === "finished" ? NONE : "warming up";
  put("per-hour", throughput.perHour === null ? unknown : throughput.perHour.toFixed(1));
  const eta = state.status === "running" ? throughput.etaMinutes : null;
  put("eta", eta === null ? NONE : "about " + duration(Math.round(eta) * 60));
  put("resumes", processes.resumed);
  byId("damaged-box").hidden = damagedLines === 0;
  put("damaged", damagedLines);
}

function renderResumed() {
  const newest = state.recentEvents.find((event) => event.text === "process started (resumed)")?.at ?? "";
  const first = lastResumeAt === null;
  const recent = Date.parse(state.generatedAt) - Date.parse(newest) < RESUMED_NOTE_MS;
  if (first ? recent : newest > lastResumeAt) {
    byId("resumed").hidden = false;
    clearTimeout(resumedTimer);
    resumedTimer = setTimeout(() => { byId("resumed").hidden = true; }, RESUMED_NOTE_MS);
  }
  // The event can leave the short list of recent ones, so an empty answer does not reset this.
  if (first || newest > lastResumeAt) lastResumeAt = newest;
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
  const shown = status === "skipped" && step === "doubted" ? "saved" : status;
  const why = reason ?? (commit ? "commit " + commit : "");
  const row = make("li");
  const chip = make("span", "chip", shown);
  chip.dataset.state = shown;
  row.append(chip, make("span", "file mono cut", shortPath(file, 34)), make("span", "why cut", why));
  row.setAttribute("title", file + (why ? ": " + why : ""));
  return row;
}

function eventRow({ at, text }) {
  const row = make("li");
  row.append(make("time", "mono", clock(at)), make("span", "cut", text));
  row.setAttribute("title", text);
  return row;
}

function render() {
  document.body.dataset.status = state.status;
  renderCurrent();
  renderStreak();
  renderCrew();
  renderSteps();
  renderMap();
  renderFacts();
  renderResumed();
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
  const since = state === null ? "" : " Last good data: " + clock(state.generatedAt) + ".";
  put("lost", "Connection lost: " + error.message + "." + since);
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

window.addEventListener("resize", fitMap);
setInterval(tick, 1000);
poll();
`;

/** The crew in the order of `WatchState.crew`, each with the shapes of its icon on a 24 by 24 grid. */
const CARDS: readonly (readonly [name: string, role: string, icon: string])[] = [
  ["Scout", "finds work", '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/>'],
  ["Planner", "chooses", '<path d="M10 6h11M10 12h11M10 18h11M3 6l1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17"/>'],
  ["Skeptic", "doubts", '<circle cx="12" cy="12" r="9"/><path d="M9.3 9.2a2.7 2.7 0 1 1 4 2.6c-.9.5-1.3 1-1.3 2M12 17v.1"/>'],
  ["Tirion", "makes the change", '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14"/>'],
  ["Checker", "proves it", '<path d="M12 3l8 3v6c0 4.5-3.2 7.7-8 9-4.8-1.3-8-4.5-8-9V6zM8.5 12l2.5 2.5 4.5-5"/>'],
  ["SonarQube", "judges", '<path d="M4 5a15 15 0 0 1 15 15M4 10.5A9.5 9.5 0 0 1 13.5 20M4 16a4 4 0 0 1 4 4"/>'],
  ["Merger", "merges or undoes", '<circle cx="6" cy="5" r="2.2"/><circle cx="6" cy="19" r="2.2"/><circle cx="18" cy="13" r="2.2"/><path d="M6 7.2v9.6M6 7.2c0 4 4 5.8 9.8 5.8"/>']
];

const CREW_CARDS = CARDS.map(([name, role, icon]) => `
      <article class="worker" data-worker="${name}" data-active="false">
        <div class="who"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg><div><b>${name}</b><small>${role}</small></div></div>
        <p class="doing">–</p>
      </article>`).join("");

export const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Night Janitor</title>
<style>${STYLE}</style>
</head>
<body data-status="waiting">
<div class="notes">
  <div class="note lost-note" id="lost" role="alert" hidden></div>
  <div class="note resumed-note" id="resumed" role="status" hidden>Process restarted. Resumed where it stopped.</div>
</div>
<header>
  <div class="intro">
    <h1 class="brand"><span class="moon" aria-hidden="true"></span>Night Janitor</h1>
    <div class="now" id="item" hidden>
      <span class="chore" id="chore"></span><span class="place mono cut" id="place"></span><span class="place lines mono" id="lines"></span>
      <span class="extra mono cut" id="symbol"></span><span class="extra" id="attempt"></span>
    </div>
    <div class="now" id="between"><span class="idle" id="idle">Connecting</span><span class="extra cut" id="last"></span></div>
    <div class="facts">
      <div class="fact"><small>time running</small><b id="running-for">–</b></div>
      <div class="fact"><small>items per hour</small><b id="per-hour">–</b></div>
      <div class="fact"><small>time left</small><b id="eta">–</b></div>
      <div class="fact"><small>restarts survived</small><b id="resumes">–</b></div>
      <div class="fact warn" id="damaged-box" hidden><small>damaged log lines</small><b id="damaged">0</b></div>
      <div class="fact"><small>run</small><b class="mono cut" id="run">–</b></div>
    </div>
  </div>
  <section class="streak" aria-label="Unbroken running time">
    <div class="dial" id="dial" data-done="false">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="54"/>
        <circle class="done" id="arc" cx="60" cy="60" r="54" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100" visibility="hidden"/>
      </svg>
      <div class="middle"><b id="streak">–</b><span>of 6h unbroken</span></div>
    </div>
    <div id="best">best streak –</div>
    <div class="restarted" id="restarted" hidden></div>
    <div class="beat" id="beat" data-tone="grey"><span class="dot" aria-hidden="true"></span><b id="status">connecting</b><span id="age"></span></div>
  </section>
</header>
<main>
  <section aria-label="The crew">
    <div class="rail" id="rail" data-active="false" aria-hidden="true"><i class="wire"></i><i class="trail"></i><i class="comet"></i></div>
    <div class="crew">${CREW_CARDS}
    </div>
    <ol class="steps" id="steps" aria-label="Steps of the current item"></ol>
  </section>
  <section class="panel" aria-label="Night map">
    <div class="map-head"><h2>Night map</h2><span id="settled">no items yet</span><ul class="legend" id="legend"></ul></div>
    <div class="map" id="map" role="img" aria-label="No items yet"></div>
  </section>
  <div class="lower">
    <section class="panel lists"><h2>Recent items</h2><ul class="rows" id="items"></ul></section>
    <section class="panel lists"><h2>Events</h2><ul class="rows" id="events"></ul></section>
  </div>
</main>
<script>${SCRIPT}</script>
</body>
</html>
`;
