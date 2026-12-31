// The session's side of the panel (sessionPanel, F140-06) and full rounds with a real MCP client: the server writes its
// questions in files, a stand-in for the single panel answers them, and the result reaches the client.
// The browser does not open: the server runs with a PATH holding only fake openers.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { lastTaskId, newSessionId, openHistory, projectHistory, projectKey, savedSessions } from "./history.ts";
import { agentSession, pageFiles, parseAnswer, PREVIEW_FORWARD, sessionPanel, withForward } from "./panel.ts";
import { questionsDir } from "./projects.ts";
import { pendingQuestions, writeAnswer } from "./questions.ts";
import { startSession } from "./sessions.ts";
import { VERSION } from "./prompt.ts";
import { en } from "./texts/en.ts";
import { T } from "./texts/index.ts";
import { servePanel, stopPanel, type PanelInfo } from "./panel-process.ts";

const root = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-panel-")));
const repo = realpathSync(join(import.meta.dirname, "..", "..", ".."));
after(() => rmSync(root, { recursive: true, force: true }));

interface Reply {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

/** HTTP request with free headers (fetch does not let Host change). */
function call(url: string, options: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = request(url, { method: options.method ?? "GET", headers: options.headers }, (res) => {
      let body = "";
      res.on("data", (chunk: Buffer) => (body += chunk.toString()));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on("error", reject);
    req.end(options.body);
  });
}

/** Opens the session with the token and returns the cookie. */
async function login(url: string): Promise<string> {
  const reply = await call(url);
  assert.equal(reply.status, 303);
  const setCookie = reply.headers["set-cookie"]![0]!;
  assert.match(setCookie, /HttpOnly; SameSite=Strict; Path=\//);
  return setCookie.split(";")[0]!;
}

/**
 * Answers the next question of the session's project in `home` through its file, as the single panel does; returns its
 * text. The question is the one the server wrote, read from questions/ like the panel reads it.
 */
async function answerFile(home: string, choice: string, note = ""): Promise<string> {
  let pending = pendingQuestions(home);
  for (let i = 0; i < 200 && pending.length === 0; i++) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    pending = pendingQuestions(home);
  }
  const [q] = pending;
  assert.ok(q, "a question in questions/");
  assert.equal(writeAnswer(home, { project: q.project, session: q.session, qid: q.qid }, { choices: [choice], note }), "ok");
  // The server removes the question once it has read the answer: the next call waits for the next question.
  for (let i = 0; i < 200 && pendingQuestions(home).some((p) => p.qid === q.qid); i++) await new Promise((resolve) => setTimeout(resolve, 50));
  return q.question;
}

const question = {
  header: "Strada",
  question: "Quale strada?",
  options: [
    { label: "A (Consigliata)", description: "La prima." },
    { label: "B", description: "La seconda." },
  ],
  multiple: false,
};

test("parseAnswer accepts only labels of the question, a single one if the choice is single", () => {
  assert.deepEqual(parseAnswer(question, { choices: ["B"], note: " ok " }), { choices: ["B"], note: "ok" });
  assert.deepEqual(parseAnswer(question, { choices: [], note: "Nessuna delle due" }), { choices: [], note: "Nessuna delle due" });
  assert.equal(parseAnswer(question, { choices: ["C"] }), null);
  assert.equal(parseAnswer(question, { choices: ["A (Consigliata)", "B"] }), null);
  assert.equal(parseAnswer(question, { choices: [] }), null);
  assert.equal(parseAnswer(question, { choices: "B" }), null);
  assert.equal(parseAnswer(question, { choices: ["B"], note: "x".repeat(2001) }), null);
  assert.deepEqual(parseAnswer({ ...question, multiple: true }, { choices: ["B", "B", "A (Consigliata)"] })?.choices, ["B", "A (Consigliata)"]);
});

test("pageFiles: only known extensions, URL paths from the folder, language in index.html, nothing without the folder (F66-02)", () => {
  const dir = join(root, "page-fixture");
  mkdirSync(join(dir, "assets"), { recursive: true });
  writeFileSync(join(dir, "index.html"), '<!doctype html><html lang="en"><head></head></html>');
  writeFileSync(join(dir, "assets", "app-1.js"), "1");
  writeFileSync(join(dir, "assets", "font-2.woff2"), "2");
  writeFileSync(join(dir, "assets", "style-3.css"), "3");
  writeFileSync(join(dir, "assets", "map-4.js.map"), "4");
  writeFileSync(join(dir, "fonts-license.txt"), "5");
  const routes = pageFiles(dir);
  assert.deepEqual([...routes.keys()].sort(), ["/", "/assets/app-1.js", "/assets/font-2.woff2", "/assets/style-3.css"]);
  assert.equal(routes.get("/assets/font-2.woff2")?.type, "font/woff2");
  assert.match(routes.get("/")!.body.toString(), /<html lang="(it|en)">/);
  assert.equal(pageFiles(join(root, "missing")).size, 0);
  // F161-15: each server gives its own page, never the other's.
  writeFileSync(join(dir, "installer.html"), "<title>installer</title>");
  assert.deepEqual([...pageFiles(dir).keys()], [...routes.keys()]);
  assert.match(pageFiles(dir, "installer.html").get("/")!.body.toString(), /installer/);
});

/** A port free right now, for a real panel (F151-11: the opening code is asked to it). */
async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

test("F140-06 sessionPanel: calls and reports in the history, questions only through files, the address on the project", async () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-session-panel-")));
  const project = projectKey(root);
  const session = newSessionId();
  const history = openHistory(root, home, new Date(), session);
  // The single panel lists only the questions of live sessions: this one has its session file, as mcp-server.ts writes it.
  const stop = startSession(root, session, home);
  let viewers = 0;
  let live: PanelInfo | null = null;
  const opened: string[] = [];
  let started = true;
  const panel = sessionPanel({ home, project, session }, history, async () => live, () => viewers, async (url) => (opened.push(url), started));
  const served = (await servePanel(home, { updateCheck: false, catalog: [], times: { openingMs: 1, returnMs: 1 }, firstPort: await freePort() }))!;
  try {
    assert.equal(await panel.open(), null, "no panel: nothing opened");
    live = served.info;
    // F151-11: the browser gets a one-time code, never the token; the address comes back only if it did not start.
    assert.equal(await panel.open(), "opened");
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.match(opened.pop()!, new RegExp(`^http://127\\.0\\.0\\.1:${live.port}/\\?c=[0-9a-f]{64}#/\\?project=${project}$`));
    started = false;
    assert.match(((await panel.open()) as { address: string }).address, /\?c=[0-9a-f]{64}#/);
    assert.equal(opened.length, 1);

    // F158 §7: a panel older than this session answers 404 to the request: the session decides from viewers, as before.
    const code = "a".repeat(64);
    const older = createServer((req, res) => {
      const known = req.url === "/api/panel/code";
      res.writeHead(known ? 200 : 404, { "content-type": known ? "application/json" : "text/plain" }).end(known ? JSON.stringify({ code }) : "");
    });
    await new Promise<void>((resolve) => older.listen(0, "127.0.0.1", resolve));
    live = { ...served.info, port: (older.address() as AddressInfo).port };
    started = true;
    viewers = 1;
    assert.equal(await panel.open(true), "page", "a page already open: nothing opened");
    assert.equal(opened.length, 1);
    assert.equal(await panel.open(), "opened", "open_panel always opened it");
    assert.match(opened[1]!, new RegExp(`:${live.port}/\\?c=${code}#`));
    viewers = 0;
    live = served.info;
    await new Promise((resolve) => older.close(resolve));

    const agents = agentSession(history);
    assert.equal(agents.report("AISA-02", "Esito: fatto."), "unknown", "an agent not loaded in this session");
    agents.record({ id: "AISA-02", codeName: "AISA-02 · ALTAIR", role: "Architect", department: "AISA · Software", director: false, task: "Rivedi", taskId: "F99-01" });
    assert.equal(agents.report("AISA-02", "Esito: fatto."), "saved");

    const asked = panel.ask(question, new AbortController().signal, { kind: "design", expiresAt: new Date(Date.now() + 60_000) });
    assert.equal(await answerFile(home, "B", "ok"), "Quale strada?");
    assert.deepEqual(await asked, { choices: ["B"], note: "ok" });
    const past = projectHistory(project, home).session(session)!;
    assert.deepEqual(past.activity.map((a) => [a.id, a.taskId, a.report]), [["AISA-02", "F99-01", "Esito: fatto."]]);
    assert.deepEqual(past.questions.map((q) => [q.question, q.answer?.choices]), [["Quale strada?", ["B"]]]);

    // A cancelled question goes from questions/ and rejects with the signal's reason.
    const cancel = new AbortController();
    const cancelled = panel.ask(question, cancel.signal);
    await new Promise((resolve) => setTimeout(resolve, 50));
    cancel.abort(new Error("stop"));
    await assert.rejects(cancelled, /stop/);
    assert.deepEqual(pendingQuestions(home), []);

    // F122-05: closed only after a page was open, read from panel.json at every call.
    assert.equal(panel.closedAfterViewing(), false);
    viewers = 1;
    assert.deepEqual([panel.hasViewers(), panel.closedAfterViewing()], [true, false]);
    viewers = 0;
    assert.deepEqual([panel.hasViewers(), panel.closedAfterViewing()], [false, true]);
  } finally {
    await served.close();
    stop?.();
    rmSync(home, { recursive: true, force: true });
  }
});

test("F140-06 sessionPanel with the history off: questions still go through files, report still needs a loaded agent", async () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-session-panel-")));
  const session = newSessionId();
  const stop = startSession(root, session, home);
  const panel = sessionPanel({ home, project: projectKey(root), session }, undefined, async () => null, () => 0);
  try {
    const agents = agentSession(undefined);
    agents.record({ id: "AISA-02", codeName: "AISA-02 · ALTAIR", role: "Architect", department: "AISA · Software", director: false, task: "" });
    assert.equal(agents.report("AISA-02", "Esito: fatto."), "unsaved");
    const asked = panel.ask(question, new AbortController().signal);
    await answerFile(home, "A (Consigliata)");
    assert.deepEqual(await asked, { choices: ["A (Consigliata)"], note: "" });
    assert.equal(existsSync(join(home, ".aigentrica", "history")), false, "nothing written in the history");
  } finally {
    stop?.();
    rmSync(home, { recursive: true, force: true });
  }
});

