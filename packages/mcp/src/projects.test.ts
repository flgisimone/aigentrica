// Registry of projects (F140-03): format, permissions, refusals, versions, lock and the `projects` command, on a
// temporary home with made-up folders. No test touches the real ~/.aigentrica.
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { historyDir, projectKey } from "./history.ts";
import { addProject, dataDir, questionsDir, readRegistry, registryPath, rootProblem, runProjects, tokenExpiry, tokenLink, updateRegistry } from "./projects.ts";

// F140-09: the native call, as realRoot: on Windows the temporary folder can have an 8.3 name.
const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "aigentrica-projects-")));
after(() => rmSync(temp, { recursive: true, force: true }));
let n = 0;
/** A new home and two project folders, siblings of the home, for each test. */
function place() {
  const home = join(temp, `home${++n}`);
  const root = join(temp, `project${n}`);
  const other = join(temp, `other${n}`);
  for (const dir of [home, root, other]) mkdirSync(dir);
  return { home, root, other };
}
const posix = process.platform !== "win32";

/** Runs the command capturing stdout and stderr. */
async function run(args: string[], home: string, cwd: string) {
  const write = { out: process.stdout.write.bind(process.stdout), err: process.stderr.write.bind(process.stderr) };
  let out = "";
  let err = "";
  process.stdout.write = ((chunk: string) => ((out += chunk), true)) as typeof process.stdout.write;
  process.stderr.write = ((chunk: string) => ((err += chunk), true)) as typeof process.stderr.write;
  try {
    const code = await runProjects(args, home, cwd);
    return { code, out, err };
  } finally {
    process.stdout.write = write.out;
    process.stderr.write = write.err;
  }
}

test("add: the real path, id = projectKey, version 1 with packageVersion, folder 0700 and file 0600", async () => {
  const { home, root } = place();
  const link = join(temp, `link${n}`);
  symlinkSync(root, link, "junction");
  const result = await run(["add", link], home, temp);
  assert.equal(result.code, 0, result.err);
  const file = JSON.parse(readFileSync(registryPath(home), "utf8"));
  assert.deepEqual(Object.keys(file), ["version", "packageVersion", "projects"]);
  assert.equal(file.version, 1);
  assert.match(file.packageVersion, /^\d+\.\d+\.\d+/);
  assert.equal(file.projects.length, 1);
  assert.deepEqual({ ...file.projects[0], addedAt: "" }, { id: projectKey(root), name: `project${n}`, root, addedAt: "" });
  if (posix) {
    assert.equal(statSync(dataDir(home)).mode & 0o777, 0o700);
    assert.equal(statSync(registryPath(home)).mode & 0o777, 0o600);
  }
  assert.equal(existsSync(join(dataDir(home), "projects.lock")), false, "the lock is released");
  assert.match((await run(["add", root], home, temp)).out, /già registrato/, "adding twice keeps one entry");
  assert.equal(JSON.parse(readFileSync(registryPath(home), "utf8")).projects.length, 1);
});

test("add without a folder uses the current one; --name sets the name; a bad name is a usage error", async () => {
  const { home, root } = place();
  assert.equal((await run(["add", "--name", "Sito"], home, root)).code, 0);
  const read = readRegistry(home);
  assert.ok(!("error" in read));
  assert.equal(read.projects[0]!.name, "Sito");
  assert.equal((await run(["add", "--name", "a\u0007b"], home, root)).code, 2);
  assert.equal((await run(["add", "--name", "x".repeat(81)], home, root)).code, 2);
});

test("the case stored on disk decides: an upper-case home or ancestor is refused, the id matches the real folder (F140-S-01)", { skip: process.platform !== "darwin" }, async () => {
  const { home, root } = place();
  assert.deepEqual(rootProblem(home.toUpperCase(), home), { problem: "home" });
  assert.deepEqual(rootProblem(temp.toUpperCase(), home), { problem: "home" });
  const result = addProject(root.toUpperCase(), undefined, home);
  assert.ok("added" in result);
  assert.equal(result.added.id, projectKey(root));
});

test("the default name drops control and format characters, so the registry stays readable (F140-S-02, S-04)", { skip: !posix }, async () => {
  const { home } = place();
  const odd = join(temp, `odd\n\u202e${n}`);
  mkdirSync(odd);
  const result = addProject(odd, undefined, home);
  assert.ok("added" in result);
  assert.equal(result.added.name, `odd${n}`);
  assert.ok(!("error" in readRegistry(home)));
  assert.equal((await run(["add", "--name", "a\u202eb"], home, odd)).code, 2);
});

