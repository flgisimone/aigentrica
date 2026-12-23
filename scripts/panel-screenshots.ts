// Screenshots of the local panel for the site's /pannello page (F47-02, script added after F48): a test project created
// with `init`, this repository's server started with a real MCP client, the page photographed with Playwright.
// Usage: npm run -s panel-screenshots -- [--site ../aigentrica-site] [--serve it|en] [--check] [--headed]
// With --check (F148-06, #31) it writes no image: it runs only the Italian pass and its checks, among them the Design
// Studio's (opening, choosing a screen in Layers, a new revision from disk) and the focus after «Prepara di nuovo» (#56).
// With --headed the browser is visible, to watch the checks.
// With --serve (F66) it takes no screenshots: it prints the URL of the test project's panel and keeps it on until Ctrl-C,
// for trying the page by hand or with `PANEL_URL=<url> npm run dev -w @aigentrica/panel`.
// It writes <site>/src/assets/pannello/pannello-<view>-<lang>.png, twenty-one images per language (since F140 the Workspace) (since F76 also Activity,
// System, the light theme, the palette and the inspector; since F78 the inspector of a finding; since F81 Conversation and
// Decisions). Playwright and the installed
// Chrome come from the site repository, as for its e2e: no extra dependency here.
// Everything happens in temporary folders: HOME (AIgentrica configuration) and CLAUDE_CONFIG_DIR (fake session files)
// are not the user's, and a fake `open` in the PATH stops the server from opening the browser.
// ponytail: the fake command is an sh script, so the script runs on macOS and Linux; on Windows an open.cmd is needed.
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { caseDefects, caseKey, loadReferences, threshold } from "../packages/mcp/src/cases.ts";
import { keychain } from "../packages/mcp/src/credentials.ts";
import { readLivePanel } from "../packages/mcp/src/panel-process.ts";
import { evalDir } from "../packages/mcp/src/eval.ts";
import { claudeProjectDir } from "../packages/mcp/src/usage.ts";

type Lang = "it" | "en";

// The few parts of Playwright that are needed: the types are in the site repository.
// Only locators: the panel's CSP does not allow `unsafe-eval`, and a wait written as a string would not run.
interface Locator {
  filter(options: { hasText: RegExp }): Locator;
  first(): Locator;
  locator(selector: string): Locator;
  waitFor(options: { state: "visible"; timeout: number }): Promise<void>;
  boundingBox(): Promise<{ x: number; y: number; width: number; height: number } | null>;
  count(): Promise<number>;
  evaluate<T>(fn: (el: HTMLElement) => T): Promise<T>;
  click(): Promise<void>;
  screenshot(options: { path: string }): Promise<unknown>;
}
interface Page {
  goto(url: string): Promise<unknown>;
  keyboard: { press(key: string): Promise<void> };
  locator(selector: string): Locator;
  waitForTimeout(ms: number): Promise<void>;
  evaluate<T>(fn: () => T | Promise<T>): Promise<T>;
  emulateMedia(options: { reducedMotion: "reduce" | "no-preference" }): Promise<void>;
  screenshot(options: { path: string; clip?: { x: number; y: number; width: number; height: number } }): Promise<unknown>;
  setViewportSize(size: { width: number; height: number }): Promise<void>;
}
interface Browser {
  newPage(options: { viewport: { width: number; height: number }; colorScheme: "dark"; permissions: string[] }): Promise<Page>;
  close(): Promise<void>;
}
interface Playwright {
  chromium: { launch(options: { channel: string; headless: boolean }): Promise<Browser> };
}

const { values } = parseArgs({
  options: {
    site: { type: "string", default: join(import.meta.dirname, "..", "..", "aigentrica-site") },
    serve: { type: "string" },
    check: { type: "boolean", default: false },
    headed: { type: "boolean", default: false },
  },
});
const site = resolve(values.site);
const out = join(site, "src", "assets", "pannello");
const server = join(import.meta.dirname, "..", "packages", "mcp", "src", "server.ts");
const { chromium } = (await import(pathToFileURL(join(site, "node_modules", "playwright", "index.mjs")).href)) as Playwright;

