// Test with a real MCP client: it starts server.ts on stdio from a folder outside the repository, like a user's project.
// The server runs with the Node permission model, read-only on the clone, as guides/en/reference/installation.md advises: a write, a connection
// or a child process would make the tests fail. The last test checks stderr and the folder.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { after, before, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { uncheckedRealpath } from "../test-support.ts";

const cwd = mkdtempSync(join(tmpdir(), "aigentrica-mcp-"));
const repo = join(import.meta.dirname, "..", "..", "..");
const client = new Client({ name: "test", version: "0" });
const transport = new StdioClientTransport({
  command: process.execPath,
  args: ["--permission", `--allow-fs-read=${repo}`, join(import.meta.dirname, "server.ts"), "--lang", "it"],
  cwd,
  stderr: "pipe",
});
let stderr = "";
transport.stderr?.on("data", (chunk: Buffer) => (stderr += chunk.toString()));

before(async () => {
  await client.connect(transport);
});

after(async () => {
  await client.close();
  rmSync(cwd, { recursive: true, force: true });
});

const text = (result: Record<string, unknown>) => (result.content as { type: string; text: string }[])[0]!.text;

test("serverInfo (F87-06): name «aigentrica» for the ids, title with the brand's spelling", () => {
  assert.deepEqual([client.getServerVersion()?.name, client.getServerVersion()?.title], ["aigentrica", "AIgentrica"]);
});

test("56 agent prompts with lowercase id and department, optional task argument, plus coordinate and configure", async () => {
  const { prompts } = await client.listPrompts();
  assert.equal(prompts.length, 58);
  assert.deepEqual(prompts.slice(-2).map((p) => p.name), ["coordinate", "configure"]);
  assert.deepEqual(prompts.at(-2)?.arguments?.map((a) => [a.name, a.required ?? false]), [["phase", false]]);
  const altair = prompts.find((p) => p.name === "aisa-02-software");
  assert.equal(altair?.title, "AISA-02 · ALTAIR — Senior Software Architect");
  assert.deepEqual(altair?.arguments?.map((a) => [a.name, a.required ?? false]), [["task", false]]);
});

