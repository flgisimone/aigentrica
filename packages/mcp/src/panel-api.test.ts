// The single panel's API (F140-06): state for every project of the registry, routes of one project resolved only through
// the registry, «Add to the registry» from a session file that is not trusted. On a temporary home: no test touches the
// real ~/.aigentrica.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { ServerResponse } from "node:http";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, parse } from "node:path";
import { after, test } from "node:test";
import { clientWriter } from "./client-config.ts";
import { newSessionId, openHistory, projectKey } from "./history.ts";
import { cachedState, checkFolder, panelState, projectAnswers, projectRoute, registerFolder, registerSession, writtenPath, resolveProject, signature, workspace, type ApiContext } from "./panel-api.ts";
import { readState, type State } from "./project.ts";
import { addProject, readRegistry, updateRegistry } from "./projects.ts";
import { askThroughFile } from "./questions.ts";
import { sessionsDir, startSession } from "./sessions.ts";
import { T } from "./texts/index.ts";

// F140-09: the native call, as realRoot: on Windows the temporary folder can have an 8.3 name.
const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "aigentrica-panel-api-")));
after(() => rmSync(temp, { recursive: true, force: true }));
let n = 0;
function place() {
  const home = join(temp, `home${++n}`);
  mkdirSync(home);
  const folder = (name: string) => {
    const root = join(temp, `${name}${n}`);
    mkdirSync(root);
    return root;
  };
  return { home, folder };
}
const context = (home: string, historyOn = true): ApiContext => ({
  home,
  catalog: [],
  historyOn,
  latest: () => undefined,
  update: () => undefined,
  kind: "source",
  writer: () => clientWriter(async () => ({ status: 0, stdout: "", stderr: "" })),
  claude: () => async () => ({ status: 0, stdout: "", stderr: "" }),
});
const agent = { id: "AISA-04", codeName: "ANTARES", role: "Backend", department: "AISA · Software", director: false };

/** A response that records status and body, enough for projectRoute. */
function response() {
  const out = { status: 0, body: "" };
  const res = {
    writeHead(status: number) {
      out.status = status;
      return res;
    },
    end(body = "") {
      out.body = String(body);
    },
  };
  return { res: res as unknown as ServerResponse, out };
}

test("panelState: projects in name order with their signals, all questions, unregistered sessions and the chosen project's live sessions", async () => {
  const { home, folder } = place();
  const shop = folder("shop");
  const blog = folder("blog");
  const loose = folder("loose");
  addProject(shop, "shop", home);
  addProject(blog, "blog", home);
  rmSync(blog, { recursive: true });
  const session = newSessionId();
  const history = openHistory(shop, home, new Date(), session);
  history.append({ type: "call", agent, task: "Build the API", taskId: "F1-01" });
  await history.flush();
  const stops = [startSession(shop, session, home)!, startSession(loose, newSessionId(), home)!];
  const controller = new AbortController();
  const qid = randomUUID();
  const asked = askThroughFile({ home, project: projectKey(shop), session, kind: "ask_user", expiresAt: new Date(Date.now() + 60_000) }, { id: qid, askedAt: new Date().toISOString(), header: "", question: "?", options: [{ label: "A", description: "" }, { label: "B", description: "" }], multiple: false }, controller.signal, 10);
  try {
    const state = await panelState(context(home), projectKey(shop));
    assert.deepEqual(state.projects.map((p) => [p.name, p.missing, p.questions, p.sessions]), [["blog", true, 0, 0], ["shop", false, 1, 1]]);
    assert.deepEqual(state.questions.map((q) => [q.id, q.project, q.session]), [[qid, projectKey(shop), session]]);
    assert.deepEqual(state.unregistered.map((u) => [u.project, u.root]), [[projectKey(loose), loose]]);
    assert.equal(state.unknown, false);
    assert.equal(state.current?.sessions.length, 1);
    assert.deepEqual(state.current?.sessions[0]?.activity.map((a) => a.taskId), ["F1-01"]);
    assert.equal(state.current?.project?.root, shop);
    // History off (§2.9): sessions and questions, no agents.
    const off = await panelState(context(home, false), projectKey(shop));
    assert.deepEqual(off.current?.sessions[0]?.activity, []);
    // A folder that is gone: no project files, the rest from the history.
    const gone = await panelState(context(home), projectKey(blog));
    assert.equal(gone.current?.missing, true);
    assert.equal(gone.current?.project, null);
    // An id not in the registry (F140-IA-05), and no project chosen.
    assert.equal((await panelState(context(home), projectKey(loose))).unknown, true);
    assert.equal((await panelState(context(home), null)).current, null);
    assert.equal(resolveProject(home, "../../etc"), null);
  } finally {
    controller.abort();
    await asked.catch(() => {});
    for (const stop of stops) stop();
  }
});

