// The single panel's process (F140-04): panel.json, the lock that leaves one panel, the fixed port with its fallbacks,
// the token new at each start, the closing after the idle time and the access checks. On a temporary home and on free
// ports: no test touches the real ~/.aigentrica or the real panel port.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { randomUUID } from "node:crypto";
import { newSessionId, projectKey } from "./history.ts";
import { takeLock } from "./local-files.ts";
import { ensurePanel, installedVersion, otherPanel, PANEL_PORT, PANEL_PORTS, panelJsonPath, panelReadsDesign, panelViewers, readLivePanel, servePanel, type Handover } from "./panel-process.ts";
import { askToOpen, openingAddress, renewPanel } from "./panel-open.ts";
import { VERSION } from "./prompt.ts";
import { launcherPaths } from "./launcher/files.ts";
import { dataDir } from "./projects.ts";
import { askThroughFile } from "./questions.ts";
import { startSession } from "./sessions.ts";

const temp = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-panel-process-")));
after(() => rmSync(temp, { recursive: true, force: true }));
let n = 0;
const home = () => {
  const dir = join(temp, `home${++n}`);
  mkdirSync(dir);
  return dir;
};
const posix = process.platform !== "win32";
const deadPid = () => spawnSync(process.execPath, ["-e", ""]).pid!;

/** A port free right now, as the first of the panel's ten (the fixed one may be in use on this computer). */
async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

/** A GET with the given Host and cookie, without following redirects. */
function get(port: number, path: string, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; headers: Record<string, string | string[] | undefined> }>((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      res.resume();
      resolve({ status: res.statusCode!, headers: res.headers });
    });
    req.on("error", reject);
    req.end();
  });
}

test("the ten ports end at 29999, below the ephemeral ranges (SEC-122-09)", () => {
  assert.equal(PANEL_PORT, 29990);
  assert.equal(PANEL_PORT + PANEL_PORTS, 30_000);
});

test("servePanel writes a valid panel.json 0600 that readLivePanel accepts, and the token is new at each start", async () => {
  const h = home();
  const first = await servePanel(h, { updateCheck: false, firstPort: await freePort() });
  assert.ok(first);
  const path = panelJsonPath(h);
  const file = JSON.parse(readFileSync(path, "utf8"));
  assert.deepEqual(Object.keys(file).sort(), ["contracts", "packageVersion", "pid", "port", "startedAt", "url", "version", "viewers"]);
  assert.deepEqual(file.contracts, { session: [1], question: [1, 2] });
  assert.equal(file.url, `http://127.0.0.1:${first.info.port}/?t=${file.url.slice(-64)}`);
  if (posix) assert.equal(statSync(path).mode & 0o777, 0o600);
  assert.deepEqual(await readLivePanel(h), first.info);
  await first.close();
  assert.equal(existsSync(path), false);
  assert.equal(existsSync(join(dataDir(h), "panel.lock")), false);
  assert.equal(await readLivePanel(h), null);

  const second = (await servePanel(h, { updateCheck: false, firstPort: await freePort() }))!;
  assert.notEqual(second.info.url.slice(-64), first.info.url.slice(-64));
  await second.close();
});

test("a second panel exits without writing while the first holds the lock; a lock of a dead pid is taken", async () => {
  const h = home();
  const first = (await servePanel(h, { updateCheck: false, firstPort: await freePort() }))!;
  const before = readFileSync(panelJsonPath(h), "utf8");
  assert.equal(await servePanel(h, { updateCheck: false, firstPort: await freePort() }), null);
  assert.equal(readFileSync(panelJsonPath(h), "utf8"), before);
  await first.close();

  writeFileSync(join(dataDir(h), "panel.lock"), String(deadPid()), { mode: 0o600 });
  const after = await servePanel(h, { updateCheck: false, firstPort: await freePort() });
  assert.ok(after);
  await after.close();
});

test("a taken port moves the panel to the next one, written in panel.json (F138-S7)", async () => {
  const h = home();
  const port = await freePort();
  const busy: Server = createServer();
  await new Promise<void>((resolve) => busy.listen(port, "127.0.0.1", resolve));
  try {
    const served = (await servePanel(h, { updateCheck: false, firstPort: port }))!;
    assert.ok(served.info.port > port && served.info.port < port + PANEL_PORTS);
    assert.equal(JSON.parse(readFileSync(panelJsonPath(h), "utf8")).port, served.info.port);
    await served.close();
  } finally {
    await new Promise((resolve) => busy.close(resolve));
  }
});

test("with no live session the panel closes by itself after the idle time; a live session keeps it open", async () => {
  const h = home();
  const root = join(temp, `project${n}`);
  mkdirSync(root);
  const stop = startSession(root, newSessionId(), h)!;
  const served = (await servePanel(h, { updateCheck: false, idleMs: 60, checkMs: 20, firstPort: await freePort() }))!;
  let closed = false;
  void served.closed.then(() => (closed = true));
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(closed, false);
  stop();
  await served.closed;
  assert.equal(existsSync(panelJsonPath(h)), false);
  assert.equal(existsSync(join(dataDir(h), "panel.lock")), false);
});