/** The texts of the test project in one language: plan, audit, agent tasks, question. No real data. */
function fixture(lang: Lang) {
  const it = lang === "it";
  const row = (id: string, task: string, priority: string) => `| ${id} | ${task} | ${priority} |`;
  // F80: the phase in progress has the optional «Stato» and «Reparto» columns, the others the three of `init`.
  const full = (id: string, task: string, state: [string, string], who: string, priority: string) => `| ${id} | ${task} | ${state[it ? 0 : 1]} | ${who} | ${priority} |`;
  const tasks = it
    ? [
        full("F1-01", "Schema dei prodotti e migrazione", ["fatta", "done"], "AISA-02", "P1 — base del catalogo"),
        full("F1-02", "Pagina del catalogo con le schede", ["fatta", "done"], "AISA-05", "P1"),
        full("F1-03", "Ricerca per nome e categoria", ["fatta", "done"], "AISA-05", "P1"),
        full("F1-04", "Filtri per prezzo e disponibilità, con il conteggio (F1-UX-01)", ["in corso", "in progress"], "AISA-05, AIWDA-03", "P2"),
        full("F1-05", "Pagina del prodotto", ["da fare", "to do"], "AISA", "P2"),
        full("F1-06", "e2e del catalogo a 390 px", ["bloccata", "blocked"], "AISA-08", "P1 — obbligatoria"),
      ]
    : [
        full("F1-01", "Product schema and migration", ["fatta", "done"], "AISA-02", "P1 — base of the catalog"),
        full("F1-02", "Catalog page with product cards", ["fatta", "done"], "AISA-05", "P1"),
        full("F1-03", "Search by name and category", ["fatta", "done"], "AISA-05", "P1"),
        full("F1-04", "Filters for price and availability, with the count (F1-UX-01)", ["in corso", "in progress"], "AISA-05, AIWDA-03", "P2"),
        full("F1-05", "Product page", ["da fare", "to do"], "AISA", "P2"),
        full("F1-06", "e2e of the catalog at 390 px", ["bloccata", "blocked"], "AISA-08", "P1 — required"),
      ];
  const header = (columns: boolean) =>
    columns ? (it ? "| ID | Attività | Stato | Reparto | Priorità |\n|---|---|---|---|---|" : "| ID | Task | Status | Department | Priority |\n|---|---|---|---|---|") : `| ID | ${it ? "Attività | Priorità" : "Task | Priority"} |\n|---|---|---|`;
  const phase = (title: string, goal: string, backlog: string[], extra = "", columns = false) =>
    `# ${title}\n\n**${it ? "Obiettivo" : "Goal"}**: ${goal}\n\n## Backlog\n\n${header(columns)}\n${backlog.join("\n")}\n${extra}`;
  const name = it ? "negozio-online" : "online-shop";
  const [f0, f1, f2] = it ? ["00-base.md", "01-catalogo.md", "02-carrello.md"] : ["00-base.md", "01-catalog.md", "02-cart.md"];
  return {
    name,
    phaseFile: f1,
    tasks,
    files: {
      "plan/README.md": it
        ? `# Piano di ${name}\n\n## Decisioni\n\n| Tema | Decisione | Motivo | Stato |\n|---|---|---|---|\n| Database | SQLite in un file | Un solo server, F0 | sostituita da «Database gestito» |\n| Database gestito | PostgreSQL gestito, con i backup del fornitore | Più istanze dal rilascio, F1 | accettata |\n| Immagini | Una dimensione sola per ora | Rinviate a F3 le versioni per schermo piccolo | accettata |\n\n## Fasi\n\n| Fase | File | Contenuto | Stato |\n|---|---|---|---|\n| F0 | [${f0}](${f0}) | Base tecnica | completata |\n| F1 | [${f1}](${f1}) | Catalogo dei prodotti | in corso |\n| F2 | [${f2}](${f2}) | Carrello e ordine | da fare |\n`
        : `# Plan of ${name}\n\n## Decisions\n\n| Topic | Decision | Reason | Status |\n|---|---|---|---|\n| Database | SQLite in a file | One server, F0 | superseded by «Managed database» |\n| Managed database | Managed PostgreSQL, with the provider's backups | Several instances from the release, F1 | accepted |\n| Images | One size for now | Small screen versions postponed to F3 | accepted |\n\n## Phases\n\n| Phase | File | Content | Status |\n|---|---|---|---|\n| F0 | [${f0}](${f0}) | Technical base | completed |\n| F1 | [${f1}](${f1}) | Product catalog | in progress |\n| F2 | [${f2}](${f2}) | Cart and order | to do |\n`,
      [`plan/${f0}`]: phase(it ? "F0 — Base tecnica" : "F0 — Technical base", it ? "stack, test e CI pronti." : "stack, tests and CI ready.", [row("F0-01", it ? "Stack e struttura" : "Stack and structure", "P1")], `\n## ${it ? "Fatto" : "Done"}\n\n- **F0-01** ${it ? "fatto" : "done"}.\n`),
      [`plan/${f1}`]: phase(
        it ? "F1 — Catalogo dei prodotti" : "F1 — Product catalog",
        it ? "chi visita il negozio trova un prodotto in pochi secondi." : "a visitor finds a product in a few seconds.",
        tasks,
        it
          ? "\n## Proposte da confermare\n\n- Filtri nella barra laterale o sopra la griglia.\n\n## Criteri di accettazione\n\n- La ricerca risponde in meno di 300 ms su 1000 prodotti.\n- Catalogo usabile da tastiera e a 390 px.\n\n## Fatto\n\n- **F1-01** Schema e migrazione.\n- **F1-02** Pagina del catalogo.\n- **F1-03** Ricerca.\n\n## Rilievi aperti\n\n- P2: AISA, la ricerca non ignora gli accenti («caffe» non trova «caffè»).\n- P3: le immagini dei prodotti non hanno ancora la versione per lo schermo piccolo.\n"
          : "\n## Proposals to confirm\n\n- Filters in the sidebar or above the grid.\n\n## Acceptance criteria\n\n- Search answers in less than 300 ms on 1000 products.\n- Catalog usable by keyboard and at 390 px.\n\n## Done\n\n- **F1-01** Schema and migration.\n- **F1-02** Catalog page.\n- **F1-03** Search.\n\n## Open findings\n\n- P2: AISA, search does not ignore accents («cafe» does not find «café»).\n- P3: product images have no small screen version yet.\n",
        true,
      ),
      [`plan/${f2}`]: phase(it ? "F2 — Carrello e ordine" : "F2 — Cart and order", it ? "un ordine in tre passi." : "an order in three steps.", [row("F2-01", it ? "Carrello" : "Cart", "P1")]),
      "audit/2026-11-20-catalogo/design-ux-designer.json": `${JSON.stringify(
        {
          agent: "AIWDA-03",
          findings: [
            {
              id: "F1-UX-01",
              title: it ? "I filtri non mostrano quanti prodotti restano" : "Filters do not show how many products are left",
              priority: "P1",
              status: it ? "aperto" : "open",
              evidence: ["catalogo, 1280 px", "src/app/catalogo/filters.tsx:42"],
              rationale: it ? "Chi filtra non sa se un clic svuoterà la pagina: prova e torna indietro." : "Whoever filters does not know whether a click will empty the page: they try and go back.",
              recommendation: it ? "Il numero di prodotti accanto a ogni filtro, aggiornato mentre si sceglie." : "The number of products next to each filter, updated while choosing.",
              where: "src/app/catalogo/filters.tsx",
            },
            { id: "F1-UX-02", title: it ? "Il pulsante «Svuota» è poco visibile" : "The «Clear» button is hard to see", priority: "P3", status: it ? "aperto" : "open", evidence: "catalogo, 390 px" },
          ],
        },
        null,
        2,
      )}\n`,
      ...designFiles(it),
    },
    agents: it
      ? [
          ["AISA-01", "Apri la fase F1, catalogo dei prodotti"],
          ["AISA-02", "Schema dei prodotti e ricerca", "F1-01"],
          ["AISA-05", "Filtri del catalogo con il conteggio", "F1-04"],
          ["AIWDA-03", "Revisione dei filtri del catalogo", "F1-04"],
        ]
      : [
          ["AISA-01", "Open phase F1, product catalog"],
          ["AISA-02", "Product schema and search", "F1-01"],
          ["AISA-05", "Catalog filters with the count", "F1-04"],
          ["AIWDA-03", "Review of the catalog filters", "F1-04"],
        ],
    report: it
      ? "Esito: fatto. Rilievi: nessuno nuovo, evidenza nei test. Domande aperte: nessuna."
      : "Outcome: done. Findings: none new, evidence in the tests. Open questions: none.",
    question: it
      ? {
          header: "Filtri",
          question: "I filtri per prezzo e disponibilità (F1-04) vanno in questa fase o nella F2?",
          options: [
            { label: "In F1 (Consigliata)", description: "Il rilievo UX P1 riguarda proprio i filtri: si chiude con il catalogo." },
            { label: "In F2", description: "F1 si chiude prima; i filtri arrivano con il carrello." },
          ],
        }
      : {
          header: "Filters",
          question: "Do the price and availability filters (F1-04) go in this phase or in F2?",
          options: [
            { label: "In F1 (Recommended)", description: "The UX P1 finding is about the filters: it closes with the catalog." },
            { label: "In F2", description: "F1 closes first; the filters come with the cart." },
          ],
        },
    subagent: it ? "Test del catalogo" : "Catalog tests",
  };
}

