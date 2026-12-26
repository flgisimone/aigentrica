import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadCatalog } from "./catalog.ts";
import { agentText, findAgent, selectSquad } from "./prompt.ts";

const SERVER = fileURLToPath(new URL("./server.ts", import.meta.url));
// An empty home: no user configuration, language from the flag.
const HOME = mkdtempSync(join(tmpdir(), "aigentrica-cli-"));
const run = (...args: string[]) =>
  spawnSync(process.execPath, [SERVER, ...args, "--lang", "it"], { encoding: "utf8", env: { ...process.env, HOME, USERPROFILE: HOME } });

test("list: all departments or just one, acronym in lowercase; unknown department: 1", () => {
  const all = run("list");
  assert.equal(all.status, 0, all.stderr);
  for (const code of ["AIBPD", "AICA", "AIPCA", "AISA", "AIWDA"]) assert.match(all.stdout, new RegExp(`^## ${code} — `, "m"));
  const one = run("list", "aisa");
  assert.equal(one.status, 0);
  assert.match(one.stdout, /^## AISA — /m);
  assert.doesNotMatch(one.stdout, /^## AICA/m);
  const bad = run("list", "xyz");
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /Reparto sconosciuto: xyz/);
  assert.equal(bad.stdout, "");
});

test("agent: the same text as the tool, with full rules, task at the end and without rating or report", () => {
  const found = findAgent(selectSquad(loadCatalog("it")), "AISA-12")!;
  const plain = run("agent", "aisa-12");
  assert.equal(plain.status, 0, plain.stderr);
  assert.equal(plain.stdout, agentText(found));
  const withTask = run("agent", "AISA-12", "--task", "rivedi il diff");
  assert.equal(withTask.stdout, agentText(found, "rivedi il diff"));
  assert.doesNotMatch(withTask.stdout, /rate_agent|report/);
  const missing = run("agent", "aisa-99");
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /Agente non trovato/);
});

test("library: the requested cards or, without cards, the index; unknown card gives 1, wrong arguments 2", () => {
  const card = loadCatalog("it").find((d) => d.code === "AICA")!.library[0]!;
  const ok = run("library", "aica-02", card.id);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, new RegExp(`^# ${card.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  assert.doesNotMatch(ok.stdout, /https?:\/\//);
  const unknown = run("library", "aica-02", "xyz");
  assert.equal(unknown.status, 1);
  assert.match(unknown.stderr, /xyz/);
  const index = run("library", "aica-02");
  assert.equal(index.status, 0, index.stderr);
  assert.match(index.stdout, new RegExp(`^- ${card.id}`, "m"));
  for (const args of [["library"], ["agent"], ["agent", "aisa-12", "extra"], ["list", "aisa", "aica"], ["list", "--task", "x"]]) {
    const wrong = run(...args);
    assert.equal(wrong.status, 2, args.join(" "));
    assert.match(wrong.stderr, /^Uso: aigentrica-mcp list/);
  }
});

test("F145-04: the commands load only their own module, never the MCP SDK", () => {
  // Resolving the SDK stops the process: what a command does not use is not even looked for.
  const hook = `import { registerHooks } from "node:module"; registerHooks({ resolve(name, context, next) { if (name.startsWith("@modelcontextprotocol/")) throw new Error("SDK loaded"); return next(name, context); } });`;
  const guarded = (...args: string[]) =>
    spawnSync(process.execPath, ["--import", `data:text/javascript,${encodeURIComponent(hook)}`, SERVER, ...args, "--lang", "it"], { cwd: HOME, input: "", encoding: "utf8", env: { ...process.env, HOME, USERPROFILE: HOME } });
  // Every command, also only to refuse its arguments: the modules import each other in a circle, and each command enters
  // the circle at a different point.
  const commands: [number, ...string[]][] = [
    [0, "list"], [0, "agent", "aisa-01"], [0, "library", "aisa-01"], [0, "check", "--hook"], [0, "projects", "list"], [0, "history"], [0, "status"],
    [1, "init", "a", "b"], [1, "reminder", "a", "b"], [1, "add", "--no"], [1, "install", "--local"], [1, "update"],
    [2, "eval"], [2, "token"], [2, "doctor", "--no"], [2, "backup", "--no"], [2, "panel", "a", "b"], [2, "migrate", "a", "b"], [2, "installer", "--no"],
  ];
  for (const [status, ...args] of commands) {
    const run = guarded(...args);
    assert.equal(run.status, status, `${args.join(" ")}: ${run.stderr}`);
    assert.doesNotMatch(run.stderr, /SDK loaded|ReferenceError/);
  }
  const names = [...readFileSync(SERVER, "utf8").matchAll(/^ {2}\["(\w+)", async/gm)].map((m) => m[1]);
  assert.deepEqual(commands.map(([, name]) => name).sort(), names.sort(), "every command of server.ts is here");
  // The guard sees the SDK where it is used: the server itself.
  assert.match(guarded("--no-panel", "--no-update-check").stderr, /SDK loaded/);
});