test("a prompt with a task returns the agent text", async () => {
  const { messages } = await client.getPrompt({ name: "aisa-02-software", arguments: { task: "Rivedi i confini." } });
  assert.equal(messages.length, 1);
  const content = messages[0]!.content as { type: string; text: string };
  assert.match(content.text, /^# AISA-02 · ALTAIR — Senior Software Architect\n/);
  // Without the panel the task is the last thing (F23-03); since F120 no invitation to rate.
  assert.match(content.text, /## Compito\n\nRivedi i confini\.\n$/);
});

test("four read-only tools and eval, which writes only locally; no tool opens a connection (F120)", async () => {
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), ["agent", "check", "eval", "library", "list_agents"]);
  for (const t of tools.filter((t) => t.name !== "eval")) assert.equal(t.annotations?.readOnlyHint, true, t.name);
  const evalTool = tools.find((t) => t.name === "eval")!;
  assert.deepEqual([evalTool.annotations?.readOnlyHint, evalTool.annotations?.openWorldHint], [false, false]);
  for (const name of ["rate_agent", "share_usage", "submit_project"]) assert.ok(!(client.getInstructions() ?? "").includes(name), name);
  // F39-04: what leaves the computer; F141-08: GitHub reads too; F142-07: the approved writes.
  assert.match(client.getInstructions() ?? "", /I dati restano sul computer: ad AIgentrica non parte niente\. Fuori vanno solo, se attivo, l'aggiornamento automatico \(controllo e scaricamento del pacchetto dal registro npm, chiavi pubbliche da Sigstore\) e, solo per un progetto registrato con projects github e con il token salvato, letture dello stato dall'API di GitHub \(check, doctor e pannello\) e, con il token di scrittura salvato, le scritture sul suo repository dello stato che l'utente approva nella pagina del pannello; e «Aggiorna plan\/», un git pull dal remoto del progetto che l'utente conferma nella pagina del pannello\./);
  // F35: phases in plan/ and sessions per phase also in projects installed with add. F58-06: the format is in the
  // check description and in the directors' text, the instructions point there.
  assert.match(client.getInstructions() ?? "", /Il lavoro va per fasi in plan\/; il formato lo danno i direttori e check, da usare dopo aver scritto in plan\/ o audit\/\. Durante una fase passa ad agent il task_id dell'attività del backlog \(es\. F3-02\)\. Se plan\/ manca, proponi di crearlo leggendo il codice\./);
  assert.doesNotMatch(client.getInstructions() ?? "", /«## Backlog»/);
  const format = /Formato di plan\/: README\.md con la tabella «## Fasi».+id F0, F1.+«## Backlog» in tabella.+«## Criteri di accettazione»/;
  assert.match(tools.find((t) => t.name === "check")!.description ?? "", format);
  const director = await client.callTool({ name: "agent", arguments: { id: "AISA-01" } });
  const specialist = await client.callTool({ name: "agent", arguments: { id: "AISA-02" } });
  const text = (result: typeof director) => (result.content as { text: string }[])[0]!.text;
  assert.match(text(director), format);
  // F170 (R42): no registered project here, so no repository for the issues.
  assert.match(text(specialist), /Nessun repository GitHub collegato/);
  assert.match(client.getInstructions() ?? "", /Issue di attività e rilievi solo nel repository indicato da agent\./);
  assert.doesNotMatch(text(specialist), format);
  assert.match(client.getInstructions() ?? "", /Pianificare è una sessione a sé: solo plan\/.+proponi \/clear senza sviluppare\. Una fase per sessione; alla chiusura proponi \/clear/);
  // F87-05: every /clear comes with the message to paste after it, in the instructions and in the director's text.
  const resume = /Ogni volta che proponi \/clear dai anche, in un blocco da copiare, il messaggio da incollare dopo: fase, task_id e stato/;
  assert.match(client.getInstructions() ?? "", resume);
  assert.match(text(director), resume);
  assert.doesNotMatch(text(specialist), resume);
  // F143-04: the GitHub token never in the chat, in the instructions and in the director's text.
  const { TOKEN_RULE } = await import("./texts/it.ts");
  assert.ok((client.getInstructions() ?? "").includes(TOKEN_RULE));
  assert.ok(text(director).includes(TOKEN_RULE));
  assert.match(TOKEN_RULE, /Mai chiedere né accettare un token di GitHub in chat.+Sistema › GitHub\).+suo terminale.+token set github --owner <proprietario>.+revocarlo/);
});

test("F143-04: the token rule in both languages: no token in the chat, the command for the user's own terminal", async () => {
  const it = await import("./texts/it.ts");
  const en = await import("./texts/en.ts");
  const o = { agents: 56, departments: 5, codes: "AIBPD, AICA, AIPCA, AISA, AIWDA", example: "aibpd-01-business", exampleId: "AIBPD-01", panel: "none", report: false } as const;
  assert.match(en.TOKEN_RULE, /Never ask for or accept a GitHub token in the chat.+System › GitHub\).+their own terminal.+token set github --owner <owner>.+revoke/);
  for (const [texts, rule] of [[it.it, it.TOKEN_RULE], [en.en, en.TOKEN_RULE]] as const) {
    assert.ok(texts.server.instructions(o).includes(rule));
    assert.match(texts.github.noToken("acme"), /token set github --owner acme .+doctor/);
  }
});

test("server instructions within 4096 characters in both languages, with the panel on and off (F35-R1, F165)", async () => {
  // Claude Code (2.1.330) truncates a stdio server's instructions at 4096 characters, unless CLAUDE_CODE_MAX_MCP_DESCRIPTION_LENGTH:
  // the number is not documented, it comes from the client's code. ponytail: if Claude Code changes it, update it here.
  const { it } = await import("./texts/it.ts");
  const { en } = await import("./texts/en.ts");
  const o = { agents: 56, departments: 5, codes: "AIBPD, AICA, AIPCA, AISA, AIWDA", example: "aibpd-01-business", exampleId: "AIBPD-01", report: true };
  for (const texts of [it, en]) for (const panel of ["on", "off"] as const) for (const subagents of [false, true]) assert.ok(texts.server.instructions({ ...o, panel, subagents }).length <= 4096, `${texts.locale} ${panel} ${subagents}`);
});

