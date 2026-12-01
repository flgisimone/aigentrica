// Panel page (the texts in TEXTS, from texts.<lang>.js that the server serves as /texts.js): it reads /api/state (with the new version notice, F23), updates with /api/events and sends answers to /api/answer, ratings to /api/rate and, since F27, token totals to /api/share.
// Project data enters the DOM only as text (textContent), never as HTML.
"use strict";

const DEPARTMENTS = ["AIBPD", "AICA", "AIPCA", "AISA", "AIWDA"];
const PRIORITIES = ["P0", "P1", "P2", "P3", ""];
const REFRESH_MS = 10_000;
const TITLE = TEXTS.title;

let state = null;
let filter = "";
let prioFilter = "";
const $ = (id) => document.getElementById(id);

/** Creates an element with attributes and children (strings or nodes). */
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value == null) continue;
    if (key === "class") node.className = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.flat().filter((c) => c != null && c !== false));
  return node;
}

/** Text of Markdown files: `code` becomes <code>, links and bold stay plain text. */
function inline(text) {
  const plain = text.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1");
  return plain.split("`").map((part, i) => (i % 2 ? el("code", {}, part) : part));
}

/** The department acronym from the agent id («AISA-02» → «AISA»): it is the data-dept value that colours the department. */
const dept = (agent) => agent.id.split("-")[0];

// Tasks opened by the user: the list is redrawn at every update and must not close them again.
const openTasks = new Set();

/** The task: the first line in view, the whole text in a <details> if it is longer. */
function taskBlock(key, text) {
  const first = text.split("\n")[0];
  if (first === text && text.length <= 120) return el("span", { class: "task" }, text);
  return el(
    "details",
    { class: "task", open: openTasks.has(key), ontoggle: (e) => (e.currentTarget.open ? openTasks.add(key) : openTasks.delete(key)) },
    el("summary", {}, first.length > 120 ? `${first.slice(0, 119)}…` : first),
    el("p", { class: "full" }, text),
  );
}

const time = (iso) => new Date(iso).toLocaleTimeString(TEXTS.locale, { hour: "2-digit", minute: "2-digit" });
const empty = (text) => el("p", { class: "empty" }, text);

/** Changes the text only if it differs: a live region is not read again at every update (F46-08). */
function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

/** Branch and changed files of a repository, or that the folder is not one. */
function gitText(git) {
  if (!git) return TEXTS.noGit;
  const files = [git.changed > 0 && TEXTS.changed(git.changed), git.untracked > 0 && TEXTS.untracked(git.untracked)].filter(Boolean);
  return [TEXTS.branch(git.branch), ...files].join(" · ");
}

function renderHeader({ project, version }) {
  // F65-04: from a support folder, the git of both repositories, labelled «plan» and «code».
  const header = project.code
    ? `${project.name} — ${TEXTS.planRepo}${gitText(project.git)} — ${TEXTS.codeRepo}${gitText(project.code.git)}`
    : project.name + gitText(project.git);
  setText($("project"), header);
  $("project").title = project.code ? project.code.path : "";
  setText($("version"), version ? `v${version}` : "");
}

// Notices (F46-02): a single area above the views, one line per kind with title, count and suggested action; the
// file:line places collapsible, as text to copy. New version (F23), plan/ without an agent (F39-02), plan to create (F35),
// format errors and contradictions (F42, F44-06). It is redrawn only when it changes, and announces only new kinds.
const openAlerts = new Set();
let alertsKey = null;

function renderAlerts({ project, update, noAgent }) {
  const { problems, contradictions } = project;
  const alerts = [
    update && { kind: "update", title: TEXTS.newVersion, text: update },
    noAgent && { kind: "agent", title: TEXTS.noAgent, text: TEXTS.noAgentAction },
    project.notice && { kind: "notice", title: TEXTS.noPlan, text: project.notice },
    project.codeNotice && { kind: "code", title: TEXTS.codeLink, text: project.codeNotice },
    problems.length > 0 && { kind: "error", title: TEXTS.formatErrors(problems.length), text: TEXTS.formatAction, items: problems },
    contradictions.length > 0 && { kind: "contradiction", title: TEXTS.contradictions(contradictions.length), text: TEXTS.contradictionsAction, items: contradictions },
  ].filter(Boolean);
  const key = JSON.stringify(alerts);
  if (key === alertsKey) return;
  // On first load nothing is announced: the area is already the first thing on the page.
  const before = alertsKey === null ? null : new Set(JSON.parse(alertsKey).map((a) => a.kind));
  const added = before ? alerts.filter((a) => !before.has(a.kind)) : [];
  if (added.length > 0) $("announce").textContent = added.map((a) => TEXTS.newAlert(a.title)).join(". ");
  alertsKey = key;
  $("alerts").hidden = alerts.length === 0;
  $("alert-list").replaceChildren(...alerts.map(alertItem));
}

function alertItem(a) {
  return el(
    "li",
    { class: "alert", "data-kind": a.kind },
    el("p", {}, el("strong", {}, a.title), ". ", a.text),
    a.items &&
      el(
        "details",
        { open: openAlerts.has(a.kind), ontoggle: (e) => (e.currentTarget.open ? openAlerts.add(a.kind) : openAlerts.delete(a.kind)) },
        el("summary", {}, TEXTS.where(a.items.length)),
        el("ul", { class: "issues mono" }, a.items.map((item) => el("li", {}, item))),
      ),
  );
}

/** The agents used and not yet rated: zero with ratings off. */
const pendingRatings = ({ activity, rating }) => (rating ? new Set(activity.map((a) => a.id).filter((id) => !rating.rated.includes(id))).size : 0);