const usage = { input_tokens: 50, output_tokens: 1500, cache_read_input_tokens: 52_000, cache_creation_input_tokens: 3000 };
const reply = (id: string, model: string, timestamp: string) => JSON.stringify({ type: "assistant", requestId: id, timestamp, message: { id: `msg_${id}`, model, content: [], usage } });
const SUBAGENT_SESSION = "00000003-0000-4000-8000-000000000000";

/**
 * Fake Claude Code session files: only token counts, model and day, like the real ones. Since F78 the days are counted
 * back from today, so Usage compares the last 7 days with the 7 before.
 */
function writeSessions(dir: string) {
  mkdirSync(dir, { recursive: true });
  const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
  const at = (ago: number, i: number) => `${day(ago)}T${String(9 + (i % 10)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}:00.000Z`;
  [11, 9, 4, 1].forEach((ago, s) => {
    const lines = Array.from({ length: 70 + s * 12 }, (_, i) => reply(`req_${ago}_${i}`, s > 0 && i % 4 === 0 ? "claude-sonnet-5-5" : "claude-opus-5-5", at(ago, i)));
    writeFileSync(join(dir, `0000000${s}-0000-4000-8000-000000000000.jsonl`), `${lines.join("\n")}\n`);
  });
}

/** A finished subagent: the panel shows only those started after the server, so it is written after the connection. */
function writeSubagent(dir: string, description: string) {
  const sub = join(dir, SUBAGENT_SESSION, "subagents");
  mkdirSync(sub, { recursive: true });
  writeFileSync(join(sub, "agent-q1.jsonl"), `${reply("req_sub", "claude-haiku-5-5", new Date().toISOString())}\n`);
  writeFileSync(join(sub, "agent-q1.meta.json"), JSON.stringify({ agentType: "sw-qa-engineer", description, finished: true }));
}