test("with --panel: open_panel on the single panel, ask_user answered through the file, calls in the history (F120, F140-06)", async () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-panel-e2e-")));
  // F87-04: a fake browser in PATH that writes down each address it is asked to open.
  const openedLog = join(home, "opened.log");
  for (const name of ["open", "xdg-open"]) writeFileSync(join(home, name), `#!/bin/sh\necho "$1" >> "${openedLog}"\n`, { mode: 0o755 });
  const opened = () => (existsSync(openedLog) ? readFileSync(openedLog, "utf8").trim().split("\n") : []);
  const client = new Client({ name: "test", version: "0" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [join(import.meta.dirname, "server.ts"), "--lang", "it", "--panel", "--agents", "aisa", "--no-update-check"],
      cwd: repo,
      // HOME without saved configuration (F29): only the flags count, the real home folder stays out.
      env: { PATH: home, HOME: home, USERPROFILE: home },
      stderr: "pipe",
    }),
  );
  try {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), ["agent", "ask_user", "ask_user_design", "check", "design", "eval", "library", "list_agents", "open_panel", "report"]);
    const texts = (result: Record<string, unknown>) => (result.content as { text: string }[]).map((c) => c.text);
    const waitOpened = async (n: number) => {
      for (let i = 0; i < 300 && opened().length < n; i++) await new Promise((resolve) => setTimeout(resolve, 50));
      return opened();
    };
    // F87-04: the first AIgentrica call opens the panel once, on this project; the next ones do not.
    // F151-11: a one-time code in the address, never the token.
    const address = new RegExp(`^http://127\\.0\\.0\\.1:\\d+/\\?c=[0-9a-f]{64}#/\\?project=${projectKey(repo)}$`);
    if (process.platform !== "win32") {
      // F140-QA-08-01: the server starts the panel at startup; under the load of the whole suite it can take longer than
      // ensurePanel's 5 s, and then the first call has no address to open. Waiting for panel.json tests the opening alone.
      for (let i = 0; i < 400 && !existsSync(join(home, ".aigentrica", "panel.json")); i++) await new Promise((resolve) => setTimeout(resolve, 50));
      await client.callTool({ name: "list_agents" });
      await client.callTool({ name: "check" });
      const [first] = await waitOpened(1);
      assert.match(first!, address);
    }
    // F158: the first call's opening is in progress (the fake browser never connects), so open_panel opens nothing else.
    // On Windows nothing was opened above, and the PATH has no cmd: the answer gives the address with a one-time code
    // (F151-11), never the token.
    const answer = texts(await client.callTool({ name: "open_panel" }))[0]!;
    if (process.platform === "win32") {
      assert.match(answer, /\?c=[0-9a-f]{64}/);
      assert.doesNotMatch(answer, /\?t=/);
    } else assert.equal(answer, T.server.openPanel.opening);
    const url = JSON.parse(readFileSync(join(home, ".aigentrica", "panel.json"), "utf8")).url as string;
    if (process.platform !== "win32") {
      const [first, ...others] = opened();
      assert.deepEqual(others, [], "one page only");
      await login(first!.split("#")[0]!);
      assert.equal((await call(first!.split("#")[0]!)).status, 403, "the code opens once");
    }

    await client.getPrompt({ name: "aisa-02-software", arguments: { task: "Rivedi   i confini\ndel modulo." } });
    // F42: the check tool on this repository's plan; report always saves and warns about the missing parts.
    assert.deepEqual(texts(await client.callTool({ name: "check" })), ["plan/ e audit/: nessun problema di formato."]);
    const partial = texts(await client.callTool({ name: "report", arguments: { id: "aisa-02", summary: "Rilievi: due, in check.ts." } }));
    assert.equal(partial[0], "Resoconto di AISA-02 · ALTAIR salvato nel pannello.");
    assert.match(partial[1]!, /^Nel resoconto non trovo l'esito, le domande aperte: /);
    assert.equal((await client.callTool({ name: "report", arguments: { id: "aisa-03", summary: "Esito: fatto." } })).isError, true, "not loaded");

    // F122-05: a page connected and closed: the next tool answer carries the command to reopen it, only once.
    const cookie = await login(url.split("#")[0]!);
    const events = request(`${new URL(url).origin}/api/events`, { headers: { Cookie: cookie } });
    await new Promise<void>((resolve) => events.on("response", (res) => res.once("data", () => resolve())).end());
    let seen = false;
    for (let i = 0; i < 100 && !seen; i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      seen = (JSON.parse(readFileSync(join(home, ".aigentrica", "panel.json"), "utf8")) as { viewers: number }).viewers > 0;
    }
    assert.ok(seen, "panel.json counts the open page");
    texts(await client.callTool({ name: "check" }));
    events.destroy();
    let closed: string[] = [];
    for (let i = 0; i < 100 && closed.length < 2; i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      closed = texts(await client.callTool({ name: "check" }));
    }
    assert.equal(closed[1], T.server.panelClosed);
    assert.match(closed[1]!, /`!aigentrica-mcp panel`/);
    assert.equal(texts(await client.callTool({ name: "check" })).length, 1, "once per session");

    const result = client.callTool({ name: "ask_user", arguments: question });
    assert.equal(await answerFile(home, "A (Consigliata)", "procedi"), "Quale strada?");
    assert.equal(((await result).content as { text: string }[])[0]!.text, "L'utente ha scelto: A (Consigliata).\nNota dell'utente: procedi");

    // F80-03: task_id is optional, only its format is checked, and it reaches the history (upper case).
    const wrong = await client.callTool({ name: "agent", arguments: { id: "aisa-02", task_id: "uno" } });
    assert.equal(wrong.isError, true, "task_id in the wrong format");
    assert.equal((await client.callTool({ name: "agent", arguments: { id: "aisa-02", task: "Con attività", task_id: "f99-01" } })).isError, undefined);
    // The history is written in the background: wait for the line instead of reading it at once (CI is slower).
    for (let i = 0; i < 100 && lastTaskId(repo, home) !== "F99-01"; i++) await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(lastTaskId(repo, home), "F99-01");
    assert.equal(savedSessions(repo, home)[0]!.questions, 1);
  } finally {
    await client.close();
    await stopPanel(home);
    rmSync(home, { recursive: true, force: true });
  }
});

