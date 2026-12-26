import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { cmdLine, runSetup, type RunOptions, type RunResult, type SetupDeps } from "./setup.ts";
import { setLang, T } from "./texts/index.ts";
import { askYes, cleanError, SCOOP_BUCKET, tokensaveState, tokensaveStep, type Prompt, type TokensaveDeps } from "./tokensave.ts";

const BREW = "brew install aovestdipaperino/tap/tokensave";
const BUCKET = "scoop bucket add tokensave https://github.com/aovestdipaperino/scoop-bucket";
const SCOOP = "scoop install tokensave/tokensave";
const OFF = "tokensave disable-upload-counter";
const CONNECT = "tokensave install --agent claude --git-hook no";
const PROBES = ["tokensave --version", "brew --version", "scoop --version"];
const HOME = "/casa";
const CONFIG = join(HOME, ".tokensave", "config.toml");
const CLAUDE = join(HOME, ".claude.json");
const GIT_CONFIG = join(HOME, "scoop", "buckets", "tokensave", ".git", "config");
const bucket = (...urls: string[]) => `[core]\n\tbare = false\n[remote "origin"]\n${urls.map((url) => `\turl = ${url}\n`).join("")}\tfetch = +refs/heads/*:refs/remotes/origin/*\n[branch "main"]\n\tremote = origin\n`;

type Answer = Partial<RunResult> | (() => Partial<RunResult>);
interface Setup {
  answers?: Record<string, Answer>;
  files?: Record<string, string>;
  ask?: boolean | undefined;
  deps?: Partial<TokensaveDeps>;
}

/** A computer without tokensave: the channel's install makes it answer, disable-upload-counter writes the file. */
function fake({ answers = {}, files = {}, ask, deps: other = {} }: Setup = {}) {
  const calls: { command: string; options: RunOptions | undefined; mask: number }[] = [];
  const questions: string[] = [];
  let installed = false;
  let mask = 0o022;
  let output = "";
  const behaviour: Record<string, () => Partial<RunResult>> = {
    "tokensave --version": () => (installed ? { stdout: "tokensave 7.19.1\n" } : { status: null, missing: true }),
    [BREW]: () => ((installed = true), {}),
    [SCOOP]: () => ((installed = true), {}),
    [OFF]: () => ((files[CONFIG] = "upload_enabled = false\nauto_init = true\n"), {}),
  };
  const deps: TokensaveDeps = {
    platform: "darwin",
    arch: "arm64",
    release: "24.6.0",
    home: HOME,
    cwd: "/prog",
    env: {},
    run(program, args, options) {
      const command = [program, ...args].join(" ");
      calls.push({ command, options, mask });
      const answer = answers[command] ?? behaviour[command];
      return { status: 0, stdout: "", stderr: "", ...(typeof answer === "function" ? answer() : answer) };
    },
    read(path) {
      if (!(path in files)) throw new Error("ENOENT");
      return files[path]!;
    },
    umask(next) {
      const before = mask;
      mask = next;
      return before;
    },
    ask: ask === undefined ? undefined : async (question) => (questions.push(question), ask),
    ...other,
  };
  return {
    deps,
    calls,
    questions,
    mask: () => mask,
    output: () => output,
    /** The commands that change something: everything but the --version probes. */
    ran: () => calls.map((call) => call.command).filter((command) => !PROBES.includes(command)),
    step: (confirmed = false) => tokensaveStep(confirmed, deps, (line = "") => void (output += `${line}\n`)),
  };
}
const windows = (setup: Setup = {}): Setup => ({ ...setup, deps: { platform: "win32", arch: "x64", release: "10.0.26100", ...setup.deps } });

test("yes on macOS and Linux: Homebrew, counter off, then the connection; exactly these commands (SEC-159-01, SEC-159-02)", async () => {
  for (const system of [{}, { platform: "linux", arch: "x64", release: "6.8.0" }] as Partial<TokensaveDeps>[]) {
    const run = fake({ ask: true, deps: system });
    await run.step();
    assert.deepEqual(run.ran(), [BREW, OFF, CONNECT]);
    assert.deepEqual(run.calls.find((call) => call.command === BREW)?.options, { env: { HOMEBREW_NO_ASK: "1" }, show: true });
    assert.equal(run.questions.length, 1);
    assert.ok(run.output().endsWith(`${T.tokensave.done("7.19.1")}\n`));
  }
});

