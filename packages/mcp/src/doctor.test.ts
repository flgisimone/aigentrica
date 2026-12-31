// doctor and status (F83): a healthy project made from init's files, then broken one piece at a time, on a temporary
// home with made-up data. No test touches the real ~/.aigentrica or ~/.claude.json, and none uses the network.
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { after, test } from "node:test";
import { installCommand } from "./auto-update.ts";
import type { Account, Keychain } from "./credentials.ts";
import { diagnose, doctorText, doubleChecks, launcherChecks, githubChecks, npxCommand, runDoctor, runPanel, runStatus, type Check, type DoctorDeps } from "./doctor.ts";
import { historyDir, projectKey, realRoot } from "./history.ts";
import { projectFiles, STOP_COMMAND } from "./init.ts";
import { oldNpmReason } from "./launcher/contract.ts";
import { servePanel } from "./panel-process.ts";
import { readPlan } from "./project.ts";
import { addProject, linkGitHub, updateRegistry } from "./projects.ts";
import { VERSION } from "./prompt.ts";
import { privateNode, SAFE_NODE } from "./safe-node.ts";
import { T } from "./texts/index.ts";
import type { TokensaveState } from "./tokensave.ts";

// F140-09: the native call, as realRoot: on Windows the temporary folder can have an 8.3 name.
const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "aigentrica-doctor-")));
after(() => rmSync(temp, { recursive: true, force: true }));
let n = 0;

/** A new home with AIgentrica registered for the user and a valid configuration, and a project with init's plan and settings. */
function place() {
  const home = join(temp, `home${++n}`);
  const root = join(temp, `project${n}`);
  for (const [file, text] of projectFiles({ name: "Prova", date: "2026-12-06", lang: "it" })) {
    if (/^(plan\/|\.claude\/settings\.json$)/.test(file)) write(join(root, file), text);
  }
  write(join(home, ".claude.json"), JSON.stringify({ mcpServers: { aigentrica: { command: "npx" } } }));
  write(join(home, ".aigentrica", "config.json"), JSON.stringify({ version: 1, lang: "it" }), 0o600);
  return { home, root };
}
function write(path: string, text: string, mode = 0o644) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text, { mode });
}
const deps = (home: string, root: string, extra: Partial<DoctorDeps> = {}): DoctorDeps => ({
  home, root, nodeVersion: SAFE_NODE[22]!, platform: process.platform, latest: VERSION, serverPath: "/x/_npx/1/node_modules/@aigentrica/mcp/dist/mcp/src/server.js", tracked: () => false, ...extra,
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
  const found = bad(diagnose(deps(home, root)));
  const fixOf = (pattern: RegExp) => found.find((c) => pattern.test(c.text));
  assert.deepEqual(fixOf(/non è registrato/), { level: "fail", text: fixOf(/non è registrato/)!.text, fix: npxCommand("install") });
  assert.equal(fixOf(/promemoria/)?.fix, npxCommand("reminder"));
  assert.equal(fixOf(/hook Stop/)?.fix, npxCommand("init --existing"));
  assert.equal(fixOf(/regole di conferma/)?.level, "warn");
  assert.match(fixOf(/regole di conferma/)!.text, /Bash\(git merge:\*\)/);
  assert.doesNotMatch(fixOf(/regole di conferma/)!.text, /git push/, "only the missing rules");
});