test("projectRoute: only registered ids; a missing folder answers from the history and refuses the project's files", async () => {
  const { home, folder } = place();
  const shop = folder("shop");
  addProject(shop, undefined, home);
  const ctx = context(home);
  const route = async (path: string, query: Record<string, string>) => {
    const { res, out } = response();
    const handled = await projectRoute(ctx, path, new URLSearchParams(query), res);
    return { handled, ...out };
  };
  assert.equal((await route("/api/state", {})).handled, false);
  assert.equal((await route("/api/plan", { project: "0".repeat(32) })).status, 404);
  assert.equal((await route("/api/plan", {})).status, 404);
  assert.equal((await route("/api/plan", { project: projectKey(shop) })).status, 200);
  rmSync(shop, { recursive: true });
  assert.equal((await route("/api/plan", { project: projectKey(shop) })).status, 409);
  const history = await route("/api/history", { project: projectKey(shop) });
  assert.equal(history.status, 200);
  assert.deepEqual(JSON.parse(history.body), []);
  assert.equal((await route("/api/task", { project: projectKey(shop), id: "../x" })).status, 404);
});

test("projectAnswers and workspace: answers of every session with their session; one card per project", async () => {
  const { home, folder } = place();
  const shop = folder("shop");
  addProject(shop, undefined, home);
  mkdirSync(join(shop, "plan"));
  writeFileSync(join(shop, "plan", "README.md"), "# Plan\n\n## Phases\n\n| Phase | File | Content | Status |\n|---|---|---|---|\n");
  const first = newSessionId(new Date(Date.now() - 60_000));
  const history = openHistory(shop, home, new Date(), first);
  const q1 = randomUUID();
  history.append({ type: "question", qid: q1, header: "", question: "?", options: [{ label: "A", description: "" }, { label: "B", description: "" }], multiple: false });
  history.append({ type: "answer", qid: q1, choices: ["A"], note: "" });
  await history.flush();
  assert.deepEqual(projectAnswers(home, projectKey(shop)).map((q) => [q.id, q.session, q.answer?.choices]), [[q1, first, ["A"]]]);
  const cards = workspace(home);
  assert.deepEqual(cards.map((c) => [c.id, c.missing, c.questions, c.sessions, c.phase]), [[projectKey(shop), false, 0, 0, null]]);
});

