import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { aigentricaEntry, clientWriter, runAsync, shimTarget, STITCH_TIMEOUT_MS, STITCH_URL, stitchScope, type Run } from "./client-config.ts";
import type { RunResult, Scope } from "./setup.ts";

const SENTINEL = "SENTINEL-KEY-0123456789";
const empty = (): Record<Scope, Record<string, unknown>> => ({ user: {}, project: {}, local: {} });
const npxEntry = (version: string) => ({ type: "stdio", command: "npx", args: ["-y", `@aigentrica/mcp@${version}`, "--lang", "it"], env: { X: "1" } });

/** A fake `claude`: it records the arguments and answers with `answers` in order, then with success. */
function fake(...answers: Partial<RunResult>[]) {
  const calls: string[][] = [];
  const run: Run = async (command, args) => {
    calls.push([command, ...args]);
    return { status: 0, stdout: "", stderr: "", ...answers.shift() };
  };
  return { run, calls };
}

test("stitchScope: finds Stitch by the url's host, under any name, in the nearest scope", () => {
  const servers = empty();
  assert.equal(stitchScope(servers), null);
  servers.user.design = { type: "http", url: STITCH_URL, headers: { "X-Goog-Api-Key": SENTINEL } };
  assert.equal(stitchScope(servers), "user");
  servers.local.s = { type: "http", url: "https://stitch.googleapis.com/mcp?x=1" };
  assert.equal(stitchScope(servers), "local");
  assert.equal(stitchScope({ ...empty(), user: { a: { url: "not a url" }, b: { url: "https://evil.example/stitch.googleapis.com" } } }), null);
});

test("aigentricaEntry: the scope in effect is the nearest; pinned only with @x.y.z", () => {
  const servers = empty();
  servers.user.aigentrica = npxEntry("2.0.0");
  servers.project.aigentrica = { command: "npx", args: ["-y", "@aigentrica/mcp@latest"] };
  assert.deepEqual(aigentricaEntry(servers), { scope: "project", name: "aigentrica", entry: servers.project.aigentrica, pinned: false });
  delete servers.project.aigentrica;
  assert.equal(aigentricaEntry(servers)?.pinned, true);
  assert.equal(aigentricaEntry(empty()), null);
  // F146: either key; in the same scope the new one first.
  servers.user.AIgentrica = npxEntry("2.1.0");
  assert.deepEqual(aigentricaEntry(servers), { scope: "user", name: "AIgentrica", entry: servers.user.AIgentrica, pinned: true });
  servers.local.aigentrica = npxEntry("2.0.0");
  assert.equal(aigentricaEntry(servers)?.name, "aigentrica", "the nearest scope wins");
});

test("upgrade (F146): the entry keeps its key, also when the old one goes back", async () => {
  for (const name of ["AIgentrica", "aigentrica"]) {
    const servers = empty();
    servers.project[name] = npxEntry("2.0.0");
    const { run, calls } = fake({}, { status: 1 });
    await clientWriter(run).upgrade(servers, "2.1.0");
    assert.deepEqual(calls.map((c) => c.slice(2, 4)), [["remove", name], ["add-json", name], ["add-json", name]]);
  }
});

test("upgrade: only the @x.y.z of the args changes, in the same scope; the rest of the entry stays", async () => {
  const servers = empty();
  servers.local.aigentrica = npxEntry("2.0.0");
  const { run, calls } = fake();
  assert.deepEqual(await clientWriter(run).upgrade(servers, "2.1.0"), { ok: true, scope: "local" });
  assert.deepEqual(calls[0], ["claude", "mcp", "remove", "aigentrica", "--scope", "local"]);
  assert.deepEqual(calls[1]!.slice(0, 4), ["claude", "mcp", "add-json", "aigentrica"]);
  assert.deepEqual(JSON.parse(calls[1]![4]!), npxEntry("2.1.0"));
  assert.deepEqual(calls[1]!.slice(5), ["--scope", "local"]);
});

