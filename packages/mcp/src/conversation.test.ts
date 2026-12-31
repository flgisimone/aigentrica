// F177-10: Claude Code's conversation for the Dev Room. The files are made up, in a temporary CLAUDE_CONFIG_DIR; the routes on
// a real panel in a temporary home, with a fake window for the pairing code. The marks (SECRET-…) are looked for wherever a
// text must not arrive (PRIV-177-01, 02, 03, 04, 05, 10).
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { listSessions, MAX_LINE, MAX_OUTPUT_BYTES, PAGE_ROWS, readMessages, readOutput, sessionFile, type Messages, type Row } from "./conversation.ts";
import type { ConversationView } from "./devroom-api.ts";
import { registerFolder } from "./panel-api.ts";
import { panelJsonPath, servePanel } from "./panel-process.ts";
import { MASKED } from "./secrets.ts";
import type { TerminalOptions } from "./terminal.ts";
import { parseProcesses } from "./terminal-host.ts";
import { claudeProjectDir } from "./usage.ts";

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "aigentrica-conversation-")));
after(() => rmSync(temp, { recursive: true, force: true }));
process.env.CLAUDE_CONFIG_DIR = join(temp, "claude");
const running = join(temp, "claude", "sessions");
mkdirSync(running, { recursive: true });

let n = 0;
/** A home with a folder above («work») and two projects in it. */
function place() {
  const home = join(temp, `home${++n}`);
  const work = join(home, "work");
  const root = join(work, "shop");
  const other = join(work, "blog");
  for (const dir of [root, other]) mkdirSync(dir, { recursive: true });
  return { home, work, root, other };
}
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const TIME = "2026-12-30T10:00:00.000Z";
type Line = Record<string, unknown>;
const user = (content: unknown, more: Line = {}): Line => ({ type: "user", message: { role: "user", content }, timestamp: TIME, ...more });
const claude = (...content: Line[]): Line => ({ type: "assistant", message: { role: "assistant", content }, timestamp: TIME });
const said = (text: string) => claude({ type: "text", text });
const uses = (id: string, name: string, input: Line) => claude({ type: "tool_use", id, name, input });
const result = (id: string, content: unknown, more: Line = {}, block: Line = {}) => user([{ type: "tool_result", tool_use_id: id, content, ...block }], more);
const jsonl = (lines: Line[]) => lines.map((l) => `${JSON.stringify(l)}\n`).join("");