/** Results of the eval tool, as judgeRun saves them: one that holds, one that does not and one without AIgentrica (F133). */
function writeMeasures(home: string) {
  const dir = evalDir(home);
  mkdirSync(dir, { recursive: true });
  const runs = [
    // F78-06: two measurements of the same case and agent, so Ratings shows the last against the one before.
    { case: "aibpd-turnio", agent: "AIBPD-02", model: "claude-sonnet-5-5", missed: 1, tokens: 51_700, date: "2026-11-24T09:30:00.000Z" },
    { case: "aibpd-turnio", agent: "AIBPD-02", model: "claude-sonnet-5-5", missed: 0, tokens: 48_200, date: "2026-11-30T10:12:00.000Z" },
    { case: "aiwda-turnio-dashboard", agent: "AIWDA-05", model: "claude-haiku-5-5", missed: 3, tokens: 31_900, date: "2026-11-30T11:40:00.000Z" },
    // F133-05: the same case, agent and model without AIgentrica, so Quality shows a comparison.
    { case: "aibpd-turnio", agent: "AIBPD-02", model: "claude-sonnet-5-5", missed: 2, tokens: 45_100, date: "2026-11-30T10:40:00.000Z", arm: "without" },
  ] as const;
  for (const run of runs) {
    const ids = caseDefects().get(caseKey(run.case, run.agent))!;
    const found = ids.slice(0, ids.length - run.missed);
    const reference = loadReferences()[run.case]![run.agent];
    const arm = "arm" in run ? run.arm : "with";
    const bar = arm === "with" ? threshold(reference, found.length, 0) : undefined;
    const result = {
      date: run.date, version: "1.6.0", case: run.case, agent: run.agent, arm, client: "claude-code", model: run.model, effort: null, tokens: run.tokens,
      found, missed: ids.slice(found.length), false: 0, extra: 1, acceptable: 0, findings: found.length + 1,
      holds: bar?.holds ?? null,
      reference: bar && reference ? { opusFound: bar.opusFound, opusFalse: bar.opusFalse, version: reference.version, date: reference.date } : null,
    };
    writeFileSync(join(dir, `${run.date.replace(/[:.]/g, "-")}-${run.case}-${run.agent.toLowerCase()}.json`), `${JSON.stringify(result, null, 2)}\n`);
  }
}

/**
 * A design project tied to the plan (F121-13): three screens of the plan (one approved, one in review, one still to do)
 * and one stored off plan with its reason, plus one Stitch screen discarded at an import.
 */
function designFiles(it: boolean): Record<string, string> {
  const at = "2026-12-15T10:00:00.000Z";
  const revision = (n: number, state: string) => ({ n, createdAt: at, source: "stitch", state, ...(state === "approved" || state === "superseded" ? { decidedAt: at } : {}) });
  const page = (title: string) => `<!DOCTYPE html><html><body style="font-family:sans-serif;padding:32px"><h1>${title}</h1><p>${it ? "Dati d'esempio" : "Sample data"}</p></body></html>\n`;
  const design = {
    version: 1,
    name: it ? "Catalogo" : "Catalog",
    createdAt: at,
    updatedAt: at,
    notice: { version: 1, acceptedAt: at },
    planned: [
      { id: "catalogo", route: "/catalogo", phase: "F1", device: "desktop", description: it ? "Griglia dei prodotti con i filtri" : "Product grid with filters" },
      { id: "catalogo-mobile", route: "/catalogo", phase: "F1", device: "mobile", description: it ? "Griglia dei prodotti" : "Product grid" },
      { id: "prodotto", route: "/prodotto", phase: "F1", device: "desktop", description: it ? "Scheda del prodotto" : "Product page" },
    ],
    screens: {
      catalogo: { name: it ? "Catalogo" : "Catalog", device: "desktop", revisions: [revision(1, "superseded"), revision(2, "approved")] },
      "catalogo-mobile": { name: it ? "Catalogo, telefono" : "Catalog, phone", device: "mobile", revisions: [revision(1, "in_review")] },
      "banner-saldi": {
        name: it ? "Banner dei saldi" : "Sale banner",
        device: "desktop",
        extra: it ? "Chiesto per la campagna di gennaio, da mettere nel piano in F2" : "Asked for the January campaign, to add to the plan in F2",
        revisions: [revision(1, "generated")],
      },
    },
    ignored: ["4f1c2a9e8b7d6c5f4e3d2c1b0a9f8e7d"],
  };
  return {
    "design/catalogo/design.json": `${JSON.stringify(design, null, 2)}\n`,
    "design/catalogo/brief.md": it ? "# Catalogo\n\n## Design Brief\n\nColori: #1d4ed8, #0f172a.\n" : "# Catalog\n\n## Design Brief\n\nColours: #1d4ed8, #0f172a.\n",
    "design/catalogo/screens/catalogo/1.html": page(it ? "Catalogo" : "Catalog"),
    "design/catalogo/screens/catalogo/2.html": page(it ? "Catalogo" : "Catalog"),
    "design/catalogo/screens/catalogo-mobile/1.html": page(it ? "Catalogo" : "Catalog"),
    "design/catalogo/screens/banner-saldi/1.html": page(it ? "Saldi" : "Sale"),
  };
}

/** F151-11: the address the fake browser received; it writes after it started, so open_panel may answer first. */
async function openedUrl(file: string): Promise<string | undefined> {
  for (let i = 0; i < 50 && !existsSync(file); i++) await new Promise((done) => setTimeout(done, 100));
  return /https?:\/\/127\.0\.0\.1:\d+\/\S*/.exec(existsSync(file) ? readFileSync(file, "utf8") : "")?.[0];
}

