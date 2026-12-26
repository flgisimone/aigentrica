// F29: saved configuration (config.ts) and the configure command, with a real MCP client. Every server runs
// with a fake home folder (HOME, USERPROFILE): the user's real configuration is neither read nor touched.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, sep } from "node:path";
import { after, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { ElicitRequestSchema, type ElicitResult } from "@modelcontextprotocol/sdk/types.js";
import { configForm, configPath, DEFAULTS, migrateLegacyConfig, parseConfig, parseConfigForm, readConfig, writeConfig } from "./config.ts";
import { readChoice } from "./history-choice.ts";
import { stopPanel } from "./panel-process.ts";

const root = mkdtempSync(join(tmpdir(), "aigentrica-config-"));
const clients: Client[] = [];
after(async () => {
  for (const c of clients) await c.close();
  await Promise.all(Array.from({ length: homes }, (_, i) => stopPanel(join(root, `home-${i + 1}`)))); // issue 35: the ports go back to the suite
  rmSync(root, { recursive: true, force: true });
});

let homes = 0;
const newHome = () => {
  const home = join(root, `home-${++homes}`);
  mkdirSync(home);
  return home;
};

// What the server wrote in the home folder, without the panel's session file (F122-03), which it deletes on exit.
// The panel's own files (panels/ from F122 to F140-06, sessions/ since F140-04) are not configuration.
const panelFiles = [join(".aigentrica", "panels"), join(".aigentrica", "sessions")];
const written = (home: string) =>
  readdirSync(home, { recursive: true, encoding: "utf8" }).filter((path) => path !== ".aigentrica" && !panelFiles.some((dir) => path === dir || path.startsWith(dir + sep)));

type Form = { message: string; requestedSchema: { properties: Record<string, { default?: unknown }> } };

// A person who closes the form takes more than 300 ms (UNSEEN_MS in mcp-server.ts): `instant` instead simulates a client
// that declares forms and closes them without showing them, like the VS Code extension (test F29-07).
const human = (ms = 350) => new Promise((resolve) => setTimeout(resolve, ms));

async function start(home: string, args: string[] = [], forms?: (params: Form) => ElicitResult, instant = false) {
  const client = new Client({ name: "test-config", version: "0" }, forms ? { capabilities: { elicitation: { form: {} } } } : {});
  if (forms) {
    client.setRequestHandler(ElicitRequestSchema, async (request) => {
      const answer = forms(request.params as Form);
      if (answer.action !== "accept" && !instant) await human();
      return answer;
    });
  }
  let stderr = "";
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [join(import.meta.dirname, "server.ts"), "--lang", "it", "--no-update-check", ...args],
    cwd: root,
    // F87-04: only Node's folder in PATH, so the panel opened at the first call finds no browser to start.
    env: { ...process.env, PATH: dirname(process.execPath), HOME: home, USERPROFILE: home } as Record<string, string>,
    stderr: "pipe",
  });
  transport.stderr?.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
  await client.connect(transport);
  clients.push(client);
  return { client, stderr: () => stderr };
}

const texts = (result: Record<string, unknown>) => (result.content as { text: string }[]).map((c) => c.text);
const promptText = (result: { messages: { content: unknown }[] }) => (result.messages[0]!.content as { text: string }).text;
const agentPrompts = async (client: Client) => (await client.listPrompts()).prompts.filter((p) => /^ai[a-z]+-\d{2}-/.test(p.name)).length;

test("parseConfig: solo version 1, chiavi note e tipi giusti", () => {
  assert.deepEqual(parseConfig('{"version":1}'), DEFAULTS);
  assert.deepEqual(parseConfig('{"version":1,"agents":"aisa","panel":true}'), { ...DEFAULTS, agents: "aisa", panel: true });
  for (const raw of ["", "[]", "null", '{"version":2}', '{"agents":"aisa"}', '{"version":1,"panel":"sì"}', '{"version":1,"extra":1}', `{"version":1,"agents":"${"a".repeat(501)}"}`]) {
    assert.equal(parseConfig(raw), undefined, raw);
  }
  assert.equal(parseConfig(`{"version":1,"agents":"${" ".repeat(5000)}"}`), undefined, "oltre 4 KB");
  // F120: «ratings» of a file saved until 2.1.0 is accepted and dropped.
  assert.deepEqual(parseConfig('{"version":1,"panel":false,"ratings":false}'), { ...DEFAULTS, panel: false });
});

