// The text the MCP server gives the model for an agent: who it is, the department's common rules, the role file
// and, if any, the task. Everything comes from the catalogue (agents/); only the frame is here.
import { isExpired, type Agent, type Card, type Department, type Section } from "../../catalog/src/index.ts";
import { T } from "./texts/index.ts";

/** Server version, equal to the one in package.json (prompt.test.ts checks it). */
export const VERSION = "2.0.0";

/**
 * A department of the --agents team. It has no `director`: with a filtered department the director may be outside the
 * team, so the type prevents using it without checking (F12 finding).
 */
export type SquadDepartment = Omit<Department, "director">;

export interface Found {
  department: SquadDepartment;
  agent: Agent;
}

/** Finds an agent by id, case-insensitively («aisa-02» or «AISA-02»). */
export function findAgent(catalog: readonly SquadDepartment[], id: string): Found | undefined {
  const wanted = id.toUpperCase();
  for (const department of catalog) {
    const agent = department.agents.find((a) => a.id === wanted);
    if (agent) return { department, agent };
  }
  return undefined;
}

/** «AISA-02 · ALTAIR». */
export function codeName(agent: Agent): string {
  return `${agent.id} · ${agent.star}`;
}

/** Prompt name (since 0.6.0): lowercase id and department, «aisa-02-software», so the command menu shows the department. */
export function promptName({ department, agent }: Found): string {
  return `${agent.id.toLowerCase()}-${department.short.toLowerCase()}`;
}

/** One line per agent, for the prompt list and the list_agents tool. */
export function agentSummary({ department, agent }: Found): string {
  const position = agent.number === 1 ? T.prompt.director : T.prompt.specialist;
  return T.prompt.summary(agent.role, position, department.code, department.name);
}

/**
 * The --agents team: agent ids and department acronyms separated by commas, case-insensitive («aisa,aiwda-08»).
 * Returns the catalogue reduced to the team, in catalogue order and without duplicates; without a list, the whole
 * catalogue. An unknown name or an empty list is an error that names it.
 */
export function selectSquad(catalog: readonly Department[], spec?: string, form = false): SquadDepartment[] {
  if (spec === undefined) return catalog.map(({ director: _, ...d }) => d);
  const names = spec.split(",").map((name) => name.trim()).filter((name) => name !== "");
  if (names.length === 0) throw new Error(T.prompt.squadEmpty(form));
  const wanted = new Set<string>();
  const unknown: string[] = [];
  for (const name of names) {
    const department = catalog.find((d) => d.code === name.toUpperCase());
    const found = department ? undefined : findAgent(catalog, name);
    if (department) for (const agent of department.agents) wanted.add(agent.id);
    else if (found) wanted.add(found.agent.id);
    else unknown.push(name);
  }
  // In quotes (JSON.stringify), so that spaces and odd characters are visible in the client's logs too.
  if (unknown.length > 0) throw new Error(T.prompt.squadUnknown(unknown.map((n) => JSON.stringify(n)).join(", "), form));
  return catalog
    .map(({ director: _, ...d }) => ({ ...d, agents: d.agents.filter((a) => wanted.has(a.id)) }))
    .filter((d) => d.agents.length > 0);
}

/** The line the agent introduces itself with: «AISA-02 · ALTAIR — Senior Software Architect, department AISA (Software)». */
export function introLine({ department, agent }: Found): string {
  return T.prompt.intro(codeName(agent), agent.role, department.code, department.name);
}

const MODEL_NAMES = { opus: "Opus", sonnet: "Sonnet", haiku: "Haiku" } as const;

/**
 * The model recommended by the catalogue (F24), in one sentence; nothing for unmeasured roles («inherit»). The choice
 * stays with the user: the server neither sees nor chooses the client's model.
 */
export function modelAdvice(agent: Agent): string | undefined {
  if (agent.model === "inherit") return undefined;
  return T.prompt.model(MODEL_NAMES[agent.model]);
}