test("check: a project folder the server cannot read gives a clear error, without stopping it", { skip: uncheckedRealpath() }, async () => {
  // The test's permission model reads only the clone: the project folder is outside.
  const result = await client.callTool({ name: "check" });
  assert.equal(result.isError, true);
  assert.match(text(result), /^Non riesco a leggere la cartella del progetto: /);
  assert.notEqual((await client.callTool({ name: "list_agents", arguments: {} })).isError, true);
});

test("eval: submit gives the evaluator's task; missing report or unknown agent of the case are clear errors", async () => {
  const call = (args: Record<string, unknown>) => client.callTool({ name: "eval", arguments: { case: "aisa-warehouse-manager", agent: "AISA-04", ...args } });
  const report = JSON.stringify({ findings: [{ id: "F1", title: "Lost update", priority: "P0", file: "server/routes/orders.js", where: "POST /" }] });
  const submitted = await call({ action: "submit", report });
  assert.notEqual(submitted.isError, true);
  assert.match(text(submitted), /- B1: F1/);
  assert.equal((await call({ action: "submit" })).isError, true);
  assert.equal((await call({ action: "judge", report })).isError, true);
  const other = await call({ action: "submit", agent: "AISA-09", report });
  assert.equal(other.isError, true);
  assert.match(text(other), /AISA-04, AISA-05/);
});

