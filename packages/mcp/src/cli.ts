// Read-only CLI of the catalogue (F58-07): `list`, `agent` and `library` print to stdout the same texts as the
// list_agents, agent and library tools, without starting the server. They serve outside an MCP client, for example
// `npx @aigentrica/mcp agent aisa-12 | claude -p "…"`. The agent text always has full common rules and index
// (every command is a session of its own) and no rating offer or report, which live only in the server.
import { parseArgs } from "node:util";
import { loadCatalog } from "./catalog.ts";
import { agentList, agentText, cardText, findAgent, selectSquad, today } from "./prompt.ts";
import { lang, T } from "./texts/index.ts";

export const CLI_COMMANDS = ["list", "agent", "library"] as const;
export type CliCommand = (typeof CLI_COMMANDS)[number];

const out = (text: string) => process.stdout.write(text.endsWith("\n") ? text : `${text}\n`);
const err = (text: string) => process.stderr.write(`${text}\n`);

/** Runs a CLI command and gives the exit code: 0 success, 1 agent or card not found, 2 wrong usage. */
export function runCli(command: CliCommand, args: string[]): number {
  let positionals: string[];
  let task: string | undefined;
  try {
    // The server already read --lang at startup; here it is just accepted.
    const parsed = parseArgs({ args, options: { lang: { type: "string" }, task: { type: "string" } }, allowPositionals: true });
    positionals = parsed.positionals;
    task = parsed.values.task;
    if (task !== undefined && command !== "agent") throw new Error("--task");
  } catch {
    err(T.cli.usage);
    return 2;
  }
  const squad = selectSquad(loadCatalog(lang));

  if (command === "list") {
    if (positionals.length > 1) return (err(T.cli.usage), 2);
    const code = positionals[0]?.toUpperCase();
    if (code && !squad.some((d) => d.code === code)) return (err(T.cli.unknownDepartment(positionals[0]!, squad.map((d) => d.code).join(", "))), 1);
    out(agentList(squad, code));
    return 0;
  }

  const [id, ...cards] = positionals;
  if (!id || (command === "agent" && cards.length > 0) || (command === "library" && cards.length === 0)) return (err(T.cli.usage), 2);
  const found = findAgent(squad, id);
  if (!found) return (err(T.cli.agentNotFound), 1);

  if (command === "agent") {
    out(agentText(found, task));
    return 0;
  }

  const { library, code } = found.department;
  if (library.length === 0) return (err(T.server.library.empty(code)), 1);
  const unknown = cards.filter((card) => !library.some((c) => c.id === card));
  if (unknown.length > 0) return (err(T.server.library.unknown(code, unknown.join(", "), library.map((c) => c.id).join(", "))), 1);
  const date = today();
  out([...new Set(cards)].map((card) => cardText(library.find((c) => c.id === card)!, date)).join("\n\n---\n\n"));
  return 0;
}