// Questions are not redrawn at every update: a half-made choice would be lost.
// At the top of the Session (F46-03) the attention box: open questions and agents to rate, only when there are any.
function renderQuestions(s) {
  const { questions } = s;
  const box = $("questions");
  const ids = new Set(questions.map((q) => q.id));
  for (const node of [...box.querySelectorAll("[data-question]")]) {
    if (!ids.has(node.dataset.question) && !node.dataset.sent) node.remove();
  }
  for (const question of questions) {
    if (!box.querySelector(`[data-question="${CSS.escape(question.id)}"]`)) box.append(questionCard(question));
  }
  const waiting = questions.length;
  const toRate = pendingRatings(s);
  const asking = Boolean(box.querySelector("[data-question]"));
  $("rate-hint").hidden = toRate === 0;
  setText($("rate-link"), toRate ? TEXTS.rateLink(toRate) : "");
  $("attention").hidden = !asking && toRate === 0;
  $("calm").hidden = asking;
  document.title = waiting ? `(${waiting}) ${TITLE}` : TITLE;
}

function questionCard(question) {
  const name = `q-${question.id}`;
  const type = question.multiple ? "checkbox" : "radio";
  const error = el("p", { class: "error", role: "alert", hidden: true });
  const note = el("textarea", { name: "note", maxlength: "2000" });
  const options = question.options.map((option) => {
    const recommended = /\s*\((Recommended|Consigliata)\)\s*$/i;
    return el(
      "label",
      { class: "option" },
      el("input", { type, name, value: option.label }),
      el(
        "span",
        {},
        el("strong", {}, option.label.replace(recommended, ""), recommended.test(option.label) && el("span", { class: "recommended" }, TEXTS.recommended)),
        option.description,
      ),
    );
  });
  const form = el(
    "form",
    { class: "question", "data-question": question.id, onsubmit: (event) => submit(event, question, form, error) },
    question.header && el("span", { class: "tag" }, question.header),
    el("fieldset", {}, el("legend", {}, question.question), options),
    el("label", { class: "note" }, TEXTS.note, note),
    el("button", { type: "submit", class: "send" }, TEXTS.sendAnswer),
    error,
  );
  $("announce").textContent = TEXTS.newQuestion(question.question);
  return form;
}

async function submit(event, question, form, error) {
  event.preventDefault();
  const choices = [...form.querySelectorAll("input:checked")].map((input) => input.value);
  const note = form.elements.note.value;
  if (choices.length === 0 && note.trim() === "") {
    error.textContent = TEXTS.pickOrNote;
    error.hidden = false;
    return;
  }
  const response = await fetch("/api/answer", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: question.id, choices, note }),
  }).catch(() => null);
  if (!response || !response.ok) {
    error.textContent = response ? await response.text() : TEXTS.noResponse;
    error.hidden = false;
    return;
  }
  form.dataset.sent = "true";
  form.replaceChildren(el("p", { class: "sent", role: "status" }, TEXTS.answerSent([...choices, note.trim()].filter(Boolean).join(", "))));
  setTimeout(() => {
    form.remove();
    if (state) renderQuestions(state);
  }, 5000);
}

// The agents in use (F34-07): one card per call, with the order number, the director marked, the last one active, the
// task and the report. The Session shows the last three; the Agents page all of them, per department or in a map (F52).
const RECENT = 3;

/** The report state: the text, «coordinates the department» for a director whose department is still working, or its absence. */
function reportBlock(a, i, chain) {
  const key = `r ${a.id} ${a.time}`;
  if (a.report) {
    return el(
      "details",
      { class: "report", open: openTasks.has(key), ontoggle: (e) => (e.currentTarget.open ? openTasks.add(key) : openTasks.delete(key)) },
      el("summary", {}, TEXTS.report),
      el("p", {}, a.report),
    );
  }
  if (i === chain.length - 1) return null;
  if (a.director && dept(chain[chain.length - 1]) === dept(a)) return el("span", { class: "task muted" }, TEXTS.coordinating);
  return el("span", { class: "task muted" }, TEXTS.noReport);
}

/** The card of a call; with `calls` (F52-02) it is an agent's row: the numbers of all its calls and ×N. */
function agentCard(a, i, chain, calls) {
  const last = i === chain.length - 1;
  const n = calls ? calls.length : 1;
  return el(
    "article",
    { class: `agent${last ? " active" : ""}`, "data-dept": dept(a), "aria-label": calls ? TEXTS.rowLabel(a.codeName, n) : TEXTS.cardLabel(i + 1, a.codeName) },
    el(
      "p",
      { class: "agent-head" },
      n === 1 && [el("span", { class: "order mono" }, `#${i + 1}`), " "],
      el("strong", { class: "dot" }, a.codeName),
      n > 1 && [" ", el("span", { class: "times mono", "aria-hidden": "true" }, `×${n}`)],
      // The space separates the words in copied text and for screen readers too (the margin is not enough).
      a.director && [" ", el("span", { class: "tag" }, TEXTS.director)],
      last && [" ", el("span", { class: "now" }, TEXTS.active)],
    ),
    // The numbers of all calls on a line of their own: in the header they would break the name.
    n > 1 && el("p", { class: "order mono" }, calls.map(([, k]) => `#${k + 1}`).join(" · ")),
    el("p", { class: "agent-role" }, `${a.role}${TEXTS.department(a.department)} · `, el("time", { datetime: a.time }, time(a.time))),
    a.task && taskBlock(`${a.id} ${a.time}`, a.task),
    reportBlock(a, i, chain),
    n > 1 && earlierCalls(a.id, calls.slice(0, -1), chain),
  );
}

