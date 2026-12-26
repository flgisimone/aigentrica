// F153-05: the terminal in the panel, server side. The shells and the child environment as pure functions; the routes on
// a real panel in a temporary home, with a fake window of the system and a fake node-pty: no test opens a real shell.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { DEFAULTS, parseConfig, writeConfig } from "./config.ts";
import { registerFolder } from "./panel-api.ts";
import { renewPanel } from "./panel-open.ts";
import { panelJsonPath, servePanel, type Handover } from "./panel-process.ts";
import { childEnv, findShells, type Pty, type PtyModule } from "./terminal.ts";

// The path as the disk spells it (D:\temp for a TEMP of D:\Temp): registerFolder refuses any other.
const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "aigentrica-terminal-")));
after(() => rmSync(temp, { recursive: true, force: true }));
let n = 0;
const home = () => {
  const dir = join(temp, `home${++n}`);
  mkdirSync(dir);
  return dir;
};

test("findShells: macOS takes the user's shell only if absolute and in /etc/shells, as a login shell, then zsh and bash", () => {
  const exists = (path: string) => ["/opt/homebrew/bin/fish", "/bin/zsh", "/bin/bash", "./zsh"].includes(path);
  const etc = () => "# comment\n/bin/zsh\n/bin/bash\n/opt/homebrew/bin/fish\n";
  assert.deepEqual(
    findShells("darwin", { SHELL: "/opt/homebrew/bin/fish" }, exists, etc).map((s) => [s.id, s.path, s.args.join(" ")]),
    [
      ["fish", "/opt/homebrew/bin/fish", "-l"],
      ["zsh", "/bin/zsh", "-l"],
      ["bash", "/bin/bash", "-l"],
    ],
  );
  // Not listed, relative, or missing: ignored (SEC-152-12).
  assert.deepEqual(findShells("darwin", { SHELL: "./zsh" }, exists, etc).map((s) => s.id), ["zsh", "bash"]);
  assert.deepEqual(findShells("darwin", { SHELL: "/usr/local/bin/evil" }, exists, etc).map((s) => s.id), ["zsh", "bash"]);
  assert.deepEqual(findShells("linux", { SHELL: "/bin/bash" }, () => true), [], "no terminal on Linux (SEC-152-11)");
});

test("findShells: Windows takes PowerShell and cmd from SystemRoot, pwsh only from absolute PATH entries, Git Bash", () => {
  const found = ["C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe", "C:\\Windows\\System32\\cmd.exe", "C:\\Tools\\pwsh.exe", "pwsh.exe", "C:\\Program Files\\Git\\bin\\bash.exe"];
  const shells = findShells("win32", { SystemRoot: "C:\\Windows", PATH: ".;pwshdir;C:\\Tools", ProgramFiles: "C:\\Program Files" }, (path) => found.includes(path));
  assert.deepEqual(
    shells.map((s) => [s.id, s.path]),
    [
      ["powershell", found[0]],
      ["pwsh", "C:\\Tools\\pwsh.exe"],
      ["cmd", found[1]],
      ["gitbash", found[4]],
    ],
  );
});

test("childEnv: drops the starting session's variables, npm's, the launcher's mark (F161-ARC-01) and git's place (SEC-161-03), keeps the access ones (VEND-153-01), sets the terminal", () => {
  const env = childEnv(
    {
      PATH: "/usr/bin",
      CLAUDECODE: "1",
      CLAUDE_CODE_SESSION_ID: "s",
      CLAUDE_CODE_MESSAGING_TOKEN: "t",
      CLAUDE_CODE_ENTRYPOINT: "cli",
      npm_config_prefix: "/x",
      AIGENTRICA_LAUNCHER: "1",
      GIT_DIR: "/other/.git",
      GIT_WORK_TREE: "/other",
      git_index_file: "/other/index",
      GIT_AUTHOR_NAME: "kept",
      claude_code_messaging_socket: "lower case too",
      ANTHROPIC_API_KEY: "fake",
      CLAUDE_CODE_OAUTH_TOKEN: "fake",
      CLAUDE_CODE_USE_BEDROCK: "1",
      CLAUDE_CONFIG_DIR: "/cfg",
      LANG: "it_IT.UTF-8",
    },
    "linux",
  );
  assert.deepEqual(Object.keys(env).sort(), ["ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CONFIG_DIR", "COLORTERM", "GIT_AUTHOR_NAME", "LANG", "PATH", "TERM"]);
  assert.equal(env.TERM, "xterm-256color");
});