test("F153-08: under the launcher the panel marks its version as in use while it runs, so prune keeps it", async () => {
  const h = home();
  const served = (await servePanel(h, { updateCheck: false, catalog: [], kind: "launcher", firstPort: await freePort() }))!;
  const mark = join(launcherPaths(h).inUse, String(process.pid));
  assert.equal(readFileSync(mark, "utf8"), VERSION);
  await served.close();
  assert.equal(existsSync(mark), false);
});

test("F151-05: a connected page keeps the panel open with no session; after the last one, the idle time", async () => {
  const h = home();
  const root = join(temp, `project${n}`);
  mkdirSync(root);
  // #80: a live session keeps the panel open until the page is connected, however slow the computer is.
  const stop = startSession(root, newSessionId(), h)!;
  const served = (await servePanel(h, { updateCheck: false, catalog: [], idleMs: 60, checkMs: 20, firstPort: await freePort() }))!;
  const { port, url } = served.info;
  let closed = false;
  void served.closed.then(() => (closed = true));
  const page = request({ host: "127.0.0.1", port, path: "/api/events", headers: { host: `127.0.0.1:${port}`, cookie: `aigentrica_panel_${port}=${url.slice(-64)}` } });
  const connected = new Promise((resolve, reject) => page.once("response", resolve).once("error", reject));
  page.on("error", () => {});
  page.end();
  await connected;
  stop();
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(closed, false, "open with a page and no session, past the idle time");
  page.destroy();
  await served.closed;
  assert.equal(existsSync(panelJsonPath(h)), false);
});

test("F151-11 (S151-01): an opening code from a local request opens the panel once, within its time; few wait", async () => {
  const h = home();
  const served = (await servePanel(h, { updateCheck: false, catalog: [], times: { codeMs: 300 }, firstPort: await freePort() }))!;
  const { port, url } = served.info;
  const token = url.slice(-64);
  const asked = (headers: Record<string, string>) => call(port, "POST", "/api/panel/code", headers, "{}");
  const json = { cookie: `aigentrica_panel_${port}=${token}`, origin: `http://127.0.0.1:${port}`, "content-type": "application/json" };
  try {
    // Only as the page writes: cookie, Origin and JSON.
    assert.equal((await asked({ origin: json.origin, "content-type": json["content-type"] })).status, 403);
    assert.equal((await asked({ ...json, origin: "http://evil.example" })).status, 403);
    const code = await openingAddress(served.info, "p1");
    assert.match(code!, new RegExp(`^http://127\\.0\\.0\\.1:${port}/\\?c=[0-9a-f]{64}#/\\?project=p1$`));
    assert.doesNotMatch(code!, new RegExp(token));
    const path = new URL(code!).pathname + new URL(code!).search;
    const ok = await get(port, path);
    assert.equal(ok.status, 303);
    assert.equal(ok.headers.location, "/");
    assert.match(String(ok.headers["set-cookie"]), new RegExp(`aigentrica_panel_${port}=${token}; HttpOnly; SameSite=Strict`));
    assert.equal((await get(port, path)).status, 403, "used once");
    assert.equal((await get(port, `/?c=${"0".repeat(64)}`)).status, 403, "unknown");
    assert.equal((await get(port, "/?c=")).status, 403, "empty");
    const late = new URL((await openingAddress(served.info, "p1"))!);
    await new Promise((resolve) => setTimeout(resolve, 350));
    assert.equal((await get(port, late.pathname + late.search)).status, 403, "expired");
    // At most eight waiting; the expired ones make room again.
    const waiting = await Promise.all(Array.from({ length: 9 }, () => openingAddress(served.info, "p1")));
    // Sent together, they may arrive in any order: one of the nine is refused, not always the last.
    assert.deepEqual([waiting.filter(Boolean).length, waiting.filter((w) => w === null).length], [8, 1]);
    assert.equal((await asked(json)).status, 429);
    await new Promise((resolve) => setTimeout(resolve, 350));
    assert.ok(await openingAddress(served.info, "p1"));
  } finally {
    await served.close();
  }
  assert.equal(await openingAddress(served.info, "p1"), null, "no panel: no code");
});

test("access: wrong Host 421, wrong token 403, token exchanged for an HttpOnly cookie, no cookie 403", async () => {
  const h = home();
  const served = (await servePanel(h, { updateCheck: false, firstPort: await freePort() }))!;
  const { port, url } = served.info;
  const token = url.slice(-64);
  try {
    assert.equal((await get(port, `/?t=${token}`, { host: `localhost:${port}` })).status, 421);
    assert.equal((await get(port, `/?t=${"0".repeat(64)}`)).status, 403);
    const ok = await get(port, `/?t=${token}`);
    assert.equal(ok.status, 303);
    assert.match(String(ok.headers["set-cookie"]), new RegExp(`aigentrica_panel_${port}=${token}; HttpOnly; SameSite=Strict`));
    assert.equal((await get(port, "/api/state")).status, 403);
    assert.equal((await get(port, "/api/state", { cookie: `aigentrica_panel_${port}=${"0".repeat(64)}` })).status, 403);
    assert.equal((await get(port, "/api/nothing", { cookie: `aigentrica_panel_${port}=${token}` })).status, 404);
    // A malformed request target answers 400 and leaves the panel up.
    assert.equal((await get(port, "http://[")).status, 400);
    assert.ok(await readLivePanel(h));
  } finally {
    await served.close();
  }
});

