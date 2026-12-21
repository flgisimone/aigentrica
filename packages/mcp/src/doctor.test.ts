// doctor and status (F83): a healthy project made from init's files, then broken one piece at a time, on a temporary
// home with made-up data. No test touches the real ~/.aigentrica or ~/.claude.json, and none uses the network.
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import type { Account, Keychain } from "./credentials.ts";
import { diagnose, doctorText, githubChecks, npxCommand, runDoctor, runPanel, runStatus, type Check, type DoctorDeps } from "./doctor.ts";
import { historyDir, projectKey } from "./history.ts";
import { projectFiles, STOP_COMMAND } from "./init.ts";
import type { PanelInfo } from "./panel-process.ts";
import { readPlan } from "./project.ts";
import { addProject, updateRegistry } from "./projects.ts";
import { VERSION } from "./prompt.ts";
import { T } from "./texts/index.ts";

// F140-09: the native call, as realRoot: on Windows the temporary folder can have an 8.3 name.
const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "aigentrica-doctor-")));
after(() => rmSync(temp, { recursive: true, force: true }));
let n = 0;

/** A new home with AIgentrica registered and a valid configuration, and a project with init's plan and settings. */
function place() {
  const home = join(temp, `home${++n}`);
  const root = join(temp, `project${n}`);
  for (const [file, text] of projectFiles({ name: "Prova", path: root, date: "2026-12-06", platform: "darwin", lang: "it" })) {
    if (/^(plan\/|\.mcp\.json$|\.claude\/settings\.json$)/.test(file)) write(join(root, file), text);
  }
  write(join(home, ".claude.json"), JSON.stringify({ mcpServers: { AIgentrica: { command: "npx" } } }));
  write(join(home, ".aigentrica", "config.json"), JSON.stringify({ version: 1, lang: "it" }), 0o600);
  return { home, root };
}
function write(path: string, text: string, mode = 0o644) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text, { mode });
}
const deps = (home: string, root: string, extra: Partial<DoctorDeps> = {}): DoctorDeps => ({
  home, root, nodeVersion: "22.12.0", platform: process.platform, latest: VERSION, serverPath: "/x/_npx/1/node_modules/@aigentrica/mcp/dist/mcp/src/server.js", ...extra,
});
const bad = (checks: Check[]) => checks.filter((c) => c.level !== "ok");

/** Captures stdout while `run` runs. */
async function output(run: () => number | Promise<number>): Promise<{ code: number; text: string }> {
  const write = process.stdout.write.bind(process.stdout);
  let text = "";
  process.stdout.write = ((chunk: string) => ((text += chunk), true)) as typeof process.stdout.write;
  try {
    return { code: await run(), text };
  } finally {
    process.stdout.write = write;
  }
}

test("doctor: a project made by init reports no problems and no warnings", () => {
  const { home, root } = place();
  const checks = diagnose(deps(home, root));
  assert.deepEqual(bad(checks), []);
  assert.match(doctorText(checks), /Tutto a posto\.$/);
});

test("doctor: each missing piece is reported with the command that fixes it", () => {
  const { home, root } = place();
  write(join(root, ".claude", "settings.json"), JSON.stringify({ hooks: {}, permissions: { ask: ["Bash(git push:*)"] } }));
  rmSync(join(home, ".claude.json"));
  rmSync(join(root, ".mcp.json"));
  const found = bad(diagnose(deps(home, root)));
  const fixOf = (pattern: RegExp) => found.find((c) => pattern.test(c.text));
  assert.deepEqual(fixOf(/non è registrato/), { level: "fail", text: fixOf(/non è registrato/)!.text, fix: npxCommand("add") });
  assert.equal(fixOf(/promemoria/)?.fix, npxCommand("reminder"));
  assert.equal(fixOf(/hook Stop/)?.fix, npxCommand("init --existing"));
  assert.equal(fixOf(/regole di conferma/)?.level, "warn");
  assert.match(fixOf(/regole di conferma/)!.text, /Bash\(git merge:\*\)/);
  assert.doesNotMatch(fixOf(/regole di conferma/)!.text, /git push/, "only the missing rules");
});