test("writeConfig: folder and file for the user only, no temporary file left behind; readConfig reads it back", () => {
  const path = configPath(newHome());
  assert.deepEqual(readConfig(path), { missing: true });
  writeConfig(path, { ...DEFAULTS, agents: "aisa" });
  assert.deepEqual(readConfig(path), { config: { ...DEFAULTS, agents: "aisa" } });
  assert.deepEqual(readdirSync(join(path, "..")), ["config.json"]);
  if (process.platform !== "win32") {
    assert.equal(statSync(path).mode & 0o777, 0o600);
    assert.equal(statSync(join(path, "..")).mode & 0o777, 0o700);
  }
  writeFileSync(path, "{rotto");
  assert.deepEqual(readConfig(path), { invalid: "formato non valido" });
});

test("configForm toglie i campi fissati dai flag; parseConfigForm rifiuta i tipi sbagliati", () => {
  assert.deepEqual(Object.keys(configForm(DEFAULTS, new Set()).properties), ["lang", "agents", "panel", "updateCheck", "autoUpdate", "updateWaitHours", "history", "terminal"]);
  assert.deepEqual(Object.keys(configForm(DEFAULTS, new Set(["lang", "agents", "panel"])).properties), ["updateCheck", "autoUpdate", "updateWaitHours", "history", "terminal"]);
  assert.deepEqual(parseConfigForm(DEFAULTS, { agents: " aisa ", history: false }), { ...DEFAULTS, agents: "aisa", history: false });
  assert.equal(parseConfigForm(DEFAULTS, { panel: "true" }), undefined);
});

test("first form: it appears once, saves the choices, the next session uses them and does not show it again", async () => {
  const home = newHome();
  const shown: Form[] = [];
  const first = await start(home, [], (form) => {
    shown.push(form);
    return { action: "accept", content: { agents: "aisa", panel: false, updateCheck: false } };
  });
  const list = await first.client.callTool({ name: "list_agents", arguments: {} });
  assert.equal(shown.length, 1);
  assert.match(shown[0]!.message, /^Configura AIgentrica\. .*~\/\.aigentrica\/config\.json.*prossima sessione\. Ad AIgentrica non arriva nulla\./);
  assert.match(texts(list).at(-1)!, /salvata in ~\/\.aigentrica\/config\.json: vale dalla prossima sessione/);
  await first.client.callTool({ name: "agent", arguments: { id: "AISA-02" } });
  assert.equal(shown.length, 1, "una volta per sessione");
  assert.equal(await agentPrompts(first.client), 56, "nothing changes in the same session");
  assert.deepEqual(JSON.parse(readFileSync(configPath(home), "utf8")), { version: 1, lang: "", agents: "aisa", panel: false, updateCheck: false, autoUpdate: true, updateWaitHours: 24, history: true });

  const second = await start(home, [], (form) => {
    shown.push(form);
    return { action: "cancel" };
  });
  assert.equal(await agentPrompts(second.client), 12, "la squadra salvata");
  await second.client.callTool({ name: "list_agents", arguments: {} });
  assert.equal(shown.length, 1, "with the file the form does not appear again");

  const flagged = await start(home, ["--agents", "aiwda"]);
  assert.equal(await agentPrompts(flagged.client), 10, "the flag wins over the file");
});

test("first form closed: it saves the defaults and does not appear again; without forms no file", async () => {
  const home = newHome();
  const { client } = await start(home, [], () => ({ action: "cancel" }));
  const result = await client.callTool({ name: "agent", arguments: { id: "AISA-02" } });
  assert.match(texts(result).join("\n"), /salvati i valori predefiniti/);
  assert.deepEqual(readConfig(configPath(home)), { config: DEFAULTS });

  const plain = newHome();
  const noForms = await start(plain);
  await noForms.client.callTool({ name: "list_agents", arguments: {} });
  assert.deepEqual(written(plain), []);
});

test("forms closed by the client without showing them (VS Code): no file, then the flows without forms", async () => {
  const home = newHome();
  let shown = 0;
  const { client } = await start(home, [], () => (shown++, { action: "cancel" }), true);
  const first = await client.callTool({ name: "agent", arguments: { id: "AISA-02" } });
  assert.equal(shown, 1);
  // The session history (F82) may write in ~/.aigentrica/history/: the configuration file must not exist.
  assert.equal(existsSync(configPath(home)), false, "no defaults saved without the user seeing the form");
  assert.ok(!texts(first)[0]!.includes("rate_agent"));
  assert.match(promptText(await client.getPrompt({ name: "configure" })), /non mostra i moduli/);
  assert.equal(shown, 1, "after the first, no other form in the session");
});