test("childEnv on macOS: without a UTF-8 language, LC_CTYPE=UTF-8 and no LC_ALL (pbcopy, F152-06); with one, untouched", () => {
  assert.deepEqual(childEnv({ LC_ALL: "C" }, "darwin").LC_CTYPE, "UTF-8");
  assert.equal(childEnv({ LC_ALL: "C" }, "darwin").LC_ALL, undefined);
  assert.equal(childEnv({ LANG: "en_US.UTF-8" }, "darwin").LC_CTYPE, undefined);
});

test("config: «terminal» is on by default and written only when off, so older versions still read the file", () => {
  const h = home();
  const path = join(h, "config.json");
  writeConfig(path, DEFAULTS);
  assert.equal("terminal" in JSON.parse(readFileSync(path, "utf8")), false);
  writeConfig(path, { ...DEFAULTS, terminal: false });
  assert.equal(JSON.parse(readFileSync(path, "utf8")).terminal, false);
  assert.equal(parseConfig(readFileSync(path, "utf8"))?.terminal, false);
  assert.equal(parseConfig('{"version":1,"terminal":"no"}'), undefined, "wrong type refused");
});

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

interface Reply {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

/**
 * A fake node-pty that records what the panel does with it. Its shells end on the first signal, like a real one on
 * SIGHUP; with `stubborn` set (a shell that ignores SIGHUP) only on SIGKILL.
 */
function fakePty() {
  const spawned: { inError?: () => void; file: string; args: string[]; cwd: string; env: Record<string, string>; written: string[]; resized: number[][]; killed: boolean; signals: string[]; stubborn: boolean; data?: (d: string) => void; exit?: (e: { exitCode: number }) => void }[] = [];
  const module: PtyModule = {
    spawn(file, args, options) {
      const record: (typeof spawned)[number] = { file, args, cwd: options.cwd, env: options.env, written: [], resized: [], killed: false, signals: [], stubborn: false };
      spawned.push(record);
      const pty: Pty = {
        pid: 1,
        _agent: { inSocket: { on: (_event, listener) => (record.inError = listener) } },
        onData: (listener) => (record.data = listener),
        onExit: (listener) => (record.exit = listener),
        write: (data) => record.written.push(data),
        resize: (cols, rows) => record.resized.push([cols, rows]),
        // node-pty's default is SIGHUP on macOS and the pseudo-console closed on Windows: recorded as «default».
        kill: (signal) => {
          record.killed = true;
          record.signals.push(signal ?? "default");
          if (!record.stubborn || signal === "SIGKILL") record.exit?.({ exitCode: 129 });
        },
        pause: () => {},
        resume: () => {},
      };
      return pty;
    },
  };
  return { module, spawned };
}

async function panel({ platform = "darwin", orphanMs = 50, ...options }: { terminal?: boolean; idleMs?: number; checkMs?: number; platform?: NodeJS.Platform; orphanMs?: number } = {}) {
  const h = home();
  const project = join(h, "project");
  mkdirSync(project);
  const { id } = registerFolder(h, project);
  // «Restart» needs an installed version to go to.
  const packageJson = join(h, "package.json");
  writeFileSync(packageJson, '{"name":"@aigentrica/mcp","version":"99.0.0"}');
  const codes: string[] = [];
  const pty = fakePty();
  let loads = 0;
  const handovers: Handover[] = [];
  const served = (await servePanel(h, {
    updateCheck: false,
    firstPort: await freePort(),
    packageJson,
    kind: "global",
    respawn: (handover) => handovers.push(handover),
    ...options,
    terminalOptions: {
      platform,
      shells: [{ id: "zsh", name: "zsh", path: "/bin/zsh", args: ["-l"] }],
      showCode: (code) => codes.push(code),
      loadPty: async () => (loads++, pty.module),
      orphanMs,
      killMs: 150,
    },
  }))!;
  const port = served.info.port;
  const token = JSON.parse(readFileSync(panelJsonPath(h), "utf8")).url.slice(-64) as string;
  let termCookie = "";
  let key = "";
  const call = (method: string, path: string, body?: unknown, extra: Record<string, string> = {}, withTerminal = true) =>
    new Promise<Reply>((resolve, reject) => {
      const cookies = [`aigentrica_panel_${port}=${token}`, ...(withTerminal && termCookie ? [termCookie] : [])].join("; ");
      const headers: Record<string, string> = { host: `127.0.0.1:${port}`, cookie: cookies, ...(method === "POST" ? { origin: `http://127.0.0.1:${port}`, "content-type": "application/json" } : {}), ...(withTerminal && key ? { "x-aigentrica-terminal": key } : {}), ...extra };
      const req = request({ host: "127.0.0.1", port, path, method, headers, agent: false }, (res) => {
        let text = "";
        res.on("data", (chunk) => (text += chunk));
        res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, body: text }));
      });
      req.on("error", reject);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
  const pairNow = async () => {
    assert.equal((await call("POST", "/api/terminal/pair", {})).status, 202);
    const done = await call("POST", "/api/terminal/pair/confirm", { code: codes.at(-1) });
    assert.equal(done.status, 200);
    key = (JSON.parse(done.body) as { key: string }).key;
    termCookie = String(done.headers["set-cookie"]).split(";")[0]!;
    return termCookie;
  };
  /** Opens the stream, waits for its first event and keeps reading into `events`. */
  const openStream = () =>
    new Promise<{ id: string; events: string[]; close: () => void }>((resolve, reject) => {
      const events: string[] = [];
      const req = request({ host: "127.0.0.1", port, path: `/api/terminal/stream?key=${key}`, headers: { host: `127.0.0.1:${port}`, cookie: `aigentrica_panel_${port}=${token}; ${termCookie}` } }, (res) => {
        res.on("data", (chunk) => {
          events.push(String(chunk));
          const hello = /event: hello\ndata: (.*)\n/.exec(String(chunk));
          if (hello) resolve({ id: JSON.parse(hello[1]!).stream, events, close: () => req.destroy() });
        });
      });
      req.on("error", reject);
      req.end();
    });
  return { h, id: id!, port, served, call, pairNow, openStream, codes, pty, handovers, loads: () => loads };
}