/** A session's file, started in `cwd`; `minutesAgo` its last change. */
function session(cwd: string, lines: Line[], minutesAgo = 0, id = uuid()) {
  const dir = claudeProjectDir(cwd);
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${id}.jsonl`);
  writeFileSync(path, jsonl([{ type: "mode" }, { type: "attachment", cwd, attachment: { type: "date" } }, ...lines]));
  const at = new Date(Date.now() - minutesAgo * 60_000);
  utimesSync(path, at, at);
  return { id, path };
}
const kinds = (rows: Row[]) => rows.map((r) => r.kind);
const read = async (path: string, root: string, from = {}) => (await readMessages(path, root, from)) as Messages;

test("a closed list: messages, answers, tools and their outcome; everything else stays in the file (PRIV-177-01, 03, 04)", async () => {
  const { root } = place();
  const image = { type: "image", source: { type: "base64", data: "SECRET-image" } };
  const { path } = session(root, [
    user("Add the voucher", { origin: { kind: "human" } }),
    claude({ type: "thinking", thinking: "SECRET-thinking" }),
    said("I look at the total."),
    uses("t1", "Read", { file_path: join(root, "src", "total.ts"), extra: "SECRET-input" }),
    result("t1", "SECRET-output"),
    uses("t2", "Edit", { file_path: join(root, "src", "total.ts"), old_string: "SECRET-old", new_string: "SECRET-new" }),
    result("t2", "ok", { toolUseResult: { structuredPatch: [{ lines: [" a", "+b", "+c", "-d"] }], originalFile: "SECRET-original" } }),
    uses("t3", "Write", { file_path: join(root, "new.ts"), content: "SECRET-content" }),
    result("t3", "ok", { toolUseResult: { type: "create", content: "one\ntwo\n", structuredPatch: [] } }),
    uses("t4", "Bash", { command: "npm test", description: "Runs the tests" }),
    result("t4", "SECRET-failure", {}, { is_error: true }),
    uses("t5", "Agent", { subagent_type: "Explore", prompt: "SECRET-prompt", description: "Look around" }),
    user([{ type: "text", text: "See this" }, image, { type: "document", source: "SECRET-document" }]),
    user([image]),
    // Not the user's words, or not the conversation.
    user("SECRET-meta", { isMeta: true }),
    user("SECRET-side", { isSidechain: true }),
    user("SECRET-task", { origin: { kind: "task-notification" } }),
    user("[Request interrupted by user]"),
    user("<system-reminder>SECRET-reminder</system-reminder>"),
    { type: "system", subtype: "local_command", content: "SECRET-system" },
    { type: "api-request", body: "SECRET-request user" },
    { type: "last-prompt", lastPrompt: 'SECRET-prompt "user"' },
    { type: "something-new", message: { role: "user", content: "SECRET-unknown" } },
    { type: "attachment", attachment: { type: "queued_command", prompt: "SECRET-notice", origin: { kind: "task-notification" } } },
    { type: "attachment", attachment: { type: "queued_command", prompt: "SECRET-no-origin" } },
    { type: "attachment", attachment: { type: "hook_success", content: "SECRET-hook user" } },
    // Written while Claude was working, in both forms.
    { type: "attachment", timestamp: TIME, attachment: { type: "queued_command", prompt: "Also the expired one", origin: { kind: "human" } } },
    { type: "attachment", attachment: { type: "queued_command", prompt: [{ type: "text", text: "And this" }], origin: { kind: "human" } } },
    user("SECRET-summary", { isCompactSummary: true }),
  ]);
  const { rows, earlier, unknown } = await read(path, root);
  assert.equal(JSON.stringify(rows).includes("SECRET"), false, JSON.stringify(rows));
  assert.deepEqual([earlier, unknown], [false, false]);
  const plain = rows.map(({ at: _at, time: _time, ...row }) => row);
  assert.deepEqual(plain, [
    { kind: "user", text: "Add the voucher", attachments: 0 },
    { kind: "claude", text: "I look at the total." },
    { kind: "tool", id: "t1", name: "Read", what: "src/total.ts", description: "" },
    { kind: "result", id: "t1", ok: true, created: false, added: 0, removed: 0 },
    { kind: "tool", id: "t2", name: "Edit", what: "src/total.ts", description: "" },
    { kind: "result", id: "t2", ok: true, created: false, added: 2, removed: 1 },
    { kind: "tool", id: "t3", name: "Write", what: "new.ts", description: "" },
    { kind: "result", id: "t3", ok: true, created: true, added: 2, removed: 0 },
    { kind: "tool", id: "t4", name: "Bash", what: "npm test", description: "Runs the tests" },
    { kind: "result", id: "t4", ok: false, created: false, added: 0, removed: 0 },
    { kind: "tool", id: "t5", name: "Agent", what: "Explore", description: "Look around" },
    { kind: "user", text: "See this", attachments: 2 },
    { kind: "user", text: "", attachments: 1 },
    { kind: "user", text: "Also the expired one", attachments: 0 },
    { kind: "user", text: "And this", attachments: 0 },
    { kind: "compacted" },
  ]);
  assert.equal(rows[0]!.time, TIME);
});

test("the user's words without what Claude Code and the editor add to them; a slash command as it was typed", async () => {
  const { root } = place();
  const { path } = session(root, [
    user("<ide_opened_file>SECRET</ide_opened_file>Fix it<system-reminder>SECRET"),
    user("<command-message>x</command-message>\n<command-name>/plan</command-name>\n<command-args>the shop</command-args>"),
    user('<pasted_content id="1">pasted text</pasted_content>\nLook'),
    user("<bash-input>ls</bash-input>"),
    user("Keep <div> as it is"),
  ]);
  const { rows } = await read(path, root);
  assert.deepEqual(rows.map((r) => r.kind === "user" && r.text), ["Fix it", "/plan the shop", "pasted text\nLook", "ls", "Keep <div> as it is"]);
});

test("secrets are masked in messages, answers, commands and outputs; hidden characters show in commands (SEC-177-08, SEC-177-10)", async () => {
  const { root } = place();
  const token = `ghp_${"a".repeat(36)}`;
  const { path } = session(root, [
    user(`use ${token}`),
    said(`done with ${token}`),
    uses("t1", "Bash", { command: `curl -H ${token} \u{202E}x`, description: token }),
    result("t1", `\u{1b}[32mAPI_KEY=abc\u{1b}[0m ${token}\nfine`),
  ]);
  const { rows } = await read(path, root);
  assert.equal(JSON.stringify(rows).includes("ghp_"), false);
  assert.ok(rows[2]!.kind === "tool" && rows[2]!.what === `curl -H ${MASKED} ⟨U+202E⟩x`);
  assert.deepEqual(await readOutput(path, rows[3]!.at, "t1"), { text: `API_KEY=${MASKED} ${MASKED}\nfine`, cut: false });
});

test("an output comes only from its own line, for its own tool, and is cut at 20 KB (PRIV-177-02)", async () => {
  const { root } = place();
  const { path } = session(root, [uses("t1", "Bash", { command: "cat" }), result("t1", [{ type: "text", text: "è".repeat(MAX_OUTPUT_BYTES) }, { type: "image", source: "SECRET" }]), said("t1")]);
  const { rows } = await read(path, root);
  const at = rows[1]!.at;
  const output = await readOutput(path, at, "t1");
  assert.equal(output!.cut, true);
  assert.equal(output!.text, "è".repeat(MAX_OUTPUT_BYTES / 2));
  assert.equal(await readOutput(path, at, "t2"), null, "another tool");
  assert.equal(await readOutput(path, at + 1, "t1"), null, "not the start of a line");
  assert.equal(await readOutput(path, rows[2]!.at, "t1"), null, "another line");
  assert.equal(await readOutput(path, 1e12, "t1"), null, "past the end");
});

test("the page follows the file: only what is new, never half a line, all again when the file is shorter", async () => {
  const { root } = place();
  const { path } = session(root, [user("one")]);
  const first = await read(path, root);
  assert.deepEqual((await read(path, root, { after: first.end })).rows, []);
  const line = JSON.stringify(said("twò"));
  appendFileSync(path, line.slice(0, 20));
  const half = await read(path, root, { after: first.end });
  assert.deepEqual([half.rows, half.end], [[], first.end], "still being written");
  appendFileSync(path, `${line.slice(20)}\n`);
  const next = await read(path, root, { after: first.end });
  assert.deepEqual(kinds(next.rows), ["claude"]);
  assert.deepEqual((await read(path, root, { after: next.end })).rows, []);
  writeFileSync(path, jsonl([user("again")]));
  const again = await read(path, root, { after: next.end });
  assert.deepEqual([again.reset, kinds(again.rows)], [true, ["user"]]);
});

test("a long session: the last rows first, then the earlier ones, without gaps or repeats; the file is not read whole (SEC-177-09)", async () => {
  const { root } = place();
  const filler = { type: "api-request", body: "x".repeat(900_000) };
  const many = Array.from({ length: 450 }, (_, i) => user(`m${i}`));
  const { path } = session(root, [...many.slice(0, 200), ...Array.from({ length: 85 }, () => filler), ...many.slice(200)]);
  const from = performance.now();
  const last = await read(path, root);
  assert.ok(performance.now() - from < 2_000);
  assert.equal(last.rows.length, PAGE_ROWS);
  const texts = last.rows.map((r) => r.kind === "user" && r.text);
  let { start, earlier } = last;
  for (let i = 0; earlier && i < 20; i++) {
    const before = await read(path, root, { before: start });
    texts.unshift(...before.rows.map((r) => r.kind === "user" && r.text));
    assert.ok(before.start < start, "it always goes back");
    ({ start, earlier } = before);
  }
  assert.deepEqual(texts, many.map((_, i) => `m${i}`));
});

test("a line over 1 MB is skipped and said, with its tool if it is an output, also while following the file (SEC-177-09)", async () => {
  const { root } = place();
  const huge = "x".repeat(MAX_LINE * 3);
  const { path } = session(root, [user("before"), result("t1", huge), user(huge), { type: "attachment", attachment: { type: "queued_command", prompt: huge } }, user("after")]);
  const all = await read(path, root);
  assert.deepEqual(all.rows.map((r) => (r.kind === "skipped" ? `skipped ${r.id}` : r.kind)), ["user", "skipped t1", "skipped ", "user"]);
  assert.equal(await readOutput(path, all.rows[1]!.at, "t1"), null);
  // Longer than a read forward: gone past only once its end is written.
  const line = JSON.stringify(result("t2", "y".repeat(MAX_LINE * 5)));
  appendFileSync(path, line);
  assert.equal((await read(path, root, { after: all.end })).end, all.end);
  appendFileSync(path, `\n${JSON.stringify(user("last"))}\n`);
  const skipped = await read(path, root, { after: all.end });
  assert.deepEqual(skipped.rows.map((r) => (r.kind === "skipped" ? r.id : r.kind)), ["t2"]);
  assert.deepEqual(kinds((await read(path, root, { after: skipped.end })).rows), ["user"]);
});

test("a format not recognised is said; a session just started is not one", async () => {
  const { root } = place();
  const odd = session(root, Array.from({ length: 60 }, () => ({ kind: "message", from: "user", words: "x" })));
  assert.equal((await read(odd.path, root)).unknown, true);
  assert.equal((await read(session(root, []).path, root)).unknown, false);
  writeFileSync(odd.path, "not json\n{\n\u{0}\n");
  assert.deepEqual((await read(odd.path, root)).rows, []);
});

test("sessions: the project's own and those of a folder above, never another project's, the home's or one with the same folder name (PRIV-177-08, SEC-177-02)", async () => {
  const { home, work, root, other } = place();
  const own = session(root, [{ type: "ai-title", aiTitle: "Old" }, { type: "ai-title", aiTitle: "Voucher" }], 10);
  const above = session(work, [], 5);
  const stranger = session(other, [user("SECRET")]);
  const atHome = session(home, [user("SECRET")]);
  // «work-shop» has the same folder of Claude Code as «work/shop».
  const twin = session(join(home, "work-shop"), [user("SECRET")]);
  assert.equal(claudeProjectDir(join(home, "work-shop")), claudeProjectDir(root));
  const target = join(temp, "outside.jsonl");
  writeFileSync(target, jsonl([{ type: "x", cwd: root }]));
  const link = uuid();
  if (process.platform !== "win32") symlinkSync(target, join(claudeProjectDir(root), `${link}.jsonl`));
  const listed = await listSessions(root, home);
  assert.deepEqual(listed.map((s) => [s.id, s.title, s.above, s.open]), [[own.id, "Voucher", null, false], [above.id, null, work, false]], "the project's own first");
  assert.equal(await sessionFile(root, own.id, home), own.path);
  assert.equal(await sessionFile(root, above.id, home), above.path);
  for (const id of [stranger.id, atHome.id, twin.id, link, "../x", `../${own.id}`, own.path, ""]) assert.equal(await sessionFile(root, id, home), null, id);
});

test("sessions: the open ones first, from the files of the running ones, whose keys are never read; the user's title wins; at most 20", async () => {
  const { home, work, root } = place();
  const old = session(root, [{ type: "ai-title", aiTitle: "Given" }, { type: "custom-title", customTitle: "Chosen" }, { type: "ai-title", aiTitle: "Given again" }], 600);
  for (let i = 0; i < 25; i++) session(root, [], 10 + i);
  for (let i = 0; i < 25; i++) session(work, [], i);
  const gone = session(root, [], 1);
  writeFileSync(join(running, `${process.pid}.json`), JSON.stringify({ sessionId: old.id, cwd: root, status: "busy" }));
  writeFileSync(join(running, "999999999.json"), JSON.stringify({ sessionId: gone.id, status: "busy" }));
  writeFileSync(join(running, `${process.pid}.key`), JSON.stringify({ sessionId: gone.id, status: "busy" }));
  const listed = await listSessions(root, home);
  assert.deepEqual([listed.length, listed.filter((s) => !s.above).length], [20, 10], "half of the places for each");
  assert.deepEqual([listed[0]!.id, listed[0]!.title, listed[0]!.open, listed[0]!.working], [old.id, "Chosen", true, true]);
  assert.equal(listed.filter((s) => s.open).length, 1, "a process that has ended, and a key, do not count");
  writeFileSync(join(running, `${process.pid}.json`), "not json");
  assert.equal((await listSessions(root, home)).some((s) => s.open), false);
});

test("sessions: one is asking unless Claude Code says busy or idle, so the box never pastes over a permission request (SEC-177-27)", async () => {
  const { home, root } = place();
  const it = session(root, [], 1);
  const asking = async () => (await listSessions(root, home)).find((s) => s.id === it.id)!.asking;
  assert.equal(await asking(), false, "not open");
  for (const [status, expected] of [["busy", false], ["idle", false], ["waiting", true], ["new-state", true], [undefined, true]] as const) {
    writeFileSync(join(running, `${process.pid}.json`), JSON.stringify({ sessionId: it.id, status }));
    assert.equal(await asking(), expected, String(status));
  }
  rmSync(join(running, `${process.pid}.json`));
});

/** A panel with one project, its window's codes and requests with or without the pairing. */
async function panel(options: { terminal?: boolean; linux?: boolean; more?: Partial<TerminalOptions> } = {}) {
  const { home, root, other } = place();
  const free = createServer();
  await new Promise<void>((resolve) => free.listen(0, "127.0.0.1", resolve));
  const firstPort = (free.address() as AddressInfo).port;
  await new Promise((resolve) => free.close(resolve));
  const id = registerFolder(home, root).id!;
  const codes: string[] = [];
  const served = (await servePanel(home, { updateCheck: false, firstPort, terminal: options.terminal ?? true, terminalOptions: { shells: options.linux ? [] : [{ id: "zsh", name: "zsh", path: "/bin/zsh", args: [] }], showCode: (code) => codes.push(code), ...options.more } }))!;
  const { port } = served.info;
  const panelCookie = `aigentrica_panel_${port}=${(JSON.parse(readFileSync(panelJsonPath(home), "utf8")) as { url: string }).url.slice(-64)}`;
  let paired: Record<string, string> = {};
  const call = (method: string, path: string, body?: unknown, extra: Record<string, string> = paired) =>
    new Promise<{ status: number; headers: Record<string, unknown>; body: string }>((resolve, reject) => {
      const headers = { host: `127.0.0.1:${port}`, ...(method === "POST" ? { origin: `http://127.0.0.1:${port}`, "content-type": "application/json" } : {}), ...extra, cookie: [panelCookie, extra.cookie].filter(Boolean).join("; ") };
      const req = request({ host: "127.0.0.1", port, path, method, headers, agent: false }, (res) => {
        let text = "";
        res.on("data", (chunk) => (text += chunk));
        res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, body: text }));
      });
      req.on("error", reject);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
  const pair = async () => {
    await call("POST", "/api/terminal/pair", {});
    const done = await call("POST", "/api/terminal/pair/confirm", { code: codes.at(-1) });
    paired = { cookie: String(done.headers["set-cookie"]).split(";")[0]!, "x-aigentrica-terminal": (JSON.parse(done.body) as { key: string }).key };
  };
  const setting = (conversation: boolean) => call("POST", "/api/projects/settings", { project: id, conversation });
  return { home, root, other, id, served, panelCookie, call, pair, setting, paired: () => paired };
}