test("F108-04: the design tool with a real client: the server asks through the file, the user's answer is what is recorded", async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-design-tool-")));
  const client = new Client({ name: "test", version: "0" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [join(import.meta.dirname, "server.ts"), "--lang", "it", "--panel", "--agents", "aiwda", "--no-update-check", "--no-ratings"],
      // The project folder is a temporary one: design/ is written there, never in this repository.
      cwd: dir,
      env: { PATH: dir, HOME: dir, USERPROFILE: dir },
      stderr: "pipe",
    }),
  );
  try {
    const text = (result: Record<string, unknown>) => (result.content as { text: string }[])[0]!.text;
    const design = (args: Record<string, unknown>) => client.callTool({ name: "design", arguments: { project: "shop", ...args } });
    const answer = (choice: string, note = "") => answerFile(dir, choice, note);
    const file = () => JSON.parse(readFileSync(join(dir, "design/shop/design.json"), "utf8"));

    assert.match(text(await design({ action: "store", screen: "home", html: "<p>x</p>", source: "model" })), /non esiste: comincia con action brief/);
    assert.match(text(await design({ action: "brief", name: "Shop", text: "# Product Brief" })), /design\/shop\/brief\.md/);
    // F108-PRIV-01: Stitch only after the notice, which the server asks itself.
    const refused = await design({ action: "store", screen: "home", html: "<p>x</p>", source: "stitch" });
    assert.equal(refused.isError, true);
    assert.match(text(refused), /serve l'avviso/);
    const notice = design({ action: "notice" });
    assert.match(await answer("Ho capito, uso Stitch"), /revisori umani/);
    assert.match(text(await notice), /Avviso accettato/);
    assert.equal(file().notice.version, 1);
    assert.match(text(await design({ action: "store", screen: "home", name: "Home", device: "mobile", html: "<p>1</p>", source: "stitch", stitch_screen: "s1" })), /Revisione 1 archiviata/);

    // F169: the questions have their own tool, and the file says what the studio opens on.
    const asks = (args: Record<string, unknown>) => client.callTool({ name: "ask_user_design", arguments: { project: "shop", ...args } });
    const pending = async () => {
      for (let i = 0; i < 200 && pendingQuestions(dir).length === 0; i++) await new Promise((resolve) => setTimeout(resolve, 50));
      return pendingQuestions(dir)[0]!;
    };
    // F169-UX-01: a panel before 2.25.0 lets a note go without an option: the agent gets the words, nothing is recorded.
    const lone = asks({ action: "review", screen: "home" });
    const q = await pending();
    assert.deepEqual("design" in q && q.design, { action: "review", project: "shop", screen: "home", revision: 1 });
    assert.equal(writeAnswer(dir, { project: q.project, session: q.session, qid: q.qid }, { choices: [], note: "Totale più grande" }), "bad");
    writeFileSync(join(questionsDir(dir), q.project, `${q.session}-${q.qid}.answer.json`), JSON.stringify({ version: 1, packageVersion: "2.24.0", qid: q.qid, choices: [], note: "Totale più grande", answeredAt: new Date().toISOString() }));
    assert.match(text(await lone), /senza scegliere un'opzione: «Totale più grande»/);
    assert.equal(file().screens.home.revisions[0].state, "in_review");
    assert.equal((await asks({ action: "brief", text: "x" })).isError, true, "only the actions that ask");

    const review = asks({ action: "review", screen: "home" });
    assert.match(await answer("Approva", "Chiara"), /revisione 1 della schermata «home»/);
    assert.match(text(await review), /^Revisione approvata\.\nNota dell'utente: Chiara$/);
    assert.deepEqual([file().screens.home.revisions[0].state, file().screens.home.revisions[0].reason], ["approved", "Chiara"]);

    // F108-UX-02: a separate question; «Not now» records nothing.
    const notNow = design({ action: "authorise" });
    assert.match(await answer("Non ora"), /home 1/);
    assert.match(text(await notNow), /non autorizzata/);
    assert.equal(file().implementation, undefined);
    const yes = design({ action: "authorise" });
    await answer("Autorizza");
    assert.match(text(await yes), /autorizzata sulle revisioni home 1/);
    assert.deepEqual(file().implementation.revisions, { home: 1 });

    // F131-08: a plan that gives a stored screen another device says so in a line; the stored device stays.
    mkdirSync(join(dir, "plan"));
    writeFileSync(join(dir, "plan", "01-shop.md"), "## Schermate\n\n| Rotta | Dispositivo |\n|---|---|\n| / | desktop |\n");
    assert.match(text(await design({ action: "screens" })), /home: archiviata come mobile, il piano dice desktop; resta il dispositivo archiviato\./);
    assert.equal(file().screens.home.device, "mobile");
  } finally {
    await client.close();
    await stopPanel(dir);
    rmSync(dir, { recursive: true, force: true });
  }
});

/** A server with the panel on, in English, on a temporary project that is also its home, and its design tool. */
async function designServer(name: string) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), name)));
  const client = new Client({ name: "test", version: "0" });
  const start = () =>
    client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [join(import.meta.dirname, "server.ts"), "--lang", "en", "--panel", "--agents", "aiwda", "--no-update-check"],
        cwd: dir,
        env: { PATH: dir, HOME: dir, USERPROFILE: dir },
        stderr: "pipe",
      }),
    );
  /** The answer's lines, with «!» first if it is an error. */
  const design = async (args: Record<string, unknown>) => {
    const result = await client.callTool({ name: "design", arguments: { project: "shop", ...args } });
    return `${result.isError ? "!" : ""}${(result.content as { text: string }[]).map((c) => c.text).join("\n")}`;
  };
  return { dir, start, design, client };
}