test("terminal off in the configuration: every terminal route answers 404, like an unknown one", async () => {
  const p = await panel({ terminal: false });
  for (const [method, path] of [["GET", "/api/terminal/status"], ["POST", "/api/terminal/pair"], ["GET", "/api/terminal/stream"]] as const) assert.equal((await p.call(method, path, method === "POST" ? {} : undefined)).status, 404, path);
  await p.served.close();
});

test("with the panel cookie alone (the token on disk) no terminal route opens, the stream included (SEC-152-02, SEC-153-01)", async () => {
  const p = await panel();
  assert.deepEqual(JSON.parse((await p.call("GET", "/api/terminal/status")).body), { supported: true, paired: false, blocked: false });
  for (const [method, path, body] of [
    ["GET", "/api/terminal/stream", undefined],
    ["GET", "/api/terminal/shells", undefined],
    ["POST", "/api/terminal/open", { stream: "0".repeat(32), project: p.id, shell: "zsh", cols: 80, rows: 24 }],
    ["POST", "/api/terminal/input", { id: "0".repeat(32), data: "ls\r" }],
  ] as const)
    assert.equal((await p.call(method, path, body)).status, 403, path);
  assert.equal(p.loads(), 0, "node-pty not loaded");
  await p.served.close();
});

test("pairing: the code goes only to the window; one request every 30 s; three wrong codes end it; the right one gives the cookie", async () => {
  const p = await panel();
  const asked = await p.call("POST", "/api/terminal/pair", {});
  assert.equal(asked.status, 202);
  assert.equal(asked.body.includes(p.codes[0]!), false, "the page never receives the code");
  assert.match(p.codes[0]!, /^[0-9]{6}$/);
  assert.equal((await p.call("POST", "/api/terminal/pair", {})).status, 429);
  const wrong = p.codes[0] === "000000" ? "000001" : "000000";
  assert.deepEqual(JSON.parse((await p.call("POST", "/api/terminal/pair/confirm", { code: wrong })).body), { left: 2 });
  assert.equal((await p.call("POST", "/api/terminal/pair/confirm", { code: "12345" })).status, 400, "not six digits");
  assert.equal((await p.call("POST", "/api/terminal/pair/confirm", { code: p.codes[0], extra: 1 })).status, 400, "strict schema");
  const done = await p.call("POST", "/api/terminal/pair/confirm", { code: p.codes[0] });
  assert.equal(done.status, 200);
  assert.match(done.body, /^{"key":"[0-9a-f]{64}"}$/);
  assert.match(String(done.headers["set-cookie"]), new RegExp(`^aigentrica_term_${p.port}=[0-9a-f]{64}; HttpOnly; SameSite=Strict; Path=/$`));
  await p.served.close();
});

