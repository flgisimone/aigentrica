// F172-13: «Agents as subagents»: where its value comes from, what changes for Claude with it on and nothing with it off,
// and the copy of the missing files. Contract: aigentrica-state docs/f172-subagent-contratto.md §5. Temporary homes only.
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { loadCatalog, subagentIds, subagentsDir } from "./catalog.ts";
import { commonPath } from "./common-settings.ts";
import { configPath, DEFAULTS, readConfig, writeConfig, type Config } from "./config.ts";
import { diagnose, runStatus } from "./doctor.ts";
import { projectKey } from "./history.ts";
import { projectFiles } from "./init.ts";
import { effective } from "./project-settings.ts";
import { addProject, runProjects, setProjectLang } from "./projects.ts";
import { agentList, agentText, findAgent, selectSquad } from "./prompt.ts";
import { addProjectSubagents, projectSettingsView, saveCommon, saveConfig, saveProjectSettings, settingsView, type ProjectSettingsView, type SubagentsAdded } from "./settings-api.ts";
import { addSubagents, subagentState } from "./subagents.ts";
import { setLang, T, TEXTS } from "./texts/index.ts";

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "aigentrica-subagents-")));
after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
setLang("en");
let n = 0;
/** A home with one registered project, «My shop», and a common configuration. */
function place(common: Partial<Config> = {}) {
  const home = join(temp, `home${++n}`);
  const root = join(temp, `shop${n}`);
  mkdirSync(join(home, ".aigentrica"), { recursive: true, mode: 0o700 });
  mkdirSync(root);
  addProject(root, "My shop", home);
  writeConfig(configPath(home), { ...DEFAULTS, lang: "en", ...common });
  return { home, root, id: projectKey(root) };
}
const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const files = (root: string) => (existsSync(join(root, ".claude", "agents")) ? readdirSync(join(root, ".claude", "agents"), { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".md")) : []);
const specialists = loadCatalog("en").flatMap((d) => d.agents.filter((a) => a.number !== 1));

/** Runs a command capturing what it prints. */
async function output(command: () => number | Promise<number>) {
  const write = { out: process.stdout.write, err: process.stderr.write };
  let text = "";
  process.stdout.write = process.stderr.write = ((chunk: string) => ((text += chunk), true)) as typeof process.stdout.write;
  try {
    return { code: await command(), text };
  } finally {
    process.stdout.write = write.out;
    process.stderr.write = write.err;
  }
}

test("the value: project, then common, then off; no file of the project turns it on", () => {
  const { home, root, id } = place();
  assert.deepEqual(effective(home, {}, root).subagents, { value: false, from: "common" });
  mkdirSync(join(root, ".claude"));
  for (const name of ["aigentrica.json", ".claude/settings.json", "config.json"]) writeFileSync(join(root, name), JSON.stringify({ version: 1, subagents: true }));
  assert.equal(effective(home, {}, root).subagents.value, false);
  writeConfig(configPath(home), { ...DEFAULTS, subagents: true });
  assert.deepEqual(effective(home, {}, root).subagents, { value: true, from: "common" });
  saveProjectSettings(home, { project: id, subagents: false });
  assert.deepEqual(effective(home, {}, root).subagents, { value: false, from: "project", project: id });
  assert.deepEqual(effective(join(temp, "nobody"), {}).subagents, { value: false, from: "default" });
});

test("the files: no key until it is turned on, so an earlier version still reads them", () => {
  const { home, id } = place();
  const own = join(home, ".aigentrica", "project-settings.json");
  assert.ok(!("subagents" in json(configPath(home))));
  saveProjectSettings(home, { project: id, panel: true });
  assert.deepEqual(json(own).projects, { [id]: { panel: true } });
  const config = (changes: object) => saveConfig(home, { fingerprint: settingsView(home, false).config.fingerprint, changes });
  assert.equal(config({ subagents: true }).status, 200);
  assert.equal(json(configPath(home)).subagents, true);
  assert.deepEqual(readConfig(configPath(home)), { config: { ...DEFAULTS, lang: "en", subagents: true } });
  config({ subagents: false });
  assert.ok(!("subagents" in json(configPath(home))));
  assert.equal(config({ subagents: "yes" }).status, 400);
  saveProjectSettings(home, { project: id, panel: null, subagents: true });
  assert.deepEqual(json(own).projects, { [id]: { subagents: true } });
  saveProjectSettings(home, { project: id, subagents: null });
  assert.deepEqual(json(own).projects, {});
});