test("F141-06: /api/state says the source; the state is read once per plan/ change, GitHub at most every 15 s and again after 5 minutes", async () => {
  const { home, folder } = place();
  const local = folder("local");
  addProject(local, undefined, home);
  mkdirSync(join(local, "plan"));
  writeFileSync(join(local, "plan", "README.md"), "# Plan\n\n## Phases\n\n| Phase | File | Content | Status |\n|---|---|---|---|\n");
  const current = (await panelState(context(home), projectKey(local))).current;
  assert.deepEqual(current?.source && [current.source.kind, current.source.repo, current.source.notice, current.source.run], ["plan", null, null, null]);
  // F155-05: without GitHub there is no keychain notice and no git read for freshness.
  assert.deepEqual(current?.source && [current.source.noKeychain, current.source.fresh], [false, null]);

  let reads = 0;
  const read = async (root: string): Promise<State> => (reads++, readState(root));
  const now = Date.now();
  cachedState(home, local, false, now, read);
  cachedState(home, local, true, now + 60_000, read);
  assert.equal(reads, 0, "plan/ only: the read of /api/state is kept until plan/ changes, «Refresh» or not");
  writeFileSync(join(local, "plan", "README.md"), "# Plan\n");
  cachedState(home, local, false, now + 61_000, read);
  assert.equal(reads, 1);

  const remote = folder("remote");
  mkdirSync(join(remote, "plan"));
  updateRegistry(() => [{ id: projectKey(remote), name: "remote", root: remote, addedAt: "2026-12-20T10:00:00Z", github: { state: "owner/state", code: "owner/code" } }], home);
  reads = 0;
  const first = cachedState(home, remote, false, now, read);
  assert.equal(cachedState(home, remote, true, now + 5_000, read), first, "«Refresh» within 15 s keeps the read");
  writeFileSync(join(remote, "plan", "README.md"), "# Plan\n");
  assert.equal(cachedState(home, remote, false, now + 10_000, read), first, "a plan/ change within 15 s too");
  assert.notEqual(cachedState(home, remote, false, now + 16_000, read), first, "then the plan/ change reads GitHub again");
  const second = cachedState(home, remote, false, now + 17_000, read);
  await second.state;
  assert.equal(cachedState(home, remote, false, now + 16_000 + 299_000, read), second);
  // After 5 minutes GitHub is read again, and the previous state is served until the new one arrives (AISA-09).
  let arrive = () => {};
  const slow = (root: string) => new Promise<State>((resolve) => (arrive = () => resolve(readState(root))));
  assert.equal(cachedState(home, remote, false, now + 16_000 + 300_000, slow), second, "after 5 minutes, served while reading");
  assert.equal(cachedState(home, remote, false, now + 16_000 + 301_000, read), second);
  arrive();
  await new Promise((resolve) => setImmediate(resolve));
  const third = cachedState(home, remote, false, now + 16_000 + 302_000, read);
  assert.notEqual(third, second, "then the new read");
  assert.equal(reads, 2);
  // A read that throws is not kept.
  const failing = cachedState(home, remote, true, now + 400_000, () => Promise.reject(new Error("x")));
  await failing.state.catch(() => {});
  assert.notEqual(cachedState(home, remote, false, now + 400_001, read), failing);
  assert.equal(reads, 3);
  // GitHub taken out of the registry: plan/ at once, without waiting for the TTL.
  const before = cachedState(home, remote, false, now + 400_002, read);
  updateRegistry(() => [{ id: projectKey(remote), name: "remote", root: remote, addedAt: "2026-12-20T10:00:00Z" }], home);
  const after = cachedState(home, remote, false, now + 400_003, read);
  assert.notEqual(after, before);
  assert.equal(after.github, false);
});

test("registerSession: the folder of a live unregistered session, through the command's refusals; a session file naming another folder writes nothing", () => {
  const { home, folder } = place();
  const loose = folder("loose");
  const other = folder("other");
  const session = newSessionId();
  const stop = startSession(loose, session, home)!;
  try {
    assert.equal(registerSession(home, projectKey(loose), "20250101T000000Z-00000000").status, 404);
    // A session file rewritten by hand: same project key, another folder. Nothing goes into the registry.
    const path = join(sessionsDir(home), `${projectKey(loose)}-${session}.json`);
    const real = readFileSync(path, "utf8");
    writeFileSync(path, real.replace(JSON.stringify(loose), JSON.stringify(other)));
    assert.equal(registerSession(home, projectKey(loose), session).status, 422);
    writeFileSync(path, real.replace(JSON.stringify(loose), JSON.stringify(home)));
    assert.equal(registerSession(home, projectKey(loose), session).status, 422);
    assert.deepEqual(readRegistry(home), { projects: [] });
    writeFileSync(path, real);
    assert.deepEqual(registerSession(home, projectKey(loose), session), { status: 200, id: projectKey(loose) });
    const read = readRegistry(home);
    assert.deepEqual("projects" in read && read.projects.map((p) => p.root), [loose]);
  } finally {
    stop();
  }
});

test("signature moves with a new live session and with its history", async () => {
  const { home, folder } = place();
  const shop = folder("shop");
  const before = signature(home);
  const session = newSessionId();
  const stop = startSession(shop, session, home)!;
  try {
    const started = signature(home);
    assert.notEqual(started, before);
    const history = openHistory(shop, home, new Date(), session);
    history.append({ type: "call", agent, task: "x" });
    await history.flush();
    assert.notEqual(signature(home), started);
  } finally {
    stop();
  }
});