// F151-06: the first step of «Add project», opened from the Workspace. Only the dialog with a margin, because the page
// behind it is blurred and would fill most of the image; with --check it only opens and closes it.
async function shootAddProject(page: Page, lang: Lang, out: string, check: boolean | undefined) {
  await page.locator("main button").filter({ hasText: lang === "it" ? /^Aggiungi progetto$/ : /^Add project$/ }).first().click();
  const dialog = page.locator('[role="dialog"]');
  await dialog.waitFor({ state: "visible", timeout: 20_000 });
  await page.waitForTimeout(500);
  const box = await dialog.boundingBox();
  const m = 48;
  if (box && !check) await page.screenshot({ path: join(out, `pannello-add-project-${lang}.png`), clip: { x: box.x - m, y: box.y - m, width: box.width + 2 * m, height: box.height + 2 * m } });
  await page.keyboard.press("Escape");
}

async function shoot(lang: Lang, browser: Browser | null) {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-shots-")));
  try {
    const home = join(tmp, "home");
    const bin = join(tmp, "bin");
    const f = fixture(lang);
    const project = join(tmp, f.name);
    mkdirSync(home);
    mkdirSync(bin);
    mkdirSync(project);
    for (const name of ["open", "xdg-open"]) {
      // F151-11: open_panel gives the address only when the browser does not start, so the fake one keeps it.
      writeFileSync(join(bin, name), `#!/bin/sh\nprintf '%s\\n' "$1" > '${join(tmp, "opened.txt")}'\n`);
      chmodSync(join(bin, name), 0o755);
    }
    const env = { ...process.env, HOME: home, CLAUDE_CONFIG_DIR: join(tmp, "claude"), PATH: `${bin}${delimiter}${process.env.PATH ?? ""}` } as Record<string, string>;
    execFileSync(process.execPath, [server, "init", "--name", f.name, "--lang", lang], { cwd: project, env, stdio: "ignore" });
    // F140-09: the single panel reads only registered projects; with one in the registry the page opens on it.
    execFileSync(process.execPath, [server, "projects", "add"], { cwd: project, env, stdio: "ignore" });
    rmSync(join(project, "plan"), { recursive: true, force: true });
    for (const [path, text] of Object.entries(f.files)) {
      mkdirSync(join(project, path, ".."), { recursive: true });
      writeFileSync(join(project, path), text);
    }
    execFileSync("git", ["add", "-A"], { cwd: project, env });
    execFileSync("git", ["-c", "user.name=prova", "-c", "user.email=prova@example.invalid", "commit", "-qm", "piano"], { cwd: project, env });
    writeSessions(claudeProjectDir(project, env));
    writeMeasures(home);
    // F140-09: the single panel is shared by the sessions and speaks the language of the configuration, not of one session.
    writeFileSync(join(home, ".aigentrica", "config.json"), `${JSON.stringify({ version: 1, lang })}\n`);

    const client = new Client({ name: "panel-screenshots", version: "1.0.0" });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [server, "--lang", lang, "--no-update-check"], cwd: project, env, stderr: "ignore" }));
    try {
      await client.callTool({ name: "open_panel", arguments: {} });
      const url = await openedUrl(join(tmp, "opened.txt"));
      if (!url) throw new Error("panel URL not found");
      const base = new URL(url).origin;
      writeSubagent(claudeProjectDir(project, env), f.subagent);
      if (!browser) {
        for (const [i, [id, task, taskId]] of f.agents.entries()) {
          await client.callTool({ name: "agent", arguments: { id, task, ...(taskId ? { task_id: taskId } : {}) } });
          if (i < f.agents.length - 1) await client.callTool({ name: "report", arguments: { id, summary: f.report } });
        }
        void client.callTool({ name: "ask_user", arguments: f.question }, undefined, { timeout: 3_600_000 }).catch(() => {});
        // F151-11: the opening code lasts a minute and opens once; by hand, the address with the test home's token.
        console.log((await readLivePanel(home))?.url ?? url);
        await new Promise((done) => process.once("SIGINT", done));
        return;
      }
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, colorScheme: "dark", permissions: ["notifications"] });
      await page.goto(url);
      for (const [i, [id, task, taskId]] of f.agents.entries()) {
        await client.callTool({ name: "agent", arguments: { id, task, ...(taskId ? { task_id: taskId } : {}) } });
        if (i < f.agents.length - 1) await client.callTool({ name: "report", arguments: { id, summary: f.report } });
      }
      // The question stays open: the client waits for it until it closes, and the page shows it in Session.
      void client.callTool({ name: "ask_user", arguments: f.question }, undefined, { timeout: 600_000 }).catch(() => {});

      // The attention button counts the open question and the notices: when it counts something, the
      // data has arrived. Since F76 the button of the top bar shows only the number: its name says the rest.
      // F140-09: in the Workspace only the question counts, so the label may be singular («1 cosa aspetta te»).
      const attention = page.locator(lang === "it" ? 'button[aria-label$=" te"]' : 'button[aria-label$=" you"]:not([aria-label^="Nothing"])');
      const ready = attention;
      const view = async (hash: string) => {
        await page.goto(`${base}/#/${hash}`);
        await ready.waitFor({ state: "visible", timeout: 20_000 });
        await page.waitForTimeout(1500);
      };
      const save = async (name: string, maxHeight = 800) => {
        if (values.check) return;
        const height = Math.min(maxHeight, Math.ceil((await page.locator("body").boundingBox())?.height ?? maxHeight));
        await page.screenshot({ path: join(out, `pannello-${name}-${lang}.png`), clip: { x: 0, y: 0, width: 1280, height } });
      };
      for (const name of ["workspace", "overview", "activity", "agents", "conversation", "decisions", "plan", "roadmap", "backlog", "kanban", "findings", "quality", "usage", "system"] as const) {
        // Agents opens on the catalog (F77): sorted by last call, the agents of the session come first.
        await view(name === "overview" ? "" : name === "agents" ? "agents/directory?sort=recent" : name);
        await save(name);
      }
      await view("workspace");
      await shootAddProject(page, lang, out, values.check);
      // Prototypes studio (F131): full screen without the top bar, so it waits for the Layers tree and the preview. The
      // approved desktop screen of /catalogo, with its mobile version, a route to do and a screen off plan in Layers.
      await page.goto(`${base}/#/prototypes?design=catalogo&screen=catalogo`);
      await page.locator("[role=tree]").waitFor({ state: "visible", timeout: 20_000 });
      await page.locator("iframe").waitFor({ state: "visible", timeout: 20_000 });
      await page.waitForTimeout(2000);
      await save("design");
      // Light theme (F76-13): the button of the top bar, then back to dark for the other images.
      await view("");
      const theme = page.locator(`button[aria-label^="${lang === "it" ? "Tema" : "Theme"}"]`);
      await theme.click();
      await page.waitForTimeout(500);
      await save("overview-light");
      await theme.click();
      // The palette (F76-04), opened with its button, and the inspector of an agent (F76-03), opened from the address.
      await page.locator("button").filter({ hasText: lang === "it" ? /^Cerca/ : /^Search/ }).click();
      await page.waitForTimeout(500);
      await save("palette");
      await page.keyboard.press("Escape");
      await view("agents?inspect=agent:AISA-02");
      await save("inspector");
      // The inspector of an audit finding (F78-02), with what /api/finding reads from its file.
      await view("findings?inspect=finding:2026-11-20-catalogo/design-ux-designer.json~F1-UX-01");
      await page.locator('[role="dialog"]').filter({ hasText: lang === "it" ? /Raccomandazione/ : /Recommendation/ }).waitFor({ state: "visible", timeout: 20_000 });
      await save("inspector-finding");
      // Agent measurements, in Ratings (F60-07, F61-04, F66-10).
      await view("quality");
      // Since F78 the history card above also names the cases: the measurements card is found by its title.
      const measures = page.locator('[data-slot="card"]').filter({ hasText: lang === "it" ? /Misure degli agenti/ : /Agent measurements/ });
      await measures.waitFor({ state: "visible", timeout: 20_000 });
      // F133-06: with a run without AIgentrica the arm widened the table and pushed threshold and tokens out of the card.
      const over = await measures.locator('[data-slot="table-container"]').evaluate((el) => el.scrollWidth - el.clientWidth);
      if (over > 0) throw new Error(`Agent measurements (F133-06): at 1280 px the table is ${over} px wider than its card`);
      if (!values.check) await measures.screenshot({ path: join(out, `pannello-measures-${lang}.png`) });
      // The graph of the handoffs (F77-05), at the address of the F52 lane map it replaced.
      // F86: the five department rows make it taller; a 1080 px window reaches the first handoffs below.
      await page.setViewportSize({ width: 1280, height: 1080 });
      await view("agents/map");
      await save("agents-map", 1080);
      await page.setViewportSize({ width: 1280, height: 800 });
      // Notices: a duplicate id in the backlog, like a real format error; the attention Sheet lists it with the places.
      const phaseFile = join(project, "plan", f.phaseFile);
      writeFileSync(phaseFile, readFileSync(phaseFile, "utf8").replace(f.tasks[3]!, `${f.tasks[3]!}\n${f.tasks[3]!}`));
      await page.goto(`${base}/#/plan`);
      await attention.waitFor({ state: "visible", timeout: 20_000 });
      await attention.click();
      const error = page.locator('[role="dialog"] [role="listitem"]').filter({ hasText: lang === "it" ? /errore di formato/ : /format error/ });
      await error.waitFor({ state: "visible", timeout: 20_000 });
      const where = error.locator("button").filter({ hasText: lang === "it" ? /^Dove/ : /^Where/ });
      await where.waitFor({ state: "visible", timeout: 20_000 });
      await where.click();
      await page.waitForTimeout(800);
      await save("avvisi", 800);
      if (lang === "it") {
        await checkMotion(page, base);
        await checkConversation(page, base);
        await checkQuestion(page, base);
        await checkStudio(page, base, project);
        await checkPrepareAgain(page, base, () => execFileSync(process.execPath, [server, "projects", "github", f.name, "--state", "example-org/example-state", "--code", "example-org/example-code"], { cwd: project, env, stdio: "ignore" }));
      }
    } finally {
      await client.close();
      // F140-09: the single panel is a detached process that outlives the session: stop the one this run started.
      try {
        process.kill((JSON.parse(readFileSync(join(home, ".aigentrica", "panel.json"), "utf8")) as { pid: number }).pid);
      } catch {
        // No panel.json: the panel did not start or has already closed.
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * F85-06: the motion of the panel on the real page. With motion a new view goes through a view transition, a filter of the
 * same view does not; with reduced motion nothing does and no animation lasts; entering a view shifts no layout.
 * Throws on the first failure, so the screenshots of a panel that breaks the rule are not taken as good.
 */
async function checkMotion(page: Page, base: string) {
  const fail = (what: string) => {
    throw new Error(`Movimento del pannello (F85-06): ${what}`);
  };
  const count = () => page.evaluate(() => (window as unknown as { vt: number }).vt);
  const go = async (hash: string) => {
    // F140-IA-03: every link carries the project of the address.
    await page.locator(`[data-sidebar="sidebar"] a[href^="${hash}?project="]`).first().click();
    await page.waitForTimeout(800);
  };
  await page.keyboard.press("Escape");
  await page.goto(`${base}/#/`);
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const w = window as unknown as { vt: number };
    w.vt = 0;
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = ((update: () => void) => {
      w.vt++;
      return start(update);
    }) as typeof document.startViewTransition;
  });
  await go("#/plan");
  if ((await count()) !== 1) fail("il cambio di vista non passa dalla View Transition");
  await page.evaluate(() => {
    location.hash = "#/plan?inspect=phase:F1";
  });
  await page.waitForTimeout(500);
  if ((await count()) !== 1) fail("l'inspector o un filtro rifanno la transizione della vista");
  const shift = await page.evaluate(
    () =>
      new Promise<number>((done) => {
        let total = 0;
        new PerformanceObserver((list) => {
          for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) total += e.value;
        }).observe({ type: "layout-shift", buffered: true });
        setTimeout(() => done(total), 300);
      }),
  );
  if (shift > 0.1) fail(`spostamento del layout ${shift.toFixed(3)} (CLS > 0,1)`);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await go("#/findings");
  if ((await count()) !== 1) fail("con il movimento ridotto il cambio di vista si anima");
  const long = await page.evaluate(() => document.getAnimations().filter((a) => Number(a.effect?.getComputedTiming().duration) > 1).length);
  if (long > 0) fail(`con il movimento ridotto restano ${long} animazioni`);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  console.log("Movimento del pannello: transizione delle viste, movimento ridotto e CLS verificati");
}