test("refused: disk root, home, an ancestor of home, ~/.aigentrica and inside it, a file, a missing folder (F138-S3, F140-A-03)", async () => {
  const { home } = place();
  mkdirSync(join(home, ".aigentrica", "history"), { recursive: true });
  writeFileSync(join(temp, `file${n}`), "x");
  assert.deepEqual(rootProblem("/", home), { problem: "system" });
  assert.deepEqual(rootProblem(home, home), { problem: "home" });
  assert.deepEqual(rootProblem(temp, home), { problem: "home" }, "the folder that contains the home");
  assert.deepEqual(rootProblem(join(home, ".aigentrica"), home), { problem: "data" });
  assert.deepEqual(rootProblem(join(home, ".aigentrica", "history"), home), { problem: "data" });
  assert.deepEqual(rootProblem(join(temp, `file${n}`), home), { problem: "notDir" });
  assert.deepEqual(rootProblem(join(temp, "missing"), home), { problem: "notDir" });
  const result = await run(["add", temp], home, temp);
  assert.equal(result.code, 1);
  assert.match(result.err, /cartella home/);
  assert.equal(existsSync(registryPath(home)), false, "nothing written");
  assert.deepEqual(rootProblem(join(home, "code"), home), { problem: "notDir" }, "a missing folder inside home is refused as missing");
  mkdirSync(join(home, "code"));
  assert.ok("real" in rootProblem(join(home, "code"), home), "a project inside home is fine");
});

test("an unknown version is refused and the file is not changed (F138-S8)", async () => {
  const { home, root } = place();
  mkdirSync(dataDir(home), { mode: 0o700 });
  const text = `${JSON.stringify({ version: 3, packageVersion: "9.0.0", projects: [], future: true })}\n`;
  writeFileSync(registryPath(home), text, { mode: 0o600 });
  assert.deepEqual(readRegistry(home), { error: "version", version: "3" });
  for (const args of [["add", root], ["list"], ["remove", "x"]]) {
    const result = await run(args, home, temp);
    assert.equal(result.code, 1);
    assert.match(result.err, /formato 3, che questa versione .* non legge/);
  }
  assert.equal(readFileSync(registryPath(home), "utf8"), text);
});

test("closed schema: an unknown key or a wrong type makes the file invalid, and it is not changed", async () => {
  const { home, root } = place();
  mkdirSync(dataDir(home), { mode: 0o700 });
  for (const data of [
    { version: 1, packageVersion: "2.8.0", projects: [], extra: 1 },
    { version: 1, packageVersion: "2.8.0", projects: [{ id: projectKey(root), name: "a", root, addedAt: "2026-12-18T10:00:00Z", token: "x" }] },
    { version: 1, packageVersion: "2.8.0", projects: "none" },
  ]) {
    const text = JSON.stringify(data);
    writeFileSync(registryPath(home), text, { mode: 0o600 });
    assert.deepEqual(readRegistry(home), { error: "invalid" });
    assert.equal((await run(["add", root], home, temp)).code, 1);
    assert.equal(readFileSync(registryPath(home), "utf8"), text);
  }
  writeFileSync(registryPath(home), "not json", { mode: 0o600 });
  assert.deepEqual(readRegistry(home), { error: "invalid" });
});

test("an entry whose id is not the key of its root is dropped, and so is a repeated id", async () => {
  const { home, root, other } = place();
  mkdirSync(dataDir(home), { mode: 0o700 });
  const at = "2026-12-18T10:00:00Z";
  const good = { id: projectKey(root), name: "a", root, addedAt: at };
  writeFileSync(
    registryPath(home),
    JSON.stringify({ version: 1, packageVersion: "2.8.0", projects: [good, { ...good, name: "copy" }, { id: projectKey(root), name: "forged", root: other, addedAt: at }] }),
    { mode: 0o600 },
  );
  assert.deepEqual(readRegistry(home), { projects: [good] });
});

test("an unsafe ~/.aigentrica is refused: open to others or a link", { skip: !posix }, async () => {
  const { home, root } = place();
  mkdirSync(dataDir(home), { mode: 0o755 });
  assert.deepEqual(readRegistry(home), { error: "unsafe" });
  assert.match((await run(["add", root], home, temp)).err, /0700/);
  const second = place();
  const real = join(temp, `real-data${n}`);
  mkdirSync(real, { mode: 0o700 });
  symlinkSync(real, dataDir(second.home));
  assert.deepEqual(readRegistry(second.home), { error: "unsafe" });
});

