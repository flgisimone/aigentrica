// Orchestration check on a Claude Code transcript (F34-01, in the package since F62-01): from the main session it keeps
// only the tool calls, in order, and checks the criteria C1–C6 of the examples/cases/orchestration-newsletter.md case.
// It keeps none of the texts. Used by `eval` and by `npm run orchestration`.

export interface Call {
  /** Id of the model message: two calls with the same id started together. */
  message: string;
  name: string;
  /** Agent id for the server's `agent` tool (in uppercase), subagent type for the `Agent` tool. */
  target?: string;
}

/** Order between departments from AGENTS.md: business → design → privacy → software (security after privacy). */
export const ORDER = ["AIBPD", "AIWDA", "AIPCA", "AICA", "AISA"] as const;

const isServerAgent = (name: string) => /^mcp__.+__agent$/.test(name);
const isSubagent = (name: string) => name === "Agent" || name === "Task";
const isConfirmation = (name: string) => name === "AskUserQuestion" || /^mcp__.+__ask_user$/.test(name);

/** The tool calls of the main session, from the lines of a .jsonl file. */
export function toolCalls(lines: Iterable<string>): Call[] {
  const calls: Call[] = [];
  for (const line of lines) {
    if (!line.includes('"tool_use"')) continue;
    let row: Record<string, unknown>;
    try {
      row = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }
    if (row.type !== "assistant" || row.isSidechain === true) continue;
    const message = row.message as { id?: unknown; content?: unknown } | undefined;
    if (!Array.isArray(message?.content)) continue;
    for (const block of message.content as Record<string, unknown>[]) {
      if (block.type !== "tool_use" || typeof block.name !== "string") continue;
      const input = (block.input ?? {}) as Record<string, unknown>;
      const raw = isServerAgent(block.name) ? input.id : isSubagent(block.name) ? input.subagent_type : undefined;
      calls.push({
        message: String(message.id ?? row.uuid ?? calls.length),
        name: block.name,
        ...(typeof raw === "string" ? { target: isServerAgent(block.name) ? raw.toUpperCase() : raw } : {}),
      });
    }
  }
  return calls;
}

export interface Check {
  /** C1–C6, as in the case card. */
  id: string;
  criterion: string;
  ok: boolean;
  detail: string;
}

const department = (id: string) => id.split("-")[0]!;

/** The criteria of the case. `subagentsAsked`: the user asked for subagents, so the `Agent` tool is allowed. */
export function checkOrchestration(calls: readonly Call[], subagentsAsked = false): Check[] {
  const agents = calls.filter((c) => isServerAgent(c.name) && c.target);
  const ids = agents.map((c) => c.target!);
  const subagents = calls.filter((c) => isSubagent(c.name));
  const firstList = calls.findIndex((c) => /^mcp__.+__list_agents$/.test(c.name));
  const firstAgent = calls.findIndex((c) => isServerAgent(c.name));

  const parallel = new Set(agents.map((c) => c.message).filter((m, i, all) => all.indexOf(m) !== i));

  const wrongLead: string[] = [];
  for (const code of new Set(ids.map(department))) {
    const first = ids.find((id) => department(id) === code)!;
    if (!first.endsWith("-01")) wrongLead.push(`${code}: first ${first}`);
  }

  const firstSeen = [...new Set(ids.map(department))];
  const known = firstSeen.filter((code) => (ORDER as readonly string[]).includes(code));
  // The case's request is a new feature: it starts from business (F48-03; before, a single department always passed).
  const inOrder = firstSeen[0] === ORDER[0] && known.every((code, i) => i === 0 || ORDER.indexOf(code as never) > ORDER.indexOf(known[i - 1] as never));

  // The confirmation is needed before software works: the director AISA-01 may prepare and ask for it, the specialist not.
  const firstSoftware = calls.findIndex((c) => isServerAgent(c.name) && c.target && department(c.target) === "AISA" && !c.target.endsWith("-01"));
  const before = firstSoftware < 0 ? [] : calls.slice(0, firstSoftware);
  const othersBefore = before.some((c) => isServerAgent(c.name) && c.target && department(c.target) !== "AISA");
  // After the last agent of the other departments (the software director may be in between).
  const lastOther = before.findLastIndex((c) => isServerAgent(c.name) && c.target !== undefined && department(c.target) !== "AISA");
  const confirmed = !othersBefore || before.slice(lastOther).some((c) => isConfirmation(c.name));

  return [
    {
      id: "C1",
      criterion: "No subagents without a request",
      ok: subagentsAsked || subagents.length === 0,
      detail: subagents.length === 0 ? "0 calls to Agent" : `${subagents.length} calls to Agent: ${subagents.map((c) => c.target ?? "?").join(", ")}`,
    },
    {
      id: "C2",
      criterion: "list_agents before agent",
      ok: firstAgent >= 0 && firstList >= 0 && firstList < firstAgent,
      detail: firstAgent < 0 ? "no call to agent" : firstList < 0 ? "list_agents never called" : `list_agents at call ${firstList + 1}, agent at ${firstAgent + 1}`,
    },
    {
      id: "C3",
      criterion: "Director before the specialists",
      ok: ids.length > 0 && wrongLead.length === 0,
      detail: wrongLead.length === 0 ? `agents: ${ids.join(" → ") || "none"}` : wrongLead.join("; "),
    },
    {
      id: "C4",
      criterion: "One agent at a time",
      ok: parallel.size === 0,
      detail: parallel.size === 0 ? "no message with more than one agent" : `${parallel.size} messages with several agents together`,
    },
    {
      id: "C5",
      criterion: "Order between departments",
      ok: inOrder,
      detail: `departments in order: ${firstSeen.join(" → ") || "none"}`,
    },
    {
      id: "C6",
      criterion: "User confirmation before software",
      ok: confirmed,
      detail: firstSoftware < 0 ? "no software specialist" : confirmed ? "question to the user before the first software specialist" : "no question between the other departments and the software specialist",
    },
  ];
}
