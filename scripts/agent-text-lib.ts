// F40 measurements (context baseline): bytes of the texts the MCP server returns, from the same functions that compose
// them. Tokens are an estimate (bytes / 4), written as such next to the number: an exact count would need a
// provider's tokenizer, with a key.
import { cardText, agentList, agentSizes, COMPONENTS, findAgent, promptName, selectSquad, type Component, type Found, type SquadDepartment } from "../packages/mcp/src/prompt.ts";
import { loadCatalog } from "../packages/mcp/src/catalog.ts";
import { setLang, T, type Lang } from "../packages/mcp/src/texts/index.ts";

const LABELS: Record<Component, string> = {
  frame: "Cornice",
  rules: "Regole comuni",
  role: "Ruolo",
  library: "Library",
  task: "Compito",
  closing: "Report and rating",
};

/**
 * The orchestration-newsletter flow as the F34 test went through it (examples/README.md, «F34: orchestration»):
 * the business, design and privacy directors, then the software director and the specialist who writes the code.
 */
export const FLOW = ["AIBPD-01", "AIWDA-01", "AIPCA-01", "AISA-01", "AISA-06"] as const;

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
export const tokens = (bytes: number) => Math.round(bytes / 4);
const pct = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`;
const row = (cells: readonly (string | number)[]) => `| ${cells.join(" | ")} |`;
const table = (head: readonly string[], rows: readonly (readonly (string | number)[])[]) =>
  [row(head), row(head.map((_, i) => (i === 0 ? "---" : "---:"))), ...rows.map(row)].join("\n");

const total = (sizes: Record<Component, number>) => sum(Object.values(sizes));

/**
 * Bytes of the text of every agent in the flow, as the server composes it since F41 (rules and index of a department
 * already loaded as a reference, `known`), and the repeated share: rules and library of a department already loaded.
 * `before` is the same agent with the whole text, without the memory of the rules.
 */
export function flowSizes(catalog: readonly SquadDepartment[], date: string) {
  const seen = new Set<string>();
  return FLOW.map((id) => {
    const found = findAgent(catalog, id)!;
    // The server's default options with a client that has forms (Claude Code): panel on, rating in the form.
    const known = seen.has(found.department.code);
    const sizes = agentSizes(found, undefined, { report: true, date, known });
    const before = total(agentSizes(found, undefined, { report: true, date }));
    const repeated = known ? sizes.rules + sizes.library : 0;
    seen.add(found.department.code);
    return { id, sizes, total: total(sizes), before, repeated };
  });
}

function instructions(catalog: readonly SquadDepartment[], panel: boolean, ratings: boolean): string {
  const all: Found[] = catalog.flatMap((department) => department.agents.map((agent) => ({ department, agent })));
  return T.server.instructions({
    agents: all.length,
    departments: catalog.length,
    codes: catalog.map((d) => d.code).join(", "),
    example: promptName(all[0]!),
    exampleId: all[0]!.agent.id,
    panel,
    ratings,
  });
}

function section(lang: Lang, date: string): string {
  setLang(lang);
  const catalog = selectSquad(loadCatalog(lang));
  const out: string[] = [`## ${lang === "it" ? "Italiano" : "Inglese"}`];

  // The heaviest case, like the 11 KB threshold (10 KB until #147): report and rating in the text, no task.
  const agents = catalog.flatMap((department) =>
    department.agents.map((agent) => ({ department, agent, sizes: agentSizes({ department, agent }, undefined, { ratings: true, report: true, date }) })),
  );
  out.push(
    "### Per agent (bytes; report and rating included, without task)",
    table(
      ["Agent", "Total", "~tokens", ...COMPONENTS.map((c) => LABELS[c])],
      agents.map(({ agent, sizes }) => [agent.id, total(sizes), tokens(total(sizes)), ...COMPONENTS.map((c) => sizes[c])]),
    ),
  );

  out.push(
    "### Per department (average over the agents)",
    table(
      ["Department", "Agents", "Average total", "~tokens", "Common rules", "Rules share", "Average role", "Average library"],
      catalog.map((d) => {
        const mine = agents.filter((a) => a.department.code === d.code);
        const avg = (pick: (s: Record<Component, number>) => number) => Math.round(sum(mine.map((a) => pick(a.sizes))) / mine.length);
        const mean = avg(total);
        return [d.code, mine.length, mean, tokens(mean), mine[0]!.sizes.rules, pct(mine[0]!.sizes.rules, mean), avg((s) => s.role), avg((s) => s.library)];
      }),
    ),
  );

  const flow = flowSizes(catalog, date);
  const flowTotal = sum(flow.map((f) => f.total));
  const repeated = sum(flow.map((f) => f.repeated));
  const before = sum(flow.map((f) => f.before));
  // The 0.13.0 instructions are no longer in the code: the number comes from the F40 baseline (it 2658, en 2590 bytes).
  const instr0 = lang === "it" ? 2658 : 2590;
  const list = Buffer.byteLength(agentList(catalog));
  const instr = Buffer.byteLength(instructions(catalog, true, true));
  out.push(
    "### orchestration-newsletter flow (panel on, rating with the form, without task)",
    table(
      ["Text", "Bytes", "~tokens", ...COMPONENTS.map((c) => LABELS[c]), "Repeated"],
      [
        ["Server instructions", instr, tokens(instr), ...COMPONENTS.map(() => ""), ""],
        ["list_agents", list, tokens(list), ...COMPONENTS.map(() => ""), ""],
        ...flow.map((f) => [`agent ${f.id}`, f.total, tokens(f.total), ...COMPONENTS.map((c) => f.sizes[c]), f.repeated]),
        [
          "**Totale**",
          instr + list + flowTotal,
          tokens(instr + list + flowTotal),
          ...COMPONENTS.map((c) => sum(flow.map((f) => f.sizes[c]))),
          repeated,
        ],
      ],
    ),
    `Text of the agents in the flow: ${flowTotal} bytes, of which common rules ${sum(flow.map((f) => f.sizes.rules))} (${pct(sum(flow.map((f) => f.sizes.rules)), flowTotal)}) and repeated ${repeated} (${pct(repeated, flowTotal)}: the reference to rules and library of a department already loaded). The cards read with \`library\` depend on the model and are not counted.`,
    `Without the memory of the rules (every agent with the whole text, the other texts as today): agents ${before} bytes, flow ${instr + list + before} bytes (~${tokens(instr + list + before)} tokens). Difference: ${before - flowTotal} bytes (${pct(before - flowTotal, instr + list + before)} of the flow). Compared with the F40 baseline (0.13.0) the server instructions weigh ${instr - instr0} bytes more, for the sentence on full_rules and the handovers.`,
  );

  out.push(
    "### One more specialist of a department already loaded (average over the specialists)",
    table(
      ["Department", "Whole text", "With the rules already sent", "Difference", "~tokens saved"],
      catalog.map((d) => {
        const specialists = d.agents.filter((a) => a.number !== 1).map((agent) => ({ department: d, agent }));
        const avg = (known: boolean) => Math.round(sum(specialists.map((f) => total(agentSizes(f, undefined, { report: true, date, known })))) / specialists.length);
        const [full, known] = [avg(false), avg(true)];
        return [d.code, full, known, `${full - known} (${pct(full - known, full)})`, tokens(full - known)];
      }),
    ),
  );

  const chars = (panel: boolean, ratings: boolean) => instructions(catalog, panel, ratings).length;
  out.push(
    "### Other server texts",
    table(
      ["Text", "Bytes", "~tokens", "Note"],
      [
        ["Instructions, panel and ratings", instr, tokens(instr), `${chars(true, true)} characters out of 4096`],
        ["Instructions, without panel or ratings", Buffer.byteLength(instructions(catalog, false, false)), tokens(Buffer.byteLength(instructions(catalog, false, false))), `${chars(false, false)} characters out of 4096`],
        ["list_agents, the whole catalogue", list, tokens(list), `${catalog.length} departments`],
        ...catalog.map((d) => {
          const bytes = Buffer.byteLength(agentList(catalog, d.code));
          return [`list_agents, ${d.code} (or a one-department team)`, bytes, tokens(bytes), `${d.agents.length} agents`];
        }),
      ],
    ),
    "### Library cards (library tool, one card)",
    table(
      ["Department", "Cards", "Minimum", "Average", "Maximum", "~average tokens"],
      catalog.map((d) => {
        const bytes = d.library.map((card) => Buffer.byteLength(cardText(card, date)));
        const mean = bytes.length ? Math.round(sum(bytes) / bytes.length) : 0;
        return [d.code, bytes.length, bytes.length ? Math.min(...bytes) : 0, mean, bytes.length ? Math.max(...bytes) : 0, tokens(mean)];
      }),
    ),
  );
  return out.join("\n\n");
}

/** The --sizes report: the same tables in Italian and in English, at the date `date`. */
export function sizesReport(date: string): string {
  const report = [
    `Measurements of ${date} with \`npm run -s agent-text -- --sizes --date ${date}\`. Measured bytes (UTF-8); «~tokens» is an estimate, bytes / 4.`,
    section("it", date),
    section("en", date),
  ].join("\n\n");
  setLang("it");
  return report;
}