test("pairing blocked after three failed pairings, until the panel restarts", async () => {
  const p = await panel();
  for (let i = 0; i < 3; i++) {
    assert.equal((await p.call("POST", "/api/terminal/pair", {})).status, 202);
    const code = p.codes.at(-1) === "000000" ? "000001" : "000000";
    for (let t = 0; t < 3; t++) await p.call("POST", "/api/terminal/pair/confirm", { code });
  }
  assert.equal((await p.call("POST", "/api/terminal/pair", {})).status, 423);
  assert.equal(JSON.parse((await p.call("GET", "/api/terminal/status")).body).blocked, true);
  await p.served.close();
});

test("a paired page opens a shell in the registered project, writes, resizes, reads it on its stream and closes it", async () => {
  const p = await panel();
  await p.pairNow();
  assert.deepEqual(JSON.parse((await p.call("GET", "/api/terminal/shells")).body), { shells: [{ id: "zsh", name: "zsh" }] });
  const stream = await p.openStream();
  assert.equal((await p.call("POST", "/api/terminal/open", { stream: stream.id, project: "nope", shell: "zsh", cols: 80, rows: 24 })).status, 404);
  assert.equal((await p.call("POST", "/api/terminal/open", { stream: stream.id, project: p.id, shell: "/bin/sh", cols: 80, rows: 24 })).status, 404, "only a listed shell");
  assert.equal((await p.call("POST", "/api/terminal/open", { stream: stream.id, project: p.id, shell: "zsh", cols: 9000, rows: 24 })).status, 400);
  const opened = await p.call("POST", "/api/terminal/open", { stream: stream.id, project: p.id, shell: "zsh", cols: 80, rows: 24 });
  assert.equal(opened.status, 201);
  const { id } = JSON.parse(opened.body) as { id: string };
  const [shell] = p.pty.spawned;
  assert.equal(shell!.file, "/bin/zsh");
  assert.equal(shell!.cwd, join(p.h, "project"));
  assert.equal(shell!.env.TERM, "xterm-256color");
  assert.ok(shell!.inError, "an error of the keys' pipe is heard, so it does not end the panel (SEC-153-20)");
  assert.equal((await p.call("POST", "/api/terminal/input", { id, data: "ls\r" })).status, 204);
  assert.deepEqual(shell!.written, ["ls\r"]);
  assert.equal((await p.call("POST", "/api/terminal/input", { id, data: "x".repeat(4001) })).status, 400);
  assert.equal((await p.call("POST", "/api/terminal/resize", { id, cols: 100, rows: 30 })).status, 204);
  assert.deepEqual(shell!.resized, [[100, 30]]);
  shell!.data!("hello è\r\n");
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.ok(stream.events.join("").includes(`event: term\ndata: ${JSON.stringify({ id, data: "hello è\r\n" })}`));
  assert.equal((await p.call("POST", "/api/terminal/close", { id })).status, 204);
  assert.equal(shell!.killed, true);
  assert.equal((await p.call("POST", "/api/terminal/input", { id, data: "x" })).status, 404);
  stream.close();
  await p.served.close();
});