test("routes: only a paired page of this origin, and where there is no terminal they say why (SEC-177-01)", async () => {
  const p = await panel();
  const { id } = session(p.root, [user("SECRET")]);
  await p.setting(true);
  const paths = ["conversation", `messages?session=${id}`, `output?session=${id}&at=0&id=t1`, "nothing"].map((path) => `/api/devroom/${path}${path.includes("?") ? "&" : "?"}project=${p.id}`);
  for (const path of paths) assert.equal((await p.call("GET", path)).status, 403, `${path}: with the panel's cookie alone`);
  await p.pair();
  const both = p.paired();
  for (const path of paths) {
    assert.equal((await p.call("GET", path, undefined, { cookie: both.cookie! })).status, 403, `${path}: without the page's key`);
    assert.equal((await p.call("GET", `${path}&key=${both["x-aigentrica-terminal"]}`, undefined, { cookie: both.cookie! })).status, 403, `${path}: the key in the address`);
    assert.equal((await p.call("GET", path, undefined, { ...both, "sec-fetch-site": "same-site" })).status, 403, `${path}: from another port`);
  }
  assert.equal((await p.call("GET", paths[0]!)).status, 200);
  assert.equal((await p.call("GET", paths[3]!)).status, 404);
  assert.equal((await p.call("POST", paths[0]!, {})).status, 404, "read only");
  await p.served.close();
  for (const options of [{ terminal: false }, { linux: true }]) {
    const none = await panel(options);
    const reply = await none.call("GET", `/api/devroom/conversation?project=${none.id}`);
    assert.deepEqual([reply.status, reply.body.length > 20], [409, true]);
    await none.served.close();
  }
});