test("lock: a live owner makes the write busy, a dead owner's lock is removed", async () => {
  const { home, root } = place();
  mkdirSync(dataDir(home), { mode: 0o700 });
  const lock = join(dataDir(home), "projects.lock");
  writeFileSync(lock, String(process.pid));
  const busy = await run(["add", root], home, temp);
  assert.equal(busy.code, 1);
  assert.match(busy.err, /in uso da un altro processo/);
  assert.equal(existsSync(registryPath(home)), false);
  writeFileSync(lock, "2147483646");
  assert.equal((await run(["add", root], home, temp)).code, 0, "stale lock of a dead pid");
  assert.equal(existsSync(lock), false);
});

test("list: name, id and path, with missing folders marked", async () => {
  const { home, root, other } = place();
  assert.match((await run(["list"], home, temp)).out, /Nessun progetto registrato/);
  addProject(root, undefined, home);
  addProject(other, undefined, home);
  rmSync(other, { recursive: true });
  const { code, out } = await run(["list"], home, temp);
  assert.equal(code, 0);
  // Plain text, not a RegExp: a Windows path is full of backslashes.
  assert.ok(out.includes(`project${n}  ${projectKey(root)}  ${root}\n`), out);
  assert.ok(out.includes(`other${n}  ${projectKey(other)}  ${other}  (cartella non trovata)`), out);
});

test("remove: by name or id; the history stays unless --history, which also deletes the questions", async () => {
  const { home, root, other } = place();
  addProject(root, undefined, home);
  addProject(other, undefined, home);
  const key = projectKey(root);
  mkdirSync(join(historyDir(home), key), { recursive: true });
  writeFileSync(join(historyDir(home), key, "20261218T100000Z-1a2b3c4d.jsonl"), "{}\n");
  mkdirSync(join(questionsDir(home), key), { recursive: true });

  const kept = await run(["remove", `project${n}`], home, temp);
  assert.equal(kept.code, 0, kept.err);
  assert.match(kept.out, /Tolto project\d+ dal registro/);
  assert.match(kept.out, new RegExp(`resta \\(1 sessioni\\).*projects remove ${key} --history`));
  assert.ok(existsSync(join(historyDir(home), key)));

  // F140-09: the files of ended sessions go too, here an address left in panels/ by a version before 2.8.0.
  const panels = join(home, ".aigentrica", "panels");
  mkdirSync(panels, { recursive: true, mode: 0o700 });
  chmodSync(join(home, ".aigentrica"), 0o700);
  writeFileSync(join(panels, "aaaa-2147483646.json"), "{}");
  const cleared = await run(["remove", key, "--history"], home, temp);
  assert.equal(cleared.code, 0, "an id no longer in the registry, with --history, deletes its data");
  assert.equal(existsSync(join(historyDir(home), key)), false);
  assert.equal(existsSync(join(questionsDir(home), key)), false);
  if (process.platform !== "win32") assert.equal(existsSync(panels), false, "the files of ended sessions go");

  assert.equal((await run(["remove", projectKey(other)], home, temp)).code, 0, "by id");
  const read = readRegistry(home);
  assert.ok(!("error" in read) && read.projects.length === 0);
  assert.equal((await run(["remove", "nobody"], home, temp)).code, 1);
  assert.equal((await run(["remove", projectKey(other)], home, temp)).code, 1, "an unknown id without --history");
});

test("remove: a name shared by two projects is ambiguous and nothing changes", async () => {
  const { home, root, other } = place();
  addProject(root, "same", home);
  addProject(other, "same", home);
  const result = await run(["remove", "same"], home, temp);
  assert.equal(result.code, 1);
  assert.match(result.err, /Più progetti si chiamano «same»/);
  const read = readRegistry(home);
  assert.ok(!("error" in read) && read.projects.length === 2);
});

test("usage errors exit 2 and write nothing", async () => {
  const { home } = place();
  for (const args of [[], ["nope"], ["list", "x"], ["list", "--history"], ["add", "--history"], ["remove"], ["remove", "a", "b"], ["remove", "a", "--name", "b"], ["add", "--bogus"], ["constructor"], ["list", "--name", "x"], ["add", "--remove"], ["remove", "a", "--state", "o/r"], ["github"], ["github", "a"], ["github", "a", "--state", "o/r"], ["github", "a", "--remove", "--code", "o/r"], ["github", "a", "--remove", "--history"], ["github", "a", "--remove", "--name", "b"]]) {
    assert.equal((await run(args, home, temp)).code, 2, args.join(" "));
  }
  assert.equal(existsSync(dataDir(home)), false);
});

test("updateRegistry refuses more than 100 projects", async () => {
  const { home } = place();
  assert.throws(() => updateRegistry(() => Array.from({ length: 101 }, (_, i) => ({ id: projectKey(`/p${i}`), name: `p${i}`, root: `/p${i}`, addedAt: "2026-12-18T10:00:00Z" })), home), /full/);
});

