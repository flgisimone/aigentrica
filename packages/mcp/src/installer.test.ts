// F161-15: the server of the installer's page with a fake work: its defences (SEC-161-29), its states and the folder it
// shares with the installer's files (installer/README.md).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { serveInstaller, type InstallerOptions, type InstallerView, type Said, type Work } from "./installer.ts";
import { STEPS, type Step } from "./installer-steps.ts";

const tmp = mkdtempSync(join(tmpdir(), "aigentrica-installer-page-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

const until = async (what: () => unknown, message: string) => {
  for (const end = Date.now() + 5_000; Date.now() < end; await new Promise((resolve) => setTimeout(resolve, 10))) if (await what()) return;
  assert.fail(message);
};
const steps = (state: Step["state"]): Step[] => STEPS.map((id) => ({ id, state }));
const checked = (change: object = {}): Said => ({ checked: { node: { version: "26.15.1", own: true }, claude: { inside: null }, lang: null, panel: null, path: true, command: "~/.local/bin/aigentrica-mcp", steps: steps("waiting"), ...change }, entry: { command: "secret-command" } });

interface Reply {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  text: string;
}
function call(port: number, path: string, options: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path, method: options.method ?? "GET", headers: options.headers }, (res) => {
      let text = "";
      res.setEncoding("utf8").on("data", (chunk: string) => (text += chunk)).on("end", () => resolve({ status: res.statusCode!, headers: res.headers, text }));
    });
    req.on("error", reject);
    req.end(options.body);
  });
}

