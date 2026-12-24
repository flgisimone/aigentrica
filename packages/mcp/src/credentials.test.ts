// GitHub read token (F141-03), ported under MIT from aigentrica-archive 63555ae `credentials.test.ts`. The keychain tools
// are replaced by a fake that records what they receive, so no test touches the real keychain. The token never travels as
// an argument, never comes back in an output or an error, and no environment variable is read (F138-S6).
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { projectKey } from "./history.ts";
import { updateRegistry } from "./projects.ts";
import { T } from "./texts/index.ts";
import { daysLeft, expiryOf, keychain, runToken, token, verifyPermissions, type Exec } from "./credentials.ts";

const SECRET = "github_pat_11A" + "x".repeat(180) + "Z9"; // longer than 128 characters
/** A date `days` from today, YYYY-MM-DD. */
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const SET = (days = 90) => ["set", "github", "--expires", inDays(days)];

/** A fake keychain tool: one item store keyed by account; every call recorded with its arguments and stdin. */
function fakeTool(options: { cut?: number; fail?: boolean } = {}) {
  const items = new Map<string, string>();
  const calls: { file: string; args: string[]; input: string }[] = [];
  const run: Exec = async (file, args, input) => {
    calls.push({ file, args, input });
    if (options.fail) return { code: -1, stdout: "" };
    if (file === "/usr/bin/security") {
      if (args[0] === "-i") {
        const [, account, hex] = /-a (\S+) (?:-T "" )?-X ([0-9a-f]+)\n$/.exec(input)!;
        items.set(account!, Buffer.from(hex!, "hex").toString().slice(0, options.cut));
        return { code: 0, stdout: "" };
      }
      const account = args[args.indexOf("-a") + 1]!;
      if (!items.has(account)) return { code: 44, stdout: "" };
      if (args[0] === "delete-generic-password") return (items.delete(account), { code: 0, stdout: "attributes" });
      return { code: 0, stdout: `${items.get(account)}\n` };
    }
    const account = args[args.indexOf("account") + 1]!;
    if (args[0] === "store") return (items.set(account, input), { code: 0, stdout: "" });
    if (args[0] === "clear") return (items.delete(account), { code: 0, stdout: "" });
    return items.has(account) ? { code: 0, stdout: items.get(account)! } : { code: 1, stdout: "" };
  };
  return { run, items, calls };
}

type Deps = Omit<NonNullable<Parameters<typeof runToken>[1]>, "out" | "err">;
// A temporary home, so `token set` never reads the real registry (F141-04).
const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "aigentrica-credentials-")));
after(() => rmSync(temp, { recursive: true, force: true }));
const EMPTY_HOME = join(temp, "empty");

/** runToken with its output collected (stdout is the test runner's channel and is left alone). */
async function capture(args: string[], deps: Deps) {
  let out = "";
  let err = "";
  const code = await runToken(args, { home: EMPTY_HOME, ...deps, out: (t) => (out += `${t}\n`), err: (t) => (err += `${t}\n`) });
  return { code, out, err };
}

test("macOS: the token goes on stdin in hex, never as an argument, and comes back whole", async () => {
  const tool = fakeTool();
  const chain = keychain("darwin", tool.run)!;
  assert.equal(await chain.save("github", SECRET), true);
  assert.equal(await chain.read("github"), SECRET);
  assert.ok(!tool.calls.some((c) => c.args.join(" ").includes(SECRET)));
  assert.deepEqual(tool.calls[0]!.args, ["-i"]);
  assert.equal(await chain.remove("github"), true);
  assert.equal(await chain.read("github"), undefined);
});

test("Linux: secret-tool with the token on stdin; Windows: no keychain", async () => {
  const tool = fakeTool();
  const chain = keychain("linux", tool.run, () => true)!;
  assert.equal(await chain.save("github", SECRET), true);
  assert.deepEqual(tool.calls[0], { file: "secret-tool", args: ["store", "--label", "AIgentrica github", "service", "aigentrica", "account", "github"], input: SECRET });
  assert.equal(await chain.read("github"), SECRET);
  assert.equal(keychain("win32", tool.run), undefined);
});

test("F155-05: Linux without secret-tool has no keychain, as Windows, and nothing is run", () => {
  const tool = fakeTool();
  const looked: string[] = [];
  assert.equal(keychain("linux", tool.run, (name) => (looked.push(name), false)), undefined);
  assert.deepEqual(looked, ["secret-tool"]);
  assert.equal(tool.calls.length, 0);
});

