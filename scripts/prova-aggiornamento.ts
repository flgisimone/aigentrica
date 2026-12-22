// `node scripts/prova-aggiornamento.ts [--work <folder>] [--tarball <file>] [--keep] [--a-mano] [--runs <n>]` (F150-10):
// the automatic update end to end, with the real launcher, real npm, real children and a test registry on 127.0.0.1
// (fake-registry.ts), in a fake home. Versions 2.13.0-2.16.0 are made from the release tarball (release-pack.ts, built
// once, or --tarball) with the version changed and, for some, a line added to server.js. Only one thing is not the
// launcher's own: the cycles the script runs use verifyWithoutProvenance, because a registry on 127.0.0.1 cannot serve
// attestations with GitHub's Fulcio certificate; the launcher's own `update` is run too, to show that with the real
// verification a version of the test registry is never accepted. The fake home is set as HOME and, for Windows, USERPROFILE.
//
// Cases: an update while a call waits for a form (the call ends on the old version, then the switch and the two
// list_changed, then the new tool); a downgrade and a version below the minimum; an invalid registry signature; a wrong
// integrity; a version that does not start; a version that falls after the switch and the return to the previous one;
// the real verification against the test registry; the Stop hook's latency. With --a-mano it stops after the first
// version and prints how to try the switch in Claude Code (CLI or VS Code) by hand; with --pubblica-dopo <s> it publishes
// 2.14.0 by itself after that many seconds, for a `claude -p` session that waits with sleep, and ends after the switch.
import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { FakeRegistry, integrityOf, PACKAGE, signatureOf, testKey, type Published } from "./fake-registry.ts";
import { placeLauncher } from "../packages/mcp/src/launcher-install.ts";
import { launcherPaths, readState, serverScript } from "../packages/mcp/src/launcher/files.ts";
import { npmCli, npmRunner } from "../packages/mcp/src/launcher/npm.ts";
import { updateCycle } from "../packages/mcp/src/launcher/updater.ts";
import { verifyWithoutProvenance } from "../packages/mcp/src/launcher/verify.ts";
import { TAR } from "./release-lib.ts";

const { values: opts } = parseArgs({
  options: {
    work: { type: "string" },
    tarball: { type: "string" },
    keep: { type: "boolean", default: false },
    "a-mano": { type: "boolean", default: false },
    runs: { type: "string", default: "10" },
    "pubblica-dopo": { type: "string" },
  },
});