test("routes: nothing is read until the user turns the conversation on, for that project alone (PRIV-177-06)", async () => {
  const p = await panel();
  const { id, path } = session(p.root, [user("SECRET-text"), uses("t1", "Bash", { command: "ls" }), result("t1", "listed")]);
  const { id: second } = registerFolder(p.home, p.other);
  await p.pair();
  const get = async (route: string, project = p.id) => {
    const reply = await p.call("GET", `/api/devroom/${route}${route.includes("?") ? "&" : "?"}project=${project}`);
    return { status: reply.status, body: reply.body, json: reply.status === 200 ? (JSON.parse(reply.body) as unknown) : null };
  };
  assert.deepEqual((await get("conversation")).json, { on: null, sessions: [] });
  assert.equal((await get(`messages?session=${id}`)).status, 403);
  assert.equal((await get(`output?session=${id}&at=0&id=t1`)).status, 403);
  assert.equal((await p.setting(true)).status, 200);
  const view = (await get("conversation")).json as ConversationView;
  assert.deepEqual([view.on, view.sessions.map((s) => s.id)], [true, [id]]);
  const { rows, end } = (await get(`messages?session=${id}`)).json as Messages;
  assert.deepEqual(kinds(rows), ["user", "tool", "result"]);
  assert.deepEqual(((await get(`messages?session=${id}&after=${end}`)).json as Messages).rows, []);
  assert.deepEqual((await get(`output?session=${id}&at=${rows[2]!.at}&id=t1`)).json, { text: "listed", cut: false });
  // Ids only, and only of this project.
  for (const wrong of ["messages", `messages?session=${id}&after=-1`, `messages?session=${id}&after=x`, `output?session=${id}&at=0`]) assert.equal((await get(wrong)).status, 400, wrong);
  assert.equal((await get(`messages?session=${encodeURIComponent(path)}`)).status, 400, "a path");
  for (const wrong of [`messages?session=${uuid()}`, `messages?session=..%2F${id}`]) assert.equal((await get(wrong)).status, 404, wrong);
  assert.equal((await get("conversation", "f".repeat(32))).status, 404);
  assert.deepEqual((await get("conversation", second)).json, { on: null, sessions: [] }, "the other project is as it was");
  assert.equal((await get(`messages?session=${id}`, second)).status, 403);
  await p.setting(false);
  assert.deepEqual((await get("conversation")).json, { on: false, sessions: [] });
  assert.equal((await get(`messages?session=${id}`)).status, 403, "off from the next request");
  assert.equal((await p.call("POST", "/api/projects/settings", { project: p.id, conversation: null })).status, 400);
  // PRIV-177-05: no copy of the texts in AIgentrica's folder.
  const kept = readdirSync(join(p.home, ".aigentrica"), { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => readFileSync(join(f.parentPath, f.name), "utf8"));
  assert.ok(kept.length > 0);
  assert.equal(kept.some((text) => text.includes("SECRET") || text.includes(id)), false);
  await p.served.close();
});

/** Opens a terminal of the panel for its project, as the page does. */
async function openTerminal(p: Awaited<ReturnType<typeof panel>>, shell: string): Promise<{ terminal: string; close: () => void }> {
  const stream = request({ host: "127.0.0.1", port: p.served.info.port, path: `/api/terminal/stream?key=${p.paired()["x-aigentrica-terminal"]}`, headers: { host: `127.0.0.1:${p.served.info.port}`, cookie: `${p.panelCookie}; ${p.paired().cookie}` } });
  const hello = await new Promise<string>((resolve, reject) => stream.on("response", (res) => res.once("data", (chunk) => resolve(String(chunk)))).on("error", reject).end());
  const opened = await p.call("POST", "/api/terminal/open", { stream: /"stream":"(\w+)"/.exec(hello)![1], shell, cols: 80, rows: 24, project: p.id });
  assert.equal(opened.status, 201, opened.body);
  return { terminal: (JSON.parse(opened.body) as { id: string }).id, close: () => stream.destroy() };
}

test("F177-15: an open session says which terminal of the panel it runs in, and nothing when it is elsewhere or suspended", async () => {
  const written: string[] = [];
  let reads = 0;
  let table = `7 1 7 ${process.pid}\n${process.pid} 7 ${process.pid} ${process.pid}`;
  const pty = { pid: 7, onData() {}, onExit() {}, write: (data: string) => written.push(data), resize() {}, kill() {}, pause() {}, resume() {} };
  const p = await panel({ more: { platform: "darwin", killMs: 1, loadPty: async () => ({ spawn: () => pty }), processes: async () => (reads++, parseProcesses(table)) } });
  const { id } = session(p.root, [user("hello")]);
  session(p.root, [], 10);
  writeFileSync(join(running, `${process.pid}.json`), JSON.stringify({ sessionId: id, status: "idle" }));
  await p.setting(true);
  await p.pair();
  const terminals = async () => (JSON.parse((await p.call("GET", `/api/devroom/conversation?project=${p.id}`)).body) as ConversationView).sessions.map((s) => s.terminal);
  assert.deepEqual([await terminals(), reads], [[null, null], 0], "without terminals the processes are not read");
  const { terminal, close } = await openTerminal(p, "zsh");
  assert.deepEqual(await terminals(), [terminal, null]);
  table = `7 1 7 7\n${process.pid} 7 ${process.pid} 7`;
  assert.deepEqual(await terminals(), [null, null], "suspended: read again each time");
  assert.deepEqual(written, [], "nothing is written in the terminal");
  close();
  rmSync(join(running, `${process.pid}.json`));
  await p.served.close();
});

test("F177-R2: on Windows a list of processes that could not be read is asked again, one that was is kept", async () => {
  let reads = 0;
  const pty = { pid: 7, onData() {}, onExit() {}, write() {}, resize() {}, kill() {}, pause() {}, resume() {} };
  const lists = ["", `7 1\n${process.pid} 7`];
  const p = await panel({ more: { platform: "win32", shells: [{ id: "powershell", name: "Windows PowerShell", path: "powershell.exe", args: [] }], killMs: 1, loadPty: async () => ({ spawn: () => pty }), processes: async () => parseProcesses(lists[reads++]!) } });
  const { id } = session(p.root, [user("hello")]);
  writeFileSync(join(running, `${process.pid}.json`), JSON.stringify({ sessionId: id, status: "idle" }));
  await p.setting(true);
  await p.pair();
  const { terminal, close } = await openTerminal(p, "powershell");
  const hosted = async () => (JSON.parse((await p.call("GET", `/api/devroom/conversation?project=${p.id}`)).body) as ConversationView).sessions.map((s) => s.terminal);
  assert.deepEqual([await hosted(), await hosted(), await hosted(), reads], [[null], [terminal], [terminal], 2]);
  close();
  rmSync(join(running, `${process.pid}.json`));
  await p.served.close();
});

test("PRIV-177-10: only the Dev Room's routes import the conversation, and only the panel's process imports them", () => {
  const importers = (module: string) =>
    readdirSync(import.meta.dirname)
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && readFileSync(join(import.meta.dirname, f), "utf8").includes(`"./${module}"`))
      .sort();
  assert.deepEqual(importers("conversation.ts"), ["devroom-api.ts"]);
  assert.deepEqual(importers("devroom-api.ts"), ["panel-process.ts"]);
  assert.deepEqual(importers("project-tree.ts"), ["devroom-api.ts"]);
  assert.deepEqual(importers("first-push.ts"), ["panel-process.ts"], "F177-07: no tool of the agents creates or sends a project");
});
