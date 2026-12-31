// Tests of `init` (F18): files of the new project, placeholders, subagents with the project name (with --subagents, F34), conflicts and git.
// The command runs as npx launches it: server.ts with «init», from a temporary folder.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, join, relative, sep } from "node:path";
import { after, test } from "node:test";
import { AGENTS_DIR, subagentsDir } from "./catalog.ts";
import { CONFIRM_RULES, DENY_RULES, existingFiles, newProjectFiles, projectFiles, reminderCommand, STOP_COMMAND, subagentProject, tokensaveNext } from "./init.ts";
import { checkProject } from "./check.ts";
import { readPlan } from "./project.ts";
import { VERSION } from "./prompt.ts";
import { TEXTS } from "./texts/index.ts";

const tmp = mkdtempSync(join(tmpdir(), "aigentrica-init-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

const server = join(import.meta.dirname, "server.ts");
// F150-09: init registers the project in ~/.aigentrica, so every run has a temporary home, never the real one.
const testHome = join(tmp, "home");
mkdirSync(testHome);
const identity = { GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t", HOME: testHome, USERPROFILE: testHome };
const init = (...args: string[]) =>
  spawnSync(process.execPath, [server, "init", "--lang", "it", ...args], { cwd: tmp, encoding: "utf8", env: { ...process.env, ...identity } });

test("AIgentrica's subagents name the project only once, in the sentence that init replaces", () => {
  const files = [...projectFiles({ name: "X", date: "2026-01-01", lang: "it", subagents: true }).keys()].filter((file) => file.startsWith(".claude/agents/"));
  assert.equal(files.length, 56);
  for (const file of files) assert.equal(readFileSync(join(subagentsDir("it"), file.slice(".claude/agents/".length)), "utf8").split(subagentProject("it")).length, 2, file);
});

test("project files: starter, the package's agents/ and subagents, without placeholders nor .mcp.json (F150-07)", () => {
  const files = projectFiles({ name: "Prova App", date: "2026-01-01", lang: "it", subagents: true });
  // Role files, library cards and the departments' sources.json (F25).
  const agents = readdirSync(AGENTS_DIR, { recursive: true }).filter((f) => /\.md$|(^|[\\/])sources\.json$/.test(String(f))).length;
  assert.equal([...files.keys()].filter((file) => file.startsWith("agents/")).length, agents);
  assert.ok(files.has(".gitignore") && !files.has("gitignore"));
  assert.match(files.get("AGENTS.md")!, /passa `graph_root` con il percorso assoluto della cartella di questo progetto, oppure/);
  assert.match(files.get("plan/README.md")!, /^# Piano di Prova App/);
  assert.match(files.get("CONVENTIONS.md")!, /### 2\.6 Fasi e backlog/);
  assert.match(files.get(".claude/agents/software/sw-cto.md")!, /del progetto Prova App\./);
  assert.ok(!files.has(".mcp.json"), "F150-07: the server is registered for the user, not in the project");
  assert.ok(![...files.values()].some((text) => text.includes(`@aigentrica/mcp@${VERSION}`)), "no version of AIgentrica in the project");
  assert.match(files.get("AGENTS.md")!, /rispondi all'utente in italiano/i, "F87-03");
  for (const [file, text] of files) {
    assert.doesNotMatch(text, /\{\{(PROJECT_|GRAPH_|DATE)/, file);
    if (file.startsWith(".claude/")) assert.doesNotMatch(text, /progetto AIgentrica/, file);
  }
});

test("subagents only with --subagents (F34-05): with the flag they load their agent from the server first", () => {
  assert.ok(![...projectFiles({ name: "X", date: "2026-01-01", lang: "it" }).keys()].some((file) => file.startsWith(".claude/agents/")));
  for (const lang of ["it", "en"] as const) {
    const files = [...projectFiles({ name: "X", date: "2026-01-01", lang, subagents: true })].filter(([file]) => file.startsWith(".claude/agents/"));
    assert.equal(files.length, 56, lang);
    for (const [file, text] of files) {
      assert.match(text, /^tools: .+, mcp__aigentrica__agent, mcp__aigentrica__library, mcp__aigentrica__report$/m, file);
      assert.match(text, /^---\n[\s\S]+?\n---\n\n(Primo passo|First step): .+`mcp__aigentrica__agent`.+`A[A-Z]+-\d{2}`.+\n\n\S/, file);
      // F41-03: a subagent has its own context, so it always asks for the full rules.
      assert.match(text, /^(Primo passo|First step): .+`A[A-Z]+-\d{2}`, `full_rules` true /m, file);
    }
    const cto = new Map(files).get(".claude/agents/software/sw-cto.md")!;
    assert.match(cto, /id `AISA-01`/);
  }
});

test("init creates the project with git on main and develop, and the panel reads its plan", () => {
  const result = init("nuovo", "--name", "Nuovo");
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(readdirSync(join(tmp, "nuovo", ".claude")), ["settings.json"], "without --subagents only the reminder in .claude/");
  assert.equal(init("con-subagent", "--subagents").status, 0);
  assert.equal(readdirSync(join(tmp, "con-subagent", ".claude", "agents"), { recursive: true }).filter((f) => String(f).endsWith(".md")).length, 56);
  assert.match(result.stdout, /Progetto «Nuovo» creato/);
  const dir = join(tmp, "nuovo");
  const git = (...args: string[]) => spawnSync("git", args, { cwd: dir, encoding: "utf8" }).stdout.trim();
  assert.equal(git("branch", "--show-current"), "develop");
  assert.equal(git("log", "--format=%s", "main"), "Progetto creato con @aigentrica/mcp init");
  assert.equal(git("status", "--porcelain"), "");
  const plan = readPlan(realpathSync(dir));
  assert.deepEqual(checkProject(realpathSync(dir)), []);
  assert.equal(plan.phases[0]?.id, "F0");
});

test("with a file already there init writes nothing and says which", () => {
  const dir = join(tmp, "occupato");
  const first = init("occupato");
  assert.equal(first.status, 0, first.stderr);
  rmSync(join(dir, "plan"), { recursive: true });
  writeFileSync(join(dir, "nota.txt"), "");
  const second = init("occupato");
  assert.equal(second.status, 1);
  assert.match(second.stderr, /nessun file scritto, esistono già: .*AGENTS\.md/);
  assert.throws(() => readdirSync(join(dir, "plan")));
});

test("invalid arguments: two folders, empty name", () => {
  assert.match(init("a", "b").stderr, /uso: aigentrica-mcp init/);
  assert.match(init("c", "--name", " ").stderr, /--name/);
});

test("init in English (F32): starter and subagents from starter/en/, agents/ whole, the same files as Italian", () => {
  const it = projectFiles({ name: "X", date: "2026-01-01", lang: "it", subagents: true });
  const en = projectFiles({ name: "Test App", date: "2026-01-01", lang: "en", subagents: true });
  assert.deepEqual([...en.keys()].sort(), [...it.keys()].sort(), "stessi percorsi nelle due lingue");
  assert.ok(![...it.keys()].some((file) => file.startsWith("en/")), "l'italiano non copia starter/en/");
  assert.match(en.get("AGENTS.md")!, /^# Rules for agents/);
  assert.match(en.get("AGENTS.md")!, /pass `graph_root` with the absolute path of this project's folder, or/);
  assert.match(en.get("CONVENTIONS.md")!, /### 2\.6 Phases and backlog/);
  assert.match(en.get("plan/README.md")!, /^# Plan of Test App/);
  assert.match(en.get(".claude/agents/software/sw-cto.md")!, /of the Test App project\..*`agents\/ai_software_agency\/en\/01-/s);
  for (const [file, text] of en) {
    assert.doesNotMatch(text, /\{\{(PROJECT_|GRAPH_|DATE)/, file);
    if (file.startsWith(".claude/")) assert.doesNotMatch(text, /AIgentrica project/, file);
  }
  const dir = join(AGENTS_DIR, "..", "starter", "en", ".claude", "agents");
  for (const file of readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith(".md"))) {
    assert.equal(readFileSync(join(dir, file), "utf8").split(subagentProject("en")).length, 2, file);
  }
});

test("init --lang en: the panel reads the English plan without problems", () => {
  const result = spawnSync(process.execPath, [server, "init", "--lang", "en", "english", "--name", "English"], { cwd: tmp, encoding: "utf8", env: { ...process.env, ...identity } });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Project «English» created/);
  const plan = readPlan(realpathSync(join(tmp, "english")));
  assert.deepEqual(checkProject(realpathSync(join(tmp, "english"))), []);
  assert.equal(plan.phases[0]?.id, "F0");
  assert.equal(plan.openPhase?.tasks.length, 7);
  assert.equal(plan.openPhase?.goal.startsWith("a project that starts"), true);
  const english = join(tmp, "english");
  assert.ok(!existsSync(join(english, ".mcp.json")));
  assert.match(readFileSync(join(english, "AGENTS.md"), "utf8"), /answer the user in English/i);
});

test("init without --lang (F87-03): no terminal, so an error that asks for it and nothing written", () => {
  const result = spawnSync(process.execPath, [server, "init", "nolang"], { cwd: tmp, encoding: "utf8", input: "", env: { ...process.env, ...identity, LANG: "it_IT.UTF-8" } });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /--lang it (o|or) --lang en/);
  assert.equal(existsSync(join(tmp, "nolang")), false);
  assert.equal(spawnSync(process.execPath, [server, "init", "bad", "--lang", "fr"], { cwd: tmp, encoding: "utf8", env: { ...process.env, ...identity } }).status, 1);
});

test("init --existing (F35): writes only the missing files, skips the others and lists them, no commit", () => {
  const dir = join(tmp, "avviato");
  mkdirSync(join(dir, "agents", "mio"), { recursive: true });
  writeFileSync(join(dir, "CLAUDE.md"), "# Regole mie\n");
  writeFileSync(join(dir, ".gitignore"), "node_modules\n");
  writeFileSync(join(dir, "agents", "mio", "README.md"), "mio\n");
  spawnSync("git", ["init", "-q", "-b", "main"], { cwd: dir });
  const result = init("avviato", "--existing");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Regole di AIgentrica aggiunte a «avviato»/);
  assert.match(result.stdout, /Saltati perché esistono già: .*CLAUDE\.md/);
  assert.match(result.stdout, /aggiungi una riga «@AGENTS\.md»/);
  assert.match(result.stdout, /git: nessun commit/);
  assert.equal(readFileSync(join(dir, "CLAUDE.md"), "utf8"), "# Regole mie\n", "file dell'utente intatti");
  assert.equal(readFileSync(join(dir, ".gitignore"), "utf8"), "node_modules\n");
  assert.match(readFileSync(join(dir, "AGENTS.md"), "utf8"), /^# Regole per gli agenti/);
  // No technical base of a new project.
  for (const file of [".github", ".nvmrc", ".env.example", join("plan", "00-base.md")]) assert.throws(() => readFileSync(join(dir, file)), file);
  assert.equal(spawnSync("git", ["log"], { cwd: dir, encoding: "utf8" }).status, 128, "nessun commit");
  const plan = readPlan(realpathSync(dir));
  assert.deepEqual(checkProject(realpathSync(dir)), []);
  assert.deepEqual(plan.phases, []);
  assert.match(plan.notice!, /non ha ancora fasi/);
  assert.match(readFileSync(join(dir, "plan", "README.md"), "utf8"), /`aigentrica-mcp init --existing`[\s\S]+Nessuna fase ancora/);
  // A second time it writes nothing and does not stop.
  const again = init("avviato", "--existing");
  assert.equal(again.status, 0, again.stderr);
  assert.match(again.stdout, /0 file nuovi/);
  assert.match(again.stdout, /agents\/ \(\d+\)/, "the agents/ files counted per folder");
});

test("init --existing in English: plan without phases with the same hint", () => {
  for (const lang of ["it", "en"] as const) {
    const files = existingFiles(projectFiles({ name: "X", date: "2026-01-01", lang }), lang);
    const plan = files.get("plan/README.md")!;
    assert.doesNotMatch(plan, /^\| F0 \|/m, lang);
    assert.doesNotMatch(plan, /^(Ordine|Order): F0/m, lang);
    assert.match(plan, /`aigentrica-mcp init --existing`/, lang);
    // F150-12: the project's own texts name neither .mcp.json nor `npx … init`, which init no longer writes nor needs.
    for (const [file, text] of files) if (!file.startsWith("agents/")) assert.doesNotMatch(text, /\.mcp\.json|npx (-y )?@aigentrica\/mcp(@\S+)? init/, `${lang} ${file}`);
    assert.ok(!files.has("plan/00-base.md") && !files.has(".nvmrc") && !files.has(".mcp.json"), lang);
  }
});

test("reminder (F39-01): UserPromptSubmit hook in .claude/settings.json, which prints the language line; --no-reminder removes it", () => {
  for (const lang of ["it", "en"] as const) {
    const settings = JSON.parse(projectFiles({ name: "X", date: "2026-01-01", lang }).get(".claude/settings.json")!);
    const command: string = settings.hooks.UserPromptSubmit[0].hooks[0].command;
    assert.equal(settings.hooks.UserPromptSubmit[0].hooks[0].type, "command", lang);
    assert.match(command, /^node -e "console\.log\('[\x20-\x7e]+'\)"$/, `${lang}: solo ASCII, uguale in sh, PowerShell e cmd`);
    // The same command in a real shell prints the text, with the accents.
    const out = spawnSync(command, { shell: true, encoding: "utf8" });
    assert.equal(out.stdout.trim(), TEXTS[lang].init.reminder, lang);
  }
  assert.equal(JSON.parse(projectFiles({ name: "X", date: "2026-01-01", lang: "it", subagents: false, reminder: false }).get(".claude/settings.json")!).hooks.UserPromptSubmit, undefined);
  assert.throws(() => reminderCommand("l'agente"), /shell characters/);
  const result = init("senza-promemoria", "--no-reminder");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(readFileSync(join(tmp, "senza-promemoria", ".claude", "settings.json"), "utf8")).hooks.UserPromptSubmit, undefined);
});

test("reminder (F44-08): creates settings.json or adds the hook keeping the rest, only once; an unreadable file stays as it is", () => {
  const reminder = (dir: string, lang = "it") => spawnSync(process.execPath, [server, "reminder", dir, "--lang", lang], { cwd: tmp, encoding: "utf8" });
  const read = (dir: string) => JSON.parse(readFileSync(join(tmp, dir, ".claude", "settings.json"), "utf8"));
  const ours = (lang: "it" | "en") => reminderCommand(TEXTS[lang].init.reminder);

  mkdirSync(join(tmp, "rem-nuovo"));
  let result = reminder("rem-nuovo");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Promemoria aggiunto/);
  assert.deepEqual(read("rem-nuovo"), { hooks: { UserPromptSubmit: [{ hooks: [{ type: "command", command: ours("it") }] }] } });

  const other = { type: "command", command: "echo altro" };
  mkdirSync(join(tmp, "rem-pieno", ".claude"), { recursive: true });
  writeFileSync(join(tmp, "rem-pieno", ".claude", "settings.json"), JSON.stringify({ permissions: { allow: ["Bash(ls)"] }, hooks: { Stop: [{ hooks: [other] }], UserPromptSubmit: [{ hooks: [other] }] } }));
  assert.equal(reminder("rem-pieno").status, 0);
  result = reminder("rem-pieno", "en");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /already in/, "the Italian reminder counts for English too");
  assert.deepEqual(read("rem-pieno"), {
    permissions: { allow: ["Bash(ls)"] },
    hooks: { Stop: [{ hooks: [other] }], UserPromptSubmit: [{ hooks: [other] }, { hooks: [{ type: "command", command: ours("it") }] }] },
  });

  // Indentation, line endings and final newline of the file stay as they were: tab and CRLF without newline, 4 spaces with newline.
  mkdirSync(join(tmp, "rem-stile", ".claude"), { recursive: true });
  const style = join(tmp, "rem-stile", ".claude", "settings.json");
  for (const [indent, eol, end] of [["\t", "\r\n", ""], ["    ", "\n", "\n"]] as const) {
    writeFileSync(style, JSON.stringify({ permissions: { allow: [] } }, null, indent).replace(/\n/g, eol) + end);
    assert.equal(reminder("rem-stile").status, 0);
    const after = readFileSync(style, "utf8");
    const expected = { permissions: { allow: [] }, hooks: { UserPromptSubmit: [{ hooks: [{ type: "command", command: ours("it") }] }] } };
    assert.equal(after, JSON.stringify(expected, null, indent).replace(/\n/g, eol) + end, JSON.stringify(indent));
  }

  mkdirSync(join(tmp, "rem-rotto", ".claude"), { recursive: true });
  for (const text of ["{ rotto", "[]", '{"hooks": []}', '{"hooks": {"UserPromptSubmit": {}}}']) {
    writeFileSync(join(tmp, "rem-rotto", ".claude", "settings.json"), text);
    result = reminder("rem-rotto");
    assert.equal(result.status, 1, text);
    assert.match(result.stderr, /non l'ho toccato/, text);
    assert.equal(readFileSync(join(tmp, "rem-rotto", ".claude", "settings.json"), "utf8"), text);
  }
});

test("init --existing with .claude/settings.json already there: it does not add the reminder and says how to", () => {
  const dir = join(tmp, "con-impostazioni");
  mkdirSync(join(dir, ".claude"), { recursive: true });
  writeFileSync(join(dir, ".claude", "settings.json"), "{}\n");
  const result = init("con-impostazioni", "--existing");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Il promemoria non è stato aggiunto.+aigentrica-mcp reminder/);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, ".claude", "settings.json"), "utf8")), { permissions: { ask: CONFIRM_RULES, deny: DENY_RULES }, hooks: { Stop: [{ hooks: [{ type: "command", command: STOP_COMMAND, timeout: 30 }] }] } }, "only the confirmation and deny rules (F69-01, F142-04) and the Stop hook (F73-03)");
  const fresh = init("con-hook", "--existing");
  assert.doesNotMatch(fresh.stdout, /promemoria non è stato aggiunto/);
  assert.match(readFileSync(join(tmp, "con-hook", ".claude", "settings.json"), "utf8"), /UserPromptSubmit/);
});

test("confirmations (F69-01): permissions.ask with the irreversible actions in a new project; --no-confirm leaves them out", () => {
  for (const lang of ["it", "en"] as const) {
    const settings = JSON.parse(projectFiles({ name: "X", date: "2026-01-01", lang }).get(".claude/settings.json")!);
    assert.deepEqual(settings.permissions, { ask: CONFIRM_RULES, deny: DENY_RULES }, lang);
  }
  for (const rule of ["git push", "git merge", "gh pr merge", "npm publish", "vercel"]) assert.ok(CONFIRM_RULES.includes(`Bash(${rule}:*)`), rule);
  // F142-03 W10: the panel's files and the keychain tool's reads and changes; F142-06: secret-tool on Linux too.
  const home = "~/.aigentrica/" + "*".repeat(2); // written apart: scripts/language.test.ts reads a slash and a star as a comment
  for (const rule of [`Read(${home})`, `Edit(${home})`, ...["find-generic-password", "dump-keychain", "delete-generic-password", "add-generic-password", "-i"].map((c) => `Bash(security ${c}:*)`), ...["lookup", "search", "clear", "store"].map((c) => `Bash(secret-tool ${c}:*)`)])
    assert.ok(DENY_RULES.includes(rule), rule);
  const onlyReminder = JSON.parse(projectFiles({ name: "X", date: "2026-01-01", lang: "it", subagents: false, reminder: true, confirm: false }).get(".claude/settings.json")!);
  assert.equal(onlyReminder.permissions, undefined);
  assert.deepEqual(JSON.parse(projectFiles({ name: "X", date: "2026-01-01", lang: "it", subagents: false, reminder: false, confirm: true, stopCheck: false }).get(".claude/settings.json")!), { permissions: { ask: CONFIRM_RULES, deny: DENY_RULES } });
  assert.ok(!projectFiles({ name: "X", date: "2026-01-01", lang: "it", subagents: false, reminder: false, confirm: false, stopCheck: false }).has(".claude/settings.json"));
  assert.equal(init("senza-conferme", "--no-confirm").status, 0);
  assert.equal(JSON.parse(readFileSync(join(tmp, "senza-conferme", ".claude", "settings.json"), "utf8")).permissions, undefined);
});

test("confirmations (F69-01): init --existing merges the missing rules into settings.json, keeping the rest and its style", () => {
  const file = (dir: string) => join(tmp, dir, ".claude", "settings.json");
  const prepare = (dir: string, text: string) => {
    mkdirSync(join(tmp, dir, ".claude"), { recursive: true });
    writeFileSync(file(dir), text);
  };
  const before = { permissions: { allow: ["Bash(ls)"], ask: ["Bash(git push:*)", "Bash(rm:*)"], deny: ["Read(.env)"] }, hooks: { Stop: [] } };
  prepare("conf-pieno", JSON.stringify(before, null, "\t").replace(/\n/g, "\r\n"));
  let result = init("conf-pieno", "--existing");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, new RegExp(`aggiunte ${4 + DENY_RULES.length} regole`));
  const expected = { ...before, permissions: { ...before.permissions, ask: ["Bash(git push:*)", "Bash(rm:*)", ...CONFIRM_RULES.slice(1)], deny: ["Read(.env)", ...DENY_RULES] }, hooks: { Stop: [{ hooks: [{ type: "command", command: STOP_COMMAND, timeout: 30 }] }] } };
  assert.equal(readFileSync(file("conf-pieno"), "utf8"), JSON.stringify(expected, null, "\t").replace(/\n/g, "\r\n"), "same indentation and line endings, no final newline added");
  // A second run finds them all and changes nothing.
  result = init("conf-pieno", "--existing");
  assert.match(result.stdout, /già in \.claude\/settings\.json/);
  // An unreadable or out-of-shape file stays as it is, and init still succeeds.
  for (const text of ["{ rotto", '{"permissions": []}', '{"permissions": {"ask": "Bash(x)"}}']) {
    prepare("conf-rotto", text);
    result = init("conf-rotto", "--existing", "--no-stop-check");
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /non l'ho toccato e le regole di conferma non sono state aggiunte/, text);
    assert.equal(readFileSync(file("conf-rotto"), "utf8"), text);
  }
  prepare("conf-no", "{}\n");
  result = init("conf-no", "--existing", "--no-confirm", "--no-stop-check");
  assert.doesNotMatch(result.stdout, /regole di conferma/);
  assert.equal(readFileSync(file("conf-no"), "utf8"), "{}\n");
});

test("Stop hook (F73-03): check --hook of the global command, without version nor npx (F150-07); merged into settings.json once; --no-stop-check leaves it out", () => {
  assert.equal(STOP_COMMAND, "aigentrica-mcp check --hook");
  for (const lang of ["it", "en"] as const) {
    const settings = JSON.parse(projectFiles({ name: "X", date: "2026-01-01", lang }).get(".claude/settings.json")!);
    assert.deepEqual(settings.hooks.Stop, [{ hooks: [{ type: "command", command: STOP_COMMAND, timeout: 30 }] }], lang);
  }
  assert.equal(JSON.parse(projectFiles({ name: "X", date: "2026-01-01", lang: "it", subagents: false, reminder: true, confirm: true, stopCheck: false }).get(".claude/settings.json")!).hooks.Stop, undefined);
  assert.equal(init("senza-stop", "--no-stop-check").status, 0);
  assert.equal(JSON.parse(readFileSync(join(tmp, "senza-stop", ".claude", "settings.json"), "utf8")).hooks.Stop, undefined);
  // An existing Stop hook of the user stays; ours, even at an older version, is not repeated.
  const file = join(tmp, "stop-esistente", ".claude", "settings.json");
  mkdirSync(join(file, ".."), { recursive: true });
  const user = { hooks: [{ type: "command", command: "echo fine" }] };
  writeFileSync(file, `${JSON.stringify({ hooks: { Stop: [user] } }, null, 2)}\n`);
  let result = init("stop-esistente", "--existing", "--no-confirm");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /aggiunto l'hook Stop/);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")).hooks.Stop, [user, { hooks: [{ type: "command", command: STOP_COMMAND, timeout: 30 }] }]);
  for (const command of ["npx -y @aigentrica/mcp@1.0.0 check --hook", STOP_COMMAND]) {
    writeFileSync(file, JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: "command", command }] }] } }));
    result = init("stop-esistente", "--existing", "--no-confirm");
    assert.match(result.stdout, /L'hook Stop di check è già/, command);
  }
  writeFileSync(file, '{"hooks": {"Stop": {}}}');
  result = init("stop-esistente", "--existing", "--no-confirm");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /l'hook di check non è stato aggiunto/);
  assert.equal(readFileSync(file, "utf8"), '{"hooks": {"Stop": {}}}');
});

/** Every file and folder under `dir`, .git included, with the contents: the code tree before and after init --for. */
const tree = (dir: string) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .map((entry) => join(entry.parentPath, entry.name))
    .sort()
    .map((path) => [path, statSync(path).isFile() ? readFileSync(path, "base64") : "dir"]);

test("init --for (F65-01/02): support folder with git, link, import and access; the code tree stays identical", () => {
  const code = (name: string, rules: string[]) => {
    const dir = join(tmp, name);
    mkdirSync(dir);
    for (const file of rules) writeFileSync(join(dir, file), `# ${file}\n`);
    writeFileSync(join(dir, "index.js"), "console.log(1);\n");
    spawnSync("git", ["init", "-q"], { cwd: dir });
    // No automatic maintenance: on macOS runners git starts it in the background after the commit, and its
    // .git/objects/maintenance.lock appears and disappears while tree() reads the folder (ENOENT).
    spawnSync("git", ["config", "maintenance.auto", "false"], { cwd: dir });
    spawnSync("git", ["config", "gc.auto", "0"], { cwd: dir });
    spawnSync("git", ["add", "-A"], { cwd: dir });
    spawnSync("git", ["commit", "-q", "-m", "first"], { cwd: dir, env: { ...process.env, ...identity } });
    return dir;
  };
  const cases = [
    ["codice-agents", ["AGENTS.md", "CLAUDE.md"], "@../codice-agents/AGENTS.md"],
    ["codice-claude", ["CLAUDE.md"], "@../codice-claude/CLAUDE.md"],
    ["codice-nudo", [], null],
  ] as const;
  for (const [name, rules, imported] of cases) {
    const dir = code(name, [...rules]);
    const before = tree(dir);
    const result = init(`${name}-piano`, "--for", `../${name}`);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(tree(dir), before, `${name}: nothing written in the code`);
    const support = join(tmp, `${name}-piano`);
    const read = (file: string) => readFileSync(join(support, file), "utf8");
    assert.deepEqual(JSON.parse(read("aigentrica.json")), { code: `../${name}` });
    assert.deepEqual(JSON.parse(read(".claude/settings.json")).permissions, { ask: CONFIRM_RULES, deny: DENY_RULES, additionalDirectories: [`../${name}`] });
    assert.ok(JSON.parse(read(".claude/settings.json")).hooks.UserPromptSubmit, "the reminder as today");
    assert.equal(read("CLAUDE.md"), imported ? `@AGENTS.md\n${imported}\n` : "@AGENTS.md\n");
    assert.match(read("plan/README.md"), new RegExp(`^# Piano di ${name}\\n\\nIl codice è in \`\\.\\./${name}\``));
    assert.ok(!existsSync(join(support, ".github")) && !existsSync(join(support, "plan", "00-base.md")), "the files of --existing");
    // includes, not a RegExp: on Windows the path has backslashes.
    assert.ok(read("AGENTS.md").includes(`graph_root: "${realpathSync(dir)}"`), "tokensave reads the code");
    assert.match(result.stdout, imported ? /importa/ : /né CLAUDE\.md/);
    const git = (...args: string[]) => spawnSync("git", args, { cwd: support, encoding: "utf8" }).stdout.trim();
    assert.equal(git("status", "--porcelain"), "");
    assert.equal(git("log", "--format=%s", "main"), "Progetto creato con @aigentrica/mcp init");
    assert.deepEqual(readPlan(realpathSync(support)).phases, []);
  }
  const nested = code("codice-annidato", []);
  const errors = [
    init("piano-x", "--for", "../manca"),
    init("piano-y", "--for", "../codice-nudo/index.js"),
    init("piano-z", "--for", "../codice-nudo", "--existing"),
    init(join(nested, "piano"), "--for", ".."),
    init(".", "--for", "codice-annidato"),
    init(join(tmp, "piano-assoluto"), "--for", join(tmp, "codice-nudo")),
  ];
  assert.deepEqual(errors.map((r) => r.status), [1, 1, 1, 1, 1, 0], errors.at(-1)!.stderr);
  assert.match(errors[0]!.stderr, /\.\.\/manca non esiste o non è una cartella/);
  assert.match(errors[2]!.stderr, /--for e --existing non vanno insieme/);
  assert.match(errors[3]!.stderr, /una fuori dall'altra/);
  assert.ok(!existsSync(join(tmp, "piano-x")) && !existsSync(join(nested, "piano")));
  assert.deepEqual(JSON.parse(readFileSync(join(tmp, "piano-assoluto", "aigentrica.json"), "utf8")), { code: "../codice-nudo" }, "an absolute path is stored relative");
});

test("F150-07: init tells to run install only when AIgentrica is not registered for the user", () => {
  const home = join(tmp, "casa");
  mkdirSync(home, { recursive: true });
  const run = (dir: string) => spawnSync(process.execPath, [server, "init", "--lang", "it", dir], { cwd: tmp, encoding: "utf8", env: { ...process.env, ...identity, HOME: home, USERPROFILE: home } });
  let result = run("senza-registrazione");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /non è ancora registrata per il tuo utente: lancia npx -y @aigentrica\/mcp install/);
  writeFileSync(join(home, ".claude.json"), JSON.stringify({ mcpServers: { aigentrica: { command: "node", args: ["start.mjs"] } } }));
  result = run("con-registrazione");
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stdout, /non è ancora registrata/);
  assert.match(result.stdout, /registrata per il tuo utente, in tutti i tuoi progetti/);
});

test("F150-09: init puts the project in the registry with its language, which the server takes instead of .mcp.json", () => {
  const home = join(tmp, "casa-registro");
  mkdirSync(home, { recursive: true });
  const env = { ...process.env, ...identity, HOME: home, USERPROFILE: home };
  const result = spawnSync(process.execPath, [server, "init", "--lang", "en", "registrato", "--name", "Registrato"], { cwd: tmp, encoding: "utf8", env });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /registry of projects: added, with the language en/);
  const registry = JSON.parse(readFileSync(join(home, ".aigentrica", "projects.json"), "utf8")) as { version: number; projects: { name: string; root: string; lang?: string }[] };
  assert.equal(registry.version, 3);
  assert.deepEqual(registry.projects.map((p) => [p.name, p.root, p.lang]), [["Registrato", realpathSync.native(join(tmp, "registrato")), "en"]]);
  assert.ok(!existsSync(join(tmp, "registrato", ".mcp.json")));
  // The home itself is refused by the registry: init goes on and says so.
  const inHome = spawnSync(process.execPath, [server, "init", "--lang", "it", "--existing", home], { cwd: tmp, encoding: "utf8", env });
  assert.equal(inHome.status, 0, inHome.stderr);
  assert.match(inHome.stdout, /registro dei progetti: non aggiunto/);
});

test("F159: the line on tokensave after the steps: index, connection or how to get it; none when connected but silent", () => {
  assert.deepEqual(tokensaveNext("/codice", { kind: "connected", version: "7.19.1" }), [`  ${TEXTS.it.init.tokensaveIndex("/codice")}`]);
  assert.deepEqual(tokensaveNext("/codice", { kind: "unconnected", version: "7.19.1" }), ["  tokensave 7.19.1, non risulta collegato a Claude Code. Per collegarlo: tokensave install --agent claude --git-hook no"]);
  for (const kind of ["absent", "other"] as const) assert.deepEqual(tokensaveNext("/codice", { kind }), [`  ${TEXTS.it.init.tokensaveAbsent}`]);
  assert.deepEqual(tokensaveNext("/codice", { kind: "silent" }), []);
});

test("F159: with --for the line names the folder of the code; only tokensave --version is run", { skip: process.platform === "win32" && "a shell script as tokensave" }, () => {
  const home = join(tmp, "casa-tokensave");
  const bin = join(home, "bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(home, ".claude.json"), JSON.stringify({ mcpServers: { tokensave: {} } }));
  writeFileSync(join(bin, "tokensave"), `#!/bin/sh\necho "$*" >> "${join(home, "log")}"\necho tokensave 7.19.1\n`);
  chmodSync(join(bin, "tokensave"), 0o755);
  mkdirSync(join(tmp, "codice-tokensave"));
  const env = { ...process.env, ...identity, HOME: home, USERPROFILE: home, PATH: `${bin}${delimiter}${process.env.PATH}` };
  const result = spawnSync(process.execPath, [server, "init", "--lang", "it", "piano-tokensave", "--for", "../codice-tokensave"], { cwd: tmp, encoding: "utf8", env });
  assert.equal(result.status, 0, result.stderr);
  assert.ok(result.stdout.trimEnd().endsWith(TEXTS.it.init.tokensaveIndex(realpathSync(join(tmp, "codice-tokensave")))), result.stdout);
  assert.equal(readFileSync(join(home, "log"), "utf8"), "--version\n");
});

// F161-22: a home with its own common settings, and init run in it without an implicit --lang.
let commonHomes = 0;
function withCommon(content: unknown) {
  const home = join(tmp, `casa-comune-${++commonHomes}`);
  mkdirSync(join(home, ".aigentrica"), { recursive: true, mode: 0o700 });
  if (content !== undefined) writeFileSync(join(home, ".aigentrica", "new-projects.json"), typeof content === "string" ? content : JSON.stringify(content), { mode: 0o600 });
  const run = (...args: string[]) => spawnSync(process.execPath, [server, "init", ...args], { cwd: tmp, encoding: "utf8", input: "", env: { ...process.env, ...identity, HOME: home, USERPROFILE: home } });
  return { home, run };
}
/** The project as init wrote it, without the git objects, which hold the time of the commit. */
const written = (dir: string) => tree(dir).filter(([path]) => !relative(dir, path!).split(sep).includes(".git"));

test("F161-22: saved values and rules in a new project, in both languages; the user's text stays identical", () => {
  const rules = "Stack: {{PROJECT_NAME}} con `@types/node`\n\n- niente $& né $1\n{{DATE}}";
  for (const [lang, heading, line] of [
    ["it", "## Regole comuni dell'utente", /impostazioni comuni di ~\/\.aigentrica\/new-projects\.json: lingua it, subagent sì, promemoria no, check a fine risposta no; regole comuni aggiunte in fondo ad AGENTS\.md/],
    ["en", "## The user's common rules", /common settings from ~\/\.aigentrica\/new-projects\.json: language en, subagents yes, reminder no, check at the end of the answer no; common rules added at the end of AGENTS\.md/],
  ] as const) {
    const { run } = withCommon({ version: 1, lang, subagents: true, reminder: false, stopCheck: false, rules });
    const result = run(`comune-${lang}`);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, line);
    const dir = join(tmp, `comune-${lang}`);
    const agents = readFileSync(join(dir, "AGENTS.md"), "utf8");
    const [before, section] = agents.split(/\n(?=<!-- aigentrica:common-rules \d{4}-\d{2}-\d{2} -->\n)/);
    assert.ok(section!.includes(`\n${heading}\n\n`));
    assert.ok(section!.endsWith(`\n\n${rules}\n<!-- /aigentrica:common-rules -->\n`));
    const date = /common-rules (\S+)/.exec(section!)![1]!;
    assert.equal(before, projectFiles({ name: `comune-${lang}`, date, lang }).get("AGENTS.md"), "the rest is today's file");
    assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(dir, ".claude", "settings.json"), "utf8"))), ["permissions"]);
    assert.ok(existsSync(join(dir, ".claude", "agents", "software", "sw-cto.md")));
    assert.deepEqual(checkProject(realpathSync(dir)), []);
  }
});

test("SEC-177-14, F177-07: a new project's files never say where it is, and the preview is what init writes", () => {
  const { home, run } = withCommon({ version: 1, lang: "en", subagents: true, rules: "One rule" });
  for (const args of [[], ["--existing", "--lang", "en"]]) {
    const dir = join(realpathSync(tmp), `senza-percorso-${args.length}`);
    mkdirSync(dir);
    const result = run(dir, ...args);
    assert.equal(result.status, 0, result.stderr);
    const texts = new Map(written(dir).filter(([, content]) => content !== "dir").map(([path]) => [relative(dir, path!).split(sep).join("/"), readFileSync(path!, "utf8")]));
    assert.ok(texts.size > 50);
    for (const [file, text] of texts) for (const path of [realpathSync(tmp), tmp, home, homedir()]) assert.ok(!text.includes(path), `${file}: ${path}`);
    if (args.length > 0) continue;
    const planned = newProjectFiles(dir, "en", home);
    assert.equal(planned.rules, "One rule");
    assert.deepEqual([...planned.files].sort(), [...texts].sort());
  }
});

test("F172-13: «Agents as subagents» on copies the subagents into a new project, unless a choice or --no-common says otherwise", () => {
  const line = TEXTS.it.init.subagentsFollowed;
  const start = (content: unknown, ...options: string[]) => {
    const { home, run } = withCommon(content);
    writeFileSync(join(home, ".aigentrica", "config.json"), JSON.stringify({ version: 1, subagents: true }), { mode: 0o600 });
    const name = `segue-${commonHomes}`;
    const result = run(name, "--lang", "it", ...options);
    assert.equal(result.status, 0, result.stderr);
    return { said: result.stdout.includes(line), copied: existsSync(join(tmp, name, ".claude", "agents")) };
  };
  assert.deepEqual(start(undefined), { said: true, copied: true });
  assert.deepEqual(start({ version: 1, subagents: false }), { said: false, copied: false });
  for (const option of ["--no-subagents", "--no-common", "--existing"]) assert.deepEqual(start(undefined, option), { said: false, copied: false }, option);
});

test("F161-22: an option wins over the saved value; opposite options are an error", () => {
  const { run } = withCommon({ version: 1, lang: "it", subagents: true, reminder: false, stopCheck: false });
  const result = run("opzioni", "--lang", "en", "--no-subagents", "--reminder", "--stop-check");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Project «opzioni» created/);
  assert.doesNotMatch(result.stdout, /common settings/, "no saved value used");
  const settings = JSON.parse(readFileSync(join(tmp, "opzioni", ".claude", "settings.json"), "utf8"));
  assert.deepEqual(Object.keys(settings.hooks), ["UserPromptSubmit", "Stop"]);
  assert.ok(!existsSync(join(tmp, "opzioni", ".claude", "agents")));
  for (const option of ["subagents", "reminder", "stop-check"]) {
    const both = run("contrarie", `--${option}`, `--no-${option}`);
    assert.equal(both.status, 1, option);
    assert.ok(both.stderr.includes(`--${option} `) && both.stderr.includes(`--no-${option} `), both.stderr);
  }
  assert.ok(!existsSync(join(tmp, "contrarie")));
});

test("F161-22: no file, only the form's values or --no-common give today's project; the saved language too is left out", () => {
  const plain = withCommon(undefined).run("uguale", "--lang", "it");
  assert.equal(plain.status, 0, plain.stderr);
  const expected = written(join(tmp, "uguale"));
  assert.ok(expected.length > 100);
  for (const [content, ...options] of [
    [{ version: 1, parent: "/not/here", owner: "anna", stateRepo: true }],
    [{ version: 1, lang: "en", subagents: true, reminder: false, rules: "x" }, "--no-common"],
    ["not json", "--no-common"],
  ] as [unknown, ...string[]][]) {
    rmSync(join(tmp, "uguale"), { recursive: true });
    const result = withCommon(content).run("uguale", "--lang", "it", ...options);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, plain.stdout);
    assert.deepEqual(written(join(tmp, "uguale")), expected);
  }
  const noLang = withCommon({ version: 1, lang: "en" }).run("senza-lingua", "--no-common");
  assert.equal(noLang.status, 1);
  assert.match(noLang.stderr, /--lang it (o|or) --lang en/);
});

test("F161-22: a file that cannot be used stops init before it writes, without repeating its content", () => {
  const token = `ghp_${"a".repeat(36)}`;
  for (const content of ["not json", { version: 2 }, { version: 1, extra: 1 }, { version: 1, rules: `secret plan ${token}` }, { version: 1, rules: "see @.env" }]) {
    const { home, run } = withCommon(content);
    for (const [lang, words] of [["it", "nessun file scritto"], ["en", "no file written"]] as const) {
      const result = run("fermo", "--lang", lang);
      assert.equal(result.status, 1);
      assert.ok([words, "~/.aigentrica/new-projects.json", "--no-common"].every((text) => result.stderr.includes(text)), result.stderr);
      assert.doesNotMatch(result.stderr, /secret plan|ghp_/);
    }
    assert.ok(!existsSync(join(tmp, "fermo")));
    assert.ok(!existsSync(join(home, ".aigentrica", "projects.json")), "not registered either");
  }
});

test("F161-22: a folder open to others stops init too", { skip: process.platform === "win32" }, () => {
  const { home, run } = withCommon({ version: 1, lang: "it" });
  chmodSync(join(home, ".aigentrica"), 0o755);
  const result = run("aperta");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /--no-common/);
  assert.ok(!existsSync(join(tmp, "aperta")));
});

test("F161-22: --existing and --for never read the file, not even for the language", () => {
  mkdirSync(join(tmp, "codice-comune"));
  for (const [dir, ...options] of [["esistente-comune", "--existing"], ["appoggio-comune", "--for", "../codice-comune"]] as [string, ...string[]][]) {
    const noLang = withCommon({ version: 1, lang: "it" }).run(dir, ...options);
    assert.equal(noLang.status, 1);
    assert.match(noLang.stderr, /--lang it (o|or) --lang en/);
    const plain = withCommon(undefined).run(dir, "--lang", "it", ...options);
    assert.equal(plain.status, 0, plain.stderr);
    const expected = written(join(tmp, dir));
    for (const content of ["not json", { version: 1, lang: "en", subagents: true, reminder: false, stopCheck: false, rules: "x" }]) {
      rmSync(join(tmp, dir), { recursive: true });
      const result = withCommon(content).run(dir, "--lang", "it", ...options);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout, plain.stdout);
      assert.deepEqual(written(join(tmp, dir)), expected);
    }
  }
});
