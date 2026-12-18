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
import { newSessionId } from "./history.ts";
import { takeLock } from "./local-files.ts";
import { ensurePanel, PANEL_PORT, PANEL_PORTS, panelJsonPath, readLivePanel, servePanel } from "./panel-process.ts";
import { STABLE_PORTS } from "./panel-file.ts";
import { dataDir } from "./projects.ts";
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

test("the fixed port is the first of the last ten of STABLE_PORTS", () => {
  assert.equal(PANEL_PORT, 29990);
  assert.equal(PANEL_PORT + PANEL_PORTS, STABLE_PORTS.first + STABLE_PORTS.count);
});

test("servePanel writes a valid panel.json 0600 that readLivePanel accepts, and the token is new at each start", async () => {
  const h = home();
  const first = await servePanel(h, { firstPort: await freePort() });
  assert.ok(first);
  const path = panelJsonPath(h);
  const file = JSON.parse(readFileSync(path, "utf8"));
  assert.deepEqual(Object.keys(file).sort(), ["contracts", "packageVersion", "pid", "port", "startedAt", "url", "version"]);
  assert.deepEqual(file.contracts, { session: [1], question: [1] });
  assert.equal(file.url, `http://127.0.0.1:${first.info.port}/?t=${file.url.slice(-64)}`);
  if (posix) assert.equal(statSync(path).mode & 0o777, 0o600);
  assert.deepEqual(await readLivePanel(h), first.info);
  await first.close();
  assert.equal(existsSync(path), false);
  assert.equal(existsSync(join(dataDir(h), "panel.lock")), false);
  assert.equal(await readLivePanel(h), null);

  const second = (await servePanel(h, { firstPort: await freePort() }))!;
  assert.notEqual(second.info.url.slice(-64), first.info.url.slice(-64));
  await second.close();
});

test("a second panel exits without writing while the first holds the lock; a lock of a dead pid is taken", async () => {
  const h = home();
  const first = (await servePanel(h, { firstPort: await freePort() }))!;
  const before = readFileSync(panelJsonPath(h), "utf8");
  assert.equal(await servePanel(h, { firstPort: await freePort() }), null);
  assert.equal(readFileSync(panelJsonPath(h), "utf8"), before);
  await first.close();

  writeFileSync(join(dataDir(h), "panel.lock"), String(deadPid()), { mode: 0o600 });
  const after = await servePanel(h, { firstPort: await freePort() });
  assert.ok(after);
  await after.close();
});

test("a taken port moves the panel to the next one, written in panel.json (F138-S7)", async () => {
  const h = home();
  const port = await freePort();
  const busy: Server = createServer();
  await new Promise<void>((resolve) => busy.listen(port, "127.0.0.1", resolve));
  try {
    const served = (await servePanel(h, { firstPort: port }))!;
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
  const served = (await servePanel(h, { idleMs: 60, checkMs: 20, firstPort: await freePort() }))!;
  let closed = false;
  void served.closed.then(() => (closed = true));
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(closed, false);
  stop();
  await served.closed;
  assert.equal(existsSync(panelJsonPath(h)), false);
  assert.equal(existsSync(join(dataDir(h), "panel.lock")), false);
});

test("access: wrong Host 421, wrong token 403, token exchanged for an HttpOnly cookie, no cookie 403", async () => {
  const h = home();
  const served = (await servePanel(h, { firstPort: await freePort() }))!;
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
    assert.equal((await get(port, "/api/state", { cookie: `aigentrica_panel_${port}=${token}` })).status, 404);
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
});

test("ensurePanel gives the live panel without starting another, else starts one and waits for it", async () => {
  const h = home();
  const firstPort = await freePort();
  let starts = 0;
  let served: Awaited<ReturnType<typeof servePanel>> = null;
  const start = () => {
    starts++;
    void servePanel(h, { firstPort }).then((s) => (served = s));
  };
  const info = await ensurePanel("unused", h, start);
  assert.equal(starts, 1);
  assert.ok(info);
  assert.deepEqual(await ensurePanel("unused", h, start), info);
  assert.equal(starts, 1);
  await served!.close();
  assert.equal(await ensurePanel("unused", h, () => {}, 300), null);
});

test("takeLock: a live lock is refused and a release frees only its own lock", () => {
  const path = join(home(), "x.lock");
  const release = takeLock(path)!;
  assert.equal(takeLock(path), null);
  writeFileSync(path, String(process.pid + 1));
  release();
  assert.equal(existsSync(path), true);
});