const repo = join(import.meta.dirname, "..");
const work = resolve(opts.work ?? mkdtempSync(join(tmpdir(), "aigentrica-prova-")));
mkdirSync(work, { recursive: true, mode: 0o700 });
const home = join(work, "home");
/** os.homedir() reads HOME on macOS and Linux, USERPROFILE on Windows: without both the test would use the real ~/.aigentrica. */
const homeEnv = { HOME: home, USERPROFILE: home };
const paths = launcherPaths(home);
const marks = join(work, "marks");
const t0 = Date.now();
const elapsed = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`;
const say = (line: string) => process.stderr.write(`[${elapsed()}] ${line}\n`);

interface Result {
  case: string;
  ok: boolean;
  detail: string;
}
const results: Result[] = [];
function check(name: string, ok: boolean, detail: string): void {
  results.push({ case: name, ok, detail });
  say(`${ok ? "PASSED" : "FAILED"} ${name}: ${detail}`);
}

// ---------------------------------------------------------------- versions

/** The release tarball: given, or built by release-pack with the npm next to Node, as release.yml does. */
function releaseTarball(): string {
  if (opts.tarball) return resolve(opts.tarball);
  const out = join(work, "pack");
  const found = existsSync(out) ? readdirSync(out).find((name) => name.endsWith(".tgz")) : undefined;
  if (found) return join(out, found);
  say("release-pack (downloads the production dependencies once)…");
  // On process.env and not in a copy: on Windows the variable is «Path», and a copy would hold both spellings.
  process.env.PATH = `${dirname(process.execPath)}${delimiter}${process.env.PATH ?? ""}`;
  const run = spawnSync(process.execPath, [join(repo, "scripts", "release-pack.ts"), out], {
    cwd: repo,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
  if (run.status !== 0) throw new Error(`release-pack exited with ${run.status}`);
  // The last line: the npm calls of release-pack print to the same stdout.
  return run.stdout.trim().split("\n").at(-1)!;
}

const SERVER = join("dist", "mcp", "src", "server.js");
const MCP_SERVER = join("dist", "mcp", "src", "mcp-server.js");

/** Every version writes a line in marks/<version> when it starts, with its arguments: the proof of what ran. */
const markLine = (version: string) =>
  `import { appendFileSync as __provaMark } from "node:fs";\nif (process.env.AIGENTRICA_PROVA_MARKS) __provaMark(process.env.AIGENTRICA_PROVA_MARKS + "/${version}", process.argv.slice(2).join(" ") + "\\n");\n`;

type Patch = "tool" | "no-start" | "falls";

/** server.js with the mark, and the case's change, right after the shebang (imports are hoisted, statements keep order). */
function patchServer(pkg: string, version: string, patch: Patch | undefined): void {
  const file = join(pkg, SERVER);
  const [shebang, ...rest] = readFileSync(file, "utf8").split("\n");
  let extra = markLine(version);
  if (patch === "no-start") extra += "process.exit(1);\n";
  // Falls 5 s after starting as the MCP server of a session (only flags), never in the launcher's start proof (--no-history).
  if (patch === "falls") extra += 'if (!process.argv.includes("--no-history") && process.argv.slice(2).every((a) => a.startsWith("-"))) setTimeout(() => process.exit(1), 5000);\n';
  writeFileSync(file, [shebang, extra + rest.join("\n")].join("\n"));
  if (patch === "tool" || patch === "falls") {
    const mcp = join(pkg, MCP_SERVER);
    const source = readFileSync(mcp, "utf8");
    const anchor = 'server.registerTool("list_agents", {';
    if (source.split(anchor).length !== 2) throw new Error(`${MCP_SERVER}: the anchor for the test tool is not there once`);
    const tool = `server.registerTool("prova_f150", { title: "Prova F150", description: "F150-10 test tool: says which version answers." }, async () => ({ content: [{ type: "text", text: "prova_f150 from ${version}" }] }));\n`;
    writeFileSync(mcp, source.replace(anchor, tool + anchor));
  }
}

interface VersionOptions {
  patch?: Patch;
  /** Signed with another key under the same key id (an invalid registry signature). */
  badSignature?: boolean;
  /** dist.integrity of other bytes, signed as such: npm must refuse the tarball. */
  wrongIntegrity?: boolean;
}

const key = testKey();
const impostor = testKey(key.keyid);
const published = new Date(Date.now() - 25 * 3_600_000).toISOString();

function makeVersion(base: string, version: string, o: VersionOptions = {}): Published {
  const dir = join(work, "versions-src", version);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  cpSync(base, join(dir, "package"), { recursive: true, verbatimSymlinks: true });
  const pkg = join(dir, "package");
  const manifest = JSON.parse(readFileSync(join(pkg, "package.json"), "utf8")) as Record<string, unknown>;
  manifest.version = version;
  writeFileSync(join(pkg, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  patchServer(pkg, version, o.patch);
  const tarball = join(work, "versions-src", `mcp-${version}.tgz`);
  // COPYFILE_DISABLE: macOS tar would add AppleDouble «._name» files, which the catalog refuses as agent file names.
  const tar = spawnSync(TAR, ["-czf", tarball, "-C", dir, "package"], { stdio: "inherit", env: { ...process.env, COPYFILE_DISABLE: "1" } });
  if (tar.status !== 0) throw new Error(`tar exited with ${tar.status}`);
  const integrity = o.wrongIntegrity ? integrityOf(Buffer.from(`not the tarball of ${version}`)) : integrityOf(readFileSync(tarball));
  return { version, manifest, tarball, integrity, signature: signatureOf(o.badSignature ? impostor : key, version, integrity), publishedAt: published };
}

// ---------------------------------------------------------------- the client of the launcher

type Message = Record<string, unknown>;

/** A line-delimited JSON-RPC client on the launcher's stdio, which keeps every message it receives, in order. */
class Client {
  readonly received: { at: number; message: Message }[] = [];
  private readonly proc: ChildProcessWithoutNullStreams;
  private seq = 0;
  private readonly waiters: { test: (m: Message) => boolean; resolve: (m: Message) => void }[] = [];

  constructor(proc: ChildProcessWithoutNullStreams) {
    this.proc = proc;
    createInterface({ input: proc.stdout }).on("line", (line) => {
      let message: Message;
      try {
        message = JSON.parse(line) as Message;
      } catch {
        return;
      }
      this.received.push({ at: Date.now(), message });
      for (const w of this.waiters.splice(0)) {
        if (w.test(message)) w.resolve(message);
        else this.waiters.push(w);
      }
    });
  }

  send(message: Message): void {
    this.proc.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
  }

  /** The next message (or one already received after `since`) that passes `test`. */
  wait(test: (m: Message) => boolean, timeoutMs: number, since = 0, what = "message"): Promise<Message> {
    const old = this.received.slice(since).find((r) => test(r.message));
    if (old) return Promise.resolve(old.message);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`no ${what} within ${timeoutMs / 1000} s`)), timeoutMs);
      this.waiters.push({ test, resolve: (m) => (clearTimeout(timer), resolve(m)) });
    });
  }

  request(method: string, params: object, timeoutMs = 20_000): Promise<Message> {
    const id = ++this.seq;
    this.send({ id, method, params });
    return this.wait((m) => m.id === id && m.method === undefined, timeoutMs, this.received.length, `answer to ${method}`);
  }

  async tools(): Promise<string[]> {
    const answer = await this.request("tools/list", {});
    return ((answer.result as { tools?: { name: string }[] } | undefined)?.tools ?? []).map((t) => t.name);
  }

  async callText(name: string, timeoutMs?: number): Promise<string> {
    const answer = await this.request("tools/call", { name, arguments: {} }, timeoutMs);
    return ((answer.result as { content?: { text?: string }[] } | undefined)?.content ?? []).map((c) => c.text ?? "").join("\n");
  }
}

const logEvents = () =>
  existsSync(paths.log)
    ? readFileSync(paths.log, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, string>)
    : [];

async function waitLog(test: (e: Record<string, string>) => boolean, timeoutMs: number, what: string): Promise<Record<string, string>> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const found = logEvents().find(test);
    if (found) return found;
    if (Date.now() > end) throw new Error(`launcher.log: no ${what} within ${timeoutMs / 1000} s`);
    await new Promise((r) => setTimeout(r, 250));
  }
}

const ranWith = (version: string) => (existsSync(join(marks, version)) ? readFileSync(join(marks, version), "utf8").split("\n").filter(Boolean) : []);
const versionFolders = () => readdirSync(paths.versions).filter((name) => /^\d/.test(name) || name.startsWith(".staging"));
const isListChanged = (m: Message) => m.method === "notifications/tools/list_changed";

// ---------------------------------------------------------------- run

const registry = new FakeRegistry(key);
let launcher: ChildProcessWithoutNullStreams | undefined;

type Versions = Record<"first" | "next" | "badSignature" | "wrongIntegrity" | "noStart" | "falls" | "real", Published>;
interface Ctx {
  v: Versions;
  url: string;
  env: { AIGENTRICA_REGISTRY_URL: string };
  start: string;
  project: string;
  cycle: () => Promise<{ installed?: string; message: string }>;
  client: Client;
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const absent = (version: string) => !versionFolders().some((n) => n.includes(version)) && ranWith(version).length === 0;

/** A process run without blocking the event loop: the test registry answers from this same process. */
function run(args: string[], cwd: string, env: NodeJS.ProcessEnv): Promise<{ status: number | null; stdout: string }> {
  return new Promise((done) => {
    const child = spawn(process.execPath, args, { cwd, env, stdio: ["ignore", "pipe", "ignore"] });
    let stdout = "";
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString("utf8")));
    child.on("close", (status) => done({ status, stdout }));
  });
}

async function prepare(): Promise<Omit<Ctx, "client">> {
  const tarball = releaseTarball();
  say(`release tarball ${tarball}`);
  const base = join(work, "base");
  rmSync(base, { recursive: true, force: true });
  mkdirSync(base, { recursive: true });
  if (spawnSync(TAR, ["-xzf", tarball, "-C", base], { stdio: "inherit" }).status !== 0) throw new Error("tar could not extract the release tarball");
  const pkg = join(base, "package");
  const first = makeVersion(pkg, "2.13.0");
  const next = makeVersion(pkg, "2.14.0", { patch: "tool" });
  // By hand only these two are used, and each takes up to 45 s on Windows.
  const v = (
    opts["a-mano"]
      ? { first, next }
      : {
          first,
          next,
          badSignature: makeVersion(pkg, "2.15.0", { badSignature: true }),
          wrongIntegrity: makeVersion(pkg, "2.15.1", { wrongIntegrity: true }),
          noStart: makeVersion(pkg, "2.15.2", { patch: "no-start" }),
          falls: makeVersion(pkg, "2.16.0", { patch: "falls" }),
          real: makeVersion(pkg, "2.17.0", { patch: "tool" }),
        }
  ) as Versions;
  say(`${Object.keys(v).length} versions made`);
  for (const dir of [home, marks]) mkdirSync(dir, { recursive: true, mode: 0o700 });
  const url = await registry.start();
  say(`test registry ${url}`);
  // From here every child of this script, the start proof included, has the fake home.
  Object.assign(process.env, homeEnv, { AIGENTRICA_PROVA_MARKS: marks });
  const env = { AIGENTRICA_REGISTRY_URL: url };
  const cli = npmCli(process.execPath);
  if (!cli) throw new Error("no npm next to this Node");
  const cycle = () =>
    updateCycle({ home, autoUpdate: true, waitHours: 24, force: true, runNpm: npmRunner(process.execPath, cli, paths, home, spawn, { ...process.env, ...env }), env, uid: process.getuid?.(), verify: verifyWithoutProvenance });
  placeLauncher(pkg, paths);
  const project = join(work, "progetto");
  mkdirSync(project, { recursive: true });
  return { v, url, env, start: join(paths.launcher, "start.mjs"), project, cycle };
}

/** The session: the launcher as Claude Code starts it, a client that shows forms. */
async function session(c: Omit<Ctx, "client">): Promise<Client> {
  launcher = spawn(process.execPath, [c.start, "--no-panel"], { cwd: c.project, env: { ...process.env, HOME: home, ...c.env }, stdio: ["pipe", "pipe", "pipe"] });
  launcher.stderr.on("data", (chunk: Buffer) => appendFileSync(join(work, "launcher.stderr"), chunk));
  const client = new Client(launcher);
  const init = await client.request("initialize", { protocolVersion: "2025-11-25", capabilities: { elicitation: { form: {} } }, clientInfo: { name: "prova-f150", version: "1" } });
  client.send({ method: "notifications/initialized" });
  const before = await client.tools();
  check("sessione sulla 2.13.0", init.result !== undefined && !before.includes("prova_f150") && readState(paths).current === "2.13.0", `${before.length} strumenti, current ${readState(paths).current}`);
  return client;
}

/** A: a call waiting for a form while 2.14.0 is installed: no switch until it ends, then the switch and the new tool. */
async function caseUpdate({ client, cycle, v }: Ctx): Promise<void> {
  const mark = client.received.length;
  const callId = 9001;
  client.send({ id: callId, method: "tools/call", params: { name: "list_agents", arguments: {} } });
  const form = await client.wait((m) => m.method === "elicitation/create", 20_000, mark, "configuration form");
  say("form open; 2.14.0 published and installed");
  registry.publish(v.next);
  const second = await cycle();
  check("2.14.0 scaricata e verificata", second.installed === "2.14.0", second.message);
  await waitLog((e) => e.event === "child started" && e.version === "2.14.0", 90_000, "2.14.0 prepared");
  await pause(3_000);
  const switchedEarly = logEvents().some((e) => e.event === "switched");
  check("nessun cambio col modulo aperto", !switchedEarly && client.received.slice(mark).every((r) => !isListChanged(r.message)), "2.14.0 pronta, nessun «switched» per 3 s con la chiamata aperta");
  const answeredAt = client.received.length;
  client.send({ id: form.id as string, result: { action: "decline" } });
  const callAnswer = await client.wait((m) => m.id === callId && m.method === undefined, 20_000, answeredAt, "answer to the open call");
  await client.wait(isListChanged, 20_000, answeredAt, "tools/list_changed");
  const order = client.received.slice(answeredAt).map((r) => (r.message.id === callId ? "risposta" : String(r.message.method ?? r.message.id)));
  check("chiamata in corso non interrotta", callAnswer.error === undefined && order.indexOf("risposta") < order.indexOf("notifications/tools/list_changed"), `ordine dopo la risposta al modulo: ${order.join(" → ")}`);
  const after = await client.tools();
  const said = await client.callText("prova_f150");
  const state = readState(paths);
  check(
    "strumento nuovo senza reconnect",
    after.includes("prova_f150") && said === "prova_f150 from 2.14.0" && state.current === "2.14.0" && state.previous === "2.13.0",
    `${after.length} strumenti, «${said}», current ${state.current}, previous ${state.previous}; un solo initialize dal client`,
  );
}

/** B: no downgrade, nothing below the minimum. */
async function caseDowngrade({ cycle, v }: Ctx): Promise<void> {
  const before = versionFolders().sort().join(",");
  registry.latest = "2.13.0";
  const down = await cycle();
  registry.publish({ ...v.first, version: "2.12.9", manifest: { ...v.first.manifest, version: "2.12.9" }, signature: signatureOf(key, "2.12.9", v.first.integrity) });
  const below = await cycle();
  registry.published.delete("2.12.9");
  const ok = down.installed === undefined && /up to date/.test(down.message) && below.installed === undefined && /below 2\.13\.0/.test(below.message);
  check("downgrade rifiutato", ok && versionFolders().sort().join(",") === before, `latest 2.13.0: «${down.message}»; latest 2.12.9: «${below.message}»`);
}

/** C, D, E: an invalid registry signature, a wrong integrity, a version that does not start: never run as a server. */
async function caseRefused({ cycle, v }: Ctx): Promise<void> {
  registry.publish(v.badSignature);
  const bad = await cycle();
  const marked = readState(paths).invalid["2.15.0"] !== undefined;
  check("firma non valida rifiutata", bad.installed === undefined && /registry signature invalid/.test(bad.message) && marked && absent("2.15.0"), `«${bad.message}»; segnata invalid, nessuna cartella, mai eseguita`);

  registry.publish(v.wrongIntegrity);
  const wrong = await cycle();
  registry.published.delete("2.15.1");
  check("integrità sbagliata non eseguita", wrong.installed === undefined && /npm install exited/.test(wrong.message) && absent("2.15.1"), `«${wrong.message}»; nessuna cartella, mai eseguita`);

  registry.publish(v.noStart);
  const dead = await cycle();
  const onlyProbe = ranWith("2.15.2").length > 0 && ranWith("2.15.2").every((args) => args.includes("--no-history"));
  const noFolder = !versionFolders().some((n) => n.includes("2.15.2"));
  check("versione che non parte rifiutata", dead.installed === undefined && /does not start/.test(dead.message) && noFolder && onlyProbe, `«${dead.message}»; eseguita solo dalla prova d'avvio: ${ranWith("2.15.2").join(" | ")}`);
}