test("upgrade: if add-json fails the original entry goes back; without a pinned version nothing is written", async () => {
  const servers = empty();
  servers.user.aigentrica = npxEntry("2.0.0");
  const { run, calls } = fake({}, { status: 1 });
  assert.deepEqual(await clientWriter(run).upgrade(servers, "2.1.0"), { ok: false, reason: "failed" });
  assert.equal(calls.length, 3);
  assert.deepEqual(JSON.parse(calls[2]![4]!), npxEntry("2.0.0"));

  servers.user.aigentrica = { command: "npx", args: ["-y", "@aigentrica/mcp"] };
  const none = fake();
  assert.deepEqual(await clientWriter(none.run).upgrade(servers, "2.1.0"), { ok: false, reason: "not-pinned" });
  assert.equal(none.calls.length, 0);
});

test("stitch: an http entry at user scope; the key never comes back in the result", async () => {
  const { run, calls } = fake();
  const result = await clientWriter(run).stitch(empty(), SENTINEL);
  assert.deepEqual(result, { ok: true, scope: "user" });
  assert.ok(!JSON.stringify(result).includes(SENTINEL));
  assert.deepEqual(calls[0]!.slice(0, 4), ["claude", "mcp", "add-json", "stitch"]);
  assert.deepEqual(JSON.parse(calls[0]![4]!), { type: "http", url: STITCH_URL, headers: { "X-Goog-Api-Key": SENTINEL }, timeout: STITCH_TIMEOUT_MS });
  assert.deepEqual(calls[0]!.slice(5), ["--scope", "user"]);

  const failed = fake({ status: 1, stderr: `error with ${SENTINEL}` });
  const outcome = await clientWriter(failed.run).stitch(empty(), SENTINEL);
  assert.deepEqual(outcome, { ok: false, reason: "failed" });
  assert.ok(!JSON.stringify(outcome).includes(SENTINEL));
});

test("stitch: invalid keys, Stitch already there, claude missing, one write at a time", async () => {
  for (const key of ["", "short", `${SENTINEL}\r\nX-Evil: 1`, `${SENTINEL} x`, 42, undefined, "x".repeat(513)]) {
    const { run, calls } = fake();
    assert.deepEqual(await clientWriter(run).stitch(empty(), key), { ok: false, reason: "bad-key" }, String(key));
    assert.equal(calls.length, 0);
  }
  const servers = empty();
  servers.user.stitch = { command: "something-else" };
  assert.deepEqual(await clientWriter(fake().run).stitch(servers, SENTINEL), { ok: false, reason: "exists" });
  assert.deepEqual(await clientWriter(fake({ status: null, missing: true }).run).stitch(empty(), SENTINEL), { ok: false, reason: "no-claude" });

  let release = () => {};
  const slow: Run = () => new Promise((resolve) => (release = () => resolve({ status: 0, stdout: "", stderr: "" })));
  const writer = clientWriter(slow);
  const first = writer.stitch(empty(), SENTINEL);
  assert.deepEqual(await writer.stitch(empty(), SENTINEL), { ok: false, reason: "busy" });
  release();
  assert.deepEqual(await first, { ok: true, scope: "user" });
});

// F129-04: npm's shim on Windows (cmd-shim), as written for a .js and for a native program; the older one with %~dp0.
const NODE_SHIM = `@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\nSETLOCAL\r\nCALL :find_dp0\r\n\r\nIF EXIST "%dp0%\\node.exe" (\r\n  SET "_prog=%dp0%\\node.exe"\r\n) ELSE (\r\n  SET "_prog=node"\r\n  SET PATHEXT=%PATHEXT:;.JS;=;%\r\n)\r\n\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\@anthropic-ai\\claude-code\\cli.js" %*\r\n`;
const EXE_SHIM = `@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\nSETLOCAL\r\nCALL :find_dp0\r\n"%dp0%\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe"   %*\r\n`;
const OLD_SHIM = `@IF EXIST "%~dp0\\node.exe" (\r\n  "%~dp0\\node.exe"  "%~dp0\\node_modules\\@anthropic-ai\\claude-code\\cli.js" %*\r\n) ELSE (\r\n  node  "%~dp0\\node_modules\\@anthropic-ai\\claude-code\\cli.js" %*\r\n)\r\n`;

const reader = (files: Record<string, string>) => (path: string) => {
  const text = files[path];
  if (text === undefined) throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
  return text;
};
const ENTRY = ["mcp", "add-json", "stitch", '{"headers":{"X-Goog-Api-Key":"a%PATH%\\"b"}}', "--scope", "user"];