test("F120, F141, F142: the outbound requests are the npm version check (update.ts) and GitHub's API (credentials.ts, github.ts, writes.ts)", () => {
  const sources = readdirSync(import.meta.dirname, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts")).map((f) => f.replaceAll("\\", "/"));
  const calling = sources.filter((f) => /\bfetch\b|node:https?["']|\bnet\.connect\(/.test(readFileSync(join(import.meta.dirname, f), "utf8")));
  // panel.ts and panel-process.ts (F140-04) listen on 127.0.0.1 (node:http server), panel-api.ts (F140-06) answers its
  // requests and (F154-04) asks the project's app on loopback whether it answers, update.ts asks the npm registry, credentials.ts (F141-03) and github.ts (F141-04) GitHub's API with the
  // user's read token, writes.ts (F142-04) the approved writes with github.write, launcher/updater.ts (F150-06) the npm
  // registry's packument for the automatic update (the download itself goes through npm, launcher/npm.ts), panel-open.ts
  // (F151-11) the live panel on 127.0.0.1, for an opening code and «Restart», panel-pages.ts (F158-04) keeps its open
  // pages (node:http types only); terminal.ts (F153-05) answers the
  // panel's terminal routes (node:http types only); plan-git.ts (F155-05) runs git pull from the project's own remote,
  // only after the user's confirmation in the panel; installer.ts (F161-15) serves the installer's page on 127.0.0.1 (the word «fetch» is git's, there is no fetch() in it).
  assert.deepEqual(calling.sort(), ["credentials.ts", "github.ts", "installer.ts", "launcher/updater.ts", "panel-api.ts", "panel-open.ts", "panel-pages.ts", "panel-process.ts", "panel.ts", "plan-git.ts", "terminal.ts", "update.ts", "writes.ts"]);
  assert.ok(!/\bfetch\(|node:https?["']/.test(readFileSync(join(import.meta.dirname, "plan-git.ts"), "utf8")), "plan-git.ts: git does the pull, the module opens no connection");
  assert.deepEqual([...new Set(readFileSync(join(import.meta.dirname, "panel-open.ts"), "utf8").match(/https?:\/\/[^/:"'`\s]+/g))], ["http://127.0.0.1"], "panel-open.ts calls the local panel only");
  for (const f of ["credentials.ts", "github.ts"]) {
    const source = readFileSync(join(import.meta.dirname, f), "utf8");
    assert.deepEqual([...new Set(source.match(/https:\/\/[^/"'`\s]+/g))], ["https://api.github.com"], `${f} calls GitHub's API only`);
    const code = source.replace(/^\s*(?:\/\/|\/\*\*|\*).*$/gm, "");
    assert.ok(!/\/user\b|\/collaborators|\/comments|\/reactions|\/check-runs|\/check-suites/.test(code), `${f}: never /user, collaborators, comments, reactions or the Checks API`);
  }
  for (const f of ["panel.ts", "panel-pages.ts", "panel-process.ts", "panel-api.ts", "terminal.ts", "installer.ts"]) assert.ok(!/\bfetch\(/.test(readFileSync(join(import.meta.dirname, f), "utf8")), `${f}: the panel opens no connection to the outside`);
  // F154-04 (SEC-154-05): the one connection of the panel, to the project's app, goes to a loopback address by its type.
  const api = readFileSync(join(import.meta.dirname, "panel-api.ts"), "utf8");
  assert.equal(api.match(/\bhttps?Request\(/g)!.length, 2);
  assert.match(api, /function askApp\(address: AppAddress, host: "127\.0\.0\.1" \| "::1", [^]*?https \? httpsRequest\(\{ \.\.\.options, [^]*? : httpRequest\(options\);/);
  for (const f of sources) assert.ok(!/https:\/\/aigentrica\.it\/api/.test(readFileSync(join(import.meta.dirname, f), "utf8")), f);
});

test("--no-ratings (until 2.1.0) is still accepted and changes nothing", async () => {
  const quiet = new Client({ name: "test-senza-voti", version: "0" });
  await quiet.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["--permission", `--allow-fs-read=${repo}`, join(import.meta.dirname, "server.ts"), "--lang", "it", "--no-ratings"],
      cwd,
      stderr: "pipe",
    }),
  );
  try {
    const { tools } = await quiet.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), ["agent", "check", "eval", "library", "list_agents"]);
    assert.deepEqual((await quiet.listPrompts()).prompts.slice(-1).map((p) => p.name), ["configure"]);
  } finally {
    await quiet.close();
  }
});

test("list_agents: all or one department", async () => {
  const all = text(await client.callTool({ name: "list_agents", arguments: {} }));
  assert.equal(all.match(/^- /gm)?.length, 56);
  const aipca = text(await client.callTool({ name: "list_agents", arguments: { department: "AIPCA" } }));
  assert.equal(aipca.match(/^- /gm)?.length, 10);
  assert.ok(!aipca.includes("AISA-"));
  const wrong = await client.callTool({ name: "list_agents", arguments: { department: "XYZ" } });
  assert.equal(wrong.isError, true);
});

test("agent: a lowercase id works, an unknown id gives a clear error", async () => {
  const ok = await client.callTool({ name: "agent", arguments: { id: "aica-01" } });
  assert.notEqual(ok.isError, true);
  assert.match(text(ok), /^# AICA-01 · VEGA — /);
  const missing = await client.callTool({ name: "agent", arguments: { id: "AISA-99" } });
  assert.equal(missing.isError, true);
  assert.match(text(missing), /non trovato/);
  assert.ok(!text(missing).includes("AISA-99"));
  for (const id of ["../../etc", "AIXX-01", "AISA-2", "AISA-02\n", " AISA-02", "AISA-002"]) {
    const malformed = await client.callTool({ name: "agent", arguments: { id } });
    assert.equal(malformed.isError, true, JSON.stringify(id));
    assert.match(text(malformed), /Formato dell'id/);
    // No echo of the input (the message example removed, which is a valid id).
    assert.ok(!text(malformed).replace("es. AISA-02", "").includes(id.trim()), JSON.stringify(id));
  }
});

test("library: the department cards with source and date, never URLs; clear errors for unknown ids", async () => {
  // AICA was already sent with AICA-01 in the previous test: full_rules gives the whole index.
  const agent = text(await client.callTool({ name: "agent", arguments: { id: "AICA-03", full_rules: true } }));
  assert.match(agent, /## Biblioteca del reparto\n\n.*tool library \(id AICA-03/);
  assert.match(agent, /^- owasp-top-10-2025: OWASP Top 10:2025 \(2025, \d{4}-\d{2}-\d{2}/m);
  assert.match(agent, /^- (1 altra scheda: la elenca|\d+ altre schede: le elenca) il tool library \(id AICA-03\) senza cards\.$/m);
  const index = await client.callTool({ name: "library", arguments: { id: "AICA-03" } });
  assert.notEqual(index.isError, true);
  assert.match(text(index), /^- owasp-top-10-2025 \*: /m);
  assert.match(text(index), /^- nist-csf-2: /m);
  const ok = await client.callTool({ name: "library", arguments: { id: "aica-03", cards: ["owasp-top-10-2025", "cvss-4"] } });
  assert.notEqual(ok.isError, true);
  assert.match(text(ok), /^# OWASP Top 10:2025\n\nFonte: OWASP Top 10 \(livello 1\), versione 2025\. Verificata il /);
  assert.match(text(ok), /\n---\n\n# CVSS v4\.0\n/);
  assert.match(text(ok), /## Nozione\n\n.*## Come si applica\n\n/s);
  assert.ok(!/https?:|www\./.test(text(ok)));
  const other = await client.callTool({ name: "library", arguments: { id: "AISA-02", cards: ["owasp-top-10-2025"] } });
  assert.equal(other.isError, true);
  assert.match(text(other), /Schede non trovate nel reparto AISA: owasp-top-10-2025\. Disponibili: mcp-2026-07-28, /);
  const agentMissing = await client.callTool({ name: "library", arguments: { id: "AISA-99", cards: ["x"] } });
  assert.match(text(agentMissing), /Agente non trovato/);
  for (const cards of [["../fonti"], ["A"], Array(11).fill("cvss-4")]) {
    const bad = await client.callTool({ name: "library", arguments: { id: "AICA-03", cards } });
    assert.equal(bad.isError, true, JSON.stringify(cards));
  }
});

test("common rules once per department (F41): whole with the first agent, then a reference; full_rules and the prompts give them whole", async () => {
  // A «###» section before the role file: the whole rules.
  const rules = /## Regole comuni del reparto\n\n(?:(?!## Ruolo)[\s\S])*### /;
  const reference = /## Regole comuni del reparto\n\nValgono le regole comuni del reparto AIWDA, ricevute intere.+richiama agent con id AIWDA-08 e full_rules true/;
  const first = text(await client.callTool({ name: "agent", arguments: { id: "AIWDA-01" } }));
  assert.match(first, rules);
  assert.match(first, /^- .+: .+\(.+\)$/m);
  const second = text(await client.callTool({ name: "agent", arguments: { id: "AIWDA-08", task: "Rivedi il form." } }));
  assert.match(second, reference);
  assert.doesNotMatch(second, rules);
  assert.match(second, /## Biblioteca del reparto\n\nValgono le regole della biblioteca ricevute con le regole comuni\. .*tool library \(id AIWDA-08\)/);
  assert.doesNotMatch(second, /^- .+: .+\(.+\)$/m);
  // The role file and the task stay whole.
  assert.match(second, /## Ruolo: .+\n\n### .+[\s\S]+## Compito\n\nRivedi il form\./);
  assert.ok(second.length < first.length);
  assert.match(text(await client.callTool({ name: "agent", arguments: { id: "AIWDA-08", full_rules: true } })), rules);
  // Another department starts whole.
  assert.match(text(await client.callTool({ name: "agent", arguments: { id: "AIBPD-05" } })), rules);
  // Prompts are invoked by hand: always whole.
  const { messages } = await client.getPrompt({ name: "aiwda-02-design", arguments: {} });
  assert.match((messages[0]!.content as { text: string }).text, rules);
  const { tools } = await client.listTools();
  assert.ok(tools.find((t) => t.name === "agent")?.inputSchema.properties?.full_rules);
  assert.match(client.getInstructions() ?? "", /dopo \/compact o \/clear, o se non li hai nel contesto, richiama agent con full_rules true/);
});

test("task: up to 20,000 characters, beyond is an error", async () => {
  const ok = await client.callTool({ name: "agent", arguments: { id: "AISA-02", task: "x".repeat(20_000) } });
  assert.notEqual(ok.isError, true);
  const long = await client.callTool({ name: "agent", arguments: { id: "AISA-02", task: "x".repeat(20_001) } });
  assert.equal(long.isError, true);
  await assert.rejects(client.getPrompt({ name: "aisa-02-software", arguments: { task: "x".repeat(20_001) } }));
});

test("without agents/ next to the package the server does not start: one line on stderr, code 1", () => {
  // Same structure as the repository (packages/mcp/src) but without agents/: the server must not look for it elsewhere.
  const root = mkdtempSync(join(tmpdir(), "aigentrica-vuoto-"));
  try {
    const src = join(root, "packages", "mcp", "src");
    mkdirSync(src, { recursive: true });
    for (const file of ["server.ts", "mcp-server.ts", "auto-update.ts", "design-tool.ts", "cases.ts", "check.ts", "coordinate.ts", "client-config.ts", "credentials.ts", "github.ts", "setup.ts", "design.ts", "eval.ts", "findings.ts", "orchestration.ts", "catalog.ts", "common-settings.ts", "config.ts", "history.ts", "history-choice.ts", "init.ts", "subagents.ts", "prompt.ts", "panel.ts", "app-frame.ts", "panel-api.ts", "panel-open.ts", "panel-pages.ts", "new-project.ts", "panel-process.ts", "panel-texts.ts", "plan-git.ts", "project-lang.ts", "project-settings.ts", "questions.ts", "safe-node.ts", "local-files.ts", "project.ts", "projects.ts", "sessions.ts", "settings-api.ts", "state.ts", "switches.ts", "terminal.ts", "tokensave.ts", "update.ts", "update-now.ts", "usage.ts", "via-launcher.ts", "writes.ts"]) copyFileSync(join(import.meta.dirname, file), join(src, file));
    mkdirSync(join(src, "launcher"));
    for (const file of ["bridge.ts", "contract.ts", "der.ts", "files.ts", "main.ts", "npm.ts", "updater.ts", "verify.ts", "versions.ts"]) copyFileSync(join(import.meta.dirname, "launcher", file), join(src, "launcher", file));
    mkdirSync(join(src, "texts"));
    for (const file of ["index.ts", "it.ts", "en.ts", "settings.ts"]) copyFileSync(join(import.meta.dirname, "texts", file), join(src, "texts", file));
    const catalogSrc = join(import.meta.dirname, "..", "..", "catalog", "src");
    mkdirSync(join(root, "packages", "catalog", "src"), { recursive: true });
    for (const file of ["index.ts", "departments.ts", "markdown.ts", "library.ts", "content.ts"]) {
      copyFileSync(join(catalogSrc, file), join(root, "packages", "catalog", "src", file));
    }
    // "junction": on Windows a link to a folder without administrator rights; ignored elsewhere.
    symlinkSync(join(import.meta.dirname, "..", "..", "..", "node_modules"), join(root, "node_modules"), "junction");
    // The current folder is the repository root, which has a valid agents/: the server must not use it.
    const run = spawnSync(process.execPath, [join(src, "server.ts"), "--lang", "it"], { cwd: repo, input: "", encoding: "utf8" });
    assert.equal(run.status, 1);
    assert.match(run.stderr, /^aigentrica: catalogo non leggibile in .*agents: /);
    assert.equal(run.stderr.trim().split("\n").length, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("--agents: prompts and tools see only the team", async () => {
  const squad = new Client({ name: "test-squadra", version: "0" });
  const squadTransport = new StdioClientTransport({
    command: process.execPath,
    args: ["--permission", `--allow-fs-read=${repo}`, join(import.meta.dirname, "server.ts"), "--lang", "it", "--agents", "aiwda,aisa-02"],
    cwd,
    stderr: "pipe",
  });
  await squad.connect(squadTransport);
  try {
    const { prompts } = await squad.listPrompts();
    assert.equal(prompts.length, 13);
    assert.equal(prompts[0]!.name, "aisa-02-software");
    assert.ok(prompts.slice(1, -2).every((p) => /^aiwda-\d{2}-design$/.test(p.name)));
    assert.match(squad.getInstructions() ?? "", /^AIgentrica: 11 agenti IA in 2 reparti \(AISA, AIWDA\)\./);
    const list = text(await squad.callTool({ name: "list_agents", arguments: {} }));
    assert.equal(list.match(/^- /gm)?.length, 11);
    const outside = await squad.callTool({ name: "list_agents", arguments: { department: "AICA" } });
    assert.equal(outside.isError, true);
    const missing = await squad.callTool({ name: "agent", arguments: { id: "AISA-03" } });
    assert.equal(missing.isError, true);
    assert.match(text(await squad.callTool({ name: "agent", arguments: { id: "aisa-02" } })), /^# AISA-02 · ALTAIR/);
  } finally {
    await squad.close();
  }
});

test("wrong --agents or unknown option: the server does not start, one line on stderr naming them", () => {
  const start = (...args: string[]) =>
    spawnSync(process.execPath, [join(import.meta.dirname, "server.ts"), "--lang", "it", ...args], { cwd, input: "", encoding: "utf8" });
  const unknown = start("--agents", "aisa-02,aisa-99");
  assert.equal(unknown.status, 1);
  assert.equal(unknown.stderr, 'aigentrica: agente o reparto sconosciuto in --agents: "aisa-99"\n');
  const empty = start("--agents=");
  assert.equal(empty.status, 1);
  assert.match(empty.stderr, /^aigentrica: --agents è vuoto/);
  const option = start("--agent", "aisa");
  assert.equal(option.status, 1);
  assert.match(option.stderr, /^aigentrica: .*--agent\b/);
  assert.equal(option.stderr.trim().split("\n").length, 1);
  const control = start("--x\n\u001b[31m");
  assert.equal(control.status, 1);
  assert.equal(control.stderr.split("\n").length, 2);
  assert.ok(!control.stderr.includes("\u001b") && control.stderr.includes("\\u001b"));
});

test("--lang en: instructions, descriptions, agent text and cards in English", async () => {
  const english = new Client({ name: "test", version: "0" });
  await english.connect(
    new StdioClientTransport({ command: process.execPath, args: ["--permission", `--allow-fs-read=${repo}`, join(import.meta.dirname, "server.ts"), "--lang", "en"], cwd, stderr: "pipe" }),
  );
  try {
    assert.match(english.getInstructions() ?? "", /^AIgentrica: 56 AI agents in 5 departments/);
    const { tools } = await english.listTools();
    assert.match(tools.find((t) => t.name === "list_agents")!.description!, /^Lists the AIgentrica agents/);
    const agent = text(await english.callTool({ name: "agent", arguments: { id: "AICA-03", task: "Check the login." } }));
    assert.match(agent, /^# AICA-03 · BETELGEUSE — Senior Application Security Engineer\n\nYou are AICA-03/);
    assert.match(agent, /## Department common rules\n\n.*### Mandatory rules/s);
    assert.match(agent, /## Role: Senior Application Security Engineer\n\n### Mission/);
    assert.match(agent, /## Department library\n/);
    assert.match(agent, /## Task\n\nCheck the login\./);
    assert.doesNotMatch(agent, /[àèéìòù]/);
    const card = text(await english.callTool({ name: "library", arguments: { id: "AICA-03", cards: ["owasp-top-10-2025"] } }));
    assert.match(card, /^# OWASP Top 10:2025\n\nSource: OWASP Top 10 \(level 1\)/);
    assert.match(card, /## Notion\n\n.*## How it applies/s);
  } finally {
    await english.close();
  }
});

// Last test, after all the calls: the server wrote nothing on stderr or in the project folder.
test("panel on by default, but with the permission model without network or child processes it is skipped silently", async () => {
  // The main client runs with read-only --permission: no open_panel or ask_user, no line on stderr (the final test
  // checks it). With an explicit --panel, instead, a panel that does not start stops the server.
  const { tools } = await client.listTools();
  assert.ok(!tools.some((t) => t.name === "open_panel"));
  const run = spawnSync(process.execPath, ["--permission", `--allow-fs-read=${repo}`, join(import.meta.dirname, "server.ts"), "--lang", "it", "--panel"], { cwd, input: "", encoding: "utf8" });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /^aigentrica: pannello non avviato: /);
  const both = spawnSync(process.execPath, [join(import.meta.dirname, "server.ts"), "--lang", "it", "--panel", "--no-panel"], { cwd, input: "", encoding: "utf8" });
  assert.match(both.stderr, /--panel o --no-panel/);
});

test("from a support folder the instructions say where the code is (F65-03); without aigentrica.json they do not", async () => {
  const support = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-mcp-support-")));
  writeFileSync(join(support, "aigentrica.json"), JSON.stringify({ code: relative(support, repo) }));
  const linked = new Client({ name: "test-appoggio", version: "0" });
  await linked.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["--permission", `--allow-fs-read=${repo}`, `--allow-fs-read=${support}`, join(import.meta.dirname, "server.ts"), "--lang", "it", "--no-panel"],
      cwd: support,
      stderr: "pipe",
    }),
  );
  try {
    // includes, not a RegExp: on Windows the path has backslashes.
    assert.ok((linked.getInstructions() ?? "").includes(`Questa è la cartella d'appoggio del metodo (plan/, audit/, agents/): il codice è in ${realpathSync(repo)} (aigentrica.json)`));
    assert.doesNotMatch(client.getInstructions() ?? "", /cartella d'appoggio/);
  } finally {
    await linked.close();
    rmSync(support, { recursive: true, force: true });
  }
});

test("coordinate (F178-03): without a plan it says not to start, with one it names phase and tasks; it writes nothing", async () => {
  const empty = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-mcp-noplan-")));
  const other = new Client({ name: "test-senza-piano", version: "0" });
  await other.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["--permission", `--allow-fs-read=${repo}`, `--allow-fs-read=${empty}`, join(import.meta.dirname, "server.ts"), "--lang", "it", "--no-panel"],
      cwd: empty,
      stderr: "pipe",
    }),
  );
  try {
    const { messages } = await other.getPrompt({ name: "coordinate", arguments: {} });
    assert.match((messages[0]!.content as { text: string }).text, /Non iniziare/);
    assert.deepEqual(readdirSync(empty), []);

    // The server reads the folder at every call: the same one, now with a plan.
    mkdirSync(join(empty, "plan"));
    writeFileSync(join(empty, "plan", "README.md"), "# Piano\n\n## Fasi\n\n| Fase | File | Contenuto | Stato |\n|---|---|---|---|\n| F1 | [01-uno.md](01-uno.md) | Uno | in corso |\n");
    writeFileSync(
      join(empty, "plan", "01-uno.md"),
      "# F1 — Uno\n\n**Obiettivo**: fare.\n\n## Backlog\n\n| # | Attività | Priorità | Stato | Reparto | Dipende da |\n|---|---|---|---|---|---|\n| F1-01 | A | P1 | da fare | AISA-02 | — |\n| F1-02 | B | P1 | da fare | AISA-02 | F1-01 |\n",
    );
    const files = () => readdirSync(empty, { recursive: true }).map(String).sort().map((name) => [name, name.endsWith(".md") ? readFileSync(join(empty, name), "utf8") : ""]);
    const untouched = files();
    const ask = async (args: Record<string, string>) => ((await other.getPrompt({ name: "coordinate", arguments: args })).messages[0]!.content as { text: string }).text;
    assert.match(await ask({}), /fase F1\.[^]*- Pronte: F1-01\n- In attesa: F1-02 \(aspetta F1-01\)\n/);
    const long = await ask({ phase: "x".repeat(200) });
    assert.match(long, /La fase indicata non è nel piano/);
    assert.doesNotMatch(long, /xxxx/);
    assert.deepEqual(files(), untouched);
  } finally {
    await other.close();
    rmSync(empty, { recursive: true, force: true });
  }
});

test("after all the calls: empty stderr, no file in the project folder", () => {
  assert.equal(stderr, "");
  assert.deepEqual(readdirSync(cwd), []);
});


for (const language of ["en", "it"]) {
  test(`Codex MCP (${language}): keep session settings through a director and specialist handover`, async () => {
    const codex = new Client({ name: "codex-mcp-client", version: "0" });
    await codex.connect(new StdioClientTransport({
      command: process.execPath,
      args: ["--permission", `--allow-fs-read=${repo}`, join(import.meta.dirname, "server.ts"), "--lang", language, "--no-panel", "--no-history"],
      cwd, stderr: "pipe",
    }));
    try {
      const advice = /Recommended model:|Modello consigliato:/;
      const session = language === "en" ? /reasoning effort selected in Codex/ : /ragionamento scelti in Codex/;
      assert.match(codex.getInstructions() ?? "", /Codex/);
      const catalog = text(await codex.callTool({ name: "list_agents", arguments: {} }));
      assert.match(catalog, /SIRIUS/);
      assert.doesNotMatch(catalog, advice);
      const director = text(await codex.callTool({ name: "agent", arguments: { id: "aisa-01" } }));
      assert.match(director, session);
      assert.doesNotMatch(director, advice);
      const task = "Review the evidence from SIRIUS.";
      const specialist = text(await codex.callTool({ name: "agent", arguments: { id: "aisa-02", task } }));
      assert.ok(specialist.includes(task));
      assert.match(specialist, session);
      assert.doesNotMatch(specialist, advice);
      const prompt = await codex.getPrompt({ name: "aisa-02-software", arguments: { task } });
      assert.match((prompt.messages[0]!.content as { text: string }).text, session);
      assert.match(text(await client.callTool({ name: "list_agents", arguments: {} })), advice);
    } finally {
      await codex.close();
    }
  });
}