/** F: a version that falls after the switch: back to the previous one, said in update.json. */
async function caseFalls({ client, cycle, v }: Ctx): Promise<void> {
  const mark = client.received.length;
  registry.publish(v.falls);
  const falls = await cycle();
  check("2.16.0 scaricata (cade solo dopo il cambio)", falls.installed === "2.16.0", falls.message);
  const switched = await waitLog((e) => e.event === "switched" && e.to === "2.16.0", 90_000, "switch to 2.16.0");
  await waitLog((e) => e.event === "child started" && e.version === "2.14.0" && (e.t ?? "") > (switched.t ?? ""), 30_000, "2.14.0 started again");
  await pause(2_000);
  const back = await client.callText("prova_f150");
  const state = readState(paths);
  const changes = client.received.slice(mark).filter((r) => isListChanged(r.message)).length;
  check(
    "ritorno alla precedente",
    back === "prova_f150 from 2.14.0" && /exited soon after the switch/.test(state.invalid["2.16.0"] ?? "") && /2\.16\.0/.test(state.lastError?.message ?? ""),
    `«${back}»; invalid 2.16.0: «${state.invalid["2.16.0"]}»; lastError «${state.lastError?.message}»; list_changed: ${changes}`,
  );
  check("update.json dopo il ritorno", state.current === "2.14.0", `current ${state.current}, previous ${state.previous} (il pannello e doctor mostrano current come versione in uso)`);
}

