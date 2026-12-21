// Prints the text the MCP server gives for an agent, with the task: it is the input of the examples/ tests (F24), so a
// subagent receives the same text as a client. Usage: npm run agent-text -- aisa-09 "<task>"
// With --sizes (F40) it prints in Markdown the bytes of every component for all agents, in Italian and in English, and
// the other server texts: npm run -s agent-text -- --sizes [--date YYYY-MM-DD]. The date fixes the expired cards.
// With --after <id> (F41-07) first the whole text of that agent, then the text of the task's agent as the server gives it
// after it: rules and index as a reference if the department is the same. It is the context of the director → specialist flow.
// With --cards <id,id> (F44-05) it prints the library cards like the library tool, for the test subagents that do not
// have the server: npm run -s agent-text -- aisa-09 --cards mcp-2026-07-28
// With --lang it|en (F133-04) the agent text and the server texts in that language; Italian when not given, as before.
import { parseArgs } from "node:util";
import { loadCatalog } from "../packages/mcp/src/catalog.ts";
import { sizesReport } from "./agent-text-lib.ts";
import { agentText, cardText, findAgent, selectSquad, today } from "../packages/mcp/src/prompt.ts";
import { isLang, setLang } from "../packages/mcp/src/texts/index.ts";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { sizes: { type: "boolean" }, date: { type: "string" }, after: { type: "string" }, cards: { type: "string" }, lang: { type: "string" } } });
const USAGE = 'Usage: npm run agent-text -- <agent id> "<task>" [--after <id>] [--lang it|en] | <agent id> --cards <cards> [--lang it|en] | --sizes [--date YYYY-MM-DD]';
const lang = values.lang ?? "it";
if (!isLang(lang)) {
  console.error(USAGE);
  process.exit(1);
}
setLang(lang);

if (values.sizes) {
  console.log(sizesReport(values.date ?? today()));
} else {
  const [id, task] = positionals;
  const catalog = selectSquad(loadCatalog(lang));
  const found = id ? findAgent(catalog, id) : undefined;
  const before = values.after === undefined ? undefined : findAgent(catalog, values.after);
  if (!found || (values.after !== undefined && !before)) {
    console.error(USAGE);
    process.exit(1);
  }
  if (values.cards !== undefined) {
    const library = found.department.library;
    const wanted = values.cards.split(",");
    const unknown = wanted.filter((id) => !library.some((card) => card.id === id));
    if (unknown.length > 0) {
      console.error(`Cards not found in ${found.department.code}: ${unknown.join(", ")}. Available: ${library.map((card) => card.id).join(", ")}`);
      process.exit(1);
    }
    console.log(wanted.map((id) => cardText(library.find((card) => card.id === id)!, today())).join("\n\n---\n\n"));
    process.exit(0);
  }
  if (before) console.log(agentText(before) + "\n---\n");
  console.log(agentText(found, task, { known: before?.department.code === found.department.code }));
}