test("doctor: an old Stop hook, an older pinned version and a newer release are warnings", () => {
  const { home, root } = place();
  write(join(root, ".claude", "settings.json"), JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: "npx -y --prefer-offline @aigentrica/mcp@1.0.0 check --hook" }] }] } }));
  write(join(root, ".mcp.json"), JSON.stringify({ mcpServers: { aigentrica: { command: "npx", args: ["-y", "@aigentrica/mcp@0.1.0"] } } }));
  const found = bad(diagnose(deps(home, root, { latest: "999.0.0" })));
  assert.ok(found.every((c) => c.level === "warn"));
  assert.ok(found.some((c) => c.fix?.includes(STOP_COMMAND)));
  assert.ok(found.some((c) => /0\.1\.0/.test(c.text) && c.fix === npxCommand("add --project")));
  assert.ok(found.some((c) => /999\.0\.0/.test(c.text) && c.fix?.includes("@aigentrica/mcp@999.0.0")));
});

test("doctor (F146): a project with the key before F146 is registered, and its version and language are read", () => {
  const { home, root } = place();
  rmSync(join(home, ".claude.json"));
  const project = (version: string) => write(join(root, ".mcp.json"), JSON.stringify({ mcpServers: { aigentrica: { command: "npx", args: ["-y", `@aigentrica/mcp@${version}`, "--lang", "en"] } } }));
  project(VERSION);
  const checks = diagnose(deps(home, root));
  assert.deepEqual(bad(checks), []);
  assert.ok(checks.some((c) => c.text === T.doctor.registered(T.setup.scope.project)));
  assert.ok(checks.some((c) => c.text === T.doctor.langProject("en")));
  project("0.1.0");
  assert.deepEqual(bad(diagnose(deps(home, root))).map((c) => c.fix), [npxCommand("add --project")]);
});

test("doctor (F146-04): the old key is not a warning and gives the command; two keys and rules with the other name are", () => {
  const { home, root } = place();
  const user = (...keys: string[]) => write(join(home, ".claude.json"), JSON.stringify({ mcpServers: Object.fromEntries(keys.map((key) => [key, { command: "npx" }])) }));
  rmSync(join(root, ".mcp.json"));
  user("aigentrica");
  const old = diagnose(deps(home, root));
  assert.deepEqual(bad(old).filter((c) => c.fix === npxCommand("rename")), []);
  assert.ok(old.some((c) => c.level === "ok" && c.text === T.doctor.oldKey(npxCommand("rename"))));
  user("aigentrica", "AIgentrica");
  assert.deepEqual(bad(diagnose(deps(home, root))).filter((c) => c.text === T.doctor.twoKeys), [{ level: "warn", text: T.doctor.twoKeys, fix: npxCommand("rename") }]);
  user("AIgentrica");
  const local = join(root, ".claude", "settings.local.json");
  write(local, JSON.stringify({ permissions: { deny: ["mcp__aigentrica__design"] } }));
  assert.ok(bad(diagnose(deps(home, root, { folder: "x y" }))).some((c) => c.text === T.doctor.otherIdentifier("AIgentrica", local, 0) && c.fix === npxCommand('rename "x y"')));
  user("aigentrica");
  write(local, JSON.stringify({ permissions: { deny: ["mcp__AIgentrica__design"] } }));
  assert.ok(bad(diagnose(deps(home, root))).some((c) => c.text === T.doctor.otherIdentifier("aigentrica", local, 0)));
});

test("doctor: old Node, broken configuration, broken settings and check issues are problems", () => {
  const { home, root } = place();
  write(join(home, ".aigentrica", "config.json"), "{ not json", 0o600);
  const config = diagnose(deps(home, root, { nodeVersion: "20.11.0" }));
  assert.ok(config.some((c) => c.level === "fail" && /Node 20/.test(c.text)));
  assert.ok(config.some((c) => c.level === "fail" && /config\.json non leggibile/.test(c.text)));

  write(join(root, ".claude", "settings.json"), "[1, 2");
  assert.ok(diagnose(deps(home, root)).some((c) => c.level === "fail" && /non è un JSON valido/.test(c.text)));

  const other = place();
  write(join(other.root, "plan", "README.md"), "# Piano\n\n## Fasi\n\n| Fase | File | Contenuto | Stato |\n|---|---|---|---|\n| F0 | [00-x.md](00-x.md) | x | da fare |\n");
  const check = diagnose(deps(other.home, other.root)).find((c) => /^check/.test(c.text));
  assert.equal(check?.level, "fail");
  assert.equal(check?.fix, npxCommand("check"));
});

test("doctor: a configuration readable by others is a warning, but not on Windows", () => {
  const { home, root } = place();
  chmodSync(join(home, ".aigentrica", "config.json"), 0o644);
  // On Windows the mode always reads 0o666: as if open, so the warning shows when the platform says darwin.
  assert.ok(diagnose(deps(home, root, { platform: "darwin" })).some((c) => c.level === "warn" && c.fix?.startsWith("chmod 600")));
  assert.deepEqual(bad(diagnose(deps(home, root, { platform: "win32" }))), []);
});