test("F161-05: «New project» opens in the home the server knows; a folder from the page, both or neither is refused (SEC-161-04)", async () => {
  const p = await panel();
  const size = { shell: "zsh", cols: 80, rows: 24 };
  const open = (body: object) => p.call("POST", "/api/terminal/open", { ...size, ...body });
  assert.equal((await open({ stream: "0".repeat(32), newProject: true })).status, 403, "pairing asked as for a project");
  await p.pairNow();
  const stream = await p.openStream();
  const { id } = stream;
  for (const body of [{}, { project: p.id, newProject: true }, { newProject: false }, { newProject: "/tmp" }, { newProject: true, cwd: "/tmp" }, { newProject: true, root: "/tmp" }, { newProject: true, folder: "/tmp" }, { project: p.id, cwd: "/tmp" }])
    assert.equal((await open({ stream: id, ...body })).status, 400, JSON.stringify(body));
  for (const project of ["0".repeat(32), "/tmp", p.h]) assert.equal((await open({ stream: id, project })).status, 404, `${project}: never the home instead`);
  assert.equal((await open({ stream: "0".repeat(32), newProject: true })).status, 404, "an unknown stream");
  assert.equal((await open({ stream: id, newProject: true, shell: "/bin/sh" })).status, 404, "only a listed shell");
  assert.equal(p.pty.spawned.length, 0);
  assert.equal((await open({ stream: id, newProject: true })).status, 201);
  assert.equal(p.pty.spawned[0]!.cwd, p.h);
  assert.deepEqual(p.pty.spawned[0]!.written, [], "nothing written by the panel");
  // One limit for both kinds.
  for (let i = 0; i < 7; i++) assert.equal((await open({ stream: id, ...(i % 2 ? { newProject: true } : { project: p.id }) })).status, 201);
  assert.equal((await open({ stream: id, newProject: true })).status, 409);
  assert.equal((await open({ stream: id, project: p.id })).status, 409);
  stream.close();
  await p.served.close();
});

test("openings sent together do not pass the limit of 8 terminals (SEC-153-10)", async () => {
  const p = await panel();
  await p.pairNow();
  const stream = await p.openStream();
  const all = await Promise.all(Array.from({ length: 12 }, () => p.call("POST", "/api/terminal/open", { stream: stream.id, project: p.id, shell: "zsh", cols: 80, rows: 24 })));
  assert.deepEqual([201, 409].map((status) => all.filter((r) => r.status === status).length), [8, 4]);
  stream.close();
  await p.served.close();
});

test("both cookies without the page's key open nothing, and they do not give the key (SEC-153-18)", async () => {
  const p = await panel();
  const [, value] = (await p.pairNow()).split("=") as [string, string];
  for (const key of ["", value, "0".repeat(64)]) {
    const extra = { "x-aigentrica-terminal": key };
    assert.equal(JSON.parse((await p.call("GET", "/api/terminal/status", undefined, extra)).body).paired, false);
    assert.equal((await p.call("GET", "/api/terminal/shells", undefined, extra)).status, 403);
    assert.equal((await p.call("GET", `/api/terminal/stream?key=${key}`)).status, 403);
    assert.equal((await p.call("POST", "/api/terminal/open", { stream: "0".repeat(32), project: p.id, shell: "zsh", cols: 80, rows: 24 }, extra)).status, 403);
  }
  assert.equal((await p.call("GET", "/api/terminal/shells")).status, 200);
  assert.equal(p.loads(), 0);
  await p.served.close();
});

test("a request another port of 127.0.0.1 makes is refused when the browser says so (SEC-153-06)", async () => {
  const p = await panel();
  await p.pairNow();
  assert.equal((await p.call("GET", "/api/terminal/shells", undefined, { "sec-fetch-site": "same-site" })).status, 403);
  await p.served.close();
});

test("the page going away closes its terminals; closing the panel closes every one; Restart hands the secret on", async () => {
  const p = await panel();
  const cookie = await p.pairNow();
  const stream = await p.openStream();
  await p.call("POST", "/api/terminal/open", { stream: stream.id, project: p.id, shell: "zsh", cols: 80, rows: 24 });
  stream.close();
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(p.pty.spawned[0]!.killed, true);

  const other = await p.openStream();
  await p.call("POST", "/api/terminal/open", { stream: other.id, project: p.id, shell: "zsh", cols: 80, rows: 24 });
  assert.equal((await p.call("POST", "/api/panel/restart", { force: true })).status, 202);
  assert.equal(p.handovers.length, 1);
  await p.served.closed;
  assert.equal(p.pty.spawned[1]!.killed, true);
  // The restarted panel derives the same cookie and key from the secret, which is neither of them: the page stays paired.
  assert.ok(p.handovers[0]!.terminal && !cookie.includes(p.handovers[0]!.terminal));
  const again = (await servePanel(p.h, { updateCheck: false, handover: p.handovers[0]!, terminalOptions: { platform: "darwin", shells: [] } }))!;
  assert.equal(again.info.port, p.port);
  assert.equal(JSON.parse((await p.call("GET", "/api/terminal/status")).body).paired, true);
  await again.close();
});