test("F145-05: the design tool, action by action: missing fields, refusals, the plan's screens and import's questions", async () => {
  const d = en.design;
  const { dir, start, design, client } = await designServer("aigentrica-design-actions-");
  const file = () => JSON.parse(readFileSync(join(dir, "design/shop/design.json"), "utf8"));
  const brief = () => readFileSync(join(dir, "design/shop/brief.md"), "utf8");
  const plan = (rows: string[]) => writeFileSync(join(dir, "plan", "01-shop.md"), `## Screens\n\n| Route | Device | Description |\n|---|---|---|\n${rows.join("\n")}\n`);
  await start();
  try {
    // Before the project exists.
    const noProject = `!${d.errors["no-project"]("shop")}`;
    for (const action of ["screens", "notice", "authorise"]) assert.equal(await design({ action }), noProject, action);
    assert.equal(await design({ action: "import", screens: [] }), noProject);
    assert.equal(await design({ action: "review", screen: "home" }), noProject);
    // The fields each action needs, checked before the project.
    assert.equal(await design({ action: "brief" }), `!${d.missing("text")}`);
    assert.equal(await design({ action: "review" }), `!${d.missing("screen")}`);
    assert.equal(await design({ action: "import" }), `!${d.missing("screens")}`);
    assert.equal(await design({ action: "store" }), `!${d.missing("screen")}`);
    assert.equal(await design({ action: "store", screen: "home" }), `!${d.missing("path, html")}`);
    assert.equal(await design({ action: "store", screen: "home", html: "x" }), `!${d.missing("source")}`);

    assert.equal(await design({ action: "brief", text: "# Product Brief\n\nColours: #112233" }), d.briefSaved("shop"));
    assert.equal(await design({ action: "brief", text: "Fast.", section: " Goals " }), d.sectionSaved("shop", "Goals"));
    assert.match(brief(), /^## Goals\n\nFast\.$/m);

    // Without tables in the plan: no list, and store takes any id.
    assert.equal(await design({ action: "screens" }), d.noPlan);
    const stored = await design({ action: "store", screen: "free", html: "<p>1</p>", source: "model" });
    assert.equal(stored, `${d.stored("shop", "free", 1, 8, createHash("sha256").update("<p>1</p>").digest("hex"))}\n${d.noPlan}`);

    // The plan's screens: the mobile prompt first in each route, the skipped rows with their line, then what changed.
    mkdirSync(join(dir, "plan"));
    plan(["| /pay | desktop | Pay |", "| /pay | mobile | Pay |", "| /cart | mobile | |", "| /bad | watch | |"]);
    const skipped = d.skippedLine("plan/01-shop.md", 8, d.skipped.device!);
    const line = (id: string, route: string, device: string) => d.screenLine(id, route, device, "F1");
    assert.equal(await design({ action: "screens" }), [d.screensRead(3, "plan/01-shop.md"), line("pay-mobile", "/pay", "mobile"), line("pay", "/pay", "desktop"), line("cart", "/cart", "mobile"), skipped].join("\n"));
    assert.ok(brief().includes(d.screenPrompt({ id: "pay-mobile", route: "/pay", device: "mobile", phase: "F1", description: "Pay" }, "shop", "#112233")));
    plan(["| /pay | desktop | Pay |", "| /pay | mobile | Pay |", "| /help | mobile | |", "| /about | mobile | |"]);
    assert.equal((await design({ action: "screens" })).split("\n").slice(-2).join("\n"), `${d.added("help, about")}\n${d.removed("cart")}`);
    assert.equal(await design({ action: "store", screen: "promo", html: "x", source: "model" }), `!${d.errors["off-plan"]("promo", "pay, pay-mobile, help, about")}`);
    assert.match(await design({ action: "store", screen: "promo", html: "x", source: "model", extra: "campaign" }), new RegExp(`\\n${d.offPlan("campaign")}$`));

    // The notice: import needs it, and a refusal closes the way to Stitch until it is asked again.
    const importing = { action: "import", screens: [{ id: "s1", title: "Pay" }, { id: "s2", title: "Promo" }, { id: "s3", title: "Old" }, { id: "s4", title: "Lost" }, { id: "s5", title: "Help" }, { id: "s6", title: "About" }] };
    assert.equal(await design(importing), `!${d.errors["no-notice"]("shop")}`);
    const declined = design({ action: "notice" });
    assert.equal(await answerFile(dir, d.notice.decline), d.notice.question);
    assert.equal(await declined, d.noticeDeclined);
    assert.equal(await design(importing), `!${d.errors["without-stitch"]("shop")}`);
    const accepted = design({ action: "notice" });
    await answerFile(dir, d.notice.accept);
    assert.equal(await accepted, d.noticeAccepted);
    assert.equal(await design({ action: "import", screens: [] }), d.import.nothing);

    // import, one question per screen. Four free: «Plan screen» with the id in the note, asked once more if it is wrong.
    const i = d.import;
    const imported = design(importing);
    const ask = (k: number) => i.question(importing.screens[k]!.title, importing.screens[k]!.id);
    assert.equal(await answerFile(dir, i.plan, "nope"), ask(0));
    assert.equal(await answerFile(dir, i.plan, "Pay-Mobile"), `${ask(0)}\n\n${i.planIdNeeded}`);
    assert.equal(await answerFile(dir, i.offPlan), ask(1));
    assert.equal(await answerFile(dir, i.offPlan, "campaign"), `${ask(1)}\n\n${i.noteNeeded}`);
    assert.equal(await answerFile(dir, i.discard), ask(2));
    assert.equal(await answerFile(dir, i.offPlan), ask(3));
    assert.equal(await answerFile(dir, i.offPlan), `${ask(3)}\n\n${i.noteNeeded}`);
    assert.equal(await answerFile(dir, i.plan, "help"), ask(4));
    // Two free left: each is an option of its own.
    assert.equal(await answerFile(dir, "about"), ask(5));
    assert.equal(
      await imported,
      [i.steps([i.line("s1", "pay-mobile"), i.line("s2", "promo-2", "campaign"), i.line("s5", "help"), i.line("s6", "about")].join("\n")), i.discarded(1), i.pending("s4")].join("\n"),
    );
    assert.deepEqual(file().ignored, ["s3"]);

    // review: changes with a note, a rejection without one; then nothing is left to review or to authorise.
    const changes = design({ action: "review", screen: "free" });
    await answerFile(dir, d.review.changes, "Bigger");
    assert.equal(await changes, `${d.decided.changes}\n${d.note("Bigger")}`);
    const rejected = design({ action: "review", screen: "free" });
    await answerFile(dir, d.review.reject);
    assert.equal(await rejected, d.decided.rejected);
    assert.equal(await design({ action: "review", screen: "free" }), `!${d.errors["not-reviewable"]("free 1: rejected")}`);
    assert.equal(await design({ action: "authorise" }), `!${d.errors["not-approved"]("pay, pay-mobile, help, about, free, promo")}`);
    writeFileSync(join(dir, "design/shop/design.json"), "{");
    assert.equal(await design({ action: "screens" }), `!${d.errors["invalid-file"]("design/shop/design.json")}`);
  } finally {
    await client.close();
    await stopPanel(dir);
    rmSync(dir, { recursive: true, force: true });
  }
});

test("F145-05: with a panel this session cannot read, the design tool asks nothing, records nothing and says why", async () => {
  const d = en.design;
  const { dir, start, design, client } = await designServer("aigentrica-design-other-");
  mkdirSync(join(dir, ".aigentrica"), { mode: 0o700 });
  writeFileSync(join(dir, ".aigentrica", "panel.json"), JSON.stringify({ version: 2, packageVersion: "9.0.0", pid: process.pid }), { mode: 0o600 });
  await start();
  try {
    const noAnswer = `${d.noAnswer}\n${en.server.otherPanel("9.0.0", VERSION)}`;
    await design({ action: "brief", text: "# Brief" });
    for (const _ of [1, 2]) assert.equal(await design({ action: "notice" }), noAnswer, "every time, as ask_user");
    await design({ action: "store", screen: "home", html: "x", source: "model" });
    assert.equal(await design({ action: "review", screen: "home" }), noAnswer);
    const path = join(dir, "design/shop/design.json");
    const saved = JSON.parse(readFileSync(path, "utf8"));
    assert.equal(saved.screens.home.revisions[0].state, "in_review", "a later review asks again");
    saved.screens.home.revisions[0].state = "approved";
    writeFileSync(path, JSON.stringify({ ...saved, notice: { version: 1, acceptedAt: "2026-12-21T10:00:00Z" } }));
    assert.equal(await design({ action: "authorise" }), noAnswer);
    assert.equal(await design({ action: "import", screens: [{ id: "s1", title: "Pay" }] }), d.import.stopped);
  } finally {
    await client.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("F140-07: a panel of a format this session cannot read: notice once, ask_user to the terminal at once, open_panel says why", async () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-panel-other-")));
  mkdirSync(join(home, ".aigentrica"), { mode: 0o700 });
  // The test process stands for the newer panel: alive, and it wrote panel.json in a format this package does not read.
  writeFileSync(join(home, ".aigentrica", "panel.json"), JSON.stringify({ version: 2, packageVersion: "9.0.0", pid: process.pid }), { mode: 0o600 });
  const client = new Client({ name: "test", version: "0" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [join(import.meta.dirname, "server.ts"), "--lang", "en", "--panel", "--agents", "aisa", "--no-update-check"],
      cwd: repo,
      env: { PATH: home, HOME: home, USERPROFILE: home },
      stderr: "pipe",
    }),
  );
  try {
    const text = (result: Record<string, unknown>) => (result.content as { text: string }[]).map((c) => c.text).join("\n");
    // The server speaks English (--lang en); this process may not.
    const notice = `Notice for the user: the panel running on this computer is AIgentrica 9.0.0 and does not work with this session (${VERSION}).`;
    assert.ok(text(await client.callTool({ name: "list_agents" })).includes(notice), "the first answer carries the notice");
    assert.ok(!text(await client.callTool({ name: "check" })).includes(notice), "only once");
    const started = Date.now();
    const asked = await client.callTool({ name: "ask_user", arguments: { question: "Which one?", options: [{ label: "A", description: "" }, { label: "B", description: "" }] } });
    assert.ok(text(asked).startsWith(notice));
    assert.ok(Date.now() - started < 5000, "no wait for an answer that cannot come");
    const open = await client.callTool({ name: "open_panel" });
    assert.equal(open.isError, true);
    assert.ok(text(open).startsWith(notice));
    assert.deepEqual(JSON.parse(readFileSync(join(home, ".aigentrica", "panel.json"), "utf8")).version, 2, "no other panel wrote over it");
  } finally {
    await client.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("F155-08: the preview's forwarding script goes first in <head>, never before the doctype", () => {
  const page = "<!DOCTYPE html><html lang=\"en\"><head><title>x</title></head><body></body></html>";
  assert.equal(withForward(page), `<!DOCTYPE html><html lang="en"><head>${PREVIEW_FORWARD}<title>x</title></head><body></body></html>`);
  assert.equal(withForward("<!doctype html><html><body>b</body></html>"), `<!doctype html><html>${PREVIEW_FORWARD}<body>b</body></html>`);
  assert.equal(withForward("<!doctype html>\n<p>b</p>"), `<!doctype html>${PREVIEW_FORWARD}\n<p>b</p>`);
  assert.equal(withForward("<p>b</p>"), `${PREVIEW_FORWARD}<p>b</p>`);
  assert.equal(withForward('<html><header>h</header><head data-x="1"></head></html>'), `<html><header>h</header><head data-x="1">${PREVIEW_FORWARD}</head></html>`, "<header> is not <head>");
  // Only a number or one of the zoom keys leaves the frame, to «*» because the sandbox's origin is opaque.
  assert.match(PREVIEW_FORWARD, /postMessage\(Object\.assign\(\{aigentrica:1\},m\),"\*"\)/);
  assert.doesNotMatch(PREVIEW_FORWARD, /cookie|location|fetch|innerHTML/);
});

test("Codex: a panel question works without saving a session or report", async () => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-codex-panel-")));
  const client = new Client({ name: "codex-mcp-client", version: "0" });
  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath,
      args: [join(import.meta.dirname, "server.ts"), "--lang", "en", "--panel", "--no-history", "--no-update-check"],
      cwd: home, env: { PATH: home, HOME: home, USERPROFILE: home }, stderr: "pipe",
    }));
    assert.match(client.getInstructions() ?? "", /ask_user_design.*open_panel/);
    const result = client.callTool({ name: "ask_user", arguments: question });
    assert.equal(await answerFile(home, "B"), question.question);
    assert.match(JSON.stringify((await result).content), /chose: B/);
    await client.callTool({ name: "agent", arguments: { id: "aisa-01" } });
    const report = await client.callTool({ name: "report", arguments: { id: "aisa-01", summary: "Test report." } });
    assert.match(JSON.stringify(report.content), /history is off/);
    assert.deepEqual(savedSessions(home, home), []);
  } finally {
    await client.close();
    await stopPanel(home);
    rmSync(home, { recursive: true, force: true });
  }
});