/** G: the launcher's own «Update now», with the real verification: a version of the test registry is never accepted. */
async function caseRealVerify({ v, start, project, env }: Ctx): Promise<void> {
  registry.publish(v.real);
  const real = await run([start, "update"], project, { ...process.env, HOME: home, ...env });
  check("verifica vera sul registro di prova", real.status === 1 && absent("2.17.0"), `exit ${real.status}, «${real.stdout.trim()}»`);
}

/** The pids of the processes with `folder` in their command line; a failed search is an error, never «none». */
function processesFrom(folder: string): string {
  if (process.platform !== "win32") return spawnSync("pgrep", ["-f", folder], { encoding: "utf8" }).stdout.trim();
  const script = "$ErrorActionPreference='Stop'; Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($env:PROVA_FOLDER) } | ForEach-Object { $_.ProcessId }";
  const run = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { encoding: "utf8", env: { ...process.env, PROVA_FOLDER: folder } });
  if (run.status !== 0) throw new Error(`process list exited with ${run.status}`);
  return run.stdout.trim();
}

/** The session ends as Claude Code ends it: stdin closed; no server must outlive it. */
async function caseEnd(): Promise<void> {
  const proc = launcher!;
  proc.stdin.end();
  if (proc.exitCode === null) await new Promise((r) => proc.once("exit", r));
  launcher = undefined;
  await pause(6_000);
  const orphans = processesFrom(paths.versions);
  check("nessun server orfano a fine sessione", orphans === "", orphans === "" ? "nessun processo da ~/.aigentrica/versions" : `pid: ${orphans}`);
}