test("F141-04: projects github sets and removes the repositories; version 2 only while a project has them", async () => {
  const { home, root } = place();
  assert.equal((await run(["add", root, "--name", "demo"], home, temp)).code, 0);
  const set = await run(["github", "demo", "--state", "owner/state", "--code", "owner/code"], home, temp);
  assert.equal(set.code, 0, set.err);
  let file = JSON.parse(readFileSync(registryPath(home), "utf8"));
  assert.equal(file.version, 2);
  assert.deepEqual(file.projects[0].github, { state: "owner/state", code: "owner/code" });
  assert.deepEqual((readRegistry(home) as { projects: { github?: unknown }[] }).projects[0]!.github, { state: "owner/state", code: "owner/code" });
  assert.equal((await run(["github", projectKey(root), "--remove"], home, temp)).code, 0);
  file = JSON.parse(readFileSync(registryPath(home), "utf8"));
  assert.equal(file.version, 1);
  assert.ok(!("github" in file.projects[0]));
  assert.equal((await run(["github", "nobody", "--remove"], home, temp)).code, 1);
  for (const args of [
    ["github", "demo"],
    ["github", "demo", "--state", "owner/state"],
    ["github", "demo", "--remove", "--state", "owner/state"],
    ["github", "--state", "owner/state", "--code", "owner/code"],
    ["github", "demo", "--state", "owner/..", "--code", "owner/code"],
    ["github", "demo", "--state", "https://github.com/owner/state", "--code", "owner/code"],
    ["add", root, "--state", "owner/state"],
    ["list", "--remove"],
  ]) assert.equal((await run(args, home, temp)).code, 2, args.join(" "));
});

test("F143-02: projects github prints steps 3–5 with the prefilled token link, and refuses repositories of two owners", async () => {
  const { home, root } = place();
  assert.equal((await run(["add", root, "--name", "demo"], home, temp)).code, 0);
  const set = await run(["github", "demo", "--state", "acme/demo-state", "--code", "Acme/demo"], home, temp);
  assert.equal(set.code, 0, set.err);
  const link = tokenLink("demo", "acme/demo-state");
  const url = new URL(link);
  assert.equal(url.origin + url.pathname, "https://github.com/settings/personal-access-tokens/new");
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    name: `AIgentrica demo ${new Date().toISOString().slice(0, 10)}`,
    target_name: "acme",
    expires_in: "90",
    metadata: "read",
    issues: "read",
    pull_requests: "read",
    actions: "read",
  });
  assert.ok(set.out.includes(link));
  assert.ok(set.out.includes(`token set github --expires ${tokenExpiry()}`));
  assert.ok(set.out.indexOf("3.") < set.out.indexOf("4.") && set.out.indexOf("4.") < set.out.indexOf("5. "));
  assert.ok(set.out.includes("acme/demo-state") && set.out.includes("Acme/demo") && set.out.includes("doctor"));
  // F143-07: the real test ran doctor from another folder and saw no GitHub check; step 5 names the project folder.
  assert.match(set.out, /5\. .*\n   aigentrica-mcp doctor \S+/);
  assert.equal(new URL(tokenLink("x".repeat(80), "acme/s")).searchParams.get("name")!.length, 40);
  assert.equal(new URL(tokenLink("🙂".repeat(40), "acme/s", Date.parse("2026-12-20T10:00:00Z"))).searchParams.get("name"), `AIgentrica ${"🙂".repeat(18)} 2026-12-20`);
  assert.equal(tokenExpiry(Date.parse("2026-12-20T23:30:00Z")), "2027-03-20");

  const other = await run(["github", "demo", "--state", "acme/demo-state", "--code", "beta/demo"], home, temp);
  assert.equal(other.code, 2);
  assert.match(other.err, /acme.*beta/);
  assert.deepEqual((readRegistry(home) as { projects: { github?: unknown }[] }).projects[0]!.github, { state: "acme/demo-state", code: "Acme/demo" });
});

test("F141-04: a repository that is not owner/repo makes the registry invalid", () => {
  const { home, root } = place();
  mkdirSync(dataDir(home), { mode: 0o700 });
  const project = { id: projectKey(root), name: "a", root, addedAt: "2026-12-20T10:00:00Z", github: { state: "owner/..", code: "owner/code" } };
  writeFileSync(registryPath(home), JSON.stringify({ version: 2, packageVersion: "2.9.0", projects: [project] }), { mode: 0o600 });
  assert.deepEqual(readRegistry(home), { error: "invalid" });
});