test("yes on Windows x64 and ARM: the official bucket, then Scoop with the bucket's name; the arguments pass through cmd", async () => {
  for (const arch of ["x64", "arm64"]) {
    const run = fake(windows({ ask: true, files: { [GIT_CONFIG]: bucket(SCOOP_BUCKET) }, deps: { arch } }));
    await run.step();
    assert.deepEqual(run.ran(), [BUCKET, SCOOP, OFF, CONNECT]);
    assert.ok(run.calls.every((call) => call.options?.env === undefined));
    assert.ok(run.output().endsWith(`${T.tokensave.done("7.19.1")}\n`));
  }
  for (const command of [BUCKET, SCOOP, OFF, CONNECT]) {
    const [program, ...args] = command.split(" ");
    assert.ok(cmdLine(program!, args), command);
  }
});

test("Scoop: another address, two addresses or an unreadable bucket stop it, whatever code bucket add gives (SEC-159-03)", async () => {
  const other = "https://github.com/altri/x";
  const bad = [
    bucket("https://github.com/altri/scoop-bucket"),
    bucket(`${SCOOP_BUCKET}-altro`),
    bucket(SCOOP_BUCKET, other),
    bucket(SCOOP_BUCKET) + bucket(other),
    `${bucket(SCOOP_BUCKET)}[remote "origin"] url = ${other}\n`,
    `${bucket(SCOOP_BUCKET)}[Remote "origin"]\n\tURL = ${other}\n`,
    bucket(),
    undefined,
  ];
  for (const status of [0, 1, 2])
    for (const config of bad) {
      const run = fake(windows({ ask: true, answers: { [BUCKET]: { status } }, files: config === undefined ? {} : { [GIT_CONFIG]: config } }));
      await run.step();
      assert.deepEqual(run.ran(), [BUCKET], `${status} ${config}`);
      assert.ok(run.output().endsWith(`${T.tokensave.badBucket(SCOOP_BUCKET)}\n  ${SCOOP}\n  ${OFF}\n  ${CONNECT}\n`));
    }
  // Already there with the official address: bucket add fails, the installation goes on. $SCOOP moves the folder.
  const moved = join("/scoop", "buckets", "tokensave", ".git", "config");
  const present = fake(windows({ ask: true, answers: { [BUCKET]: { status: 2 } }, files: { [moved]: bucket(SCOOP_BUCKET) }, deps: { env: { SCOOP: "/scoop" } } }));
  await present.step();
  assert.deepEqual(present.ran(), [BUCKET, SCOOP, OFF, CONNECT]);
});

test("no: nothing runs and AIgentrica's text says so", async () => {
  const run = fake({ ask: false });
  await run.step();
  assert.deepEqual(run.ran(), []);
  assert.ok(run.output().endsWith(`${T.tokensave.no}\n`));
});

test("without a terminal and without --tokensave nothing runs, whatever the environment says (SEC-159-09)", async () => {
  const run = fake({ deps: { env: { TOKENSAVE: "1", AIGENTRICA_TOKENSAVE: "yes", CI: "true" } } });
  await run.step();
  assert.deepEqual(run.ran(), []);
  assert.match(run.output(), /--tokensave/);
  assert.ok(run.output().endsWith(`  ${BREW}\n  ${OFF}\n  ${CONNECT}\n`));
});

test("--tokensave: no question, the same information printed before the first command (PRIV-159-07)", async () => {
  let before = "";
  const run = fake({ answers: { [BREW]: () => ((before = run.output()), { status: 1 }) } });
  await run.step(true);
  assert.deepEqual(run.questions, []);
  for (const part of [T.tokensave.about, T.tokensave.runNow, BREW, OFF, CONNECT, ".env", "auto_init = false", "api.github.com"]) assert.ok(before.includes(part), part);
});

test("the confirmation says what is added, read, indexed and sent, in both languages (R-159-02, SEC-159-08, PRIV-159-01, -02, -03)", async () => {
  try {
    for (const [lang, parts] of [
      ["it", ["tutti i tuoi progetti", "strumenti già autorizzati", "hook", "regole", "regola deny", "chiavi scritte nel codice", "backup", "contatore", "fornitore del modello", "indirizzo IP", "README.it.md#tokensave", "[s/N]"]],
      ["en", ["all your projects", "already allowed", "hooks", "rules", "deny rule", "keys written in the code", "backups", "counter", "model provider", "IP address", "README.md#tokensave", "[y/N]"]],
    ] as const) {
      setLang(lang);
      const run = fake({ ask: false });
      await run.step();
      const shown = run.output() + run.questions.join("");
      for (const part of [...parts, BREW, OFF, CONNECT, ".env", ".tokensave/", "auto_init = false", "api.github.com"]) assert.ok(shown.includes(part), `${lang}: ${part}`);
      assert.doesNotMatch(JSON.stringify(T.tokensave) + shown, /non invia (?:niente|nulla)|non esce (?:niente|nulla)|nothing (?:is sent|leaves)|\bnpm\b/i);
    }
  } finally {
    setLang("it");
  }
});