/** The calls before the last one, collapsible: time, task and report of each. */
function earlierCalls(id, calls, chain) {
  const key = `e ${id}`;
  return el(
    "details",
    { class: "earlier", open: openTasks.has(key), ontoggle: (e) => (e.currentTarget.open ? openTasks.add(key) : openTasks.delete(key)) },
    el("summary", {}, TEXTS.earlier(calls.length)),
    el(
      "ol",
      {},
      calls.map(([a, i]) =>
        el(
          "li",
          {},
          el("p", { class: "agent-role" }, el("span", { class: "order mono" }, `#${i + 1}`), " · ", el("time", { datetime: a.time }, time(a.time))),
          a.task && taskBlock(`${a.id} ${a.time}`, a.task),
          reportBlock(a, i, chain),
        ),
      ),
    ),
  );
}

function renderActivity({ activity }) {
  const chain = [...activity].reverse();
  const from = Math.max(0, chain.length - RECENT);
  $("activity").replaceChildren(
    ...(chain.length === 0
      ? [empty(TEXTS.noActivity)]
      : [
          el("ol", { class: "cards" }, chain.slice(from).map((a, k) => el("li", {}, agentCard(a, from + k, chain)))),
          el("p", { class: "more" }, el("a", { href: "#agents" }, TEXTS.allAgents(chain.length))),
        ]),
  );
  // The Agents page is redrawn only when the calls change: the focus and the map scroll stay (F52-01).
  const key = JSON.stringify(activity);
  if (key === agentsKey) return;
  agentsKey = key;
  renderTree(chain);
  renderMap(chain);
}

let agentsKey = null;

/**
 * Per department (F52-02): one column per department, in the order it entered, even if it comes back (returns are in the
 * map); inside, one row per agent, in the order of the first call, with the last call whole and the previous ones
 * collapsible. The page grows with the agents, not with the calls.
 */
function renderTree(chain) {
  const columns = new Map();
  chain.forEach((a, i) => {
    if (!columns.has(dept(a))) columns.set(dept(a), { dept: dept(a), name: a.department, agents: new Map() });
    const agents = columns.get(dept(a)).agents;
    if (!agents.has(a.id)) agents.set(a.id, []);
    agents.get(a.id).push([a, i]);
  });
  $("tree").replaceChildren(
    columns.size === 0
      ? empty(TEXTS.noActivity)
      : el(
          "ol",
          { class: "tree" },
          [...columns.values()].map((c) =>
            el(
              "li",
              { class: "column", "data-dept": c.dept },
              el("h3", {}, c.name),
              el(
                "ol",
                { class: "cards" },
                [...c.agents.values()].map((calls) => {
                  const [a, i] = calls[calls.length - 1];
                  return el("li", {}, agentCard(a, i, chain, calls));
                }),
              ),
            ),
          ),
        ),
  );
}

// Map (F52-03): one lane per department, one circle per call from left to right, arrows between a step and the next.
// The drawing is hidden from screen readers: the «The steps in order» list repeats it. The scrolling container is
// created only once and stays, so an update does not remove the focus.
const SVG_NS = "http://www.w3.org/2000/svg";
const LANE = 44;
const STEP = 46;
const PAD = 26;
const R = 14;

function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  node.append(...children.filter(Boolean));
  return node;
}

function mapShell() {
  const box = $("map");
  if (!box.firstChild) {
    const summary = el("summary", {});
    box.append(
      el(
        "div",
        { class: "map", id: "map-body" },
        el("ol", { class: "lanes", id: "map-lanes", "aria-hidden": "true" }),
        el("div", { class: "map-scroll", id: "map-scroll", tabindex: "0", role: "region", "aria-label": TEXTS.mapLabel }),
      ),
      el(
        "details",
        { class: "steps", open: openTasks.has("steps"), ontoggle: (e) => (e.currentTarget.open ? openTasks.add("steps") : openTasks.delete("steps")) },
        summary,
        el("ol", { id: "map-steps" }),
      ),
      el("p", { class: "empty", id: "map-empty" }, TEXTS.noActivity),
      el("p", { class: "hint", id: "map-limit", hidden: true }, TEXTS.mapLimit),
    );
  }
  return box;
}

