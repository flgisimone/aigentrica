// F122-03: the panel's file and stable port (panel-file.ts), on a temporary home: the user's real ~/.aigentrica is
// neither read nor touched.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { diagnose, runPanel } from "./doctor.ts";
import { findPanel, panelFilePath, panelsDir, removePanelFile, STABLE_PORTS, stablePort, writePanelFile, type PanelFile } from "./panel-file.ts";
import { startPanel } from "./panel.ts";

const temp = mkdtempSync(join(tmpdir(), "aigentrica-panel-file-"));
after(() => rmSync(temp, { recursive: true, force: true }));

let homes = 0;
const newHome = () => {
  const home = join(temp, `home-${++homes}`);
  mkdirSync(home);
  return home;
};
const info = (root: string, pid = process.pid): PanelFile => ({ root, port: 21234, url: `http://127.0.0.1:21234/?t=${"a".repeat(64)}`, pid, startedAt: "2026-12-16T10:00:00.000Z" });
const posix = process.platform !== "win32";

test("stable port: the same for the same root, in the range, different for another project", () => {
  const port = stablePort("/projects/one");
  assert.equal(stablePort("/projects/one"), port);
  assert.ok(port >= STABLE_PORTS.first && port < STABLE_PORTS.first + STABLE_PORTS.count);
  assert.notEqual(stablePort("/projects/two"), port);
});

test("the file: named after the root's hash, 0600 in a 0700 folder, with the root inside", () => {
  const home = newHome();
  assert.equal(writePanelFile(info("/projects/one"), home), true);
  const path = panelFilePath("/projects/one", process.pid, home);
  assert.match(path, new RegExp(`[0-9a-f]{64}-${process.pid}\\.json$`));
  assert.notEqual(path, panelFilePath("/projects/two", process.pid, home));
  assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), info("/projects/one"));
  if (posix) {
    assert.equal(statSync(path).mode & 0o777, 0o600);
    assert.equal(statSync(panelsDir(home)).mode & 0o777, 0o700);
  }
});

test("an unsafe folder gets no file: open to others or a symbolic link (SEC-122-01)", { skip: !posix }, () => {
  const open = newHome();
  mkdirSync(panelsDir(open), { recursive: true });
  chmodSync(panelsDir(open), 0o755);
  assert.equal(writePanelFile(info("/projects/one"), open), false);
  assert.equal(existsSync(panelFilePath("/projects/one", process.pid, open)), false);

  const linked = newHome();
  const elsewhere = join(temp, `elsewhere-${homes}`);
  mkdirSync(elsewhere, { mode: 0o700 });
  mkdirSync(join(linked, ".aigentrica"));
  symlinkSync(elsewhere, panelsDir(linked));
  assert.equal(writePanelFile(info("/projects/one"), linked), false);
  assert.deepEqual(readdirSync(elsewhere), []);
});

test("one file per session: each process deletes only its own (SEC-122-06, QA-122-01)", () => {
  const home = newHome();
  writePanelFile(info("/projects/one", 999998), home);
  writePanelFile(info("/projects/one", 999999), home);
  removePanelFile("/projects/one", 999999, home);
  assert.equal(existsSync(panelFilePath("/projects/one", 999998, home)), true, "the other session's file stays");
  assert.equal(existsSync(panelFilePath("/projects/one", 999999, home)), false);
  removePanelFile("/projects/one", 999999, home);
});

test("the panel listens on the project's stable port, and on a random one if it is taken (SEC-122-09)", async () => {
  const root = join(temp, `project-${homes}`);
  mkdirSync(root);
  const blocker = createServer();
  await new Promise<void>((resolve) => blocker.listen(stablePort(root), "127.0.0.1", resolve));
  const fallback = await startPanel(root);
  try {
    assert.notEqual(Number(new URL(fallback.url).port), stablePort(root));
  } finally {
    await fallback.close();
    await new Promise((resolve) => blocker.close(resolve));
  }
  const panel = await startPanel(root);
  try {
    assert.equal(Number(new URL(panel.url).port), stablePort(root));
  } finally {
    await panel.close();
  }
});

test("the server writes the file when the panel starts and deletes it when the client closes stdin", async () => {
  const home = newHome();
  const root = realpathSync(mkdtempSync(join(temp, "project-")));
  const server = spawn(process.execPath, [join(import.meta.dirname, "server.ts"), "--lang", "it", "--no-update-check"], {
    cwd: root,
    env: { PATH: root, HOME: home, USERPROFILE: home },
    stdio: ["pipe", "ignore", "ignore"],
  });
  const exited = new Promise<number | null>((resolve) => server.once("exit", resolve));
  const path = panelFilePath(root, server.pid!, home);
  for (let i = 0; i < 100 && !existsSync(path); i++) await new Promise((resolve) => setTimeout(resolve, 50));
  const file = JSON.parse(readFileSync(path, "utf8")) as PanelFile;
  assert.equal(file.root, root);
  assert.equal(file.pid, server.pid);
  assert.equal(new URL(file.url).port, String(file.port));
  assert.match(file.url, /^http:\/\/127\.0\.0\.1:\d+\/\?t=[0-9a-f]{64}$/);
  server.stdin.end();
  assert.equal(await exited, 0);
  assert.deepEqual(readdirSync(panelsDir(home)), []);
});