test("doctor (F150-08): .mcp.json, the local scope and an old Stop hook are warnings fixed by migrate; a newer release too", () => {
  const { home, root } = place();
  write(join(root, ".claude", "settings.json"), JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command: "npx -y --prefer-offline @aigentrica/mcp@1.0.0 check --hook" }] }] } }));
  write(join(root, ".mcp.json"), JSON.stringify({ mcpServers: { aigentrica: { command: "npx", args: ["-y", "@aigentrica/mcp@0.1.0"] } } }));
  write(join(home, ".claude.json"), JSON.stringify({ mcpServers: { aigentrica: { command: "npx" } }, projects: { [root]: { mcpServers: { aigentrica: { command: "npx", args: ["-y", "@aigentrica/mcp@1.2.0"] } } } } }));
  const found = bad(diagnose(deps(home, root, { latest: "999.0.0" })));
  assert.ok(found.every((c) => c.level === "warn"));
  assert.ok(found.some((c) => /\.mcp\.json.*0\.1\.0/.test(c.text) && c.fix === npxCommand("migrate")));
  assert.ok(found.some((c) => /ambito local.*1\.2\.0/.test(c.text) && c.fix === npxCommand("migrate")));
  assert.ok(found.some((c) => /settings\.json: l'hook Stop/.test(c.text) && c.fix === npxCommand("migrate")));
  assert.ok(found.some((c) => /999\.0\.0/.test(c.text) && c.fix?.includes("@aigentrica/mcp@999.0.0")));
  assert.ok(!found.some((c) => c.fix?.includes(STOP_COMMAND)), "no hand edit of the hook any more");

  // Tracked by git: the fix says that a separate ok is asked; with the global aigentrica-mcp the command is that one.
  const tracked = bad(diagnose(deps(home, root, { tracked: () => true, serverPath: "/x/lib/node_modules/@aigentrica/mcp/dist/mcp/src/server.js" })));
  assert.ok(tracked.some((c) => c.fix === `aigentrica-mcp migrate${T.doctor.fixMigrateTracked}`));
});

test("doctor (F150-08): a pinned user-scope entry is fixed by install; the launcher shows its Node, version, commit and errors", () => {
  const { home, root } = place();
  const entry = (value: object) => write(join(home, ".claude.json"), JSON.stringify({ mcpServers: { aigentrica: value } }));
  const lines = (extra: Partial<DoctorDeps> = {}) => diagnose(deps(home, root, extra));

  entry({ command: "npx", args: ["-y", "@aigentrica/mcp@2.10.0"] });
  assert.ok(lines().some((c) => c.level === "warn" && /2\.10\.0/.test(c.text) && c.fix === npxCommand("install")));
  entry({ command: "/n/node", args: ["/n/lib/node_modules/@aigentrica/mcp/dist/mcp/src/server.js"] });
  assert.ok(lines().some((c) => c.level === "warn" && c.text === T.doctor.userGlobal && c.fix === npxCommand("install")));
  entry({ command: "node", args: ["/code/aigentrica/packages/mcp/src/server.ts"] });
  assert.ok(lines().some((c) => c.level === "ok" && c.text === T.doctor.userSource));

  entry({ command: "/opt/homebrew/bin/node", args: [join(home, ".aigentrica", "launcher", "start.mjs")] });
  const none = lines({ probe: () => undefined });
  assert.ok(none.some((c) => c.level === "ok" && c.text === T.doctor.userLauncher));
  assert.ok(none.some((c) => c.level === "fail" && /\/opt\/homebrew\/bin\/node/.test(c.text) && c.fix === npxCommand("install")));
  assert.ok(none.some((c) => c.level === "fail" && c.text === T.doctor.launcherNone));

  const commit = "de571be1295c0123456789abcdef0123456789ab";
  write(join(home, ".aigentrica", "update.json"), JSON.stringify({
    version: 1, current: "2.13.0", installed: { "2.13.0": { integrity: "sha512-x", commit, logIndex: "123456", installedAt: "2026-12-22T10:00:00.000Z", requires: 1 } },
    lastError: { at: "2026-12-22T11:00:00.000Z", message: "firma non valida" }, inactive: "autoUpdate spento", invalid: { "2.14.0": "provenance" },
  }), 0o600);
  // Just installed: no session has started it, so update.json has no current version yet.
  const state = readFileSync(join(home, ".aigentrica", "update.json"), "utf8");
  write(join(home, ".aigentrica", "update.json"), JSON.stringify({ version: 1, installed: { [VERSION]: { integrity: "sha512-x", commit, logIndex: "1", installedAt: "2026-12-26T10:00:00.000Z", requires: 1 } }, invalid: {} }), 0o600);
  assert.ok(lines({ probe: () => SAFE_NODE[22]! }).some((c) => c.level === "ok" && c.text === T.doctor.launcherVersion(VERSION, commit, "1", "2026-12-26")));
  write(join(home, ".aigentrica", "update.json"), state, 0o600);
  const used = lines({ probe: () => SAFE_NODE[22]! });
  assert.ok(used.some((c) => c.level === "ok" && c.text === T.doctor.launcherNodeOk("/opt/homebrew/bin/node", SAFE_NODE[22]!)));
  assert.ok(used.some((c) => c.level === "ok" && c.text.includes("2.13.0") && c.text.includes("de571be1295c") && !c.text.includes(commit) && c.text.includes("123456")));
  assert.ok(used.some((c) => c.level === "warn" && /2026-12-22 11:00.*firma non valida/.test(c.text) && c.fix === T.doctor.fixLauncherLog));
  assert.ok(used.some((c) => c.level === "warn" && /autoUpdate spento/.test(c.text)));
  assert.ok(used.some((c) => c.level === "warn" && /2\.14\.0/.test(c.text)));
  // Under the launcher no registry answer is expected: null is the launcher's line, not «check off».
  const launcherPath = join(home, ".aigentrica", "versions", "2.13.0", "node_modules", "@aigentrica", "mcp", "dist", "mcp", "src", "server.js");
  const update = lines({ probe: () => SAFE_NODE[22]!, latest: null, serverPath: launcherPath }).find((c) => /^Versione /.test(c.text));
  assert.equal(update?.text, T.doctor.updateLauncher(VERSION));
});

