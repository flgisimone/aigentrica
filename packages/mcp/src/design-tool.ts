// The Design Studio's MCP tool (F108-04), registered by mcp-server.ts with the panel, or with the panel off by the user's
// choice (F165) to say that it needs it; the work on design/ is in design.ts.
import { realpathSync } from "node:fs";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { authorise, beginReview, ignoreStitch, importable, importOptions, IMPORT_DISCARD, IMPORT_OFF, IMPORT_PLAN, noticeAccepted, planScreenFromNote, offPlanId, STITCH_ID, briefColours, decideReview, DesignError, DEVICES, MAX_BRIEF_BYTES, MAX_HTML_BYTES, readBrief, readDesign, readPlanScreens, readyToAuthorise, recordNotice, replaceSection, routes, saveBrief, saveBriefSection, savePlanned, SLUG, SOURCES, storeRevision, type Design } from "./design.ts";
import type { Panel } from "./panel.ts";
import { T } from "./texts/index.ts";

export type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

/** What the tool uses of the server's session (mcp-server.ts). */
interface DesignSession {
  /** Undefined with the panel off by the user's choice: every action answers that the Studio needs it (F165). */
  panel: Panel | undefined;
  /** How long a question waits for the user, in ms. */
  wait: number;
  panelMismatch(): string | null;
  toldMismatch(): string | null;
  showPanel(): void;
  remind<R extends ToolResult>(result: R, ...extra: (string | undefined)[]): R;
}