// F122-04: a live panel is a pid that runs and a port that answers; here this process and a TCP server of the test.
async function listening() {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { port: (server.address() as { port: number }).port, close: () => new Promise((resolve) => server.close(resolve)) };
}
const live = (root: string, port: number, pid: number, startedAt: string): PanelFile => ({ root, port, url: `http://127.0.0.1:${port}/?t=${"b".repeat(64)}`, pid, startedAt });
const deadPid = 2 ** 22 + 12345;

test("findPanel: the newest live session of the folder or of the one above; dead or forged files deleted, not by doctor", async () => {
  const home = newHome();
  const root = realpathSync(mkdtempSync(join(temp, "project-")));
  mkdirSync(join(root, "packages", "mcp"), { recursive: true });
  const a = await listening();
  const b = await listening();
  try {
    assert.equal(await findPanel(root, home), null, "no folder yet");
    writePanelFile(live(root, a.port, process.pid, "2026-12-16T10:00:00.000Z"), home);
    writePanelFile(live(root, b.port, process.ppid, "2026-12-16T11:00:00.000Z"), home);
    writePanelFile(live(root, a.port, deadPid, "2026-12-16T12:00:00.000Z"), home);
    writePanelFile({ ...live(root, a.port, 4242, "2026-12-16T13:00:00.000Z"), url: "http://127.0.0.1:1/?t=x&calc" }, home);
    writePanelFile(live(root, 99999, 4243, "2026-12-16T14:00:00.000Z"), home);
    assert.equal(readdirSync(panelsDir(home)).length, 5);

    assert.equal((await findPanel(join(root, "packages", "mcp"), home, false))?.port, b.port, "newest live, from a subfolder");
    assert.equal(readdirSync(panelsDir(home)).length, 5, "doctor deletes nothing");
    assert.equal((await findPanel(root, home))?.port, b.port);
    assert.deepEqual(readdirSync(panelsDir(home)).sort(), [`${panelFilePath(root, process.pid, home).split(/[\\/]/).pop()}`, `${panelFilePath(root, process.ppid, home).split(/[\\/]/).pop()}`].sort());

    await b.close();
    assert.equal((await findPanel(root, home))?.port, a.port, "the port no longer answers: the older session");
    assert.equal(await findPanel(join(temp), home), null, "another folder has no panel");
  } finally {
    await a.close();
    await b.close().catch(() => {});
  }
});

test("findPanel: a forged file of a live process is refused and deleted, without throwing (SEC-122-03, SEC-122-10)", async () => {
  const root = realpathSync(mkdtempSync(join(temp, "project-")));
  const a = await listening();
  try {
    for (const forged of [
      { ...live(root, a.port, process.pid, "2026-12-16T10:00:00.000Z"), url: `http://127.0.0.1:${a.port}/?t=x&calc` },
      live(root, 99999, process.pid, "2026-12-16T10:00:00.000Z"),
      { ...live(root, a.port, process.pid, "2026-12-16T10:00:00.000Z"), root: "/somewhere/else" },
    ]) {
      const home = newHome();
      mkdirSync(panelsDir(home), { recursive: true, mode: 0o700 });
      writeFileSync(panelFilePath(root, process.pid, home), JSON.stringify(forged));
      assert.equal(await findPanel(root, home), null);
      assert.deepEqual(readdirSync(panelsDir(home)), []);
    }
  } finally {
    await a.close();
  }
});

test("runPanel: opens the URL and prints it only if the browser does not open; off is exit 1; doctor says it", async () => {
  const home = newHome();
  const root = realpathSync(mkdtempSync(join(temp, "project-")));
  const run = async (args: string[], open?: (url: string) => Promise<boolean>) => {
    let text = "";
    const code = await runPanel(args, home, open, (line) => (text += `${line}\n`));
    return { code, text };
  };
  const cwd = process.cwd();
  process.chdir(root);
  const a = await listening();
  try {
    const off = await run([], async () => true);
    assert.equal(off.code, 1);
    assert.match(off.text, /^Nessun pannello acceso per .+ apri Claude Code in questa cartella/);
    writePanelFile(live(root, a.port, process.pid, "2026-12-16T10:00:00.000Z"), home);
    const opened: string[] = [];
    assert.deepEqual(await run([], async (url) => (opened.push(url), true)), { code: 0, text: "Pannello aperto nel browser.\n" });
    assert.deepEqual(opened, [live(root, a.port, process.pid, "").url]);
    const failed = await run([], async () => false);
    assert.equal(failed.code, 0);
    assert.match(failed.text, new RegExp(`^Il browser non si è aperto: .+http://127\\.0\\.0\\.1:${a.port}/\\?t=`));
    assert.equal((await run(["extra"])).code, 2);
  } finally {
    process.chdir(cwd);
    await a.close();
  }
  const deps = { home, root, nodeVersion: "26.0.0", platform: process.platform, latest: null, serverPath: "" };
  const line = (panel?: number | null) => diagnose({ ...deps, panel }).map((c) => c.text).find((text) => text.startsWith("Pannello"));
  assert.equal(line(21234), "Pannello di questo progetto: acceso sulla porta 21234");
  assert.equal(line(null), "Pannello di questo progetto: spento");
  assert.equal(line(), undefined);
});