test("invalid team in the form: no file; invalid file: ignored with one line on stderr and rewritten", async () => {
  const home = newHome();
  const { client } = await start(home, [], () => ({ action: "accept", content: { agents: "aisa,xyz" } }));
  const result = await client.callTool({ name: "list_agents", arguments: {} });
  assert.match(texts(result).at(-1)!, /^Configurazione non salvata: agente o reparto sconosciuto nella squadra: "xyz"/);
  assert.deepEqual(written(home), []);

  mkdirSync(join(home, ".aigentrica"), { recursive: true });
  writeFileSync(configPath(home), JSON.stringify({ version: 1, agents: "xyz" }));
  const shown: Form[] = [];
  const again = await start(home, ["--panel"], (form) => {
    shown.push(form);
    return { action: "accept", content: {} };
  });
  assert.equal(await agentPrompts(again.client), 56);
  await again.client.callTool({ name: "list_agents", arguments: {} });
  assert.match(again.stderr(), /^aigentrica: ~\/\.aigentrica\/config\.json ignorato \(squadra non valida\)\n/);
  assert.ok(!again.stderr().includes("xyz"), "without the file content");
  assert.deepEqual(Object.keys(shown[0]!.requestedSchema.properties), ["agents", "autoUpdate", "updateWaitHours", "history", "terminal"], "--panel and --no-update-check do not appear in the form");
  assert.deepEqual(readConfig(configPath(home)), { config: DEFAULTS });
});

test("configure: the form with the saved values; closed it changes nothing; without forms the instructions for the file", async () => {
  const home = newHome();
  mkdirSync(join(home, ".aigentrica"));
  writeFileSync(configPath(home), JSON.stringify({ version: 1, panel: false, ratings: false }));
  let answer: ElicitResult = { action: "cancel" };
  const shown: Form[] = [];
  const { client } = await start(home, ["--no-ratings"], (form) => {
    shown.push(form);
    return answer;
  });
  const closed = await client.getPrompt({ name: "configure" });
  assert.match(promptText(closed), /chiuso il modulo della configurazione: non cambia nulla/);
  assert.equal(shown[0]!.requestedSchema.properties.agents?.default, "");
  assert.equal(shown[0]!.requestedSchema.properties.panel?.default, false, "the saved value, not the default");
  assert.ok(!("ratings" in shown[0]!.requestedSchema.properties), "--no-ratings is accepted and ignored (F120)");
  answer = { action: "accept", content: { panel: true } };
  assert.match(promptText(await client.getPrompt({ name: "configure" })), /salvata/);
  assert.deepEqual(readConfig(configPath(home)), { config: DEFAULTS });
  await client.callTool({ name: "list_agents", arguments: {} });
  assert.equal(shown.length, 2, "after configure the first form does not appear");

  const plain = await start(newHome());
  assert.match(promptText(await plain.client.getPrompt({ name: "configure" })), /non mostra i moduli\. Configurazione attuale: \{"version":1,"lang":"","agents":"","panel":true,"updateCheck":true,"autoUpdate":true,"updateWaitHours":24,"history":true\}/);
});

test("F161-ARC-02: configure writes only what the user changed, over the file as it is when saving", async () => {
  const home = newHome();
  writeConfig(configPath(home), { ...DEFAULTS, lang: "it" });
  let meanwhile = () => {};
  const shown: Form[] = [];
  const { client } = await start(home, [], (form) => {
    shown.push(form);
    meanwhile();
    // As a client does: every field, with the proposed value where the user changed nothing.
    const proposed = Object.fromEntries(Object.entries(form.requestedSchema.properties).map(([key, field]) => [key, field.default])) as Record<string, string | number | boolean>;
    return { action: "accept", content: { ...proposed, history: false } };
  });
  // The panel turns the terminal off after the session started: the form starts from it.
  writeConfig(configPath(home), { ...DEFAULTS, lang: "it", terminal: false });
  await client.getPrompt({ name: "configure" });
  assert.equal(shown[0]!.requestedSchema.properties.terminal?.default, false);
  assert.deepEqual(readConfig(configPath(home)), { config: { ...DEFAULTS, lang: "it", terminal: false, history: false } });
  // And while the form is open: the entry the user did not touch stays the panel's.
  writeConfig(configPath(home), { ...DEFAULTS, lang: "it" });
  meanwhile = () => writeConfig(configPath(home), { ...DEFAULTS, lang: "it", terminal: false, agents: "aisa" });
  await client.getPrompt({ name: "configure" });
  assert.deepEqual(readConfig(configPath(home)), { config: { ...DEFAULTS, lang: "it", terminal: false, agents: "aisa", history: false } });
});

