// Session files of the single panel (F140-04): format, permissions, root only for unregistered folders, heartbeat and
// what counts as alive. On a temporary home: no test touches the real ~/.aigentrica.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { newSessionId, projectKey } from "./history.ts";
import { addProject } from "./projects.ts";
import { ALIVE_MS, liveSessions, otherSessions, sessionsDir, startSession } from "./sessions.ts";

// F140-09: the native call, as realRoot: on Windows the temporary folder can have an 8.3 name.
const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "aigentrica-sessions-")));
after(() => rmSync(temp, { recursive: true, force: true }));
let n = 0;
function place() {
  const home = join(temp, `home${++n}`);
  const root = join(temp, `project${n}`);
  for (const dir of [home, root]) mkdirSync(dir);
  return { home, root };
}
const posix = process.platform !== "win32";
/** A pid that has just ended. */
const deadPid = () => spawnSync(process.execPath, ["-e", ""]).pid!;

test("startSession writes a closed-schema file 0600 named after project and session, with the root of an unregistered folder", () => {
  const { home, root } = place();
  const session = newSessionId();
  const stop = startSession(root, session, home);
  assert.ok(stop);
  const path = join(sessionsDir(home), `${projectKey(root)}-${session}.json`);
  const file = JSON.parse(readFileSync(path, "utf8"));
  assert.deepEqual(Object.keys(file).sort(), ["name", "packageVersion", "pid", "project", "root", "session", "startedAt", "version"]);
  assert.equal(file.version, 1);
  assert.equal(file.root, root);
  assert.equal(file.pid, process.pid);
  assert.equal(file.name, `project${n}`);
  if (posix) {
    assert.equal(statSync(path).mode & 0o777, 0o600);
    assert.equal(statSync(sessionsDir(home)).mode & 0o777, 0o700);
  }
  assert.deepEqual(liveSessions(home).map((s) => s.session), [session]);
  stop();
  assert.equal(existsSync(path), false);
});

test("a registered folder's session file has no root (F140-A-02)", () => {
  const { home, root } = place();
  addProject(root, undefined, home);
  const stop = startSession(root, newSessionId(), home)!;
  const [file] = liveSessions(home);
  assert.equal(file!.root, undefined);
  stop();
});

test("the root leaves the session file at the next beat once the folder is registered (F140-PRIV-08-01)", async () => {
  const { home, root } = place();
  const stop = startSession(root, newSessionId(), home, new Date(), 20)!;
  assert.equal(liveSessions(home)[0]!.root, root);
  addProject(root, undefined, home);
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(liveSessions(home)[0]!.root, undefined);
  stop();
});

test("the heartbeat writes the file again, also after it was deleted", async () => {
  const { home, root } = place();
  const session = newSessionId();
  const stop = startSession(root, session, home, new Date(), 20)!;
  const path = join(sessionsDir(home), `${projectKey(root)}-${session}.json`);
  rmSync(path);
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(existsSync(path), true);
  stop();
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(existsSync(path), false);
});

test("an unsafe sessions folder writes nothing", { skip: !posix }, () => {
  const { home, root } = place();
  mkdirSync(sessionsDir(home), { recursive: true, mode: 0o755 });
  assert.equal(startSession(root, newSessionId(), home), null);
  assert.deepEqual(readdirSync(sessionsDir(home)), []);
});

/** Writes a session file by hand. */
function fake(home: string, fields: Record<string, unknown>, name?: string) {
  const dir = sessionsDir(home);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = { version: 1, packageVersion: "2.8.0", session: newSessionId(), project: "a".repeat(32), pid: process.pid, startedAt: new Date().toISOString(), name: "x", ...fields };
  const path = join(dir, name ?? `${file.project}-${file.session}.json`);
  writeFileSync(path, JSON.stringify(file), { mode: 0o600 });
  return path;
}

test("liveSessions: dead pid, stale file, wrong name and bad schema are not alive; clean deletes them, an unknown version stays", () => {
  const { home } = place();
  const alive = fake(home, {});
  const dead = fake(home, { pid: deadPid() });
  const wrongName = fake(home, {}, `${"b".repeat(32)}-${newSessionId()}.json`);
  const extraKey = fake(home, { extra: true });
  const future = fake(home, { version: 2 });
  assert.equal(liveSessions(home).length, 1);
  // Older than 3 minutes: the pid may be someone else's now (F140-A-04).
  assert.equal(liveSessions(home, Date.now() + ALIVE_MS + 1000).length, 0);
  liveSessions(home, Date.now(), true);
  assert.equal(existsSync(alive), true);
  for (const path of [dead, wrongName, extraKey]) assert.equal(existsSync(path), false, path);
  assert.equal(existsSync(future), true);
});

test("F140-07: otherSessions gives the package versions of fresh session files of an unknown format, from the envelope only", () => {
  const { home, root } = place();
  const stop = startSession(root, newSessionId(), home);
  assert.ok(stop);
  const dir = sessionsDir(home);
  const write = (name: string, file: unknown) => writeFileSync(join(dir, name), JSON.stringify(file), { mode: 0o600 });
  write("a.json", { version: 2, packageVersion: "2.9.0", anything: [1] });
  write("b.json", { version: 2, packageVersion: "2.9.0" });
  write("c.json", { version: 3, packageVersion: "3.0.0" });
  write("d.json", { version: 2, packageVersion: "2.9.0\n" });
  write("e.json", { version: "2", packageVersion: "2.9.1" });
  write("f.json", { version: 1, packageVersion: "2.8.5" });
  assert.deepEqual(otherSessions(home), ["2.9.0", "3.0.0"]);
  assert.deepEqual(otherSessions(home, Date.now() + ALIVE_MS + 1000), [], "files not touched for 3 minutes are ended sessions");
  liveSessions(home, Date.now(), true);
  assert.ok(existsSync(join(dir, "a.json")), "a file of an unknown version is never deleted");
  stop();
});