const inputSchema = () => {
  const d = T.design;
  return {
    action: z.enum(["brief", "screens", "notice", "store", "review", "authorise", "import"]).describe(d.action),
    project: z.string().regex(SLUG).describe(d.project),
    name: z.string().max(120).optional().describe(d.name),
    text: z.string().max(MAX_BRIEF_BYTES).optional().describe(d.text),
    section: z.string().min(1).max(120).regex(/^[^\n#]+$/).optional().describe(d.section),
    screen: z.string().regex(SLUG).optional().describe(d.screen),
    device: z.enum(DEVICES).optional().describe(d.device),
    html: z.string().max(MAX_HTML_BYTES).optional().describe(d.html),
    path: z.string().min(1).max(1000).optional().describe(d.path),
    extra: z.string().max(500).optional().describe(d.extra),
    route: z.string().max(200).regex(/^\/\S*$/).optional().describe(d.route),
    source: z.enum(SOURCES).optional().describe(d.source),
    stitch_screen: z.string().regex(STITCH_ID).optional().describe(d.stitchScreen),
    screens: z
      .array(z.strictObject({ id: z.string().regex(STITCH_ID), title: z.string().max(200) }))
      .max(200)
      .optional()
      .describe(d.importScreens),
  };
};
type Args = z.infer<z.ZodObject<ReturnType<typeof inputSchema>>>;

/** One call of the tool: the project folder and the ways to ask and to answer. */
interface Call {
  root: string;
  /** The user's choice among `options` (label → value), with the note; undefined without an answer. */
  choose<V extends string>(header: string, question: string, options: { label: string; description: string; value: V }[]): Promise<{ value: V; note: string } | undefined>;
  /** The answer made of the lines that are not empty. */
  say(...lines: string[]): ToolResult;
  noAnswer(): ToolResult;
}

const text = (value: string, isError = false): ToolResult => ({ ...(isError ? { isError } : {}), content: [{ type: "text", text: value }] });
const missing = (field: string) => text(T.design.missing(field), true);

/** The design project, or the error that says to start with brief. */
function designOf(root: string, project: string): Design {
  const design = readDesign(root, project);
  if (!design) throw new DesignError("no-project", project);
  return design;
}

function brief({ project, name, text: body, section }: Args, { root, say }: Call): ToolResult {
  if (body === undefined) return missing("text");
  if (section) {
    saveBriefSection(root, project, section, body);
    return say(T.design.sectionSaved(project, section.trim()));
  }
  saveBrief(root, project, name, body);
  return say(T.design.briefSaved(project));
}

/** Reads the plan's screens and writes the list in design.json and one prompt per screen in brief.md. */
function screens({ project }: Args, { root, say }: Call): ToolResult {
  const d = T.design;
  designOf(root, project);
  const found = readPlanScreens(root);
  const { design, first, added, removed } = savePlanned(root, project, found.planned);
  const lines = found.skipped.map((s) => d.skippedLine(s.file, s.line, d.skipped[s.reason]!));
  if (!found.planned) return say(d.noPlan, ...lines);
  // The colours of the Design Brief, not those of the previous prompts.
  const colours = briefColours(replaceSection(readBrief(root, project), d.screensSection, "")).join(", ");
  // F131-03: the prompts by route, the mobile one first in each, so the mobile version is generated first.
  const order = routes(design).flatMap((g) => g.versions.map((v) => v.id));
  const prompts = [...found.planned].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  saveBriefSection(root, project, d.screensSection, prompts.map((p) => d.screenPrompt(p, design.name, colours)).join("\n\n"));
  // A stored screen keeps its device: the plan saying another one is reported, not applied.
  const mismatches = found.planned.flatMap((p) => {
    const stored = design.screens[p.id]?.device;
    return stored && stored !== p.device ? [d.deviceMismatch(p.id, stored, p.device)] : [];
  });
  return say(
    d.screensRead(found.planned.length, found.files.join(", ")),
    ...prompts.map((p) => d.screenLine(p.id, p.route, p.device, p.phase)),
    ...mismatches,
    !first && added.length ? d.added(added.join(", ")) : "",
    removed.length ? d.removed(removed.join(", ")) : "",
    ...lines,
  );
}

async function notice({ project }: Args, { root, choose, say, noAnswer }: Call): Promise<ToolResult> {
  designOf(root, project);
  const n = T.design.notice;
  const answer = await choose(n.header, n.question, [
    { label: n.accept, description: n.acceptDescription, value: "yes" },
    { label: n.decline, description: n.declineDescription, value: "no" },
  ]);
  if (!answer) return noAnswer();
  recordNotice(root, project, answer.value === "yes");
  return say(answer.value === "yes" ? T.design.noticeAccepted : T.design.noticeDeclined);
}

function store({ project, name, screen, device, html, path, extra, route, source, stitch_screen }: Args, { root, say }: Call): ToolResult {
  const d = T.design;
  if (!screen) return missing("screen");
  if (html === undefined && path === undefined) return missing("path, html");
  if (!source) return missing("source");
  const stored = storeRevision(root, project, { screen, name, device, html, path, source, stitchScreen: stitch_screen, extra, route });
  const off = stored.design.screens[screen]?.extra;
  return say(d.stored(project, screen, stored.n, stored.bytes, stored.sha256), stored.design.planned ? (off ? d.offPlan(off) : "") : d.noPlan);
}

async function review({ project, screen }: Args, { root, choose, say, noAnswer }: Call): Promise<ToolResult> {
  if (!screen) return missing("screen");
  const n = beginReview(root, project, screen);
  const r = T.design.review;
  const answer = await choose(r.header, r.question(project, screen, n), [
    { label: r.approve, description: r.approveDescription, value: "approved" },
    { label: r.changes, description: r.changesDescription, value: "changes" },
    { label: r.reject, description: r.rejectDescription, value: "rejected" },
  ]);
  // Without an answer the revision stays «in_review»: a later review asks again.
  if (!answer) return noAnswer();
  decideReview(root, project, screen, n, answer.value, answer.note);
  return say(T.design.decided[answer.value]!, answer.note ? T.design.note(answer.note) : "");
}

type StitchScreen = NonNullable<Args["screens"]>[number];
type Free = Parameters<typeof importOptions>[0];

/** Asks where a Stitch screen goes: a screen of the plan, off plan with its reason, discarded, or left pending. */
async function whereTo(s: StitchScreen, header: string, free: Free, choose: Call["choose"]): Promise<{ screen: string } | { offPlan: string } | "discard" | "pending" | "stopped"> {
  const i = T.design.import;
  const options = importOptions(free, i);
  const question = i.question(s.title, s.id);
  let answer = await choose(header, question, options);
  // Off plan without a reason, or «Plan screen» without a free id in the note: asked once more, then left pending.
  if (answer?.value === IMPORT_OFF && !answer.note) answer = await choose(header, `${question}\n\n${i.noteNeeded}`, options);
  else if (answer?.value === IMPORT_PLAN && !planScreenFromNote(answer.note, free)) answer = await choose(header, `${question}\n\n${i.planIdNeeded}`, options);
  if (!answer) return "stopped";
  if (answer.value === IMPORT_DISCARD) return "discard";
  if (answer.value === IMPORT_OFF) return answer.note ? { offPlan: answer.note } : "pending";
  const screen = answer.value === IMPORT_PLAN ? planScreenFromNote(answer.note, free) : answer.value;
  return screen ? { screen } : "pending";
}

async function importScreens({ project, screens: stitchScreens }: Args, { root, choose, say }: Call): Promise<ToolResult> {
  if (!stitchScreens) return missing("screens");
  const design = designOf(root, project);
  if (design.stitch === false) throw new DesignError("without-stitch", project);
  if (!noticeAccepted(design)) throw new DesignError("no-notice", project);
  const todo = importable(design, stitchScreens);
  const i = T.design.import;
  if (!todo.length) return say(i.nothing);
  // The plan's screens still without a revision; one picked in this sequence is not offered again.
  // `ponytail:` without tables in the plan the only choices are off plan and discard; a plain «import» if asked.
  const free = (design.planned ?? []).filter((p) => !design.screens[p.id]?.revisions.length);
  const taken = new Set([...(design.planned ?? []).map((p) => p.id), ...Object.keys(design.screens)]);
  const chosen: { stitch: string; screen: string; reason?: string }[] = [];
  const discarded: string[] = [];
  const pending: string[] = [];
  let stopped = false;
  for (const [k, s] of todo.entries()) {
    const to = await whereTo(s, i.header(k + 1, todo.length), free.filter((p) => !chosen.some((c) => c.screen === p.id)), choose);
    if (to === "stopped") {
      stopped = true;
      break;
    }
    if (to === "discard") discarded.push(s.id);
    else if (to === "pending") pending.push(s.id);
    else if ("screen" in to) chosen.push({ stitch: s.id, screen: to.screen });
    else {
      const id = offPlanId(s.title, taken);
      taken.add(id);
      chosen.push({ stitch: s.id, screen: id, reason: to.offPlan.slice(0, 500) });
    }
  }
  if (discarded.length) ignoreStitch(root, project, discarded);
  return say(
    chosen.length ? i.steps(chosen.map((c) => i.line(c.stitch, c.screen, c.reason)).join("\n")) : "",
    discarded.length ? i.discarded(discarded.length) : "",
    pending.length ? i.pending(pending.join(", ")) : "",
    stopped ? i.stopped : "",
  );
}

async function authoriseProject({ project }: Args, { root, choose, say, noAnswer }: Call): Promise<ToolResult> {
  const revisions = readyToAuthorise(root, project);
  const list = Object.entries(revisions).map(([key, n]) => `${key} ${n}`).join(", ");
  const a = T.design.authorise;
  const answer = await choose(a.header, a.question(project, list), [
    { label: a.yes, description: a.yesDescription, value: "yes" },
    { label: a.no, description: a.noDescription, value: "no" },
  ]);
  if (!answer) return noAnswer();
  if (answer.value !== "yes") return say(T.design.notAuthorised);
  authorise(root, project, revisions);
  return say(T.design.authorised(list));
}

const ACTIONS: Record<Args["action"], (args: Args, call: Call) => ToolResult | Promise<ToolResult>> = {
  brief,
  screens,
  notice,
  store,
  review,
  import: importScreens,
  authorise: authoriseProject,
};

/**
 * F108-04: the Design Studio's tool (design.ts). It works only with the panel: the server asks the notice, the reviews and the
 * authorisation there itself, so what is recorded is the user's answer, never the model's word (ADR-04).
 * `ponytail:` without the panel it only says so; the client's forms can be added if a client needs them.
 */
export function registerDesign(server: McpServer, { panel, wait, panelMismatch, toldMismatch, showPanel, remind }: DesignSession) {
  const d = T.design;
  const say: Call["say"] = (...lines) => remind(text(lines.filter(Boolean).join("\n")));
  /** No answer; with a panel of another version (F140-07) the notice says why, every time, as ask_user does. */
  const noAnswer = () => remind(text(d.noAnswer), toldMismatch() ?? undefined);
  const chooser = (panel: Panel, signal: AbortSignal): Call["choose"] => async (header, question, options) => {
    if (panelMismatch()) return undefined;
    showPanel();
    try {
      const answer = await panel.ask({ header, question, options: options.map(({ label, description }) => ({ label, description })), multiple: false }, AbortSignal.any([signal, AbortSignal.timeout(wait)]), { kind: "design", expiresAt: new Date(Date.now() + wait) });
      const picked = options.find((o) => o.label === answer.choices[0]);
      return picked ? { value: picked.value, note: answer.note } : undefined;
    } catch {
      return undefined;
    }
  };

  server.registerTool(
    "design",
    {
      title: d.title,
      description: d.description,
      inputSchema: inputSchema(),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args, { signal }) => {
      if (!panel) return remind(text(d.panelOff));
      try {
        return await ACTIONS[args.action](args, { root: realpathSync(process.cwd()), choose: chooser(panel, signal), say, noAnswer });
      } catch (error) {
        if (error instanceof DesignError) return text(d.errors[error.code](error.detail, error.list.join(", ")), true);
        return text(d.errors["invalid-file"](`design/${args.project}`), true);
      }
    },
  );
}