test("readLivePanel refuses a dead pid, a port that does not answer, a bad URL and an unknown key", async () => {
  const h = home();
  mkdirSync(dataDir(h), { mode: 0o700 });
  const port = await freePort();
  const base = { version: 1, packageVersion: "2.8.0", contracts: { session: [1], question: [1] }, url: `http://127.0.0.1:${port}/?t=${"a".repeat(64)}`, port, pid: process.pid, startedAt: new Date().toISOString() };
  const write = (fields: Record<string, unknown>) => writeFileSync(panelJsonPath(h), JSON.stringify({ ...base, ...fields }), { mode: 0o600 });
  for (const fields of [{}, { pid: deadPid() }, { url: `http://localhost:${port}/?t=${"a".repeat(64)}` }, { port: port + 1 }, { extra: 1 }, { version: 2 }]) {
    write(fields);
    assert.equal(await readLivePanel(h), null, JSON.stringify(fields));
  }
  // F140-06: the servers' sync read: 0 for a dead pid or a bad file, the count for a live pid.
  write({ viewers: 2, pid: deadPid() });
  assert.equal(panelViewers(h), 0);
  write({ viewers: 2, extra: 1 });
  assert.equal(panelViewers(h), 0);
  write({ viewers: 2 });
  assert.equal(panelViewers(h), 2);
});

test("MIRFAK-04: a panel that starts after its home was deleted does not start and does not create it again", async () => {
  const gone = join(temp, "gone");
  const served = await servePanel(gone, { updateCheck: false, firstPort: await freePort() });
  await served?.close();
  assert.equal(served, null);
  assert.equal(existsSync(gone), false);
});

test("ensurePanel gives the live panel without starting another, else starts one and waits for it", async () => {
  const h = home();
  const firstPort = await freePort();
  let starts = 0;
  let served: Awaited<ReturnType<typeof servePanel>> = null;
  const start = () => {
    starts++;
    void servePanel(h, { updateCheck: false, firstPort }).then((s) => (served = s));
  };
  const info = await ensurePanel("unused", h, start);
  assert.equal(starts, 1);
  assert.ok(info);
  assert.deepEqual(await ensurePanel("unused", h, start), info);
  assert.equal(starts, 1);
  await served!.close();
  assert.equal(await ensurePanel("unused", h, () => {}, 300), null);
});

test("F140-07: otherPanel names a live panel this session cannot use, and ensurePanel does not start another next to it", async () => {
  const h = home();
  assert.equal(otherPanel(h), null, "no panel.json");
  assert.equal(panelReadsDesign(h), true, "no panel.json");
  mkdirSync(dataDir(h), { mode: 0o700 });
  const port = await freePort();
  const base = { version: 1, packageVersion: "2.8.0", contracts: { session: [1], question: [1] }, url: `http://127.0.0.1:${port}/?t=${"a".repeat(64)}`, port, pid: process.pid, startedAt: new Date().toISOString(), viewers: 0 };
  const write = (file: Record<string, unknown>) => writeFileSync(panelJsonPath(h), JSON.stringify(file), { mode: 0o600 });
  write(base);
  assert.equal(otherPanel(h), null, "a panel that reads the files this package needs");
  // F169-02: a panel up to 2.24.0 is usable, but does not read what a design request is about.
  assert.equal(panelReadsDesign(h), false);
  write({ ...base, contracts: { session: [1], question: [1, 2] } });
  assert.equal(panelReadsDesign(h), true);
  write({ ...base, pid: deadPid() });
  assert.equal(panelReadsDesign(h), true, "an ended panel does not count: the next one is of this version or newer");
  write({ ...base, contracts: { session: [2], question: [1] } });
  assert.equal(otherPanel(h), "2.8.0", "a panel that does not read this session's files");
  write({ ...base, contracts: { session: [1], question: [2, 3] } });
  assert.equal(otherPanel(h), "2.8.0", "a panel that does not read this session's questions");
  write({ ...base, contracts: { session: [2], question: [1] }, pid: deadPid() });
  assert.equal(otherPanel(h), null, "an ended panel of version 1 is replaced as usual");
  write({ version: 2, packageVersion: "2.9.0", pid: process.pid, whatever: true });
  assert.equal(otherPanel(h), "2.9.0", "a format this package does not read: only the envelope counts");
  let starts = 0;
  assert.equal(await ensurePanel("unused", h, () => starts++, 300), null);
  assert.equal(starts, 0);
  write({ version: 2, packageVersion: "2.9.0", pid: deadPid() });
  assert.equal(otherPanel(h), null, "the panel that wrote it has ended");
  write({ version: 2, packageVersion: "2.9.0\u0007" });
  assert.equal(otherPanel(h), null, "a package version that is not one is never shown");
  write({ ...base, version: 1, port: port + 1 });
  assert.equal(otherPanel(h), null, "a broken file of version 1 is not another version");
});