/** Today (YYYY-MM-DD, local time): used to flag the cards to recheck. */
export function today(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/**
 * The department library in the agent text (F25-03): how to use it and the card index (id, title, source, version,
 * date). Cards are read with the library tool; nothing if the department has no cards.
 */
export function libraryIndex({ department, agent }: Found, date: string): string[] {
  if (department.library.length === 0) return [];
  const lines = department.library.map((card) => {
    // Short line (F25, 10 KB threshold, 11 KB since #147): the library tool gives the source. «*» marks the role's cards.
    const mine = card.roles.includes(agent.id) ? " *" : "";
    const expired = isExpired(card, date) ? T.prompt.libraryExpired : "";
    return `- ${card.id}${mine}: ${card.title} (${card.version}, ${card.verified}${expired})`;
  });
  return [`## ${T.prompt.libraryHeading}`, T.prompt.libraryHelp(agent.id), lines.join("\n")];
}

/** The library of a department already sent (F41-04): only the role's cards, the index is the one received before. */
function libraryKnown({ department, agent }: Found): string[] {
  if (department.library.length === 0) return [];
  const mine = department.library.filter((card) => card.roles.includes(agent.id)).map((card) => card.id);
  return [`## ${T.prompt.libraryHeading}`, T.prompt.libraryKnown(agent.id, mine.join(", "))];
}

/** The text of a card for the library tool: title, source without URL, dates, roles and the two sections. */
export function cardText(card: Card, date: string): string {
  const expired = isExpired(card, date) ? T.prompt.cardExpired : "";
  const { name, level } = card.source;
  return [
    `# ${card.title}`,
    T.prompt.cardSource({ name, level, version: card.version, verified: card.verified, review: card.review, expired, roles: card.roles.join(", ") }),
    `## ${T.prompt.notion}\n\n${card.notion}`,
    `## ${T.prompt.application}\n\n${card.application}`,
  ].join("\n\n");
}

/** The department director in the team: it is agent 01, absent if --agents left it out. */
export function directorOf(department: SquadDepartment): Agent | undefined {
  return department.agents.find((a) => a.number === 1);
}

/** The agent's place in the hierarchy (F34-04): the director coordinates, the specialist reports to the director. */
function hierarchy({ department, agent }: Found): string {
  if (agent.number === 1) return T.prompt.lead(department.code);
  const director = directorOf(department);
  return director ? T.prompt.reportsTo(codeName(director), director.id) : T.prompt.noLead;
}

/** The components of an agent's text, in order (F40-01): the --sizes measure comes from here, not from a copy. */
export const COMPONENTS = ["frame", "rules", "role", "library", "task", "closing"] as const;
export type Component = (typeof COMPONENTS)[number];
/**
 * `known` (F41-01): the department's common rules and library index were already sent in this session with another
 * agent; in their place a reference that says how to get them in full (full_rules of the agent tool).
 */
export type TextOptions = { ratings?: boolean; report?: boolean; date?: string; known?: boolean };

/** An agent's text split by component: each entry has its paragraphs, then joined by agentText. */
export function agentParts(found: Found, task?: string, { ratings = false, report = false, date = today(), known = false }: TextOptions = {}): [Component, string[]][] {
  const { department, agent } = found;
  const advice = modelAdvice(agent);
  const trimmed = task?.trim();
  return [
    [
      "frame",
      [
        `# ${codeName(agent)} — ${agent.role}`,
        T.prompt.you(codeName(agent), agentSummary({ department, agent })),
        hierarchy(found),
        ...(advice ? [T.prompt.subagent(advice)] : []),
        T.prompt.present(introLine(found)),
      ],
    ],
    ["rules", [`## ${T.prompt.rules}`, ...(known ? [T.prompt.rulesKnown(department.code, agent.id)] : block(department.rules.intro, department.rules.sections))]],
    ["role", [`## ${T.prompt.role(agent.role)}`, ...block(agent.intro, agent.sections)]],
    ["library", known ? libraryKnown(found) : libraryIndex(found, date)],
    ["task", trimmed ? [`## ${T.prompt.task}`, trimmed] : []],
    // At the end (F23-03), after the task: it is the last thing the model reads. The rating only if the client has no
    // elicitation (with elicitation the server asks for it with a form); with the panel, the report first (report tool).
    [
      "closing",
      [...(report ? [`## ${T.prompt.report}`, T.prompt.reportAsk(agent.id)] : []), ...(ratings ? [`## ${T.prompt.rating}`, T.prompt.ratingAsk(agent.id)] : [])],
    ],
  ];
}

export function agentText(found: Found, task?: string, options: TextOptions = {}): string {
  return agentParts(found, task, options).flatMap(([, parts]) => parts).join("\n\n") + "\n";
}

/**
 * Bytes of each component in the agentText text (F40-01). Every paragraph counts with the separator that follows it
 * («\n\n», «\n» for the last), so the sum is the text length.
 */
export function agentSizes(found: Found, task?: string, options: TextOptions = {}): Record<Component, number> {
  const parts = agentParts(found, task, options);
  const sizes = Object.fromEntries(COMPONENTS.map((c) => [c, 0])) as Record<Component, number>;
  for (const [component, texts] of parts) for (const text of texts) sizes[component] += Buffer.byteLength(text) + 2;
  sizes[parts.findLast(([, texts]) => texts.length > 0)![0]] -= 1;
  return sizes;
}

/** The list_agents text: departments, director and agents of the team, or of a single department. */
export function agentList(catalog: readonly SquadDepartment[], department?: string): string {
  return catalog
    .filter((d) => !department || d.code === department)
    .flatMap((d) => [
      `## ${d.code} — ${d.name}`,
      d.summary,
      ...[directorOf(d)].filter((a) => a !== undefined).map((a) => T.server.listAgents.lead(codeName(a))),
      ...d.agents.map((agent) => [`- ${codeName(agent)}: ${agentSummary({ department: d, agent })}`, modelAdvice(agent)].filter(Boolean).join(" ")),
      "",
    ])
    .join("\n");
}

// File sections are «##»: here they go down one level, under the frame's headings.
function block(intro: string, sections: readonly Section[]): string[] {
  return [intro, ...sections.map((s) => `### ${s.heading}\n\n${s.body}`)].filter((part) => part !== "");
}