function renderMap(chain) {
  const box = mapShell();
  const lanes = [...new Set(chain.map(dept))];
  $("map-empty").hidden = chain.length > 0;
  $("map-body").hidden = chain.length === 0;
  box.querySelector(".steps").hidden = chain.length === 0;
  // The server keeps the last 100 calls (MAX_ACTIVITY in panel.ts): beyond that, the first steps are gone.
  $("map-limit").hidden = chain.length < 100;
  if (chain.length === 0) return;
  const at = (i) => [PAD + i * STEP, lanes.indexOf(dept(chain[i])) * LANE + LANE / 2];
  const width = PAD * 2 + (chain.length - 1) * STEP;
  const height = lanes.length * LANE;
  const edges = chain.slice(1).map((_, k) => {
    const [x1, y1] = at(k);
    const [x2, y2] = at(k + 1);
    const d = y1 === y2 ? `M${x1 + R} ${y1}H${x2 - R - 2}` : `M${x1 + R} ${y1}C${x1 + R + 14} ${y1} ${x2 - R - 16} ${y2} ${x2 - R - 2} ${y2}`;
    return svg("path", { d, class: "map-edge", "marker-end": "url(#map-arrow)" });
  });
  const nodes = chain.map((a, i) => {
    const [x, y] = at(i);
    return svg(
      "g",
      { class: i === chain.length - 1 ? "map-node active" : "map-node", "data-dept": dept(a) },
      svg("title", {}, `#${i + 1} ${a.codeName} — ${a.role} · ${time(a.time)}`),
      a.director && svg("circle", { cx: x, cy: y, r: R + 4, class: "map-ring" }),
      svg("circle", { cx: x, cy: y, r: R }),
      svg("text", { x, y, "text-anchor": "middle", "dominant-baseline": "central" }, `${i + 1}`),
    );
  });
  const drawing = svg(
    "svg",
    { width, height, viewBox: `0 0 ${width} ${height}`, "aria-hidden": "true", focusable: "false" },
    svg("defs", {}, svg("marker", { id: "map-arrow", viewBox: "0 0 8 8", refX: 7, refY: 4, markerWidth: 6, markerHeight: 6, orient: "auto" }, svg("path", { d: "M0 0L8 4L0 8z", class: "map-arrowhead" }))),
    ...lanes.map((_, n) => svg("rect", { x: 0, y: n * LANE, width, height: LANE, class: n % 2 ? "map-lane" : "map-lane odd" })),
    ...edges,
    ...nodes,
  );
  const scroll = $("map-scroll");
  // Whoever is looking at the last step keeps seeing it when a new one arrives.
  const atEnd = scroll.scrollLeft + scroll.clientWidth >= scroll.scrollWidth - 4;
  // The acronyms first: a new lane widens their column and narrows the scrolling area (F52 QA test).
  $("map-lanes").replaceChildren(...lanes.map((d) => el("li", { "data-dept": d }, el("span", { class: "dot" }, d))));
  scroll.replaceChildren(drawing);
  if (atEnd) scroll.scrollLeft = scroll.scrollWidth;
  setText(box.querySelector(".steps summary"), TEXTS.steps(chain.length));
  $("map-steps").replaceChildren(
    ...chain.map((a, i) => {
      const back = i > 0 && dept(chain[i - 1]) !== dept(a) && chain.slice(0, i).some((b) => dept(b) === dept(a));
      const marks = [a.director && TEXTS.director, back && TEXTS.back, i === chain.length - 1 && TEXTS.active].filter(Boolean);
      return el(
        "li",
        { "data-dept": dept(a) },
        el("strong", { class: "dot" }, a.codeName),
        ` — ${a.role}${TEXTS.department(a.department)} · `,
        el("time", { datetime: a.time }, time(a.time)),
        marks.length > 0 && ` · ${marks.join(" · ")}`,
      );
    }),
  );
}

// Per department or Map, from the address (#agents/dept or #agents/map): the choice stays after updates and, coming
// back with the «Agents» tab (#agents), also after seeing another page.
let agentsSub = "dept";

function showAgentsView(sub) {
  if (sub === "map" || sub === "dept") agentsSub = sub;
  const map = agentsSub === "map";
  $("agents-dept").hidden = map;
  $("agents-map").hidden = !map;
  for (const button of $("agents-views").querySelectorAll("button")) button.setAttribute("aria-pressed", String((button.dataset.sub === "map") === map));
  const scroll = $("map-scroll");
  if (map && scroll) scroll.scrollLeft = scroll.scrollWidth;
}

// Claude Code's subagents (F34-06), apart: they do not go through the server, the panel reads them from Claude Code's
// files. If Claude Code changes the format of its files (F34-R3) the subagent still appears, with a note: it does not vanish.
function renderSubagents({ subagents = [] }) {
  const unknown = subagents.filter((s) => !s.recognized).length;
  const state = (s) => (!s.recognized ? TEXTS.subagentUnknown : s.finished ? TEXTS.subagentDone : TEXTS.subagentRunning);
  // replaceChildren, unlike el(), would write «false»: absent nodes are removed first.
  const note = unknown > 0 ? [el("p", { class: "problems" }, TEXTS.subagentFormat(unknown))] : [];
  $("subagents").replaceChildren(
    ...note,
    subagents.length === 0
      ? empty(TEXTS.noSubagents)
      : el(
          "ol",
          { class: "activity" },
          subagents.map((s) =>
            el(
              "li",
              {},
              el("time", { datetime: s.time, class: "mono" }, time(s.time)),
              el("span", {}, el("strong", {}, s.type), ` — ${state(s)}`),
              s.description && el("span", { class: "task" }, s.description),
            ),
          ),
        ),
  );
}

// One form per agent used, created only once: an update must not erase a half-written comment.
function renderRatings({ activity, rating }) {
  if (!rating) return;
  const box = $("ratings");
  const agents = [...new Map(activity.map((a) => [a.id, a])).values()];
  for (const agent of agents) {
    const node = box.querySelector(`[data-agent="${CSS.escape(agent.id)}"]`);
    const done = rating.rated.includes(agent.id);
    if (!node) box.append(done ? ratedNote(agent) : rateForm(agent, rating));
    else if (done && node.tagName === "FORM" && !node.dataset.sent) node.replaceWith(ratedNote(agent));
  }
  box.querySelector(".empty")?.remove();
  if (!box.querySelector("[data-agent]")) box.append(empty(TEXTS.rateEmpty));
}

const ratedNote = (agent) => el("p", { class: "sent", "data-agent": agent.id, "data-dept": dept(agent) }, el("strong", {}, agent.codeName), TEXTS.rated);