test("F153-08 (SEC-153-12, SEC-153-08): Restart answers 409 with the open terminals; only a paired page forces it", async () => {
  const p = await panel();
  await p.pairNow();
  const stream = await p.openStream();
  for (let i = 0; i < 2; i++) await p.call("POST", "/api/terminal/open", { stream: stream.id, project: p.id, shell: "zsh", cols: 80, rows: 24 });
  const asked = await p.call("POST", "/api/panel/restart", {});
  assert.equal(asked.status, 409);
  assert.deepEqual(JSON.parse(asked.body), { terminals: 2 });
  // The token on disk alone (no terminal cookie) does not close the user's terminals, nor does a force that is not true.
  assert.equal((await p.call("POST", "/api/panel/restart", { force: true }, {}, false)).status, 409);
  assert.equal((await p.call("POST", "/api/panel/restart", { force: "yes" })).status, 409);
  // A command that opens the panel never forces: an older panel with terminals stays as it is.
  const older = { ...p.served.info, packageVersion: "0.0.1" };
  assert.equal(await renewPanel(p.h, older, 100), older);
  assert.equal(p.handovers.length, 0);
  assert.equal(p.pty.spawned.filter((s) => s.killed).length, 0);
  assert.equal((await p.call("POST", "/api/panel/restart", { force: true })).status, 202);
  await p.served.closed;
  assert.deepEqual(p.pty.spawned.map((s) => s.signals), [["default"], ["default"]]);
});

test("F153-08: a shell that ignores SIGHUP gets SIGKILL, and the panel releases its lock only after every shell has ended", async () => {
  const p = await panel();
  await p.pairNow();
  const stream = await p.openStream();
  for (let i = 0; i < 2; i++) await p.call("POST", "/api/terminal/open", { stream: stream.id, project: p.id, shell: "zsh", cols: 80, rows: 24 });
  p.pty.spawned[1]!.stubborn = true;
  const started = Date.now();
  await p.served.close();
  assert.ok(Date.now() - started >= 140, "waited for the stubborn shell");
  assert.deepEqual(p.pty.spawned.map((s) => s.signals), [["default"], ["default", "SIGKILL"]]);
  assert.equal(existsSync(panelJsonPath(p.h)), false);
});

test("F153-08: the user closing a stubborn shell sends SIGKILL after the wait too", async () => {
  const p = await panel();
  await p.pairNow();
  const stream = await p.openStream();
  const { id } = JSON.parse((await p.call("POST", "/api/terminal/open", { stream: stream.id, project: p.id, shell: "zsh", cols: 80, rows: 24 })).body) as { id: string };
  p.pty.spawned[0]!.stubborn = true;
  assert.equal((await p.call("POST", "/api/terminal/close", { id })).status, 204);
  assert.deepEqual(p.pty.spawned[0]!.signals, ["default"]);
  await new Promise((resolve) => setTimeout(resolve, 250));
  assert.deepEqual(p.pty.spawned[0]!.signals, ["default", "SIGKILL"]);
  stream.close();
  await p.served.close();
});

test("F153-08: on Windows no signal is sent, the pseudo-console closes once and nothing follows", async () => {
  const p = await panel({ platform: "win32" });
  await p.pairNow();
  const stream = await p.openStream();
  await p.call("POST", "/api/terminal/open", { stream: stream.id, project: p.id, shell: "zsh", cols: 80, rows: 24 });
  p.pty.spawned[0]!.stubborn = true;
  await p.served.close();
  assert.deepEqual(p.pty.spawned[0]!.signals, ["default"], "kill() without a signal, once");
});

test("F153-08: an open terminal keeps the panel open with no page and no session; closed, the idle time runs", async () => {
  const p = await panel({ idleMs: 300, checkMs: 30, orphanMs: 60_000 });
  await p.pairNow();
  const stream = await p.openStream();
  const { id } = JSON.parse((await p.call("POST", "/api/terminal/open", { stream: stream.id, project: p.id, shell: "zsh", cols: 80, rows: 24 })).body) as { id: string };
  stream.close();
  await new Promise((resolve) => setTimeout(resolve, 600));
  assert.equal(existsSync(panelJsonPath(p.h)), true, "still open with the terminal");
  assert.equal((await p.call("POST", "/api/terminal/close", { id })).status, 204);
  await p.served.closed;
});
