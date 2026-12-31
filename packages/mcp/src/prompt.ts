// The text the MCP server gives the model for an agent: who it is, the department's common rules, the role file
// and, if any, the task. Everything comes from the catalogue (agents/); only the frame is here.
import { isExpired, type Agent, type Card, type Department, type Section } from "../../catalog/src/index.ts";
import { T } from "./texts/index.ts";

/** Server version, equal to the one in package.json (prompt.test.ts checks it). */
export const VERSION = "2.31.0";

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

/** Why a squad cannot be saved, naming what is not recognised, for the panel's page and `projects agents`; undefined if it can. */
export function squadProblem(catalog: readonly Department[], agents: string): string | undefined {
  const names = agents.split(",").map((name) => name.trim()).filter((name) => name !== "");
  if (names.length === 0) return T.settings.squadEmpty;
  const unknown = names.filter((name) => {
    try {
      return selectSquad(catalog, name).length === 0;
    } catch {
      return true;
    }
  });
  return unknown.length > 0 ? T.settings.squadUnknown(unknown.join(", ")) : undefined;
}

/** The line the agent introduces itself with: «AISA-02 · ALTAIR — Senior Software Architect, department AISA (Software)». */
export function introLine({ department, agent }: Found): string {
  return T.prompt.intro(codeName(agent), agent.role, department.code, department.name);
}

const MODEL_NAMES = { fable: "Fable", opus: "Opus", sonnet: "Sonnet", haiku: "Haiku" } as const;

/**
 * The model and effort recommended by the catalogue (F24, F144), in one sentence; nothing for unmeasured roles
 * («inherit»). The choice stays with the user: the server neither sees nor chooses the client's model.
 */
export function modelAdvice(agent: Agent): string | undefined {
  if (agent.model === "inherit" || !agent.effort) return undefined;
  return T.prompt.model(MODEL_NAMES[agent.model], agent.effort);
}