test("on Windows a claude.exe in the project folder does not run in place of the real one (AISA-09, F146-04)", { skip: process.platform !== "win32" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "aigentrica-cwd-"));
  try {
    copyFileSync(process.execPath, join(dir, "claude.exe"));
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(NoDefaultCurrentDirectoryInExePath|PATH)$/i.test(key)));
    const code = (set: string) => `${set}const { runAsync } = await import(${JSON.stringify(new URL("./client-config.ts", import.meta.url).href)}); const r = await runAsync("win32", ${JSON.stringify(dir)})("claude", ["--version"]); process.stdout.write(String(r.status === 0));`;
    const run = (set: string) => spawnSync(process.execPath, ["--input-type=module", "-e", code(set)], { env: { ...env, PATH: "" }, encoding: "utf8" }).stdout;
    assert.equal(run(""), "true", "without the variable it does run");
    assert.equal(run('process.env.NoDefaultCurrentDirectoryInExePath = "1"; '), "false");
    assert.match(readFileSync(new URL("./server.ts", import.meta.url), "utf8"), /^process\.env\.NoDefaultCurrentDirectoryInExePath = "1";$/m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("shimTarget: npm's shim leads to its program, started without cmd.exe and with the arguments as they are", () => {
  const env = { Path: "C:\\Windows;C:\\npm" };
  const cli = "C:\\npm\\node_modules\\@anthropic-ai\\claude-code\\cli.js";
  assert.deepEqual(shimTarget("claude", ENTRY, env, reader({ "C:\\npm\\claude.cmd": NODE_SHIM })), { command: process.execPath, args: [cli, ...ENTRY] });
  assert.deepEqual(shimTarget("claude", ENTRY, env, reader({ "C:\\npm\\claude.cmd": OLD_SHIM })), { command: process.execPath, args: [cli, ...ENTRY] });
  assert.deepEqual(shimTarget("claude", ENTRY, env, reader({ "C:\\npm\\claude.cmd": EXE_SHIM })), {
    command: "C:\\npm\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe",
    args: ENTRY,
  });
});

test("shimTarget: no shim, a .cmd of another format, another program or a command with odd characters: undefined", () => {
  const env = { PATH: "C:\\npm" };
  assert.equal(shimTarget("claude", ENTRY, env, reader({})), undefined);
  assert.equal(shimTarget("claude", ENTRY, {}, reader({ "claude.cmd": NODE_SHIM })), undefined);
  assert.equal(shimTarget("claude", ENTRY, { PATH: ".;npm" }, reader({ "claude.cmd": NODE_SHIM, "npm\\claude.cmd": NODE_SHIM })), undefined);
  assert.equal(shimTarget("claude", ENTRY, env, reader({ "C:\\npm\\claude.cmd": "@echo off\r\nnode C:\\x\\cli.js %*\r\n" })), undefined);
  assert.equal(shimTarget("claude", ENTRY, env, reader({ "C:\\npm\\claude.cmd": '"%dp0%\\run.sh" %*' })), undefined);
  assert.equal(shimTarget("claude&calc", ENTRY, env, reader({ "C:\\npm\\claude&calc.cmd": NODE_SHIM })), undefined);
});

// On Windows only (CI): a real shim written by npm, and an entry with " and % that reaches the program unchanged.
test("runAsync on Windows: claude.cmd from npm receives the JSON entry as it is", { skip: process.platform !== "win32" }, async () => {
  const root = mkdtempSync(join(tmpdir(), "aigentrica-shim-"));
  try {
    const pkg = join(root, "fake-claude");
    mkdirSync(pkg);
    writeFileSync(join(pkg, "package.json"), JSON.stringify({ name: "fake-claude", version: "1.0.0", bin: { claude: "cli.js" } }));
    writeFileSync(join(pkg, "cli.js"), "process.stdout.write(JSON.stringify(process.argv.slice(2)));\n");
    const prefix = join(root, "prefix");
    const installed = spawnSync("npm", ["install", "--global", "--prefix", prefix, pkg], { shell: true, encoding: "utf8" });
    assert.equal(installed.status, 0, installed.stderr);
    const saved = process.env.PATH;
    // F145-R1: only the test's own folder, and its own cwd (Windows looks there first): an installed claude.exe is out of reach.
    process.env.PATH = prefix;
    try {
      const result = await runAsync("win32", root)("claude", ENTRY);
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(JSON.parse(result.stdout), ENTRY);
    } finally {
      process.env.PATH = saved;
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