test("doctor (SEC-150-03, SEC-150-13): npm too old for the automatic update is said with the command by hand; two weeks without a check is a warning", () => {
  const { home, root } = place();
  const server = "/n/lib/node_modules/@aigentrica/mcp/dist/mcp/src/server.js";
  write(join(home, ".claude.json"), JSON.stringify({ mcpServers: { aigentrica: { command: "/n/node", args: [server] } } }));
  const old = diagnose(deps(home, root, { old: "10.9.9", latest: "999.0.0", serverPath: server }));
  assert.ok(old.some((c) => c.level === "ok" && c.text === T.doctor.userGlobalOldNpm("10.9.9", installCommand())), "supported: not a problem");
  assert.ok(!old.some((c) => c.text === T.doctor.userGlobal), "install would not add the launcher");
  assert.ok(old.some((c) => c.fix === T.update.byHand("999.0.0", "10.9.9")));

  const entry = { command: "/n/node", args: [join(home, ".aigentrica", "launcher", "start.mjs")] };
  const now = Date.parse("2026-12-22T10:00:00.000Z");
  const checks = (state: object) => {
    const installed = { "2.13.0": { integrity: "sha512-x", commit: "de571be1295c0123456789abcdef0123456789ab", logIndex: "1", installedAt: "2026-11-01T10:00:00.000Z", requires: 1 } };
    write(join(home, ".aigentrica", "update.json"), JSON.stringify({ version: 1, current: "2.13.0", installed, invalid: {}, ...state }), 0o600);
    return launcherChecks(entry, { home, probe: () => SAFE_NODE[24]!, now }, npxCommand);
  };
  const stale = (list: Check[]) => list.find((c) => /14/.test(c.text) && c.level === "warn");
  assert.equal(stale(checks({ lastCheckOk: "2026-12-07T10:00:00.000Z" }))?.text, T.doctor.launcherStale("2026-12-07"));
  assert.equal(stale(checks({ lastCheckOk: "2026-12-21T10:00:00.000Z" })), undefined);
  assert.equal(stale(checks({}))?.text, T.doctor.launcherStale("2026-11-01"), "never reached: from the installation");
  const inactive = checks({ inactive: oldNpmReason("10.9.9") });
  assert.equal(stale(inactive), undefined, "off for a known reason: only that is said");
  assert.ok(inactive.some((c) => c.text === T.doctor.launcherInactive(oldNpmReason("10.9.9")) && c.fix === installCommand()));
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

test("doctor: new-projects.json (F161-21): every reason it is refused, without its text; no line without it", () => {
  const { home, root } = place();
  const path = join(home, ".aigentrica", "new-projects.json");
  chmodSync(join(home, ".aigentrica"), 0o700);
  const about = () => diagnose(deps(home, root)).filter((c) => c.text.includes("new-projects.json"));
  assert.deepEqual(about(), []);
  write(path, JSON.stringify({ version: 1, rules: "Astro" }), 0o600);
  assert.deepEqual(about().map((c) => c.level), ["ok"]);
  write(path, JSON.stringify({ version: 1, rules: `my plan\n@.env\nghp_${"a".repeat(36)}` }), 0o600);
  const [refused] = about();
  assert.equal(refused?.level, "fail");
  assert.match(refused!.text, /Riga 2: .*Riga 3: sembra un token di GitHub/);
  assert.doesNotMatch(refused!.text, /my plan|ghp_/);
  write(path, JSON.stringify({ version: 2 }), 0o600);
  assert.deepEqual(about().map((c) => c.level), ["warn"]);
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
  assert.match(run.text, new RegExp(`AIgentrica ${VERSION.replace(/\./g, "\\.")}\\nLingua: it, dalle impostazioni comuni\\.\\nSquadra: tutti gli agenti, dalle impostazioni comuni\\.\\nPannello: acceso, dalle impostazioni comuni\\.\\nCronologia: accesa, in ~/\\.aigentrica/history/`));
  assert.match(run.text, /Fase aperta: F0 .*: 0 di \d+ attività fatte\./);
  assert.match(run.text, /check: nessun problema\./);
  assert.match(run.text, /Sessioni salvate: 1; l'ultima del 2026-01-02 10:00 UTC, 1 chiamata, 0 domande\./);
  assert.ok(existsSync(old), "a session older than 90 days is not pruned by status");
  assert.deepEqual(readdirSync(home, { recursive: true }).sort(), before);
  assert.equal(runStatus(["a", "b"], home), 2);
});

test("doctor (F87-03, F150-08): the language from the registry, else an old --lang, else the saved one, else a warning", () => {
  const { home, root } = place();
  const langCheck = () => diagnose(deps(home, root)).find((c) => /^(La lingua|Lingua)/.test(c.text))!;
  chmodSync(join(home, ".aigentrica"), 0o700);
  addProject(root, "Prova", home);
  updateRegistry((projects) => projects.map((p) => ({ ...p, lang: "en" as const })), home);
  assert.deepEqual(langCheck(), { level: "ok", text: `Lingua: en${T.status.from.project("lang", projectKey(root))}` });
  updateRegistry((projects) => projects.map(({ lang: _, ...p }) => p), home);
  write(join(root, ".mcp.json"), JSON.stringify({ mcpServers: { aigentrica: { command: "npx", args: ["-y", `@aigentrica/mcp@${VERSION}`, "--lang", "en"] } } }));
  assert.deepEqual(langCheck(), { level: "ok", text: "Lingua: en, da --lang nel file .mcp.json del repository." });
  rmSync(join(root, ".mcp.json"));
  assert.deepEqual(langCheck(), { level: "ok", text: "Lingua: it, dalle impostazioni comuni." });
  write(join(home, ".aigentrica", "config.json"), JSON.stringify({ version: 1, lang: "" }), 0o600);
  assert.equal(langCheck().level, "warn");
  assert.match(langCheck().fix!, /projects lang/);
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
  assert.match((await output(() => runStatus([root], home))).text, /Cronologia: spenta\./);
});

/** A port free right now, for a real panel (F151-11: the opening code is asked to it). */
async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

test("F140-06 panel: the single panel opened on the nearest registered project, started if needed; 1 if it does not start", async () => {
  const { home, root } = place();
  const sub = join(root, "src", "deep");
  mkdirSync(sub, { recursive: true });
  chmodSync(join(home, ".aigentrica"), 0o700);
  const served = (await servePanel(home, { updateCheck: false, catalog: [], firstPort: await freePort() }))!;
  const info = served.info;
  const at = (project: string) => new RegExp(`^http://127\\.0\\.0\\.1:${info.port}/\\?c=[0-9a-f]{64}#/\\?project=${project}$`);
  const opened: string[] = [];
  const printed: string[] = [];
  const print = (line: string) => printed.push(line);
  const cwd = process.cwd();
  try {
    process.chdir(sub);
    // Not registered: the folder's own id, which the page answers with «unknown project» in the Workspace.
    assert.equal(await runPanel([], home, async (url) => (opened.push(url), true), print, async () => info), 0);
    // F151-11: a one-time code in the address, never the token.
    assert.match(opened.pop()!, at(projectKey(realpathSync.native(sub))));
    // F161-QA-06: the icon and the installer open it from the home folder, which is no project to look for.
    process.chdir(home);
    assert.equal(await runPanel([], home, async (url) => (opened.push(url), true), print, async () => info), 0);
    assert.match(opened.pop()!, at(""));
    process.chdir(sub);
    chmodSync(join(home, ".aigentrica"), 0o700);
    assert.ok("added" in addProject(root, "Prova", home));
    assert.equal(await runPanel([], home, async (url) => (opened.push(url), false), print, async () => info), 0);
    assert.match(opened.pop()!, at(projectKey(realpathSync.native(root))), "the registered folder above");
    assert.match(printed.pop()!, /\?c=[0-9a-f]{64}#\/\?project=/, "the address printed when the browser does not open");
    assert.doesNotMatch(printed.join("\n"), new RegExp(info.url.slice(-64)), "never the token");
    assert.equal(await runPanel([], home, async () => true, print, async () => null), 1);
    assert.equal(await runPanel(["extra"], home, async () => true, print, async () => info), 2);
  } finally {
    process.chdir(cwd);
    await served.close();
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
  return { save: async () => true, read: async (account) => values[account], remove: async () => true, has: async (account) => values[account] !== undefined, missing: async (account) => values[account] === undefined, asks: true };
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

/** F170 (R43): the first line, where tasks and findings go. */
const apart = { level: "ok", text: T.doctor.github.apart("acme/state", "acme/code") };

test("F155-05 (#69): no keychain says it, asks for no token and makes no request; a keychain without the token asks for it", async () => {
  const { home, root } = registered();
  const seen: string[] = [];
  assert.deepEqual(await githubChecks(root, home, { chain: undefined, get: fakeGitHub({}, seen) }), [apart, { level: "warn", text: T.token.noKeychain }]);
  assert.deepEqual(seen, []);
  const [, empty] = await githubChecks(root, home, { chain: chainOf({}), get: fakeGitHub({}, seen) });
  assert.equal(empty!.text, T.doctor.github.noToken("acme/state"));
  assert.match(empty!.fix!, /token set|projects github/);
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
  assert.ok(near.some((c) => c.level === "warn" && c.text === T.doctor.github.writeExpiring(soon, 3) && c.fix === T.doctor.github.fixWrite()));
  assert.ok(!reads.includes("github.write"), "never its secret: that read opens macOS's dialog");
});

test("F143-03: missing token, expired token: a warning whose fix prints the steps again, and no request", async () => {
  const { home, root } = registered();
  const seen: string[] = [];
  const [, none] = await githubChecks(root, home, { chain: chainOf({}), get: fakeGitHub({}, seen) });
  assert.equal(none!.level, "warn");
  assert.match(none!.fix!, /projects github demo --state acme\/state --code acme\/code/);
  const [, expired] = await githubChecks(root, home, { chain: chainOf({ github: SECRET, "github.expires": "2020-01-01" }), get: fakeGitHub({}, seen) });
  assert.equal(expired!.level, "warn");
  assert.match(expired!.text, /2020-01-01/);
  assert.deepEqual(seen, []);
});

test("F143-03: missing permissions, labels and milestone are warnings with a fix", async () => {
  const { home, root, open } = registered();
  const routes: Record<string, unknown> = { ...healthy(undefined), "acme/state/labels": [{ name: "prio:P0" }], "acme/code/actions/runs": 403 };
  const checks = await githubChecks(root, home, { chain: chainOf({ github: SECRET }), get: fakeGitHub(routes) });
  const by = (level: string) => checks.filter((c) => c.level === level);
  assert.deepEqual(by("fail"), []);
  const warns = by("warn").map((c) => c.text).join("\n");
  assert.match(warns, /Actions/);
  assert.match(warns, /prio:P1, prio:P2, prio:P3, rep:, stato:/);
  assert.match(warns, new RegExp(open!));
  assert.ok(by("warn").every((c) => c.fix));
});

test("F147-02 (#38): a token GitHub refuses with 401 is invalid, not missing permissions; 403 stays a permission", async () => {
  const { home, root, open } = registered();
  const later = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
  const chain = (write: boolean) => chainOf({ github: SECRET, "github.expires": later, ...(write ? { "github.write": SECRET, "github.write.expires": later } : {}) });
  const revoked = Object.fromEntries(Object.keys(healthy(open)).map((path) => [path, 401]));
  const checks = await githubChecks(root, home, { chain: chain(true), get: fakeGitHub(revoked) });
  assert.deepEqual(checks.map((c) => c.text), [apart.text, T.doctor.github.invalid, T.doctor.github.writeOk(later)]);
  assert.match(checks[1]!.fix!, /projects github demo/);
  assert.ok(!doctorText(checks).includes(SECRET));
  const denied = await githubChecks(root, home, { chain: chain(false), get: fakeGitHub({ ...healthy(open), "acme/state/issues": 403 }) });
  assert.ok(denied.some((c) => c.text === T.doctor.github.permissionsMissing(T.doctor.github.permission.issues)), JSON.stringify(denied));
  assert.ok(!denied.some((c) => c.text === T.doctor.github.invalid));
});

test("F143-03: without network a single warning, no false problems", async () => {
  const { home, root } = registered();
  const offline = (async () => {
    throw new TypeError("fetch failed");
  }) as typeof fetch;
  const checks = await githubChecks(root, home, { chain: chainOf({ github: SECRET }), get: offline });
  assert.deepEqual(checks.map((c) => c.level), ["ok", "ok", "warn"]);
});

test("F170 (SEC-170-03, R45): a public repository is asked only its visibility; a problem if it is the state's own, a choice if it is the only one", async () => {
  const { home, root, open } = registered();
  const g = T.doctor.github;
  const seen: string[] = [];
  const chain = chainOf({ github: SECRET });
  const separate = await githubChecks(root, home, { chain, get: fakeGitHub({ ...healthy(open), "acme/state": { private: false } }, seen) });
  assert.deepEqual(separate.slice(1), [{ level: "fail", text: g.public("acme/state"), fix: g.fixPublic("acme/state") }]);
  assert.deepEqual(seen.splice(0), ["acme/state"]);
  linkGitHub(home, "demo", { state: "Acme/App", code: "acme/app" });
  const single = await githubChecks(root, home, { chain, get: fakeGitHub({ "acme/app": { private: false } }, seen) });
  assert.deepEqual(single.slice(1), [{ level: "warn", text: g.publicOne("acme/app"), fix: g.fixPublicOne("aigentrica-mcp projects github demo", "acme/app") }]);
  assert.deepEqual(seen, ["acme/app"]);
});

test("F170 (R43): with a single repository doctor names it once", async () => {
  const { home, root, open } = registered();
  linkGitHub(home, "demo", { state: "acme/app", code: "acme/app" });
  const routes = Object.fromEntries(Object.entries(healthy(open)).map(([path, body]) => [path.replace(/^acme\/(state|code)/, "acme/app"), body]));
  const checks = await githubChecks(root, home, { chain: chainOf({ github: SECRET }), get: fakeGitHub({ ...routes, "acme/app/pulls": 403 }) });
  assert.equal(checks[0]!.text, T.doctor.github.together("acme/app"));
  const permissions = checks.find((c) => c.level === "warn")!;
  assert.equal(permissions.fix, T.doctor.github.fixPermissions(["acme/app"]));
  assert.equal(permissions.fix!.match(/acme\/app/g)!.length, 1);
});

test("F170: a support folder and its code registered as two projects are a warning in both, with the command that removes the code", () => {
  const { home, root } = place();
  chmodSync(join(home, ".aigentrica"), 0o700);
  const code = mkdtempSync(join(dirname(root), "code-"));
  const command = (args: string) => `aigentrica-mcp ${args}`;
  addProject(root, "shop", home);
  write(join(root, "aigentrica.json"), JSON.stringify({ code: relative(root, code) }));
  assert.deepEqual(doubleChecks(root, home, command), [], "the code is not registered");
  const added = addProject(code, "shop", home) as { added: { id: string; root: string } };
  for (const folder of [realRoot(root), added.added.root]) {
    const [found, ...others] = doubleChecks(folder, home, command);
    assert.deepEqual([found!.level, found!.fix, others], ["warn", `aigentrica-mcp projects remove ${added.added.id}`, []]);
    assert.ok(found!.text.includes(added.added.root));
  }
  assert.deepEqual(doubleChecks(dirname(root), home, command), [], "another folder");
});

test("doctor (F159): tokensave is always ok: connected, not connected with the command, silent, missing or another program", () => {
  const { home, root } = place();
  const connect = "tokensave install --agent claude --git-hook no";
  for (const [state, text] of [
    [{ kind: "connected", version: "7.19.1" }, "tokensave 7.19.1, collegato a Claude Code."],
    [{ kind: "unconnected", version: "7.19.1" }, `tokensave 7.19.1, non risulta collegato a Claude Code. Per collegarlo: ${connect}`],
    [{ kind: "silent" }, T.doctor.tokensaveSilent],
    [{ kind: "absent" }, T.doctor.tokensaveAbsent],
    [{ kind: "other" }, T.doctor.tokensaveAbsent],
  ] as [TokensaveState, string][]) {
    const checks = diagnose(deps(home, root, { tokensave: state }));
    assert.deepEqual(checks.filter((c) => /tokensave/.test(c.text)), [{ level: "ok", text }]);
    assert.deepEqual(bad(checks), []);
  }
  assert.ok(!diagnose(deps(home, root)).some((c) => /tokensave/.test(c.text)));
});

test("doctor (F159): the command prints one line on tokensave and writes nothing in the home", async () => {
  const { home, root } = place();
  const before = readdirSync(home, { recursive: true }).sort();
  const { text } = await output(() => runDoctor([root, "--no-update-check"], home));
  assert.equal(text.split("\n").filter((line) => /tokensave/.test(line)).length, 1);
  assert.deepEqual(readdirSync(home, { recursive: true }).sort(), before);
});

test("doctor (SEC-161-23): a Node with known vulnerabilities is a warning, the registered one when the launcher is", { skip: process.platform === "win32" && "a symlink needs a privilege" }, () => {
  const { home, root } = place();
  const old = "24.1.0";
  const [text, fix] = [T.doctor.nodeUnsafe(old, SAFE_NODE[24]!), T.doctor.fixNodeUnsafe];
  const warned = (extra: Partial<DoctorDeps>) => bad(diagnose(deps(home, root, extra))).filter((c) => c.text.includes(old));
  assert.deepEqual(warned({ nodeVersion: old }), [{ level: "warn", text, fix }]);

  const own = privateNode(process.platform, home);
  mkdirSync(dirname(own), { recursive: true });
  symlinkSync(process.execPath, own);
  const register = (command: string) => write(join(home, ".claude.json"), JSON.stringify({ mcpServers: { aigentrica: { command, args: [join(home, ".aigentrica", "launcher", "start.mjs")] } } }));
  register("/opt/homebrew/bin/node");
  assert.deepEqual(warned({ nodeVersion: old, probe: () => SAFE_NODE[24]! }), [], "the Node that runs doctor does not matter");
  assert.deepEqual(warned({ probe: () => old }), [{ level: "warn", text, fix }]);
  register(own);
  assert.deepEqual(warned({ probe: () => old }), [{ level: "warn", text: T.doctor.ownNodeUnsafe(old, SAFE_NODE[24]!), fix: T.doctor.fixOwnNode }]);
});