test("F151-06 (S151-02..04): the written path is cleaned and refused before the disk, on Windows and macOS", () => {
  const mac = (written: unknown) => writtenPath(written, "/Users/anna", "darwin");
  const win = (written: unknown) => writtenPath(written, "C:\\Users\\anna", "win32");
  // Explorer's «Copy as path» and the Finder's, spaces around, ~ as the home.
  assert.deepEqual(win('  "D:\\progetti\\sito vetrina"  '), { path: "D:\\progetti\\sito vetrina" });
  assert.deepEqual(win("d:/progetti/sito"), { path: "d:/progetti/sito" });
  assert.deepEqual(mac("'/Users/anna/sito vetrina' "), { path: "/Users/anna/sito vetrina" });
  assert.deepEqual(mac("~"), { path: "/Users/anna" });
  assert.deepEqual(mac("~/sito"), { path: "/Users/anna/sito" });
  assert.deepEqual(win("~\\sito"), { path: "C:\\Users\\anna\\sito" });
  // F151-UX-01: what the process's folder would complete (percorsi.txt) is not complete.
  for (const written of ['"Uno due"', ".", "D:", "D:sito", "\\Temp", "/Users/anna", "~anna/sito", "sito/"]) assert.deepEqual(win(written), { problem: "relative" }, written);
  for (const written of ["sito", ".", "D:\\sito", "~anna", "~anna/sito"]) assert.deepEqual(mac(written), { problem: "relative" }, written);
  // S151-03: network paths, in every form, before touching the disk.
  for (const written of ["\\\\server\\cartella", "//server/cartella", "\\\\?\\C:\\x", "\\\\.\\C:\\x", '"\\\\server\\x"']) {
    assert.deepEqual(win(written), { problem: "network" }, written);
    assert.deepEqual(mac(written), { problem: "network" }, written);
  }
  for (const written of ["", "   ", '""', 5, undefined, null]) assert.deepEqual(mac(written), { problem: "empty" }, String(written));
  // S151-04: control characters and overlong paths get the one text of a missing folder.
  for (const written of ["/Users/anna/a\nb", "/Users/anna/a\u0000b", `/${"a".repeat(4096)}`]) assert.deepEqual(mac(written), { problem: "notDir" });
});

test("F151-06: the check gives name and real path, one text for missing, file and unreadable, refusals of projects add", () => {
  const home = join(temp, "add-home");
  const root = join(temp, "add-sito");
  mkdirSync(join(home, ".aigentrica"), { recursive: true, mode: 0o700 });
  mkdirSync(root);
  writeFileSync(join(temp, "add-file"), "x");
  const result = { id: projectKey(root), name: "add-sito", root, exists: false };
  assert.deepEqual(checkFolder(home, `"${root}"`), { status: 200, result });
  const notDir = { status: 422, text: T.panel.addPath.notDir };
  assert.deepEqual(checkFolder(home, join(temp, "missing")), notDir);
  assert.deepEqual(checkFolder(home, join(temp, "add-file")), notDir);
  assert.deepEqual(checkFolder(home, home), { status: 422, text: T.projects.refused.home });
  assert.deepEqual(checkFolder(home, temp), { status: 422, text: T.projects.refused.home }, "a folder that contains the home");
  assert.deepEqual(checkFolder(home, join(home, ".aigentrica")), { status: 422, text: T.projects.refused.data });
  assert.deepEqual(checkFolder(home, parse(temp).root), { status: 422, text: T.projects.refused.system }, "/ or the drive, D:\\");
  assert.deepEqual(checkFolder(home, "add-sito"), { status: 422, text: T.panel.addPath.relative });
  assert.deepEqual(readRegistry(home), { projects: [] }, "the check writes nothing");
  // Second step: only the real path shown; already registered is not an error.
  assert.deepEqual(registerFolder(home, root), { status: 200, id: result.id });
  assert.deepEqual(checkFolder(home, root), { status: 200, result: { ...result, exists: true } });
  assert.deepEqual(registerFolder(home, root), { status: 200, id: result.id });
  assert.deepEqual(registerFolder(home, 5), { status: 400, text: T.panel.addPath.empty });
});

test("F151-06 (S151-05): a folder that changes between the two steps is not registered", { skip: process.platform === "win32" }, () => {
  const home = join(temp, "swap-home");
  mkdirSync(join(home, ".aigentrica"), { recursive: true, mode: 0o700 });
  const [a, b, link] = ["swap-a", "swap-b", "swap-link"].map((name) => join(temp, name)) as [string, string, string];
  mkdirSync(a);
  mkdirSync(b);
  symlinkSync(a, link);
  const shown = checkFolder(home, link).result!;
  assert.equal(shown.root, a, "the real path, not the link");
  // The page sends back the link instead of the real path it showed: the real path differs, nothing is written.
  assert.deepEqual(registerFolder(home, link), { status: 409, text: T.panel.addPath.changed });
  rmSync(a, { recursive: true });
  assert.deepEqual(registerFolder(home, shown.root), { status: 422, text: T.panel.addPath.notDir }, "gone since the check");
  assert.equal((readRegistry(home) as { projects: unknown[] }).projects.length, 0);
});