/** Today (YYYY-MM-DD, local time): used to flag the cards to recheck. */
export function today(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/** The cards an agent can read (F125): its department's, then those of other departments linked to it. */
export function libraryOf(department: SquadDepartment): Card[] {
  return [...department.library, ...department.linked];
}

/** An index line: id, owner department if linked, «*» if `mark`, title, version, verification date and expiry. */
function indexLine(card: Card, department: SquadDepartment, date: string, mark = false): string {
  // Short line (F25, 10 KB threshold, 11 KB since #147): the library tool gives the source.
  const owner = card.department === department.code ? "" : ` (${card.department})`;
  const expired = isExpired(card, date) ? T.prompt.libraryExpired : "";
  return `- ${card.id}${owner}${mark ? " *" : ""}: ${card.title} (${card.version}, ${card.verified}${expired})`;
}

/**
 * The library in the agent text (F25-03; per role since F125): how to use it, the lines of the role's cards (its
 * department's and the linked ones) and «N other cards», listed by the library tool without cards. Nothing if the
 * department has no cards, own or linked.
 */
export function libraryIndex({ department, agent }: Found, date: string): string[] {
  const all = libraryOf(department);
  if (all.length === 0) return [];
  const mine = all.filter((card) => card.roles.includes(agent.id));
  const others = all.length - mine.length;
  const lines = [...mine.map((card) => indexLine(card, department, date)), ...(others > 0 ? [T.prompt.libraryOthers(others, agent.id)] : [])];
  return [`## ${T.prompt.libraryHeading}`, T.prompt.libraryHelp(agent.id), lines.join("\n")];
}

/** The library of a department already sent (F41-04): only the ids of the role's cards. */
function libraryKnown({ department, agent }: Found): string[] {
  const all = libraryOf(department);
  if (all.length === 0) return [];
  const mine = all.filter((card) => card.roles.includes(agent.id)).map((card) => card.id);
  return [`## ${T.prompt.libraryHeading}`, T.prompt.libraryKnown(agent.id, mine.join(", "))];
}

/**
 * The library tool and command (F125): with card ids, those cards (the department's or linked); without, the index
 * of all the cards the agent can read, the role's marked «*». An error is a text for the user.
 */
export function libraryRead({ department, agent }: Found, cards: readonly string[] | undefined, date: string): { text: string } | { error: string } {
  const all = libraryOf(department);
  if (all.length === 0) return { error: T.server.library.empty(department.code) };
  if (!cards || cards.length === 0) {
    const lines = all.map((card) => indexLine(card, department, date, card.roles.includes(agent.id)));
    return { text: [`## ${T.prompt.libraryHeading}`, T.prompt.libraryAll(agent.id), lines.join("\n")].join("\n\n") };
  }
  const unknown = cards.filter((id) => !all.some((c) => c.id === id));
  if (unknown.length > 0) return { error: T.server.library.unknown(department.code, unknown.join(", "), all.map((c) => c.id).join(", ")) };
  return { text: [...new Set(cards)].map((id) => cardText(all.find((c) => c.id === id)!, date)).join("\n\n---\n\n") };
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
function hierarchy({ department, agent }: Found, subagents: boolean): string {
  if (agent.number === 1) return T.prompt.lead(department.code, subagents);
  const director = directorOf(department);
  return director ? T.prompt.reportsTo(codeName(director), director.id) : T.prompt.noLead;
}

/** The components of an agent's text, in order (F40-01): the --sizes measure comes from here, not from a copy. */
export const COMPONENTS = ["frame", "rules", "role", "library", "task", "closing"] as const;
export type Component = (typeof COMPONENTS)[number];
/**
 * `known` (F41-01): the department's common rules and library index were already sent in this session with another
 * agent; in their place a reference that says how to get them in full (full_rules of the agent tool).
 * `subagents` (F172-13): «Agents as subagents» is on.
 * `issues` (F170, R42): the repository for the issues of tasks and findings, null if none is linked; without it, no line.
 */
export type TextOptions = { report?: boolean; date?: string; known?: boolean; issues?: string | null; subagents?: boolean; codex?: boolean };

/** An agent's text split by component: each entry has its paragraphs, then joined by agentText. */
export function agentParts(found: Found, task?: string, { report = false, date = today(), known = false, issues, subagents = false, codex = false }: TextOptions = {}): [Component, string[]][] {
  const { department, agent } = found;
  const advice = codex ? undefined : modelAdvice(agent);
  const trimmed = task?.trim();
  return [
    [
      "frame",
      [
        `# ${codeName(agent)} — ${agent.role}`,
        T.prompt.you(codeName(agent), agentSummary({ department, agent })),
        hierarchy(found, subagents && !codex),
        ...(codex ? [T.prompt.codex] : []),
        ...(advice ? [T.prompt.subagent(advice, subagents ? (agent.number === 1 ? "director" : "specialist") : "off")] : []),
        T.prompt.present(introLine(found)),
        ...(issues === undefined ? [] : [issues ? T.prompt.issues(issues) : T.prompt.noIssues]),
      ],
    ],
    ["rules", [`## ${T.prompt.rules}`, ...(known ? [T.prompt.rulesKnown(department.code, agent.id)] : block(department.rules.intro, department.rules.sections))]],
    ["role", [`## ${T.prompt.role(agent.role)}`, ...block(agent.intro, agent.sections)]],
    ["library", known ? libraryKnown(found) : libraryIndex(found, date)],
    ["task", trimmed ? [`## ${T.prompt.task}`, trimmed] : []],
    // At the end (F23-03), after the task: it is the last thing the model reads. With the panel, the report (report tool).
    ["closing", report ? [`## ${T.prompt.report}`, T.prompt.reportAsk(agent.id)] : []],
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

/**
 * The list_agents text: departments, director and agents of the team, or of a single department. `subagents` (F172-13),
 * with «Agents as subagents» on: agent id → name of its subagent, which stands in place of the model, already in its file.
 */
export function agentList(catalog: readonly SquadDepartment[], department?: string, subagents?: ReadonlyMap<string, string>, codex = false): string {
  const extra = (agent: Agent) => {
    if (codex) return undefined;
    const name = agent.number === 1 ? undefined : subagents?.get(agent.id);
    return name ? T.server.listAgents.subagent(name) : modelAdvice(agent);
  };
  return catalog
    .filter((d) => !department || d.code === department)
    .flatMap((d) => [
      `## ${d.code} — ${d.name}`,
      d.summary,
      ...[directorOf(d)].filter((a) => a !== undefined).map((a) => T.server.listAgents.lead(codeName(a))),
      ...d.agents.map((agent) => [`- ${codeName(agent)}: ${agentSummary({ department: d, agent })}`, extra(agent)].filter(Boolean).join(" ")),
      "",
    ])
    .join("\n");
}

// File sections are «##»: here they go down one level, under the frame's headings.
function block(intro: string, sections: readonly Section[]): string[] {
  return [intro, ...sections.map((s) => `### ${s.heading}\n\n${s.body}`)].filter((part) => part !== "");
}