test("doctor: outside a project the project checks are skipped; the update check off or unanswered is not a warning", () => {
  const { home } = place();
  const empty = join(temp, `empty${n}`);
  mkdirSync(empty);
  const found = bad(diagnose(deps(home, empty, { latest: null })));
  assert.equal(found.length, 1);
  assert.equal(found[0]!.fix, npxCommand("init --existing"));
  assert.deepEqual(bad(diagnose(deps(home, place().root, { latest: undefined }))).length, 0);
});

test("runDoctor: exit 1 with a problem, the folder given in the commands, 2 for wrong usage, no request with --no-update-check", async () => {
  const { home, root } = place();
  rmSync(join(home, ".claude.json"));
  rmSync(join(root, ".mcp.json"));
  rmSync(join(root, ".claude", "settings.json"));
  let asked: boolean | undefined;
  const run = await output(() => runDoctor([root, "--no-update-check"], home, async (on) => ((asked = on), null)));
  assert.equal(run.code, 1);
  assert.equal(asked, false);
  assert.match(run.text, new RegExp(`reminder "${root.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
  assert.match(run.text, /✗ AIgentrica non è registrato/);
  const healthy = place();
  assert.equal((await output(() => runDoctor([healthy.root], healthy.home, async () => VERSION))).code, 0);
  assert.equal(await runDoctor(["a", "b"], home, async () => null), 2);
});

test("status: version, open phase with its tasks, check and the last session, without writing or pruning", async () => {
  const { home, root } = place();
  const dir = join(historyDir(home), projectKey(root));
  const line = (e: object) => `${JSON.stringify({ v: 1, time: "2026-01-02T10:00:00.000Z", ...e })}\n`;
  const old = join(dir, "20260102T100000Z-1a2b3c4d.jsonl");
  write(old, line({ type: "call", agent: { id: "AISA-02", codeName: "x", role: "y", department: "z", director: false }, task: "t" }));
  utimesSync(old, new Date("2026-01-02"), new Date("2026-01-02"));
  const before = readdirSync(home, { recursive: true }).sort();
  const run = await output(() => runStatus([root], home));
  assert.equal(run.code, 0);
  assert.match(run.text, new RegExp(`AIgentrica ${VERSION.replace(/\./g, "\\.")} · lingua it · pannello acceso · storico acceso`));
  assert.match(run.text, /Fase aperta: F0 .*: 0 di \d+ attività fatte\./);
  assert.match(run.text, /check: nessun problema\./);
  assert.match(run.text, /Sessioni salvate: 1; l'ultima del 2026-01-02 10:00 UTC, 1 chiamata, 0 domande\./);
  assert.ok(existsSync(old), "a session older than 90 days is not pruned by status");
  assert.deepEqual(readdirSync(home, { recursive: true }).sort(), before);
  assert.equal(runStatus(["a", "b"], home), 2);
});

test("doctor (F87-03): the language from --lang in .mcp.json, else the saved one, else a warning for the system's", () => {
  const { home, root } = place();
  const langCheck = () => diagnose(deps(home, root)).find((c) => /[Ll]ingua/.test(c.text))!;
  assert.deepEqual(langCheck(), { level: "ok", text: "Lingua del progetto: it (--lang in .mcp.json)." });
  write(join(root, ".mcp.json"), JSON.stringify({ mcpServers: { aigentrica: { command: "npx", args: ["-y", `@aigentrica/mcp@${VERSION}`] } } }));
  assert.equal(langCheck().level, "ok", "lang «it» in the saved configuration");
  write(join(home, ".aigentrica", "config.json"), JSON.stringify({ version: 1, lang: "" }), 0o600);
  assert.equal(langCheck().level, "warn");
  assert.match(langCheck().fix!, /"--lang", "it"/);
});

test("status (F87-01): with two phases in progress, the one of the last task_id in the history, the other named", async () => {
  const { home, root } = place();
  const readme = (rows: string) => `# Piano\n\n## Fasi\n\n| Fase | File | Contenuto | Stato |\n|---|---|---|---|\n${rows}\n`;
  write(join(root, "plan", "README.md"), readme("| F1 | — | Uno | in corso |\n| F0 | [00-base.md](00-base.md) | Base | in corso |"));
  const agent = { id: "AISA-02", codeName: "x", role: "y", department: "z", director: false };
  write(join(historyDir(home), projectKey(root), "20260102T100000Z-1a2b3c4d.jsonl"), `${JSON.stringify({ v: 1, time: "2026-01-02T10:00:00.000Z", type: "call", agent, task: "t", taskId: "F0-02" })}\n`);
  const text = (await output(() => runStatus([root], home))).text;
  assert.match(text, /Fase aperta: F0 .*\nAnche in corso: F1\.\ncheck:/);
  assert.doesNotMatch(text, /Nessuna fase aperta/);
});

test("status: history off in the configuration", async () => {
  const { home, root } = place();
  write(join(home, ".aigentrica", "config.json"), JSON.stringify({ version: 1, history: false }), 0o600);
  assert.match((await output(() => runStatus([root], home))).text, /Storico delle sessioni spento\./);
});

test("F140-06 panel: the single panel opened on the nearest registered project, started if needed; 1 if it does not start", async () => {
  const { home, root } = place();
  const sub = join(root, "src", "deep");
  mkdirSync(sub, { recursive: true });
  const info = { url: `http://127.0.0.1:29990/?t=${"b".repeat(64)}` } as PanelInfo;
  const opened: string[] = [];
  const printed: string[] = [];
  const print = (line: string) => printed.push(line);
  const cwd = process.cwd();
  try {
    process.chdir(sub);
    // Not registered: the folder's own id, which the page answers with «unknown project» in the Workspace.
    assert.equal(await runPanel([], home, async (url) => (opened.push(url), true), print, async () => info), 0);
    assert.equal(opened.pop(), `${info.url}#/?project=${projectKey(realpathSync.native(sub))}`);
    chmodSync(join(home, ".aigentrica"), 0o700);
    assert.ok("added" in addProject(root, "Prova", home));
    assert.equal(await runPanel([], home, async (url) => (opened.push(url), false), print, async () => info), 0);
    assert.equal(opened.pop(), `${info.url}#/?project=${projectKey(realpathSync.native(root))}`, "the registered folder above");
    assert.match(printed.pop()!, /#\/\?project=/, "the address printed when the browser does not open");
    assert.equal(await runPanel([], home, async () => true, print, async () => null), 1);
    assert.equal(await runPanel(["extra"], home, async () => true, print, async () => info), 2);
  } finally {
    process.chdir(cwd);
  }
});

test("F140-07: a running panel of a version this package cannot use is a warning in place of the panel line", () => {
  const { home, root } = place();
  const lines = (extra: Partial<DoctorDeps>) => diagnose(deps(home, root, extra)).filter((c) => /^(Panel|Pannello)/.test(c.text));
  assert.deepEqual(lines({ panel: 29990 }).map((c) => c.level), ["ok"]);
  const other = lines({ panel: null, otherPanel: "2.9.0" });
  assert.equal(other.length, 1);
  assert.equal(other[0]!.level, "warn");
  assert.ok(other[0]!.text.includes("2.9.0") && other[0]!.text.includes(VERSION));
});

// F143-03: doctor's GitHub checks, with a made-up keychain and a fake GitHub; no network.
const SECRET = "github_pat_test" + "x".repeat(40);
function chainOf(values: Partial<Record<Account, string>>): Keychain {
  return { save: async () => true, read: async (account) => values[account], remove: async () => true, has: async (account) => values[account] !== undefined, asks: true };
}
/** A fake api.github.com: `routes` maps a path (without query) to a JSON body or an HTTP status. */
function fakeGitHub(routes: Record<string, unknown>, seen: string[] = []): typeof fetch {
  return (async (input: string | URL | Request) => {
    const path = String(input).replace("https://api.github.com/repos/", "").split("?")[0]!;
    seen.push(path);
    const route = routes[path];
    if (route === undefined || typeof route === "number") return new Response("{}", { status: typeof route === "number" ? route : 404 });
    return new Response(JSON.stringify(route), { status: 200 });
  }) as typeof fetch;
}
const healthy = (open: string | undefined) => ({
  "acme/state": { private: true },
  "acme/state/labels": ["prio:P0", "prio:P1", "prio:P2", "prio:P3", "rep:AISA", "stato:in corso"].map((name) => ({ name })),
  "acme/state/milestones": open ? [{ title: `${open} — Phase` }] : [],
  "acme/state/issues": [],
  "acme/code/pulls": [],
  "acme/code/actions/runs": { workflow_runs: [] },
});
function registered() {
  const { home, root } = place();
  chmodSync(join(home, ".aigentrica"), 0o700);
  const added = addProject(root, "demo", home);
  assert.ok("added" in added);
  updateRegistry((projects) => projects.map((p) => ({ ...p, github: { state: "acme/state", code: "acme/code" } })), home);
  const open = readPlan(root).openPhase?.id;
  assert.ok(open, "init's plan has an open phase");
  return { home, root, open };
}

test("F143-03: no GitHub registered means no GitHub check and no request", async () => {
  const { home, root } = place();
  const seen: string[] = [];
  assert.deepEqual(await githubChecks(root, home, { chain: chainOf({ github: SECRET }), get: fakeGitHub({}, seen) }), []);
  assert.deepEqual(seen, []);
});

test("F143-03: a healthy setup is all ok; the token never appears in the report", async () => {
  const { home, root, open } = registered();
  const later = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
  const checks = await githubChecks(root, home, { chain: chainOf({ github: SECRET, "github.expires": later }), get: fakeGitHub(healthy(open)) });
  assert.deepEqual(checks.filter((c) => c.level !== "ok"), [], JSON.stringify(checks));
  assert.ok(checks.length >= 4);
  assert.ok(!doctorText(checks).includes(SECRET));
});

test("F142-03 W5, W6: the write token by presence and expiry, its secret never read; a warning near the expiry", async () => {
  const { home, root, open } = registered();
  const later = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
  const soon = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  const reads: string[] = [];
  const chain = (until: string): Keychain => {
    const values: Partial<Record<Account, string>> = { github: SECRET, "github.expires": later, "github.write": SECRET, "github.write.expires": until };
    return { ...chainOf(values), read: async (account) => (reads.push(account), values[account]) };
  };
  const ok = await githubChecks(root, home, { chain: chain(later), get: fakeGitHub(healthy(open)) });
  assert.ok(ok.some((c) => c.level === "ok" && c.text === T.doctor.github.writeOk(later)), JSON.stringify(ok));
  const near = await githubChecks(root, home, { chain: chain(soon), get: fakeGitHub(healthy(open)) });
  assert.ok(near.some((c) => c.level === "warn" && c.text === T.doctor.github.writeExpiring(soon, 3) && c.fix === T.doctor.github.fixWrite));
  assert.ok(!reads.includes("github.write"), "never its secret: that read opens macOS's dialog");
});

test("F143-03: missing token, expired token: a warning whose fix prints the steps again, and no request", async () => {
  const { home, root } = registered();
  const seen: string[] = [];
  const [none] = await githubChecks(root, home, { chain: chainOf({}), get: fakeGitHub({}, seen) });
  assert.equal(none!.level, "warn");
  assert.match(none!.fix!, /projects github demo --state acme\/state --code acme\/code/);
  const [expired] = await githubChecks(root, home, { chain: chainOf({ github: SECRET, "github.expires": "2020-01-01" }), get: fakeGitHub({}, seen) });
  assert.equal(expired!.level, "warn");
  assert.match(expired!.text, /2020-01-01/);
  assert.deepEqual(seen, []);
});

test("F143-03: public state repository is a problem; missing permissions, labels and milestone are warnings with a fix", async () => {
  const { home, root, open } = registered();
  const routes: Record<string, unknown> = { ...healthy(undefined), "acme/state": { private: false }, "acme/state/labels": [{ name: "prio:P0" }], "acme/code/actions/runs": 403 };
  const checks = await githubChecks(root, home, { chain: chainOf({ github: SECRET }), get: fakeGitHub(routes) });
  const by = (level: string) => checks.filter((c) => c.level === level);
  assert.equal(by("fail").length, 1);
  assert.match(by("fail")[0]!.fix!, /github\.com\/acme\/state\/settings/);
  const warns = by("warn").map((c) => c.text).join("\n");
  assert.match(warns, /Actions/);
  assert.match(warns, /prio:P1, prio:P2, prio:P3, rep:, stato:/);
  assert.match(warns, new RegExp(open!));
  assert.ok(by("warn").every((c) => c.fix));
});

test("F143-03: without network a single warning, no false problems", async () => {
  const { home, root } = registered();
  const offline = (async () => {
    throw new TypeError("fetch failed");
  }) as typeof fetch;
  const checks = await githubChecks(root, home, { chain: chainOf({ github: SECRET }), get: offline });
  assert.deepEqual(checks.map((c) => c.level), ["ok", "warn"]);
});