function rateForm(agent, rating) {
  const name = `r-${agent.id}`;
  const error = el("p", { class: "error", role: "alert", hidden: true });
  const stars = [1, 2, 3, 4, 5].map((n) =>
    el("label", { class: "star" }, el("input", { type: "radio", name, value: String(n) }), el("span", {}, `${n}`)),
  );
  const form = el(
    "form",
    { class: "question", "data-agent": agent.id, "data-dept": dept(agent), onsubmit: (event) => sendRating(event, agent, form, error) },
    el(
      "fieldset",
      {},
      el("legend", {}, el("span", { class: "dot" }, el("strong", {}, agent.codeName)), TEXTS.scoreLegend(agent.role, agent.department)),
      el("div", { class: "stars" }, stars),
    ),
    el("label", { class: "note" }, TEXTS.comment, el("textarea", { name: "comment", maxlength: String(rating.maxComment) })),
    el("label", { class: "check" }, el("input", { type: "checkbox", name: "publish" }), TEXTS.publish),
    el("p", { class: "hint" }, rating.notice),
    el("button", { type: "submit", class: "send" }, TEXTS.sendRating),
    error,
  );
  return form;
}

async function sendRating(event, agent, form, error) {
  event.preventDefault();
  const picked = form.querySelector("input[type=radio]:checked");
  if (!picked) {
    error.textContent = TEXTS.pickScore;
    error.hidden = false;
    return;
  }
  const body = { agentId: agent.id, rating: Number(picked.value), comment: form.elements.comment.value, publish: form.elements.publish.checked };
  const response = await fetch("/api/rate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const result = response ? await response.json().catch(() => null) : null;
  if (!result?.ok) {
    error.textContent = result?.message ?? (response ? TEXTS.badRating : TEXTS.noResponse);
    error.hidden = false;
    return;
  }
  form.dataset.sent = "true";
  form.replaceChildren(
    el("p", { class: "sent", role: "status" }, TEXTS.ratingSent(agent.codeName), el("code", {}, result.usageId), TEXTS.keepCode),
  );
}

/** `classes[i]` goes on the header of column i (the cells repeat it themselves): «extra» hides it on the phone. */
function table(head, rows, classes = []) {
  return el(
    "div",
    { class: "scroll" },
    el("table", {}, el("thead", {}, el("tr", {}, head.map((h, i) => el("th", { scope: "col", class: classes[i] }, h)))), el("tbody", {}, rows)),
  );
}

// A phase status counts by its first word: «completata (0.10.0)» is completed (F46-UX-01).
const COMPLETED = /^(completata|completed)\b/i;

/** Progress (F46-05): the written count and a bar that repeats it, hidden from screen readers. */
function progress(done, total, label) {
  return el("div", { class: "progress" }, el("p", {}, label), el("progress", { max: String(total), value: String(done), "aria-hidden": "true" }));
}

/** The backlog priority: the code in its column, the reason («P1 — …») under the task. */
function splitPriority(text) {
  const match = /^(P[0-3])\s*[—–-]?\s*(.*)$/.exec(text);
  return match ? [match[1], match[2]] : [text, ""];
}

function renderPhases({ project }) {
  const open = project.openPhase;
  const doneTasks = open ? open.tasks.filter((t) => t.done).length : 0;
  $("open-phase").replaceChildren(
    ...(open
      ? [
          el("h3", {}, inline(open.title), ` — ${open.status}`),
          open.goal && el("p", { class: "goal" }, inline(open.goal)),
          el("h3", {}, TEXTS.backlog),
          open.tasks.length > 0 && progress(doneTasks, open.tasks.length, TEXTS.tasksProgress(doneTasks, open.tasks.length)),
          open.tasks.length
            ? table(
                TEXTS.taskHead,
                open.tasks.map((t) => {
                  const [code, why] = splitPriority(t.priority);
                  return el(
                    "tr",
                    {},
                    el("th", { scope: "row", class: "mono" }, t.id),
                    el("td", {}, inline(t.task), why && el("span", { class: "finding-meta" }, inline(why))),
                    el("td", {}, code),
                    el("td", { class: t.done ? "state status-done" : "state" }, t.done ? `✓ ${TEXTS.done}` : TEXTS.todo),
                  );
                }),
              )
            : empty(TEXTS.noBacklog),
          open.criteria.length > 0 && el("h3", {}, TEXTS.criteria),
          open.criteria.length > 0 && el("ul", { class: "criteria" }, open.criteria.map((c) => el("li", {}, inline(c)))),
        ]
      : [empty(TEXTS.noOpenPhase)]),
  );
  const completed = project.phases.filter((p) => COMPLETED.test(p.status)).length;
  $("phases-progress").replaceChildren(
    project.phases.length === 0 ? empty(TEXTS.noPhases) : progress(completed, project.phases.length, TEXTS.phasesProgress(completed, project.phases.length)),
  );
  $("phases-list").hidden = project.phases.length === 0;
  $("phases").replaceChildren(
    project.phases.length === 0
      ? ""
      : table(
          TEXTS.phaseHead,
          project.phases.map((p) =>
            el(
              "tr",
              { class: open && p.id === open.id ? "current" : "" },
              el("th", { scope: "row" }, p.id),
              el("td", {}, inline(p.summary)),
              el("td", {}, p.status),
            ),
          ),
        ),
  );
}

// The buttons are created only once: recreating them at every update would remove the keyboard focus.
// Since F46-06 also per priority, next to the department.
function renderFilters() {
  const groups = [
    [$("filters"), TEXTS.byDepartment, ["", ...DEPARTMENTS], TEXTS.all, () => filter, (code) => (filter = code)],
    [$("prio-filters"), TEXTS.byPriority, ["", "P0", "P1", "P2", "P3"], TEXTS.allPriorities, () => prioFilter, (code) => (prioFilter = code)],
  ];
  for (const [box, label, codes, all, current, pick] of groups) {
    if (!box.firstChild) {
      // The visible label repeats the group's (aria-label): once is enough for screen readers.
      box.append(
        el("span", { class: "filter-label", "aria-hidden": "true" }, label),
        ...codes.map((code) => el("button", { type: "button", "data-code": code, onclick: () => (pick(code), render()) }, code || all)),
      );
    }
    for (const button of box.querySelectorAll("button")) button.setAttribute("aria-pressed", String(button.dataset.code === current()));
  }
}

const LABELS = TEXTS.priorities;

function findingItem(f) {
  return el(
    "li",
    {},
    f.id && el("strong", { class: "mono" }, `${f.id} `),
    inline(f.title),
    el("span", { class: "finding-meta" }, [f.department, f.source, f.status].filter(Boolean).join(" · ")),
  );
}

// One group per priority, collapsible: P0 and P1 open, the others closed; the user's choice is remembered.
const opened = { P0: true, P1: true };

function renderFindings({ project }) {
  const shown = project.findings.filter((f) => (!filter || f.department === filter) && (!prioFilter || f.priority === prioFilter));
  const fromPhases = (f) => !f.source.endsWith(".json");
  const groups = PRIORITIES.map((priority) => {
    const items = shown.filter((f) => f.priority === priority).sort((a, b) => fromPhases(b) - fromPhases(a));
    if (items.length === 0) return null;
    const details = el(
      "details",
      // With the priority filter the only remaining group is open.
      { open: Boolean(prioFilter || opened[priority]), ontoggle: () => prioFilter || (opened[priority] = details.open) },
      el("summary", {}, el("span", { class: `prio prio-${priority}` }, LABELS[priority]), ` (${items.length})`),
      el("ul", { class: "findings" }, items.map(findingItem)),
    );
    return details;
  });
  $("findings").replaceChildren(
    ...(shown.length ? groups.filter(Boolean) : [empty(filter || prioFilter ? TEXTS.noFindingsHere : TEXTS.noFindings)]),
    el("p", { class: "hint" }, TEXTS.findingsHint),
  );
}

function renderCounts({ project, questions, activity, rating }) {
  const waiting = questions.length;
  const findings = project.findings.length;
  // Ratings (own page): the agents used and not yet rated; the tab exists only with ratings on.
  const toRate = pendingRatings({ activity, rating });
  $("tab-ratings").hidden = !rating;
  setText($("count-ratings"), toRate ? String(toRate) : "");
  $("count-ratings").parentElement.setAttribute("aria-label", TEXTS.ratingsLabel(toRate));
  setText($("count-agents"), activity.length ? String(activity.length) : "");
  setText($("count-session"), waiting ? String(waiting) : "");
  setText($("count-findings"), String(findings));
  // The number alone does not say what it counts: the full name is for screen readers.
  $("count-session").parentElement.setAttribute("aria-label", TEXTS.sessionLabel(waiting));
  $("count-findings").parentElement.setAttribute("aria-label", TEXTS.findingsLabel(findings));
}

// Usage (F24): tables with a bar per row, so chart and equivalent table are the same thing.
// Tokens are measured; dollars are equivalent to the API list prices; the model saving is an estimate.
const nf = new Intl.NumberFormat(TEXTS.locale);
const tokens = (n) => (n >= 1e6 ? `${(n / 1e6).toLocaleString(TEXTS.locale, { maximumFractionDigits: 1 })} M` : n >= 1e3 ? `${Math.round(n / 1e3)} k` : nf.format(n));
const usd = (n) => n.toLocaleString(TEXTS.locale, { style: "currency", currency: "USD", maximumFractionDigits: n < 1 ? 3 : 2 });
const pct = (n) => `${Math.round(n * 100)}%`;
const spent = (t) => t.totalInput + t.output;

function tile(label, value, note) {
  return el("div", { class: "tile" }, el("span", { class: "tile-label" }, label), el("strong", { class: "tile-value" }, value), note && el("span", { class: "tile-note" }, note));
}

// The panel's CSP blocks style attributes: the width goes through the CSSOM, which is allowed.
function bar(share) {
  const node = el("span", { class: "bar", "aria-hidden": "true" });
  node.style.setProperty("--w", `${(share * 100).toFixed(1)}%`);
  return node;
}

// F46-07: the model saving column exists only if some row has a value; on the phone key, tokens, cache and cost are
// shown, the two savings from medium width («extra»).
function usageTable(rows, label, keyLabel) {
  if (rows.length === 0) return empty(TEXTS.noData);
  const max = Math.max(...rows.map((r) => spent(r.totals)), 1);
  const model = rows.some((r) => r.totals.modelSavingUsd > 0);
  const head = TEXTS.usageHead(keyLabel).slice(0, model ? 6 : 5);
  return table(
    head,
    rows.map((r) =>
      el(
        "tr",
        {},
        el("th", { scope: "row", class: "mono" }, label(r.key)),
        el(
          "td",
          { class: "bar-cell" },
          bar(spent(r.totals) / max),
          el("span", { class: "bar-value" }, tokens(spent(r.totals))),
        ),
        el("td", {}, pct(r.totals.cacheShare)),
        el("td", {}, usd(r.totals.costUsd)),
        el("td", { class: "extra" }, usd(r.totals.cacheSavingUsd)),
        model && el("td", { class: "extra" }, r.totals.modelSavingUsd > 0 ? usd(r.totals.modelSavingUsd) : "—"),
      ),
    ),
    ["", "", "", "", "extra", "extra"],
  );
}

// The tabbed detail (F46-07): one table at a time; the report stays in memory until the next «Refresh».
let usage = null;
let usageGroup = "byDay";
const shortSession = (key) => (/^[0-9a-f-]{36}$/.test(key) ? key.slice(0, 8) : key);
const USAGE_GROUPS = {
  byDay: [(k) => k, TEXTS.day],
  byAgent: [(k) => (k === "sessione" ? TEXTS.mainConversation : k), TEXTS.agent],
  byModel: [(k) => k, TEXTS.model],
  bySession: [shortSession, TEXTS.session],
};

function renderUsageDetail() {
  for (const button of $("usage-groups").children) button.setAttribute("aria-pressed", String(button.dataset.group === usageGroup));
  if (!usage) return;
  const [label, keyLabel] = USAGE_GROUPS[usageGroup];
  const rows = usageGroup === "bySession" ? usage.bySession.slice(0, 15) : usage[usageGroup];
  $("usage-detail").replaceChildren(usageTable(rows, label, keyLabel));
}

async function renderUsage() {
  const response = await fetch("/api/usage").catch(() => null);
  const report = response && response.ok ? await response.json() : null;
  usage = report;
  if (!report) {
    $("usage-summary").replaceChildren(empty(TEXTS.usageUnreadable));
    $("usage-detail").replaceChildren();
    return;
  }
  const t = report.total;
  $("usage-summary").replaceChildren(
    t.requests === 0
      ? empty(TEXTS.noClaudeFiles)
      : el(
          "div",
          { class: "tiles" },
          tile(TEXTS.tileSpent, tokens(spent(t)), TEXTS.tileSpentNote(nf.format(t.requests))),
          tile(TEXTS.tileCache, pct(t.cacheShare), TEXTS.tileCacheNote),
          tile(TEXTS.tileCacheSaving, usd(t.cacheSavingUsd), TEXTS.tileCacheSavingNote),
          t.modelSavingUsd > 0 && tile(TEXTS.tileModelSaving, usd(t.modelSavingUsd), TEXTS.tileModelSavingNote),
        ),
    el("p", { class: "hint" }, TEXTS.pricesHint(report.prices.date)),
    ...(report.skipped > 0 ? [el("p", { class: "hint" }, TEXTS.skipped(report.skipped))] : []),
  );
  renderUsageDetail();
}

// Agent measurements (F60-07): the results of the eval tool, the latest first; configuration and tokens as declared.
async function renderEval() {
  const response = await fetch("/api/eval").catch(() => null);
  const results = response && response.ok ? await response.json() : null;
  if (!results) return $("eval-results").replaceChildren(empty(TEXTS.evalUnreadable));
  if (results.length === 0) return $("eval-results").replaceChildren(empty(TEXTS.evalNone));
  const verdict = (r) => (r.holds === null ? TEXTS.evalNoReference : r.holds ? TEXTS.evalHolds : TEXTS.evalFails);
  const config = (r) => [r.client, r.model, r.effort].filter(Boolean).join(" · ") || TEXTS.evalNotDeclared;
  // F62-01: the orchestration case counts criteria C1–C7, not defects.
  const orchestration = (r) => r.case === "orchestration-newsletter";
  $("eval-results").replaceChildren(
    table(
      TEXTS.evalHead,
      results.map((r) =>
        el(
          "tr",
          {},
          el("td", {}, new Date(r.date).toLocaleDateString(TEXTS.locale)),
          el("th", { scope: "row", class: "mono" }, orchestration(r) ? r.case : `${r.case} · ${r.agent}`),
          el("td", {}, config(r)),
          el("td", {}, `${r.found.length} / ${r.found.length + r.missed.length}${orchestration(r) ? ` ${TEXTS.evalCriteria}` : ""}`),
          el("td", {}, String(r.false)),
          el("td", {}, String(r.extra)),
          el("td", {}, verdict(r)),
          el("td", {}, r.tokens === null ? TEXTS.evalNotAvailable : tokens(r.tokens)),
        ),
      ),
    ),
  );
}

// Token totals (F27): the preview shows the exact rows; «Confirm sending» sends only the preview code.
const post = (path, body) =>
  fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
    .then((r) => r.json())
    .catch(() => null);

// The token totals and, since F61, the eval measurements: same two steps, each with its rows and texts.
const SENDS = {
  totals: {
    body: "share-body",
    nothing: () => TEXTS.nothingToShare,
    sent: (n) => TEXTS.shared(n),
    head: (n, v) => TEXTS.shareHead(n, v),
    columns: () => TEXTS.shareColumns,
    omitted: (n) => TEXTS.shareOmitted(n),
    row: (r) => el("tr", {}, el("th", { scope: "row", class: "mono" }, r.day), ...[r.agent, r.model, r.effort].map((v) => el("td", {}, v)), ...[r.input, r.output, r.cacheRead, r.cacheWrite].map((v) => el("td", {}, nf.format(v)))),
  },
  measurements: {
    body: "eval-share-body",
    nothing: () => TEXTS.nothingToShareEval,
    sent: (n) => TEXTS.sharedEval(n),
    head: (n, v) => TEXTS.shareEvalHead(n, v),
    columns: () => TEXTS.shareEvalColumns,
    omitted: (n) => TEXTS.shareEvalOmitted(n),
    row: (r) =>
      el(
        "tr",
        {},
        el("th", { scope: "row", class: "mono" }, r.day),
        ...[`${r.case} · ${r.agent}`, r.model, r.effort, r.client, r.version, `${r.found.length} / ${r.defects}`, r.false, r.extra, r.acceptable].map((v) => el("td", {}, String(v))),
      ),
  },
};

async function previewShare(what) {
  const kind = SENDS[what];
  const preview = await post("/api/share/preview", { what });
  if (!preview) {
    $(kind.body).replaceChildren(el("p", { class: "error", role: "alert" }, TEXTS.noResponse));
    return;
  }
  if (preview.rows.length === 0) {
    $(kind.body).replaceChildren(empty(kind.nothing()));
    return;
  }
  const status = el("p", { role: "status" });
  const confirm = el("button", { type: "button", class: "send" }, TEXTS.confirmShare);
  confirm.addEventListener("click", async () => {
    confirm.disabled = true;
    const result = await post("/api/share", { code: preview.code });
    status.className = result?.ok ? "sent" : "error";
    status.textContent = result?.ok ? kind.sent(result.rows) : (result?.message ?? TEXTS.noResponse);
  });
  $(kind.body).replaceChildren(
    el("p", {}, kind.head(preview.rows.length, preview.version)),
    table(kind.columns(), preview.rows.map(kind.row)),
    ...(preview.omitted > 0 ? [el("p", { class: "hint" }, kind.omitted(preview.omitted))] : []),
    el("p", { class: "hint" }, preview.notice),
    confirm,
    status,
  );
}

// One view at a time, chosen by the hash: the browser's back and forward work without touching the server.
const VIEWS = ["session", "agents", "plan", "findings", "ratings", "usage"];

function showView(moveFocus) {
  const [name, sub] = location.hash.slice(1).split("/");
  showAgentsView(sub);
  // Without ratings (--no-ratings) the page does not exist: its address leads to the session.
  const allowed = VIEWS.filter((v) => v !== "ratings" || !state || state.rating);
  const current = allowed.includes(name) ? name : VIEWS[0];
  for (const view of document.querySelectorAll(".view")) view.hidden = view.dataset.view !== current;
  for (const tab of document.querySelectorAll(".tabs a")) {
    if (tab.dataset.view === current) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  if (moveFocus) document.querySelector(`#view-${current} h1`).focus();
  if (current === "usage") {
    renderUsage();
    renderEval();
  }
  if (state) $("share").hidden = $("eval-share").hidden = !state.rating;
}

// Notices (F34): a new agent in use or one more agent to rate. Always in the page; with the browser's permission also
// as a system notification, when the panel tab is not in view.
let seen = null;
let lastToRate = null;

function notify(text) {
  const toast = $("toast");
  toast.textContent = text;
  toast.hidden = false;
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => (toast.hidden = true), 8000);
  if (document.visibilityState !== "visible" && "Notification" in window && Notification.permission === "granted") {
    new Notification(TITLE, { body: text });
  }
}

function watchChanges({ activity, rating }) {
  const keys = new Set(activity.map((a) => `${a.id} ${a.time}`));
  const toRate = pendingRatings({ activity, rating });
  if (seen) {
    const added = activity.filter((a) => !seen.has(`${a.id} ${a.time}`));
    if (added.length > 0) notify(TEXTS.newAgent(added[0].codeName));
    else if (toRate > lastToRate) notify(TEXTS.toRate(toRate));
  }
  seen = keys;
  lastToRate = toRate;
}

function renderNotifyButton() {
  const button = $("notify");
  button.hidden = !("Notification" in window) || Notification.permission !== "default";
}

function render() {
  if (!state) return;
  watchChanges(state);
  renderNotifyButton();
  renderHeader(state);
  renderAlerts(state);
  renderCounts(state);
  renderQuestions(state);
  renderActivity(state);
  renderSubagents(state);
  renderRatings(state);
  renderPhases(state);
  if (location.hash === "#ratings" && !state.rating) showView(false);
  renderFilters();
  renderFindings(state);
  $("share").hidden = $("eval-share").hidden = !state.rating;
}

async function refresh() {
  const response = await fetch("/api/state").catch(() => null);
  if (!response || !response.ok) return;
  state = await response.json();
  // The time of the data, not of the last drawing: a click on a filter does not change it.
  setText($("updated"), TEXTS.updatedAt(time(new Date().toISOString())));
  render();
}

function connect() {
  const link = $("link");
  const events = new EventSource("/api/events");
  events.onopen = () => {
    link.dataset.state = "ok";
    setText(link, TEXTS.linked);
    refresh();
  };
  events.addEventListener("change", refresh);
  events.onerror = () => {
    link.dataset.state = "off";
    setText(link, TEXTS.unlinked);
  };
}

window.addEventListener("hashchange", () => showView(true));
$("notify").addEventListener("click", () => Notification.requestPermission().then(renderNotifyButton));
$("usage-refresh").addEventListener("click", () => (renderUsage(), renderEval()));
$("share-preview").addEventListener("click", () => previewShare("totals"));
$("eval-share-preview").addEventListener("click", () => previewShare("measurements"));
$("usage-groups").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-group]");
  if (!button) return;
  usageGroup = button.dataset.group;
  renderUsageDetail();
});
// replaceState does not trigger hashchange: the focus stays on the pressed button.
$("agents-views").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-sub]");
  if (!button) return;
  history.replaceState(null, "", `#agents/${button.dataset.sub}`);
  showAgentsView(button.dataset.sub);
});
showView(false);
connect();
refresh();
setInterval(() => document.visibilityState === "visible" && refresh(), REFRESH_MS);
document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && refresh());