test("new projects: a choice about the files stays; without one it follows the setting and leaves no key", () => {
  const { home } = place();
  const save = (subagents: boolean) => {
    assert.equal(saveCommon(home, { fingerprint: settingsView(home, false).newProjects.fingerprint, values: { subagents } }).status, 200);
    return json(commonPath(home)).subagents;
  };
  assert.equal(save(false), undefined, "off, as today");
  writeConfig(configPath(home), { ...DEFAULTS, subagents: true });
  assert.equal(save(true), undefined, "not a choice: it follows");
  assert.equal(save(false), false, "a no with the setting on");
  assert.equal(save(true), undefined);
  writeConfig(configPath(home), DEFAULTS);
  assert.equal(save(true), true);
  writeConfig(configPath(home), { ...DEFAULTS, subagents: true });
  assert.equal(save(true), true, "a yes already made is kept");
});

test("off, the texts for Claude are the ones of before; on, only the three that say who loads the specialists change", () => {
  const o = { agents: 56, departments: 5, codes: "AISA", example: "aisa-01-software", exampleId: "AISA-01", panel: "on", report: true } as const;
  try {
    for (const lang of ["it", "en"] as const) {
      setLang(lang);
      const text = TEXTS[lang].server;
      assert.equal(text.instructions({ ...o, subagents: false }), text.instructions(o));
      assert.match(text.instructions(o), lang === "it" ? /Per gli agenti di AIgentrica usa agent e non i subagent locali/ : /For AIgentrica's agents use agent, not local subagents/);
      const on = text.instructions({ ...o, subagents: true });
      assert.match(on, lang === "it" ? /L'utente ha acceso «Agenti come subagent»: è la sua richiesta di usarli\./ : /The user has turned on «Agents as subagents»: that is their request to use them\./);
      assert.doesNotMatch(on, lang === "it" ? /non i subagent locali|carica gli specialisti con agent/ : /not local subagents|load the specialists with agent/);
      const catalog = selectSquad(loadCatalog(lang));
      const names = new Map([...subagentIds(loadCatalog(lang), subagentsDir(lang))].map(([name, id]) => [id, name]));
      assert.doesNotMatch(agentList(catalog), /Subagent: /);
      const list = agentList(catalog, undefined, names);
      assert.ok(Buffer.byteLength(list) <= 12_288);
      assert.equal(list.match(/Subagent: /g)!.length, 51, "every specialist, no director");
      assert.match(list, /AISA-04 · .+ Subagent: sw-backend-developer\.$/m);
      for (const id of ["AISA-01", "AISA-04"]) {
        const found = findAgent(catalog, id)!;
        const [off, turned] = [agentText(found, "x"), agentText(found, "x", { subagents: true })];
        assert.equal(agentText(found, "x", { subagents: false }), off);
        const [before, now] = [off.split("\n"), turned.split("\n")];
        assert.equal(now.length, before.length);
        assert.equal(now.filter((line, i) => line !== before[i]).length, id === "AISA-01" ? 2 : 1, `${lang} ${id}`);
      }
    }
  } finally {
    setLang("en");
  }
});

test("the server reads the setting of the project it starts in", async () => {
  const { home, root, id } = place({ panel: false, updateCheck: false });
  const ask = async (cwd: string) => {
    const client = new Client({ name: "test", version: "1.0.0" });
    const args = [join(import.meta.dirname, "server.ts")];
    await client.connect(new StdioClientTransport({ command: process.execPath, args, cwd, stderr: "ignore", env: { ...(process.env as Record<string, string>), HOME: home, USERPROFILE: home } }));
    try {
      const list = (await client.callTool({ name: "list_agents", arguments: { department: "AISA" } })) as { content: { text: string }[] };
      return [/Agents as subagents/.test(client.getInstructions() ?? ""), /Subagent: sw-qa-engineer\./.test(list.content[0]!.text)];
    } finally {
      await client.close();
    }
  };
  assert.deepEqual(await ask(root), [false, false]);
  saveProjectSettings(home, { project: id, subagents: true });
  assert.deepEqual(await ask(root), [true, true]);
  assert.deepEqual(await ask(temp), [false, false], "only in that project");
});

test("the copy: only the missing specialists, equal to init's; what is there stays; a second time adds nothing", () => {
  const { home, root, id } = place({ subagents: true });
  const view = () => (projectSettingsView(home, id).result as ProjectSettingsView).subagents;
  // Another folder and another text, with the name of one of ours: the user's own version, not a missing file.
  const mine = join(root, ".claude", "agents", "mine", "qa.md");
  mkdirSync(dirname(mine), { recursive: true });
  writeFileSync(mine, "---\r\nname: sw-qa-engineer\r\nmodel: opus\r\n---\r\nMine");
  assert.equal(specialists.length, 51);
  assert.equal(view().files!.missing.length, 50);
  assert.equal(view().files!.linked, false);
  assert.equal(view().files!.folder, join(root, ".claude", "agents"));
  assert.ok(!view().files!.missing.some(({ id: agent }) => agent.endsWith("-01") || agent === "AISA-08"));

  const done = addProjectSubagents(home, { project: id }).result as SubagentsAdded;
  assert.deepEqual([done.added, done.total, done.problem, done.settings.subagents.files!.missing], [50, 50, null, []]);
  assert.equal(readFileSync(mine, "utf8"), "---\r\nname: sw-qa-engineer\r\nmodel: opus\r\n---\r\nMine");
  const init = projectFiles({ name: "My shop", date: "2026-01-01", lang: "en", subagents: true });
  for (const file of files(root).filter((f) => !f.startsWith("mine"))) assert.equal(readFileSync(join(root, ".claude", "agents", file), "utf8"), init.get(`.claude/agents/${file.replaceAll("\\", "/")}`), file);
  assert.deepEqual(addSubagents(home, root), { added: 0, total: 0, problem: null });
  assert.equal(files(root).length, 51);
});

test("the copy follows the squad and the project's language; the request carries only the project", () => {
  const { home, root, id } = place({ subagents: true });
  setProjectLang(home, id, "it");
  saveProjectSettings(home, { project: id, agents: "aisa-01,aisa-04,aiwda-05" });
  const state = subagentState(home, root);
  assert.deepEqual(state.missing.map((m) => m.id).sort(), ["AISA-04", "AIWDA-05"]);
  assert.equal(state.command, `aigentrica-mcp init ${root} --name "My shop" --lang it --existing --subagents`);
  for (const sent of [{}, { project: id, file: "../x.md" }, { project: 3 }]) assert.equal(addProjectSubagents(home, sent).status, 400);
  assert.equal(addProjectSubagents(home, { project: "0".repeat(32) }).status, 404);
  assert.deepEqual(files(root), []);
  assert.deepEqual(addSubagents(home, root), { added: 2, total: 2, problem: null });
  assert.match(readFileSync(join(root, ".claude", "agents", "software", "sw-backend-developer.md"), "utf8"), /^Primo passo: /m);
});

test("a link on the way: nothing is written through it, and what it holds counts", { skip: process.platform === "win32" && "links need rights" }, () => {
  for (const at of [".claude", ".claude/agents", ".claude/agents/software"]) {
    const { home, root } = place({ subagents: true, agents: "aisa" });
    const outside = join(temp, `outside${n}`);
    mkdirSync(outside);
    mkdirSync(dirname(join(root, at)), { recursive: true });
    symlinkSync(outside, join(root, at));
    assert.equal(subagentState(home, root).linked, true, at);
    assert.deepEqual(addSubagents(home, root), { added: 0, total: 11, problem: T.settings.subagentsLinked }, at);
    assert.deepEqual(readdirSync(outside), [], at);
  }
  const { home, root } = place({ subagents: true, agents: "aisa-01,aisa-04" });
  const shared = join(temp, `shared${n}`);
  mkdirSync(shared);
  writeFileSync(join(shared, "x.md"), "---\nname: sw-backend-developer\n---\n");
  symlinkSync(shared, join(shared, "again"));
  mkdirSync(join(root, ".claude"));
  symlinkSync(shared, join(root, ".claude", "agents"));
  assert.deepEqual(subagentState(home, root).missing, []);
  assert.equal(subagentState(home, root).linked, false, "nothing to write");
});

test("a file with another name inside is not touched; a copy that stops says why, keeps what it wrote and goes on later", async (t) => {
  const { home, root } = place({ subagents: true, agents: "aisa-04,aiwda-05" });
  const taken = join(root, ".claude", "agents", "software", "sw-backend-developer.md");
  mkdirSync(dirname(taken), { recursive: true });
  writeFileSync(taken, "---\nname: other\n---\n");
  assert.deepEqual(addSubagents(home, root), { added: 1, total: 2, problem: T.settings.subagentTaken(".claude/agents/software/sw-backend-developer.md") });
  assert.equal(readFileSync(taken, "utf8"), "---\nname: other\n---\n");
  await t.test("no permission", { skip: (process.platform === "win32" || process.getuid?.() === 0) && "permissions of the user" }, () => {
    const other = place({ subagents: true, agents: "aisa-04,aiwda-05" });
    const locked = join(other.root, ".claude", "agents", "web-design");
    mkdirSync(locked, { recursive: true });
    chmodSync(locked, 0o500);
    const stopped = addSubagents(other.home, other.root);
    assert.deepEqual([stopped.added, stopped.total], [1, 2]);
    assert.match(stopped.problem!, /^\.claude\/agents\/web-design\/.+ \(EACCES\)\.$/);
    chmodSync(locked, 0o700);
    assert.deepEqual(addSubagents(other.home, other.root), { added: 1, total: 1, problem: null });
  });
});

test("projects subagents, status and doctor: the value, where it comes from and how many files are missing", async () => {
  const { home, root, id } = place({ agents: "aisa" });
  const run = (value: string) => output(() => runProjects(["subagents", "My shop", value], home, home));
  const doctor = () => diagnose({ home, root, nodeVersion: process.versions.node, platform: process.platform, latest: null, serverPath: "", tracked: () => false });
  mkdirSync(join(root, "plan"));
  writeFileSync(join(root, "plan", "README.md"), "# Plan\n");
  assert.ok(!doctor().some((c) => /^Agents as subagents/.test(c.text)), "off for everyone: nothing new");
  assert.doesNotMatch((await output(() => runStatus([root], home))).text, /^Agents as subagents/m);

  const command = `aigentrica-mcp init ${root} --name "My shop" --lang en --existing --subagents`;
  assert.deepEqual(await run("on"), { code: 0, text: `${T.projects.subagentsSet("My shop", true)}\n${T.projects.subagentsMissing(11, command)}\n` });
  const checks = doctor();
  assert.match((await output(() => runStatus([root], home))).text, /^Agents as subagents: on, from this project\. /m);
  assert.ok(checks.some((c) => c.level === "ok" && c.text === `Agents as subagents: on, from this project. To go back to the common value: aigentrica-mcp projects subagents ${id} common`));
  assert.ok(checks.some((c) => c.level === "warn" && c.text === T.doctor.subagentsMissing(11) && c.fix === command));
  addSubagents(home, root);
  assert.ok(!doctor().some((c) => c.fix === command));
  assert.deepEqual(await run("common"), { code: 0, text: `${T.projects.asCommon.subagents("My shop", false)}\n` });
  assert.equal((await run("maybe")).code, 2);
});