test("no ready-made binary or no Homebrew or Scoop: only the commands, even with --tokensave (R-159-04, SEC-159-04)", async () => {
  const missing = { status: null, missing: true };
  for (const [name, setup] of Object.entries<Setup>({
    "macOS 14": { deps: { release: "23.6.0" } },
    "macOS Intel": { deps: { arch: "x64" } },
    "Linux ARM": { deps: { platform: "linux", arch: "arm64", release: "6.8.0" } },
    "Windows 32 bit": windows({ deps: { arch: "ia32" } }),
    "no Homebrew": { answers: { "brew --version": missing } },
    "no Scoop": windows({ answers: { "scoop --version": missing } }),
  })) {
    const run = fake({ ...setup, ask: true });
    await run.step(true);
    assert.deepEqual(run.ran(), [], name);
    assert.ok(run.output().endsWith(`:\n  cargo install tokensave\n  ${OFF}\n  ${CONNECT}\n`), name);
    assert.match(run.output(), /tokensave-cli\/releases\/latest/);
  }
});

test("tokensave already here, connected or not, silent or another program: nothing changes, even with --tokensave (R-159-05)", async () => {
  const linked = { [CLAUDE]: JSON.stringify({ mcpServers: { tokensave: {} } }) };
  const here = { "tokensave --version": { stdout: "tokensave 8.0.0-rc.8\n" } };
  const t = T.tokensave;
  for (const [setup, said] of [
    [{ answers: here, files: linked }, `${t.present("8.0.0-rc.8")}\n`],
    [{ answers: here }, `${t.unconnected("8.0.0-rc.8")}\n  ${CONNECT}\n`],
    [{ files: linked }, `${t.silent}\n`],
    [{ files: linked, answers: { "tokensave --version": { status: null } } }, `${t.silent}\n`],
    [{ answers: { "tokensave --version": { stdout: "something else 1.0\n" } } }, `${t.other}\n`],
    [{ answers: { "tokensave --version": { status: 1 } } }, `${t.other}\n`],
  ] as [Setup, string][]) {
    const run = fake({ ...setup, ask: true });
    await run.step(true);
    assert.equal(run.output(), said);
    assert.deepEqual(run.calls.map((call) => call.command), ["tokensave --version"]);
  }
});

test("the state is read with a time limit, from every scope (SEC-159-10)", () => {
  const run = fake({ answers: { "tokensave --version": { stdout: "tokensave 7.19.1\n" } }, files: { [join("/prog", ".mcp.json")]: '{"mcpServers":{"tokensave":{}}}' } });
  assert.deepEqual(tokensaveState(run.deps), { kind: "connected", version: "7.19.1" });
  assert.equal(run.calls[0]!.options?.timeout, 5_000);
});

test("channel failed: tokensave --version decides, not the channel's code", async () => {
  const failed = fake({ ask: true, answers: { [BREW]: { status: 1 } } });
  await failed.step();
  assert.deepEqual(failed.ran(), [BREW]);
  assert.ok(failed.output().endsWith(`${T.tokensave.failed}\n  ${BREW}\n  ${OFF}\n  ${CONNECT}\n`));
});

test("counter not off with code 0: file missing, commented line or true; no connection (SEC-159-05)", async () => {
  for (const config of [undefined, "# upload_enabled = false\n", "upload_enabled = true\n", 'note = "upload_enabled = false"\n']) {
    const files: Record<string, string> = {};
    const run = fake({ ask: true, files, answers: { [OFF]: () => (config !== undefined && (files[CONFIG] = config), {}) } });
    await run.step();
    assert.deepEqual(run.ran(), [BREW, OFF], String(config));
    assert.ok(run.output().endsWith(`${T.tokensave.counterOn("7.19.1")}\n  ${OFF}\n  ${CONNECT}\n`));
  }
});

test("umask 077 only for the two commands of tokensave, restored after an error too (SEC-159-06)", async () => {
  const run = fake({ ask: true });
  await run.step();
  assert.deepEqual(run.calls.filter((call) => call.mask === 0o077).map((call) => call.command), [OFF, CONNECT]);
  assert.equal(run.mask(), 0o022);
  const boom = () => {
    throw new Error("boom");
  };
  for (const [command, said] of [
    [BREW, `${T.tokensave.failed}\n  ${BREW}\n  ${OFF}\n  ${CONNECT}\n`],
    [OFF, `${T.tokensave.counterOn("7.19.1")}\n  ${OFF}\n  ${CONNECT}\n`],
    [CONNECT, `${T.tokensave.incomplete("7.19.1", "Error: boom")}\n  ${CONNECT}\n`],
  ] as const) {
    const broken = fake({ ask: true, answers: { [command]: boom } });
    await broken.step();
    assert.equal(broken.mask(), 0o022, command);
    assert.ok(broken.output().endsWith(said), command);
  }
});