/**
 * F86-06: the Conversation opens on its latest messages, the search filters with its count and marks, «Show in
 * conversation» leaves the search with the focus on the message, and the top bar does not overflow at 320 px (360 until F118-R1). Throws on the first failure, like checkMotion.
 */
async function checkConversation(page: Page, base: string) {
  const fail = (what: string) => {
    throw new Error(`Conversazione e ricerca (F86-06): ${what}`);
  };
  await page.goto(`${base}/#/conversation`);
  await page.waitForTimeout(1500);
  const area = page.locator('[data-slot="message-area"]');
  const gap = await area.evaluate((el: HTMLElement) => el.scrollHeight - el.scrollTop - el.clientHeight);
  if (gap > 48) fail(`la conversazione non si apre in fondo (${gap} px dalla fine)`);
  await page.goto(`${base}/#/conversation?q=filtri`);
  await page.waitForTimeout(1000);
  const status = await page.locator('[role="status"]').filter({ hasText: / di \d+ messaggi/ }).count();
  const marks = await area.locator("mark").count();
  if (status !== 1 || marks === 0) fail(`ricerca senza conteggio (${status}) o senza evidenziazione (${marks})`);
  await area.locator("button").filter({ hasText: /^Mostra nella conversazione$/ }).first().click();
  await page.waitForTimeout(800);
  const jumped = await page.evaluate(() => ({ slot: document.activeElement?.getAttribute("data-slot"), search: location.hash.includes("q=") }));
  if (jumped.slot !== "message" || jumped.search) fail(`«Mostra nella conversazione» non porta al messaggio (${JSON.stringify(jumped)})`);
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(`${base}/#/`);
  await page.waitForTimeout(1000);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 0) fail(`a 320 px la pagina scorre in orizzontale di ${overflow} px`);
  await page.setViewportSize({ width: 1280, height: 800 });
  console.log("Conversazione e ricerca: apertura in fondo, conteggio, evidenziazione e header a 320 px verificati");
}