test("F161-ARC-02: the first form does not appear if the file has been saved since the session started", async () => {
  const home = newHome();
  let shown = 0;
  const { client } = await start(home, [], () => (shown++, { action: "cancel" }));
  writeConfig(configPath(home), { ...DEFAULTS, terminal: false });
  await client.callTool({ name: "list_agents", arguments: {} });
  assert.equal(shown, 0);
  assert.deepEqual(readConfig(configPath(home)), { config: { ...DEFAULTS, terminal: false } });
});

test("F161-ARC-03: without forms the model is sent to the panel's page, and writes the file only with the panel off", async () => {
  const on = await start(newHome());
  const page = promptText(await on.client.getPrompt({ name: "configure" }));
  assert.match(page, /Non scrivere tu il file.*Impostazioni comuni.*open_panel.*riaccenderlo si apre Claude Code in un terminale/);
  assert.doesNotMatch(page, /scrivi il JSON/);
  const off = await start(newHome(), ["--no-panel"]);
  assert.match(promptText(await off.client.getPrompt({ name: "configure" })), /scrivi il JSON in ~/);
});

test("rename (F54): ~/.agentrica/config.json copied to ~/.aigentrica, only once, and read by the server", async () => {
  const home = newHome();
  const legacy = join(home, ".agentrica", "config.json");
  mkdirSync(join(home, ".agentrica"));
  writeFileSync(legacy, JSON.stringify({ version: 1, panel: false, ratings: false }));
  migrateLegacyConfig(home);
  assert.deepEqual(readConfig(configPath(home)), { config: { ...DEFAULTS, panel: false } });
  if (process.platform !== "win32") assert.equal(statSync(configPath(home)).mode & 0o777, 0o600);
  assert.ok(readFileSync(legacy, "utf8").includes('"panel":false'), "the old file stays");

  writeFileSync(legacy, JSON.stringify({ version: 1, agents: "aisa" }));
  migrateLegacyConfig(home);
  assert.deepEqual(readConfig(configPath(home)), { config: { ...DEFAULTS, panel: false } }, "the new one is not overwritten");

  const fresh = newHome();
  mkdirSync(join(fresh, ".agentrica"));
  writeFileSync(join(fresh, ".agentrica", "config.json"), JSON.stringify({ version: 1, agents: "aisa" }));
  const { client } = await start(fresh);
  assert.equal(await agentPrompts(client), 12, "the old file's team already applies at the first start");
});

test("F150-05: autoUpdate on by default; the wait after publication only from 24 to 720 whole hours", () => {
  assert.equal(DEFAULTS.autoUpdate, true);
  assert.deepEqual(parseConfig('{"version":1,"autoUpdate":false,"updateWaitHours":48}'), { ...DEFAULTS, autoUpdate: false, updateWaitHours: 48 });
  for (const wait of ["12", "23", "721", "24.5", '"48"']) assert.equal(parseConfig(`{"version":1,"updateWaitHours":${wait}}`), undefined, wait);
  assert.equal(parseConfigForm(DEFAULTS, { updateWaitHours: 1 }), undefined);
  assert.deepEqual(parseConfigForm(DEFAULTS, { updateWaitHours: 72 }), { ...DEFAULTS, updateWaitHours: 72 });
});

test("F165-07: configure shows a history never chosen as off; turning it on is the choice, turning the panel on follows the form", async () => {
  const answers: Record<string, unknown>[] = [];
  const shown: unknown[] = [];
  const run = async (home: string, answer: Record<string, unknown>) => {
    answers.push(answer);
    const { client } = await start(home, [], (params) => {
      shown.push(params.requestedSchema.properties.history!.default);
      return { action: "accept", content: answers.at(-1) as never };
    });
    assert.match(promptText(await client.getPrompt({ name: "configure" })), /salvata/);
    const read = readConfig(configPath(home));
    return ["config" in read && [read.config.panel, read.config.history], readChoice(dirname(configPath(home)))];
  };
  const home = newHome();
  writeConfig(configPath(home), { ...DEFAULTS, panel: false });
  assert.deepEqual(await run(home, { panel: false, history: false }), [[false, true], undefined], "unchanged: no choice, nothing written");
  assert.deepEqual(await run(home, { panel: false, history: true }), [[false, true], "on"]);
  assert.deepEqual(shown, [false, false]);
  const other = newHome();
  writeConfig(configPath(other), { ...DEFAULTS, panel: false });
  assert.deepEqual(await run(other, { panel: true, history: false }), [[true, false], undefined], "the form said off");

  const plain = newHome();
  writeConfig(configPath(plain), { ...DEFAULTS, panel: false });
  const { client } = await start(plain);
  assert.match(promptText(await client.getPrompt({ name: "configure" })), /Cronologia: spenta, perché il pannello era già spento/);
});