async function open(options: InstallerOptions = {}) {
  const home = mkdtempSync(join(tmp, "home-"));
  const dir = join(home, ".aigentrica", "installer");
  const urls: string[] = [];
  const works: Work[] = [];
  const work = options.work ?? (async (_, said) => said(checked()));
  const served = await serveInstaller({
    home,
    watchMs: 10,
    browser: async (url) => urls.push(url) > 0,
    ...options,
    work: (job, said) => {
      works.push(job);
      return work(job, said);
    },
  });
  const { port } = served;
  assert.equal(urls.length, 1);
  const entered = await call(port, new URL(urls[0]!).pathname + new URL(urls[0]!).search);
  const cookie = String(entered.headers["set-cookie"]).split(";")[0]!;
  const get = (path: string) => call(port, path, { headers: { cookie } });
  const post = (action: string, body: unknown, headers: Record<string, string> = {}) =>
    call(port, `/api/installer/${action}`, { method: "POST", headers: { cookie, origin: `http://127.0.0.1:${port}`, "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  const view = async () => JSON.parse((await get("/api/installer/state")).text) as InstallerView;
  const phase = (wanted: InstallerView["phase"]) => until(async () => (await view()).phase === wanted, `phase ${wanted}`);
  return { ...served, home, dir, urls, works, entered, cookie, get, post, view, phase };
}
const INSTALL = { lang: "it", panel: true, addToPath: true };

test("SEC-161-29: a one-time code for a cookie; without it, or from another Host or Origin, nothing", async () => {
  const page = await open();
  try {
    assert.equal(page.entered.status, 303);
    assert.match(String(page.entered.headers["set-cookie"]), /^aigentrica_installer_\d+=[0-9a-f]{64}; HttpOnly; SameSite=Strict; Path=\/$/);
    assert.ok(existsSync(join(page.dir, "connected")), "the installer's file is told");
    const again = await call(page.port, `/${new URL(page.urls[0]!).search}`);
    assert.ok(again.status >= 400 && !again.headers["set-cookie"], "the code works once");
    assert.ok((await call(page.port, `/?t=${page.cookie.split("=")[1]}`)).status >= 400, "no token in the address");
    assert.ok((await call(page.port, "/api/installer/state")).status >= 400);
    assert.equal((await call(page.port, "/api/installer/state", { headers: { cookie: page.cookie, host: "evil.example" } })).status, 421);

    const state = await page.get("/api/installer/state");
    assert.match(String(state.headers["content-security-policy"]), /default-src 'self'; frame-src 'none'.*frame-ancestors 'none'/);
    assert.ok(!state.text.includes("secret-command"), "the registered command never reaches the page");

    await page.phase("ready");
    assert.equal((await page.post("install", INSTALL, { origin: "http://evil.example" })).status, 403);
    assert.equal((await page.post("install", INSTALL, { "content-type": "text/plain" })).status, 415);
    for (const body of [{}, { ...INSTALL, command: "rm" }, { ...INSTALL, lang: "fr" }, { ...INSTALL, addToPath: "yes" }, { ...INSTALL, panel: "no" }, { lang: "it", addToPath: true }]) assert.equal((await page.post("install", body)).status, 400);
    assert.equal((await page.post("open", { path: "/" })).status, 400);
    assert.equal((await page.post("run", {})).status, 404);
    assert.equal((await page.get("/api/state")).status, 404, "no route of the panel");
    assert.deepEqual(page.works, [{ do: "check" }]);
  } finally {
    page.close();
  }
});

test("The installation: one at a time, a failed step stops it, «Try again» goes on from there", async () => {
  let go!: () => void;
  let fail = true;
  const page = await open({
    async work(work, said) {
      if (work.do === "check") return said(checked({ steps: [{ id: "package", state: "waiting" }, ...steps("there").slice(1)] }));
      await new Promise<void>((resolve) => (go = resolve));
      said({ step: { id: "package", state: fail ? "done" : "there" } });
      said({ step: { id: "claude", state: "running" } });
      said({ step: fail ? { id: "claude", state: "failed", error: "claude", detail: "busy" } : { id: "claude", state: "done" } });
      said({ ended: fail ? null : "the line" });
    },
  });
  try {
    await page.phase("ready");
    assert.equal((await page.post("install", { ...INSTALL, lang: "en" })).status, 202);
    assert.deepEqual([(await page.view()).phase, (await page.view()).lang], ["running", "en"]);
    for (const [action, body] of [["install", INSTALL], ["open", {}], ["close", {}]] as const) assert.equal((await page.post(action, body)).status, 409, action);
    assert.deepEqual(page.works.at(-1), { do: "install", lang: "en", panel: true, addToPath: true, entry: { command: "secret-command" } });
    go();
    await page.phase("failed");
    const stopped = await page.view();
    assert.deepEqual(stopped.steps[1], { id: "claude", state: "failed", error: "claude", detail: "busy" });

    fail = false;
    assert.equal((await page.post("install", { ...INSTALL, addToPath: false })).status, 202);
    go();
    await page.phase("done");
    const done = await page.view();
    assert.deepEqual([done.steps[0]!.state, done.steps[1]!.state, done.line, done.path], ["done", "done", "the line", false]);
  } finally {
    page.close();
  }
});

test("F165-06: the panel's choice counts only at the first installation, and «Try again» keeps it", async () => {
  let fail = true;
  const page = await open({
    async work(work, said) {
      if (work.do === "check") return said(checked());
      said({ step: { id: "package", state: "done" } });
      said({ step: { id: "claude", state: fail ? "failed" : "done" } });
      said({ ended: null });
    },
  });
  const sent = () => page.works.flatMap((work) => (work.do === "install" ? [work.panel] : []));
  try {
    await page.phase("ready");
    await page.post("install", { ...INSTALL, panel: false });
    await page.phase("failed");
    assert.deepEqual([(await page.view()).panel, (await page.view()).steps[3]], [false, { id: "icon", state: "skipped" }]);
    fail = false;
    await page.post("install", INSTALL);
    await page.phase("done");
    assert.deepEqual(sent(), [false, false]);
  } finally {
    page.close();
  }
  const registered = await open({ work: async (work, said) => said(work.do === "check" ? checked({ panel: true }) : { ended: null }) });
  try {
    await registered.phase("ready");
    await registered.post("install", { ...INSTALL, panel: false });
    await registered.phase("failed");
    assert.equal((await registered.view()).panel, true);
  } finally {
    registered.close();
  }
  const off = await open({ work: async (_, said) => said(checked({ panel: false, steps: [...steps("there").slice(0, 3), { id: "icon", state: "skipped" }] })) });
  await off.phase("already");
  off.close();
});

test("A package that failed over an older version does not stop the installation", async () => {
  const page = await open({
    async work(work, said) {
      if (work.do === "check") return said(checked({ steps: [{ id: "package", state: "waiting" }, ...steps("there").slice(1)] }));
      said({ step: { id: "package", state: "failed", error: "network", detail: "", kept: "2.19.0" } });
      said({ ended: null });
    },
  });
  try {
    await page.phase("ready");
    await page.post("install", INSTALL);
    await page.phase("done");
    assert.equal((await page.view()).steps[0]!.kept, "2.19.0");
  } finally {
    page.close();
  }
});

test("A child that dies: the step it was at has failed, and the page can try again", async () => {
  const page = await open({
    async work(work, said) {
      if (work.do === "check") return said(checked());
      said({ step: { id: "package", state: "done" } });
      said({ step: { id: "claude", state: "running" } });
    },
  });
  try {
    await page.phase("ready");
    await page.post("install", INSTALL);
    await page.phase("failed");
    assert.deepEqual((await page.view()).steps[1], { id: "claude", state: "failed", error: "other" });
  } finally {
    page.close();
  }
});

test("Without Claude Code nothing is installed; «Check again» finds it", async () => {
  let claude: object | null = null;
  const page = await open({ work: async (_, said) => said(checked({ claude })) });
  try {
    await page.phase("ready");
    assert.equal((await page.post("install", INSTALL)).status, 409);
    claude = { inside: "Visual Studio Code" };
    const found = JSON.parse((await page.get("/api/installer/state?check=1")).text) as InstallerView;
    assert.deepEqual(found.claude, claude);
    assert.equal(page.works.length, 2);
  } finally {
    page.close();
  }
});

test("F161-QA-08: a check that ends after the installation has started does not write over its steps", async () => {
  let checks = 0;
  const late = Promise.withResolvers<void>();
  const end = Promise.withResolvers<void>();
  const page = await open({
    work: async (job, said) => {
      if (job.do === "check") {
        if (++checks > 1) await late.promise;
        return said(checked());
      }
      for (const step of steps("done")) said({ step });
      await end.promise;
      said({ ended: null });
    },
  });
  try {
    await page.phase("ready");
    const again = page.get("/api/installer/state?check=1");
    await until(() => checks === 2, "second check");
    assert.equal((await page.post("install", INSTALL)).status, 202);
    late.resolve();
    const seen = JSON.parse((await again).text) as InstallerView;
    assert.deepEqual([seen.phase, seen.steps], ["running", steps("done")]);
    end.resolve();
    await page.phase("done");
  } finally {
    page.close();
  }
});

test("Everything in place: «already», with the updated Node; a panel that does not open leaves the page there", async () => {
  let problem: string | null = "no port";
  const page = await open({ nodeUpdated: true, work: async (work, said) => said(work.do === "check" ? checked({ steps: steps("there"), lang: "en" }) : { opened: problem }) });
  await page.phase("already");
  const view = await page.view();
  assert.deepEqual([view.lang, view.node], ["en", { version: "26.15.1", own: true, updated: true }]);
  const refused = await page.post("open", {});
  assert.deepEqual([refused.status, JSON.parse(refused.text)], [502, { detail: "no port" }]);
  problem = null;
  assert.equal((await page.post("open", {})).status, 200);
  await page.closed;
  assert.ok(!existsSync(page.dir));
});

test("UX-161-17: the file opened again gets a new code; at the end the folder goes away", async () => {
  const page = await open();
  writeFileSync(join(page.dir, "open"), "");
  await until(() => page.urls.length === 2, "the page opens again");
  assert.notEqual(page.urls[0], page.urls[1]);
  assert.ok(!existsSync(join(page.dir, "open")));
  assert.equal((await call(page.port, `/${new URL(page.urls[1]!).search}`)).status, 303);
  writeFileSync(join(page.dir, "lock"), `${process.pid}\n`);
  assert.equal((await page.post("close", {})).status, 200);
  await page.closed;
  assert.deepEqual(readdirSync(page.home), [], "with nothing installed ~/.aigentrica goes away too");
});

test("The folder stays when another installer holds its lock", async () => {
  const page = await open();
  writeFileSync(join(page.dir, "lock"), "1\n");
  page.close();
  await page.closed;
  assert.equal(readFileSync(join(page.dir, "lock"), "utf8"), "1\n");
});

test("A11Y-161-31: it ends by itself only without an open page", async () => {
  const page = await open({ idleMs: 150 });
  let ended = false;
  void page.closed.then(() => (ended = true));
  const events = request({ host: "127.0.0.1", port: page.port, path: "/api/installer/events", headers: { cookie: page.cookie } });
  events.on("error", () => undefined).end();
  const first = await new Promise<string>((resolve) => events.on("response", (res) => res.setEncoding("utf8").once("data", resolve)));
  assert.match(first, /^retry: 1000\n\nevent: state\ndata: \{/);
  await new Promise((resolve) => setTimeout(resolve, 500));
  assert.equal(ended, false);
  events.destroy();
  await page.closed;
});

test("The command: wrong options are refused, and --work only for its own child", () => {
  const run = (...args: string[]) => spawnSync(process.execPath, [join(import.meta.dirname, "server.ts"), "installer", ...args], { encoding: "utf8", env: { ...process.env, HOME: tmp, USERPROFILE: tmp }, timeout: 20_000 });
  for (const args of [["--lang", "fr"], ["--other"], ["--work"]]) assert.equal(run(...args).status, 2, args.join(" "));
});