/**
 * F142-07: a question with a word longer than the card (a URL) wraps inside it. A fieldset is never narrower than its
 * longest word, so before the fix the options and the note ran over the next column. The word is put in the page here,
 * after the screenshots, so they keep the fixture's text. Throws on failure, like checkMotion.
 */
async function checkQuestion(page: Page, base: string) {
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${base}/#/`);
    const legend = page.locator("form legend").first();
    await legend.waitFor({ state: "visible", timeout: 20_000 });
    const out = await legend.evaluate((el: HTMLElement) => {
      el.lastChild!.textContent = `Apri http://127.0.0.1:29991/?t=${"0123456789abcdef".repeat(4)}#/system e rispondi.`;
      const card = el.closest("form")!.parentElement!.getBoundingClientRect().right;
      return Math.round(Math.max(...[...el.closest("fieldset")!.querySelectorAll("*")].map((x) => x.getBoundingClientRect().right)) - card);
    });
    if (out > 0) throw new Error(`Domanda con un URL lungo (F142-07): a ${width} px il testo esce dalla scheda di ${out} px`);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  console.log("Domanda con un URL lungo: a capo nella scheda a 1280 e 320 px verificato");
}

/**
 * F148-06 (#31): the Design Studio on the real page. It opens with Layers and the preview, a screen chosen in Layers goes
 * to the address and to the frame, and a revision written on disk is announced without replacing the one in view until
 * «Mostra». Throws on the first failure, like checkMotion.
 */