test("takeLock: a live lock is refused and a release frees only its own lock", () => {
  const path = join(home(), "x.lock");
  const release = takeLock(path)!;
  assert.equal(takeLock(path), null);
  writeFileSync(path, String(process.pid + 1));
  release();
  assert.equal(existsSync(path), true);
});

/** A request with free headers and body, giving status and text. */
function call(port: number, method: string, path: string, headers: Record<string, string>, body?: string) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    // agent: false, a new connection each time: a kept-alive one to a panel that has just closed gives ECONNRESET.
    const req = request({ agent: false, host: "127.0.0.1", port, path, method, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      let text = "";
      res.on("data", (chunk: Buffer) => (text += chunk.toString()));
      res.on("end", () => resolve({ status: res.statusCode!, body: text }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

test("F140-05: the panel lists the questions of live sessions and writes the answer that resolves the server's wait", async () => {
  const h = home();
  const root = join(temp, `project${n}`);
  mkdirSync(root);
  const session = newSessionId();
  const stop = startSession(root, session, h)!;
  const served = (await servePanel(h, { updateCheck: false, firstPort: await freePort() }))!;
  const { port, url } = served.info;
  const cookie = `aigentrica_panel_${port}=${url.slice(-64)}`;
  const origin = `http://127.0.0.1:${port}`;
  const id = randomUUID();
  const options = [{ label: "A", description: "" }, { label: "B", description: "" }];
  const controller = new AbortController();
  const waiting = askThroughFile({ home: h, project: projectKey(root), session, kind: "ask_user", expiresAt: new Date(Date.now() + 60_000) }, { id, askedAt: new Date().toISOString(), header: "", question: "?", options, multiple: false }, controller.signal, 10);
  try {
    let listed: { id: string }[] = [];
    for (let i = 0; i < 100 && listed.length === 0; i++) listed = JSON.parse((await call(port, "GET", "/api/state", { cookie })).body).questions;
    assert.deepEqual(listed.map((q) => q.id), [id]);
    assert.equal((await call(port, "GET", "/api/state", {})).status, 403);
    const json = { cookie, origin, "content-type": "application/json" };
    const answer = (body: object, headers: Record<string, string> = json) => call(port, "POST", "/api/answer", headers, JSON.stringify(body));
    const target = { project: projectKey(root), session, id };
    assert.equal((await answer({ ...target, choices: ["A"] }, { ...json, origin: "http://evil.example" })).status, 403);
    assert.equal((await answer({ ...target, choices: ["A"] }, { cookie, origin, "content-type": "text/plain" })).status, 415);
    assert.equal((await call(port, "POST", "/api/answer", json, "{")).status, 400);
    assert.equal((await answer({ ...target, id: randomUUID(), choices: ["A"] })).status, 404);
    assert.equal((await answer({ ...target, choices: ["C"] })).status, 400);
    assert.equal((await answer({ ...target, choices: ["B"], note: "perché" })).status, 204);
    assert.deepEqual(await waiting, { choices: ["B"], note: "perché" });
  } finally {
    controller.abort();
    stop();
    await served.close();
  }
});

test("F140-05: a session waiting on a question keeps the panel open; a panel whose panel.json is gone closes", async () => {
  const h = home();
  const root = join(temp, `project${n}`);
  mkdirSync(root);
  const session = newSessionId();
  const stop = startSession(root, session, h)!;
  const controller = new AbortController();
  // A pending question always belongs to a live session (pendingQuestions), so the two conditions hold together.
  const waiting = askThroughFile({ home: h, project: projectKey(root), session, kind: "ask_user", expiresAt: new Date(Date.now() + 60_000) }, { id: randomUUID(), askedAt: new Date().toISOString(), header: "", question: "?", options: [{ label: "A", description: "" }, { label: "B", description: "" }], multiple: false }, controller.signal, 10);
  const served = (await servePanel(h, { updateCheck: false, idleMs: 60, checkMs: 20, firstPort: await freePort() }))!;
  let closed = false;
  void served.closed.then(() => (closed = true));
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(closed, false, "session and question keep it open");
  controller.abort();
  await waiting.catch(() => {});
  stop();
  await served.closed;

  const other = (await servePanel(h, { updateCheck: false, idleMs: 60_000, checkMs: 20, firstPort: await freePort() }))!;
  rmSync(panelJsonPath(h));
  await other.closed;
  assert.equal(existsSync(join(dataDir(h), "panel.lock")), false);
});

test("F140-06: panel.json counts the open pages, which the servers read; the events push «change» when a session starts", async () => {
  const h = home();
  const served = (await servePanel(h, { updateCheck: false, eventsMs: 20, catalog: [], times: { returnMs: 300 }, firstPort: await freePort() }))!;
  const { port, url } = served.info;
  const viewers = () => JSON.parse(readFileSync(panelJsonPath(h), "utf8")).viewers;
  const until = async (ok: () => boolean) => {
    for (let i = 0; i < 200 && !ok(); i++) await new Promise((resolve) => setTimeout(resolve, 10));
  };
  let stop: (() => void) | null = null;
  try {
    let text = "";
    const req = request({ host: "127.0.0.1", port, path: "/api/events", headers: { host: `127.0.0.1:${port}`, cookie: `aigentrica_panel_${port}=${url.slice(-64)}` } }, (res) => res.on("data", (chunk: Buffer) => (text += chunk.toString())));
    req.end();
    await until(() => viewers() === 1);
    assert.equal(viewers(), 1);
    assert.equal((await readLivePanel(h))?.viewers, 1);
    assert.equal(panelViewers(h), 1, "the sync read of the servers");
    const root = join(temp, `events${n}`);
    mkdirSync(root);
    text = "";
    stop = startSession(root, newSessionId(), h);
    await until(() => text.includes("event: change"));
    assert.match(text, /event: change/);
    req.destroy();
    // F158: a page that went away is expected back for a moment, so a reload is not a closed page.
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(viewers(), 1, "still counted while it may come back");
    await until(() => viewers() === 0);
    assert.equal(viewers(), 0);
  } finally {
    stop?.();
    await served.close();
  }
});

test("F145-07: every route answers only after Host and cookie, every write only after Origin and JSON too", async () => {
  const h = home();
  const served = (await servePanel(h, { updateCheck: false, catalog: [], writes: { chain: undefined }, terminal: false, firstPort: await freePort() }))!;
  const { port, url } = served.info;
  const cookie = `aigentrica_panel_${port}=${url.slice(-64)}`;
  const origin = `http://127.0.0.1:${port}`;
  const json = { cookie, origin, "content-type": "application/json" };
  // With every defence passed, an empty body and no project: what each route answers on its own. Without the terminal, which not every
  // system has: with it the first push asks for a paired page before the body (first-push.test.ts).
  const writes = { "/api/app/check": 400, "/api/panel/code": 200, "/api/panel/open": 400, "/api/panel/seen": 400, "/api/client/stitch": 404, "/api/update/auto": 400, "/api/update/now": 409, "/api/projects/lang": 400, "/api/projects/settings": 400, "/api/projects/subagents": 400, "/api/github/prepare": 404, "/api/github/approve": 409, "/api/github/token": 400, "/api/github/link": 400, "/api/github/link/check": 400, "/api/github/token/remove": 400, "/api/plan/pull": 404, "/api/projects/add": 404, "/api/projects/check": 422, "/api/new-project": 400, "/api/new-project/prepare": 400, "/api/new-project/approve": 400, "/api/projects/clone": 400, "/api/settings/config": 400, "/api/settings/new-projects": 400, "/api/projects/register": 400, "/api/answer": 404, "/api/panel/restart": 409, "/api/nothing": 404 };
  const reads = { "/": 200, "/api/state": 200, "/api/workspace": 200, "/api/catalog": 200, "/api/github/token": 200, "/api/github/check": 404, "/api/update": 200, "/api/settings": 200, "/api/projects/settings": 404, "/api/changelog": 200, "/api/agent": 404, "/api/agent?id=AISA-02": 200, "/api/agent?id=AISA-02&project=0123456789ab": 404, "/api/plan": 404, "/api/projects/clone": 404, "/api/nothing": 404 };
  try {
    for (const [method, routes] of [["GET", reads], ["POST", writes]] as const) {
      for (const path of [...Object.keys(routes), "/api/events", `/?t=${"0".repeat(64)}`]) {
        assert.equal((await call(port, method, path, { ...json, host: `localhost:${port}` }, method === "POST" ? "{}" : undefined)).status, 421, `${method} ${path}, another Host`);
        assert.equal((await call(port, method, path, { origin, "content-type": "application/json" })).status, 403, `${method} ${path}, no cookie`);
        assert.equal((await call(port, method, path, { ...json, cookie: cookie.replace(/.$/, (c) => (c === "0" ? "1" : "0")) })).status, 403, `${method} ${path}, another cookie`);
      }
    }
    for (const [path, status] of Object.entries(writes)) {
      for (const other of [undefined, "null", "http://evil.example", `http://localhost:${port}`]) {
        const { origin: _, ...rest } = json;
        assert.equal((await call(port, "POST", path, { ...rest, ...(other ? { origin: other } : {}) }, "{}")).status, 403, `${path}, Origin ${other}`);
      }
      for (const type of [undefined, "text/plain", "application/x-www-form-urlencoded"]) assert.equal((await call(port, "POST", path, { cookie, origin, ...(type ? { "content-type": type } : {}) }, "{}")).status, 415, `${path}, ${type}`);
      assert.equal((await call(port, "POST", path, json, "{")).status, 400, `${path}, not JSON`);
      for (const body of ["{}", "null", "5"]) assert.equal((await call(port, "POST", path, json, body)).status, status, `${path}, ${body}`);
      assert.equal((await call(port, "PUT", path, json, "{}")).status, 404, `PUT ${path}`);
    }
    for (const [path, status] of Object.entries(reads)) if (path !== "/") assert.equal((await call(port, "GET", path, { cookie })).status, status, path);
    // The token in the address is exchanged only by a GET of the page: elsewhere it opens nothing.
    assert.equal((await call(port, "POST", `/?t=${url.slice(-64)}`, { origin, "content-type": "application/json" }, "{}")).status, 403);
    assert.equal((await call(port, "GET", `/api/state?t=${url.slice(-64)}`, {})).status, 403);
    assert.equal(existsSync(join(dataDir(h), "projects.json")), false, "nothing written");
  } finally {
    await served.close();
  }
});

/** A page connected to the panel's events: it gives the notices, and confirms them if `confirms`. */
async function openPage(info: { port: number; url: string }, confirms: boolean) {
  const cookie = `aigentrica_panel_${info.port}=${info.url.slice(-64)}`;
  const notices: { id: string; project: string }[] = [];
  const req = request({ agent: false, host: "127.0.0.1", port: info.port, path: "/api/events", headers: { host: `127.0.0.1:${info.port}`, cookie } });
  await new Promise<void>((resolve) => {
    req.on("response", (res) => {
      res.once("data", () => resolve());
      res.on("data", (chunk: Buffer) => {
        for (const [, data] of chunk.toString().matchAll(/event: notice\ndata: (.*)\n\n/g)) {
          const notice = JSON.parse(data!) as { id: string; project: string };
          notices.push(notice);
          if (confirms) void call(info.port, "POST", "/api/panel/seen", { cookie, origin: `http://127.0.0.1:${info.port}`, "content-type": "application/json" }, JSON.stringify({ id: notice.id }));
        }
      });
      res.on("error", () => {});
    });
    req.on("error", () => {});
    req.end();
  });
  return { notices, close: () => req.destroy() };
}

test("F158: four sessions on two projects leave one page; open_panel shows the notice there, and opens again once it is closed", async () => {
  const h = home();
  const roots = ["a", "b"].map((name) => join(temp, `pages${n}${name}`));
  for (const root of roots) mkdirSync(root);
  const [a, b] = roots.map(projectKey) as [string, string];
  const stops = roots.map((root) => startSession(root, newSessionId(), h));
  const served = (await servePanel(h, { updateCheck: false, catalog: [], times: { openingMs: 400, returnMs: 150, seenMs: 100 }, firstPort: await freePort() }))!;
  const { info } = served;
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  try {
    // Started together with no page: one code only.
    const together = await Promise.all([askToOpen(info, a, true), askToOpen(info, b, true), askToOpen(info, a, true), askToOpen(info, b, false)]);
    assert.equal(together.filter((r) => typeof r === "object" && r !== null).length, 1);
    assert.equal(together.filter((r) => r === "opening").length, 3);
    // The browser that never comes: after its time another opening is allowed.
    await wait(420);
    assert.equal(typeof (await askToOpen(info, a, true)), "object");

    // open_panel while another session opens waits for that page and shows its notice there.
    const asked = askToOpen(info, b, false);
    await wait(30);
    let page = await openPage(info, true);
    assert.equal(await asked, "shown");
    assert.deepEqual(page.notices.map((x) => [Object.keys(x).sort().join(), x.project]), [["id,project", b]], "only the ids (SEC-158-03)");
    assert.equal(await askToOpen(info, a, true), "page", "an automatic opening shows nothing");
    assert.equal(page.notices.length, 1);

    // A reload: the request waits for the page that comes back.
    page.close();
    await wait(20);
    const reloading = askToOpen(info, a, true);
    await wait(30);
    page = await openPage(info, true);
    assert.equal(await reloading, "page");

    // Closed for good: open_panel opens another one.
    page.close();
    await wait(20);
    assert.equal(typeof (await askToOpen(info, a, false)), "object");
    await wait(420);

    // A page the browser has suspended does not confirm: two sessions ask, one notice each project, one new page.
    page = await openPage(info, false);
    const answers = await Promise.all([askToOpen(info, a, false), askToOpen(info, a, false)]);
    assert.equal(page.notices.length, 1, "one notice waits per project (SEC-158-05)");
    assert.deepEqual(answers.map((r) => typeof r).sort(), ["object", "string"]);
    page.close();
  } finally {
    for (const stop of stops) stop?.();
    await served.close();
  }
});

test("F158: what /api/panel/open refuses, and a session that leaves gets no code (SEC-158-02, SEC-158-04, SEC-158-05)", async () => {
  const h = home();
  const root = join(temp, `refused${n}`);
  mkdirSync(root);
  const stop = startSession(root, newSessionId(), h);
  const project = projectKey(root);
  const served = (await servePanel(h, { updateCheck: false, catalog: [], times: { returnMs: 300, openingMs: 60_000 }, firstPort: await freePort() }))!;
  const { port, url } = served.info;
  const headers = { cookie: `aigentrica_panel_${port}=${url.slice(-64)}`, origin: `http://127.0.0.1:${port}`, "content-type": "application/json" };
  const post = (path: string, body: object) => call(port, "POST", `/api/panel/${path}`, headers, JSON.stringify(body));
  try {
    for (const body of [{ project }, { project, auto: "true" }, { project: 5, auto: true }, { project, auto: true, url: "x" }, { project: "x".repeat(201), auto: true }]) assert.equal((await post("open", body)).status, 400, JSON.stringify(body).slice(0, 60));
    const unknown = await post("open", { project: "nobody", auto: true });
    assert.equal(unknown.status, 404);
    assert.doesNotMatch(unknown.body, /nobody/);
    assert.equal((await post("seen", { id: "x" })).status, 400);
    assert.equal((await post("seen", { id: "0".repeat(32) })).status, 404, "nobody waits for it");

    // The page closes: 17 requests wait for it to come back, the last is refused; those that leave get no code.
    const page = await openPage(served.info, true);
    page.close();
    await new Promise((resolve) => setTimeout(resolve, 30));
    const left = Array.from({ length: 16 }, () => {
      const req = request({ agent: false, host: "127.0.0.1", port, path: "/api/panel/open", method: "POST", headers: { host: `127.0.0.1:${port}`, ...headers } });
      req.on("error", () => {});
      req.end(JSON.stringify({ project, auto: true }));
      return req;
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal((await post("open", { project, auto: true })).status, 429);
    for (const req of left) req.destroy();
    await new Promise((resolve) => setTimeout(resolve, 250));
    const next = JSON.parse((await post("open", { project, auto: true })).body) as { open: string };
    assert.equal(next.open, "browser", "no code was made for who left, so nothing is opening");
  } finally {
    stop?.();
    await served.close();
  }
});

test("F147-05: installedVersion gives only a newer version of this package", () => {
  const file = join(temp, "package.json");
  const write = (value: unknown) => writeFileSync(file, JSON.stringify(value));
  write({ name: "@aigentrica/mcp", version: "999.0.0" });
  assert.equal(installedVersion(file), "999.0.0");
  write({ name: "@aigentrica/mcp", version: VERSION });
  assert.equal(installedVersion(file), undefined);
  write({ name: "other", version: "999.0.0" });
  assert.equal(installedVersion(file), undefined);
  writeFileSync(file, "{");
  assert.equal(installedVersion(file), undefined);
  assert.equal(installedVersion(join(temp, "missing.json")), undefined);
});

test("F147-05: «Restart» starts the installed version with the same port and token, and the page's cookie opens it", async () => {
  const h = home();
  const packageJson = join(h, "package.json");
  writeFileSync(packageJson, JSON.stringify({ name: "@aigentrica/mcp", version: "999.0.0" }));
  let next: Promise<Awaited<ReturnType<typeof servePanel>>> | undefined;
  let passed: Handover | undefined;
  const old = (await servePanel(h, {
    updateCheck: false,
    catalog: [],
    packageJson,
    firstPort: await freePort(),
    // The new panel starts while the old one still holds the lock, as the detached process does.
    respawn: (handover) => {
      passed = handover;
      next = servePanel(h, { updateCheck: false, catalog: [], handover, packageJson: undefined });
    },
  }))!;
  const { port, url } = old.info;
  const cookie = `aigentrica_panel_${port}=${url.slice(-64)}`;
  const json = { cookie, origin: `http://127.0.0.1:${port}`, "content-type": "application/json" };
  try {
    assert.equal(JSON.parse((await call(port, "GET", "/api/state", { cookie })).body).restart, "999.0.0");
    const answer = await call(port, "POST", "/api/panel/restart", json, "{}");
    assert.equal(answer.status, 202);
    assert.deepEqual(JSON.parse(answer.body), { version: "999.0.0" });
    // F153-05: and the terminal's secret, so a paired page stays paired.
    assert.deepEqual(passed, { port, token: url.slice(-64), terminal: passed!.terminal });
    assert.match(passed!.terminal!, /^[0-9a-f]{64}$/);
    await old.closed;
    const served = (await next)!;
    try {
      assert.ok(served, "the new panel took the lock the old one released");
      assert.equal(served.info.url, url);
      const state = await call(port, "GET", "/api/state", { cookie });
      assert.equal(state.status, 200, "the same cookie opens the new panel");
      assert.equal(JSON.parse(state.body).restart, null);
      assert.equal(served.info.viewers, 1, "F158: the page that pressed «Restart» is expected back");
      assert.equal((await call(port, "POST", "/api/panel/restart", json, "{}")).status, 409);
    } finally {
      await served.close();
    }
  } finally {
    await old.close();
  }
});

test("F151-05 (S151-07): renewPanel restarts a panel older than this package into the installed one; a current one stays", async () => {
  const h = home();
  const packageJson = join(h, "package.json");
  writeFileSync(packageJson, JSON.stringify({ name: "@aigentrica/mcp", version: "999.0.0" }));
  const started: Promise<Awaited<ReturnType<typeof servePanel>>>[] = [];
  const old = (await servePanel(h, {
    updateCheck: false,
    catalog: [],
    packageJson,
    firstPort: await freePort(),
    respawn: (handover) => void started.push(servePanel(h, { updateCheck: false, catalog: [], handover, packageJson: undefined })),
  }))!;
  try {
    assert.equal(await renewPanel(h, old.info), old.info, "not older than this package: left as it is");
    assert.equal(started.length, 0);
    const renewed = await renewPanel(h, { ...old.info, packageVersion: "1.0.0" });
    assert.notEqual(renewed.startedAt, old.info.startedAt);
    assert.equal(renewed.url, old.info.url, "same port and token");
    await (await started[0])!.close();
  } finally {
    await old.close();
  }
});

test("SEC-122-04: no GET route changes state; the only writes are the POSTs after the Origin and JSON checks", () => {
  const source = readFileSync(join(import.meta.dirname, "panel-process.ts"), "utf8");
  const part = (from: string, to: string) => source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from)));
  // F145-07: the checks are in `admit`, which `handle` calls before the two functions of the routes.
  assert.match(source, /async function handle\(.*\n {4}const url = admit\(req, res, gate\(\)\);\n {4}if \(!url\) return;\n/);
  assert.equal(source.match(/\b(readRoute|writeRoute)\(/g)!.length, 4, "each is declared once and called once, by handle");
  assert.equal(source.match(/\badmit\(/g)!.length, 1);
  const reads = part("const READS = ", "/** Answers a POST");
  // F161-15: `admit` is in panel.ts, shared with the installer's page.
  const panel = readFileSync(join(import.meta.dirname, "panel.ts"), "utf8");
  const checks = panel.slice(panel.indexOf("export function admit("), panel.indexOf("\n}\n", panel.indexOf("export function admit(")));
  assert.match(checks, /if \(!sameSecret\(given, token\)\) return refused[^]*if \(req\.method === "POST"\) \{/);
  const writes = part("function pairedRoute(", "\n}\n") + part("async function firstPushRoute(", "\n}\n") + part("async function writeRoute(", "\n}\n");
  // A Set: projects/clone is also looked at before, for the pairing (F177-R6).
  assert.deepEqual([...new Set([...writes!.matchAll(/url\.pathname === "([^"]+)"|"(\/api\/(?:github|settings|new-project|projects\/(?:clone|settings|subagents))[a-z/-]*)": /g)].map((m) => m[1] ?? m[2]))].sort(), ["/api/answer", "/api/app/check", "/api/client/stitch", "/api/github/approve", "/api/github/link", "/api/github/link/check", "/api/github/prepare", "/api/github/token", "/api/github/token/remove", "/api/migrate", "/api/new-project", "/api/new-project/approve", "/api/new-project/prepare", "/api/panel/code", "/api/panel/open", "/api/panel/restart", "/api/panel/seen", "/api/plan/pull", "/api/projects/add", "/api/projects/check", "/api/projects/clone", "/api/projects/lang", "/api/projects/register", "/api/projects/settings", "/api/projects/subagents", "/api/settings/config", "/api/settings/new-projects", "/api/update/auto", "/api/update/now"]);
  assert.ok(checks.indexOf("badOrigin") > 0 && checks.indexOf("badOrigin") < checks.indexOf("needJson"));
  assert.doesNotMatch(reads!, /writeAnswer|registerSession|clientWrite|prepare\(|approve(?:Write)?\(|stateWritten|tokenSave|githubLink|tokenRemove|migrateProject|setAutoUpdate|startUpdate|updater\.start|firstPush|projectLang|saveConfig|saveCommon|saveProjectSettings|addProjectSubagents/);
  assert.doesNotMatch(source, /req\.method === "(PUT|DELETE|PATCH)"/);
});

test("Windows: the processes the panel starts have no window, because the panel itself has no console", () => {
  for (const [file, launches] of [["project.ts", 3], ["client-config.ts", 1], ["credentials.ts", 1]] as const) {
    const lines = readFileSync(join(import.meta.dirname, file), "utf8").split("\n").filter((l) => /\b(run\("git"|spawn\(command|execFile\(file)/.test(l) && !l.trimStart().startsWith("//"));
    assert.equal(lines.length, launches, file);
    // readGit passes its arguments in a variable: the options are on the same line all the same.
    for (const line of lines) assert.match(line, /windowsHide: true/, `${file}: ${line.trim()}`);
  }
});