async function main(): Promise<void> {
  const c = await prepare();
  registry.publish(c.v.first);
  const first = await c.cycle();
  check("prima versione", first.installed === "2.13.0" && readState(paths).installed["2.13.0"] !== undefined, `${first.message}; prova d'avvio: ${ranWith("2.13.0").join(" | ")}`);
  if (!first.installed) return;
  if (opts["a-mano"]) return byHand(c.start, c.project, c.url, c.cycle, c.v.next);
  const ctx: Ctx = { ...c, client: await session(c) };
  await caseUpdate(ctx);
  await caseDowngrade(ctx);
  await caseRefused(ctx);
  await caseFalls(ctx);
  await caseRealVerify(ctx);
  await caseEnd();
  hookLatency(c.start, c.project, c.url);
}

/** Median and slowest of `runs` Stop hooks: through the global command (global → launcher → child), the launcher, the child. */
function hookLatency(start: string, project: string, url: string): void {
  const runs = Number(opts.runs);
  const global = join(work, "global");
  const npm = npmCli(process.execPath)!;
  const installed = spawnSync(process.execPath, [npm, "install", "-g", "--prefix", global, join(work, "versions-src", "mcp-2.14.0.tgz"), "--offline", "--ignore-scripts", "--no-audit", "--no-fund"], { encoding: "utf8", env: { HOME: home } });
  const globalServer = join(global, ...(process.platform === "win32" ? [] : ["lib"]), "node_modules", PACKAGE, SERVER);
  const input = JSON.stringify({ cwd: project, stop_hook_active: false, hook_event_name: "Stop" });
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, AIGENTRICA_REGISTRY_URL: url };
  delete env.AIGENTRICA_PROVA_MARKS;
  const measure = (args: string[]) => {
    const times: number[] = [];
    for (let i = 0; i < runs; i++) {
      const s = process.hrtime.bigint();
      const run = spawnSync(process.execPath, [...args, "check", "--hook"], { cwd: project, input, env, encoding: "utf8" });
      if (run.status !== 0) return `exit ${run.status}`;
      times.push(Number(process.hrtime.bigint() - s) / 1e6);
    }
    times.sort((a, b) => a - b);
    return `mediana ${Math.round(times[Math.floor(times.length / 2)]!)} ms, massimo ${Math.round(times.at(-1)!)} ms`;
  };
  const child = serverScript(join(paths.versions, readState(paths).current ?? "2.14.0"));
  const lines = [
    `globale → lanciatore → figlio: ${installed.status === 0 ? measure([globalServer]) : `npm install -g exited with ${installed.status}`}`,
    `lanciatore → figlio: ${measure([start])}`,
    `figlio da solo: ${measure([child])}`,
  ];
  check(`latenza dello Stop hook (${runs} esecuzioni)`, lines.every((l) => !/exit/.test(l)), lines.join("; "));
}