async function checkStudio(page: Page, base: string, project: string) {
  const fail = (what: string) => {
    throw new Error(`Studio dei prototipi (F148-06, #31): ${what}`);
  };
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${base}/#/prototypes?design=catalogo&screen=catalogo`);
  await page.locator("[role=tree]").waitFor({ state: "visible", timeout: 20_000 });
  await page.locator("iframe").first().waitFor({ state: "visible", timeout: 20_000 });
  const frame = () => page.locator('[aria-label="Area di lavoro"]').first();
  await page.locator('[role=treeitem][aria-level="1"]').filter({ hasText: /Banner dei saldi/ }).first().click();
  await page.waitForTimeout(800);
  const chosen = await page.evaluate(() => location.hash);
  if (!chosen.includes("screen=banner-saldi")) fail(`la scelta in Livelli non va nell'indirizzo (${chosen})`);
  const before = await frame().evaluate((el: HTMLElement) => el.textContent ?? "");
  if (!/Banner dei saldi · Revisione 1/.test(before)) fail("la tela non mostra la schermata scelta");
  // A second revision arrives from disk, as `design` store writes it.
  const dir = join(project, "design", "catalogo");
  writeFileSync(join(dir, "screens", "banner-saldi", "2.html"), "<!DOCTYPE html><html><body><h1>Saldi 2</h1></body></html>\n");
  const file = join(dir, "design.json");
  const design = JSON.parse(readFileSync(file, "utf8")) as { updatedAt: string; screens: Record<string, { revisions: { n: number; createdAt: string; source: string; state: string }[] }> };
  const at = new Date().toISOString();
  design.screens["banner-saldi"]!.revisions.push({ n: 2, createdAt: at, source: "model", state: "generated" });
  design.updatedAt = at;
  writeFileSync(file, `${JSON.stringify(design, null, 2)}\n`);
  const show = page.locator("[role=status] button").filter({ hasText: /^Mostra$/ });
  await show.waitFor({ state: "visible", timeout: 20_000 });
  if (/Revisione 2/.test(await frame().evaluate((el: HTMLElement) => el.textContent ?? ""))) fail("la nuova revisione sostituisce da sola quella in vista");
  await show.click();
  await page.waitForTimeout(800);
  if (!/Banner dei saldi · Revisione 2/.test(await frame().evaluate((el: HTMLElement) => el.textContent ?? ""))) fail("«Mostra» non porta alla nuova revisione");
  console.log("Studio dei prototipi: apertura, scelta in Livelli e nuova revisione dal disco verificate");
}

/**
 * F148-06 (#56): after «Prepara di nuovo» the focus is on the Dialog's title, not on the Dialog. The test project gets a
 * state repository with invented names; with no token saved, prepare refuses on this computer, without any request.
 * Skipped when a GitHub token is in the keychain, so the check never sends one to the invented repositories.
 */
async function checkPrepareAgain(page: Page, base: string, register: () => void) {
  const chain = keychain();
  if ((await chain?.has("github")) || (await chain?.has("github.write"))) {
    console.log("Focus dopo «Prepara di nuovo» (#56): saltato, c'è un token GitHub salvato");
    return;
  }
  register();
  await page.goto(`${base}/#/plan?inspect=phase:F1`);
  const button = page.locator('[role="dialog"] button').filter({ hasText: /^Crea la milestone$/ }).first();
  await button.waitFor({ state: "visible", timeout: 20_000 });
  await button.click();
  const again = page.locator('[role="dialog"] button').filter({ hasText: /^Prepara di nuovo$/ });
  for (let i = 0; i < 3; i++) {
    await again.waitFor({ state: "visible", timeout: 20_000 });
    await again.click();
    await page.waitForTimeout(600);
    const focus = await page.evaluate(() => ({ slot: document.activeElement?.getAttribute("data-slot"), tag: document.activeElement?.tagName }));
    if (focus.slot !== "dialog-title") throw new Error(`Focus dopo «Prepara di nuovo» (#56): al tentativo ${i + 1} è su ${JSON.stringify(focus)}, non sul titolo`);
  }
  await page.keyboard.press("Escape");
  console.log("Focus dopo «Prepara di nuovo» (#56): sul titolo del dialogo, tre volte su tre");
}

if (values.serve === "it" || values.serve === "en") {
  await shoot(values.serve, null);
  process.exit(0);
}
const browser = await chromium.launch({ channel: "chrome", headless: !values.headed });
try {
  for (const lang of values.check ? (["it"] as const) : (["it", "en"] as const)) await shoot(lang, browser);
} finally {
  await browser.close();
}
console.log(values.check ? "Verifiche del pannello passate" : `Schermate in ${out}`);