test("connection failed: tokensave's error without colours or control characters, shortened (SEC-159-07)", async () => {
  const run = fake({ ask: true, answers: { [CONNECT]: { status: 1, stderr: `\u001b[31mError:\u001b[0m settings.json\r\n\u0007 not valid` } } });
  await run.step();
  assert.ok(run.output().endsWith(`${T.tokensave.incomplete("7.19.1", "Error: settings.json not valid")}\n  ${CONNECT}\n`));
  assert.equal(cleanError("\u001b]0;title\u0007a\u202eb\u001b[2Jc"), "a bc");
  assert.equal(cleanError("x".repeat(5_000)).length, 300);
});

test("the question: only a written yes; Enter, Ctrl-C and Ctrl-D are a no, rejected or never answered", async () => {
  const prompt = (question: () => Promise<string>, closes = false): Prompt => ({
    question,
    once: (_event, listener) => void (closes && setImmediate(listener)),
    close: () => undefined,
  });
  for (const answer of ["s", "si", "sì", "y", "YES", " s "]) assert.equal(await askYes("?", prompt(async () => answer)), true, answer);
  for (const answer of ["", "n", "no", "yes please", "1"]) assert.equal(await askYes("?", prompt(async () => answer)), false, answer);
  assert.equal(await askYes("?", prompt(() => Promise.reject(new DOMException("Aborted with Ctrl+C", "AbortError")))), undefined);
  assert.equal(await askYes("?", prompt(() => new Promise(() => undefined), true)), undefined);
  // F161-15: the last question of install is a yes with Enter alone; anything else is still a no.
  assert.equal(await askYes("?", prompt(async () => ""), true), true);
  assert.equal(await askYes("?", prompt(async () => "n"), true), false);
  assert.equal(await askYes("?", prompt(() => new Promise(() => undefined), true), true), undefined);
});

/** install with everything fake: the commands of install and those of the step in one list. */
function install(setup: Setup = {}) {
  const run = fake(setup);
  let output = "";
  const deps: SetupDeps = {
    platform: "darwin",
    nodeVersion: "24.15.0",
    run: (program, args, options) => {
      const result = run.deps.run(program, args, options);
      return args.join(" ") === "root -g" ? { ...result, stdout: "/globale\n" } : result;
    },
    exists: () => true,
    out: (text) => (output += text),
    tokensave: run.deps,
  };
  return { ...run, setup: deps, output: () => output };
}

test("install: the step comes after the registration, code 0 whatever happens, and the server never gets the options (R-159-01, R-159-03)", async () => {
  for (const [args, setup, said] of [
    [["--tokensave", "--panel"], {}, T.tokensave.done("7.19.1")],
    [["--tokensave", "--panel"], { answers: { [BREW]: { status: 1 } } }, T.tokensave.failed],
    [["--panel"], { ask: false }, T.tokensave.no],
  ] as [string[], Setup, string][]) {
    const run = install(setup);
    assert.equal(await runSetup("install", args, run.setup), 0);
    const commands = run.calls.map((call) => call.command);
    const add = commands.findIndex((command) => command.startsWith("claude mcp add"));
    assert.ok(add >= 0 && add < commands.indexOf("tokensave --version"));
    assert.match(commands[add]!, /server\.js --panel$/);
    assert.ok(run.output().includes(said));
    assert.ok(run.output().endsWith(`${T.setup.restart}\n`));
  }
});

test("--no-tokensave: no probe and not a line more; both options, or either with add, are an error", async () => {
  const skipped = install({ ask: true });
  assert.equal(await runSetup("install", ["--no-tokensave"], skipped.setup), 0);
  const plain = install();
  delete plain.setup.tokensave;
  assert.equal(await runSetup("install", [], plain.setup), 0);
  assert.equal(skipped.output(), plain.output());
  assert.deepEqual(skipped.calls, plain.calls);
  for (const [mode, args, said] of [
    ["install", ["--tokensave", "--no-tokensave"], T.setup.tokensaveBoth],
    ["add", ["--tokensave"], T.setup.onlyInstall],
    ["add", ["--no-tokensave"], T.setup.onlyInstall],
  ] as const) {
    const run = install({ ask: true });
    assert.equal(await runSetup(mode, [...args], run.setup), 1);
    assert.equal(run.output(), `aigentrica ${mode}: ${said}\n`);
    assert.deepEqual(run.calls, []);
  }
});

test("install without a registration never reaches the step", async () => {
  const run = install({ ask: true, answers: { "claude mcp remove aigentrica --scope user": { status: null, missing: true } } });
  assert.equal(await runSetup("install", ["--tokensave"], run.setup), 1);
  assert.ok(!run.calls.some((call) => call.command.startsWith("tokensave")));
});