/** --a-mano: the session is Claude Code's; this script publishes 2.14.0 when told to and waits. */
async function byHand(start: string, project: string, url: string, cycle: () => Promise<{ installed?: string; message: string }>, next: Published): Promise<void> {
  const config = { mcpServers: { "aigentrica-prova": { type: "stdio", command: process.execPath, args: [start, "--no-panel"], env: { ...homeEnv, AIGENTRICA_REGISTRY_URL: url } } } };
  writeFileSync(join(project, ".mcp.json"), `${JSON.stringify(config, null, 2)}\n`);
  const ask = (q: string) => new Promise<void>((done) => createInterface({ input: process.stdin, output: process.stderr }).question(q, () => done()));
  process.stderr.write(
    [
      "",
      `Cartella di prova: ${project}`,
      "1. Apri quella cartella in Claude Code (CLI: `cd` lì e `claude`; VS Code: File › Apri cartella) e approva il server «aigentrica-prova».",
      "2. Chiedi: «Elenca gli strumenti del server aigentrica-prova»: c'è list_agents, non prova_f150.",
      "",
    ].join("\n"),
  );
  const after = opts["pubblica-dopo"];
  if (after) await pause(Number(after) * 1000);
  else await ask("Premi Invio per pubblicare e installare la 2.14.0… ");
  registry.publish(next);
  const result = await cycle();
  say(`2.14.0: ${result.message}`);
  process.stderr.write("3. Entro un minuto il lanciatore passa alla 2.14.0 (launcher.log: «switched»). Senza /mcp reconnect né Reload Window chiedi di nuovo l'elenco e poi di chiamare prova_f150: risponde «prova_f150 from 2.14.0».\n");
  await waitLog((e) => e.event === "switched" && e.to === "2.14.0", 10 * 60_000, "switch to 2.14.0").then(
    (e) => say(`switched at ${e.t}`),
    (error: unknown) => say((error as Error).message),
  );
  if (!after) await ask("Premi Invio a prova finita per fermare il registro di prova… ");
}

async function cleanup(): Promise<void> {
  if (launcher && launcher.exitCode === null) launcher.kill();
  await registry.stop();
  const summary = { when: new Date().toISOString(), node: process.version, results, requests: registry.requests.filter((r) => r.kind !== "upstream"), upstream: registry.requests.filter((r) => r.kind === "upstream").length };
  writeFileSync(join(work, "esito.json"), `${JSON.stringify(summary, null, 2)}\n`);
  if (results.length > 0) {
    process.stdout.write(`\n| Caso | Esito | Dettaglio |\n|---|---|---|\n${results.map((r) => `| ${r.case} | ${r.ok ? "passato" : "fallito"} | ${r.detail.replaceAll("|", "/")} |`).join("\n")}\n`);
  }
  say(`work folder ${work}${opts.keep || opts["a-mano"] ? " (kept)" : ""}`);
  if (!opts.keep && !opts["a-mano"] && results.every((r) => r.ok)) rmSync(work, { recursive: true, force: true });
}

try {
  await main();
} catch (error) {
  check("esecuzione", false, (error as Error).message);
} finally {
  await cleanup();
}
process.exit(results.every((r) => r.ok) ? 0 : 1);