test("F138-S6: the token comes from the keychain only, never from a variable", async () => {
  const chain = keychain("darwin", fakeTool().run)!;
  process.env.AIGENTRICA_GITHUB_TOKEN = SECRET;
  try {
    assert.equal(await token(chain), undefined);
    assert.equal(await token(undefined), undefined);
    await chain.save("github", SECRET);
    assert.equal(await token(chain), SECRET);
    // A classic token left in the keychain by hand is not used (AICA-06 R1).
    await chain.save("github", "ghp_" + "a".repeat(36));
    assert.equal(await token(chain), undefined);
  } finally {
    delete process.env.AIGENTRICA_GITHUB_TOKEN;
  }
});

test("F142-02 T4 (F138-S6): the sources read only the environment variables on this list, none of them a token", () => {
  // NoDefaultCurrentDirectoryInExePath is only set, never read (AISA-09, F146).
  // A new variable fails here and goes through a security review: a write token must never have one.
  // F150-07: APPDATA … XDG_DATA_HOME are the folders of the Node managers where install looks for a stable Node (ADR D8).
  // F151-09 (SEC-151-01): SystemRoot gives the full path of PowerShell and reg on Windows.
  // F153-05: SHELL, PATH and CLAUDE_CODE_GIT_BASH_PATH find the terminal's shells by absolute path (SEC-152-12).
  const allowed = ["AIGENTRICA_REGISTRY_URL", "APPDATA", "CLAUDE_CODE_GIT_BASH_PATH", "CLAUDE_CONFIG_DIR", "CLAUDE_PROJECT_DIR", "FNM_DIR", "LANG", "LC_ALL", "LC_MESSAGES", "LOCALAPPDATA", "NVM_SYMLINK", "NoDefaultCurrentDirectoryInExePath", "PATH", "ProgramFiles", "SHELL", "SystemRoot", "VOLTA_HOME", "XDG_DATA_HOME"];
  const dir = import.meta.dirname;
  const read = new Set<string>();
  for (const name of readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((n) => n.endsWith(".ts") && !n.endsWith(".test.ts")))
    for (const match of readFileSync(join(dir, name), "utf8").matchAll(/(?:\bprocess\.|(?<![.\w]))env(?:\.([A-Za-z_]\w*)|\[\s*["'`]([^"'`]+)["'`]\s*\])/g)) read.add(match[1] ?? match[2]!);
  assert.deepEqual([...read].sort(), allowed);
});

test("token set, status and remove never print the token", async () => {
  const tool = fakeTool();
  const chain = keychain("darwin", tool.run);
  const deps = { chain, input: async () => SECRET };
  const set = await capture(SET(), deps);
  assert.equal(set.code, 0);
  assert.equal(tool.items.get("github"), SECRET, "saved as typed");
  assert.equal(tool.items.get("github.expires"), inDays(90));
  const status = await capture(["status"], deps);
  assert.match(status.out, /^github: presente \(portachiavi del sistema\), scade il \d{4}-\d{2}-\d{2} \(fra 9[01] giorni\)\ngithub\.write: assente\n$/);
  const removed = await capture(["remove", "github"], deps);
  assert.equal(removed.code, 0);
  assert.match(removed.out, /github\.com\/settings\/personal-access-tokens/);
  assert.equal(tool.items.size, 0, "the expiry goes with the token");
  const again = await capture(["remove", "github"], deps);
  assert.equal(again.code, 1);
  assert.equal((await capture(["status"], deps)).out, "github: assente\ngithub.write: assente\n");
  for (const r of [set, status, removed, again]) assert.ok(!(r.out + r.err).includes(SECRET));
});

test("a keychain that cuts the token or fails leaves nothing behind and does not echo it", async () => {
  for (const tool of [fakeTool({ cut: 128 }), fakeTool({ fail: true })]) {
    const r = await capture(SET(), { chain: keychain("darwin", tool.run), input: async () => SECRET });
    assert.equal(r.code, 1);
    assert.match(r.err, /Non è stato salvato nulla/);
    assert.equal(tool.items.size, 0);
    assert.ok(!(r.out + r.err).includes(SECRET.slice(0, 20)));
  }
});

test("AICA-06 R1: a classic, gh or malformed token is refused without saving or echoing it", async () => {
  const tool = fakeTool();
  const chain = keychain("linux", tool.run, () => true);
  for (const typed of ["ghp_" + "a".repeat(36), "gho_" + "b".repeat(36), "github_pat_has space", "has a space", "github_pat_ab!"]) {
    const r = await capture(SET(), { chain, input: async () => typed });
    assert.equal(r.code, 1, typed);
    assert.match(r.err, /github_pat_/);
    assert.ok(!r.err.includes(typed), typed);
  }
  assert.equal(tool.calls.filter((c) => c.args[0] === "store").length, 0);
});

test("no keychain, cancelled input and wrong usage save nothing", async () => {
  const tool = fakeTool();
  const chain = keychain("linux", tool.run, () => true);
  const windows = await capture(SET(), { chain: undefined, input: async () => SECRET });
  assert.equal(windows.code, 1);
  assert.match(windows.err, /plan\//);
  assert.match((await capture(["status"], { chain: undefined })).out, /plan\//);
  assert.equal((await capture(SET(), { chain, input: async () => undefined })).code, 1);
  const wrong = [[], ["set"], ["set", "github"], [...SET(), SECRET], ["status", "github"], ["status", "--expires", inDays(3)], [...SET(), `--token=${SECRET}`], ["get", "github"], ["set", "gitlab", "--expires", inDays(30)], ["remove", "jira"], [...SET(), "--write"]];
  for (const args of wrong) {
    const r = await capture(args, { chain, input: async () => SECRET });
    assert.equal(r.code, 2, args.join(" "));
    assert.ok(!r.err.includes(SECRET));
  }
  assert.equal(tool.calls.filter((c) => c.args[0] === "store").length, 0);
});

test("the expiry is required, within a year, and status warns before it", async () => {
  const tool = fakeTool();
  const chain = keychain("darwin", tool.run);
  const deps = { chain, input: async () => SECRET };
  for (const args of [SET(0), SET(400), ["set", "github", "--expires", "31/12/2027"]]) {
    assert.equal((await capture(args, deps)).code, 1, args.join(" "));
  }
  assert.equal(tool.items.size, 0, "nothing saved by a refused set");
  assert.equal((await capture(SET(5), deps)).code, 0);
  assert.match((await capture(["status"], deps)).out, /fra 5 giorni\)\n  Crea un nuovo token/);
  assert.equal(await expiryOf(chain), inDays(5));
});

test("the days left", () => {
  const now = Date.parse("2026-12-09T10:00:00Z");
  assert.equal(daysLeft("2026-12-09", now), 0);
  assert.equal(daysLeft("2026-12-10", now), 1);
  assert.equal(daysLeft("2026-12-01", now), -8);
});

test("F139-T1: one call per permission, on the right repository, outcome yes or no", async () => {
  const urls: string[] = [];
  let auth = "";
  const redirects: (string | undefined)[] = [];
  const get = (async (url: string | URL, init?: RequestInit) => {
    urls.push(String(url));
    redirects.push(init?.redirect);
    auth = (init?.headers as Record<string, string>).Authorization!;
    // The token lacks Actions: GitHub answers 403 there.
    return new Response(String(url).includes("/actions/") ? "{}" : "[]", { status: String(url).includes("/actions/") ? 403 : 200 });
  }) as typeof fetch;
  const result = await verifyPermissions(SECRET, { state: "acme/state", code: "acme/app" }, get);
  assert.deepEqual(result, { metadata: true, issues: true, pulls: true, actions: false });
  assert.deepEqual(urls.sort(), [
    "https://api.github.com/repos/acme/app/actions/runs?per_page=1",
    "https://api.github.com/repos/acme/app/pulls?state=all&per_page=1",
    "https://api.github.com/repos/acme/state",
    "https://api.github.com/repos/acme/state/issues?state=all&per_page=1",
  ]);
  assert.equal(auth, `Bearer ${SECRET}`);
  assert.deepEqual(redirects, ["error", "error", "error", "error"], "a redirect is no, never followed (AICA-03-01)");
  assert.ok(!urls.some((u) => /\/user\b|collaborators/.test(u)), "never /user or the collaborators (F138-P4, F139-T2)");
});

test("F139-T1: a network error or an invalid repository is no, without a call", async () => {
  const urls: string[] = [];
  const failing = (async (url: string | URL) => {
    urls.push(String(url));
    throw new TypeError("fetch failed");
  }) as typeof fetch;
  assert.deepEqual(await verifyPermissions(SECRET, { state: "acme/state", code: "acme/app" }, failing), { metadata: false, issues: false, pulls: false, actions: false });
  urls.length = 0;
  for (const repos of [{ state: "../user", code: "acme/../../user" }, { state: "acme/.", code: "acme/.." }]) {
    assert.deepEqual(await verifyPermissions(SECRET, repos, failing), { metadata: false, issues: false, pulls: false, actions: false });
  }
  assert.equal(urls.length, 0);
  // GitHub allows dots inside a name and at its start (.github).
  await verifyPermissions(SECRET, { state: "acme/.github", code: "acme/a..b" }, failing);
  assert.equal(urls.length, 4);
});

test("F141-04: token set verifies every distinct pair of the registry, keeps the token when a permission is missing", async () => {
  const home = join(temp, "registry");
  const github = { state: "owner/state", code: "owner/code" };
  updateRegistry(() => [
    { id: projectKey("/a"), name: "a", root: "/a", addedAt: "2026-12-20T10:00:00Z", github },
    { id: projectKey("/b"), name: "b", root: "/b", addedAt: "2026-12-20T10:00:00Z", github },
    { id: projectKey("/c"), name: "c", root: "/c", addedAt: "2026-12-20T10:00:00Z" },
  ], home);
  const urls: string[] = [];
  const get = (async (url: string) => (urls.push(url), new Response(null, { status: url.includes("/actions/") ? 403 : 200 }))) as typeof fetch;
  const tool = fakeTool();
  const r = await capture(SET(), { chain: keychain("darwin", tool.run), input: async () => SECRET, home, get });
  assert.equal(r.code, 1);
  assert.equal(urls.length, 4, "one pair, one call per permission");
  assert.match(r.out, /owner\/state.*owner\/code/);
  assert.match(r.out, /actions: NO/);
  assert.equal(tool.items.get("github"), SECRET, "the token stays");
  assert.ok(!r.out.includes(SECRET) && !r.err.includes(SECRET));
  const all = (async () => new Response(null, { status: 200 })) as unknown as typeof fetch;
  assert.equal((await capture(SET(), { chain: keychain("darwin", fakeTool().run), input: async () => SECRET, home, get: all })).code, 0);
  const none = await capture(SET(), { chain: keychain("darwin", fakeTool().run), input: async () => SECRET, get: all });
  assert.equal(none.code, 0);
  assert.match(none.out, /projects github/);
});

test("AISA-08 (F141-03): token remove with only the expiry left removes it and says there was no token", async () => {
  const tool = fakeTool();
  const chain = keychain("darwin", tool.run)!;
  await chain.save("github.expires", inDays(30));
  const r = await capture(["remove", "github"], { chain });
  assert.equal(r.code, 1);
  assert.equal(tool.items.has("github.expires"), false);
});

test("VEGA-02: a token the keychain does not remove is a failure, not «no token», and its expiry stays (CLI and page)", async () => {
  const items = new Map<string, string>([["github", "x"], ["github.expires", inDays(30)]]);
  const chain = {
    asks: true,
    save: async () => true,
    read: async (id: string) => items.get(id),
    has: async (id: string) => items.has(id),
    remove: async (id: string) => id !== "github" && items.delete(id),
  };
  const r = await capture(["remove", "github"], { chain });
  assert.equal(r.code, 1);
  assert.equal(r.err.trim(), T.token.removeFailed);
  assert.equal(items.has("github.expires"), true);
  const { tokenRemove } = await import("./writes.ts");
  assert.deepEqual(await tokenRemove({ home: "/nowhere", chain, resolve: () => null }, { tool: "github" }), { status: 500, result: { ok: false, reason: "failed" } });
  assert.equal(items.has("github.expires"), true);
});

// ---- F142-03: the write token -------------------------------------------------------------------------------------------

/** Whether a call reads the secret of `account` (find-generic-password -w, or secret-tool lookup). */
const readsSecret = (c: { args: string[] }, account: string) =>
  ((c.args[0] === "find-generic-password" && c.args.includes("-w")) || c.args[0] === "lookup") && c.args.includes(account);

test("F142-03 W3, W4: on macOS github.write has no trusted application and is deleted and added, never updated with -U", async () => {
  const tool = fakeTool();
  const chain = keychain("darwin", tool.run)!;
  assert.equal(chain.asks, true);
  await chain.save("github", SECRET);
  assert.match(tool.calls[0]!.input, /^add-generic-password -U -s aigentrica -a github -X /, "the read token unchanged");
  tool.calls.length = 0;
  assert.equal(await chain.save("github.write", SECRET), true);
  assert.deepEqual(tool.calls[0]!.args, ["delete-generic-password", "-s", "aigentrica", "-a", "github.write"]);
  assert.match(tool.calls[1]!.input, /^add-generic-password -s aigentrica -a github\.write -T "" -X [0-9a-f]+\n$/);
  assert.ok(!tool.calls.some((c) => c.args.join(" ").includes(SECRET)));
  assert.equal(await chain.has("github.write"), true);
  assert.ok(!tool.calls.some((c) => readsSecret(c, "github.write")), "presence without -w: no dialog");
});

test("F142-03 W5, W7: token set, status and remove github.write never read its secret", async () => {
  const tool = fakeTool();
  const chain = keychain("darwin", tool.run);
  const set = await capture(["set", "github.write", "--expires", inDays(30)], { chain, input: async () => SECRET });
  assert.equal(set.code, 0);
  assert.equal(tool.items.get("github.write"), SECRET);
  assert.equal(tool.items.get("github.write.expires"), inDays(30));
  assert.ok(set.out.includes(T.token.savedWrite));
  assert.ok(!set.out.includes(T.token.noSecondGesture), "macOS asks: no Linux warning");
  const status = await capture(["status"], { chain });
  assert.ok(status.out.includes(`github: ${T.token.absent}\n`));
  assert.ok(status.out.includes(`github.write: ${T.token.present}`) && status.out.includes(inDays(30)));
  const removed = await capture(["remove", "github.write"], { chain });
  assert.equal(removed.code, 0);
  assert.equal(tool.items.size, 0);
  assert.ok(!tool.calls.some((c) => readsSecret(c, "github.write")), "no dialog from any command");
  assert.ok(![set, status, removed].some((r) => r.out.includes(SECRET) || r.err.includes(SECRET)));
});

test("F142-03 W6: the write token's expiry is required, within a year, and status warns before it", async () => {
  const tool = fakeTool();
  const chain = keychain("darwin", tool.run);
  assert.equal((await capture(["set", "github.write"], { chain, input: async () => SECRET })).code, 2);
  assert.equal((await capture(["set", "github.write", "--expires", inDays(400)], { chain, input: async () => SECRET })).code, 1);
  assert.equal(tool.items.size, 0);
  await capture(["set", "github.write", "--expires", inDays(3)], { chain, input: async () => SECRET });
  assert.match((await capture(["status"], { chain })).out, /token set github\.write --expires/);
});

test("F142-03 W11: on Linux token set github.write says the keychain does not ask before each read", async () => {
  const chain = keychain("linux", fakeTool().run, () => true)!;
  assert.equal(chain.asks, false);
  const r = await capture(["set", "github.write", "--expires", inDays(30)], { chain, input: async () => SECRET });
  assert.equal(r.code, 0);
  assert.ok(r.out.includes(T.token.noSecondGesture));
});

test("F142-03 W1, W5: token set github.write checks Metadata and Issues on the state repository only", async () => {
  const home = join(temp, "registry-write");
  updateRegistry(() => [
    { id: projectKey("/a"), name: "a", root: "/a", addedAt: "2026-12-20T10:00:00Z", github: { state: "owner/state", code: "owner/code" } },
    { id: projectKey("/b"), name: "b", root: "/b", addedAt: "2026-12-20T10:00:00Z", github: { state: "owner/state", code: "owner/other" } },
  ], home);
  const urls: string[] = [];
  const get = (async (url: string) => (urls.push(url), new Response(null, { status: url.includes("/issues") ? 403 : 200 }))) as typeof fetch;
  const r = await capture(["set", "github.write", "--expires", inDays(30)], { chain: keychain("darwin", fakeTool().run), input: async () => SECRET, home, get });
  assert.equal(r.code, 1);
  assert.equal(urls.length, 2, "one state repository, two permissions");
  assert.ok(urls.every((u) => u.includes("/repos/owner/state")));
  assert.match(r.out, /issues: NO/);
  assert.ok(r.out.includes(T.token.missingWrite));
});
