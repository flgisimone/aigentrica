// The Design Studio's MCP tool (F108-04), registered by mcp-server.ts only with the panel; the work on design/ is in design.ts.
import { realpathSync } from "node:fs";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { authorise, beginReview, ignoreStitch, importable, importOptions, IMPORT_DISCARD, IMPORT_OFF, IMPORT_PLAN, noticeAccepted, planScreenFromNote, offPlanId, STITCH_ID, briefColours, decideReview, DesignError, DEVICES, MAX_BRIEF_BYTES, MAX_HTML_BYTES, readBrief, readDesign, readPlanScreens, readyToAuthorise, recordNotice, replaceSection, routes, saveBrief, saveBriefSection, savePlanned, SLUG, SOURCES, storeRevision } from "./design.ts";
import type { Panel } from "./panel.ts";
import { T } from "./texts/index.ts";

export type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

/** What the tool uses of the server's session (mcp-server.ts). */
export interface DesignSession {
  panel: Panel;
  /** How long a question waits for the user, in ms. */
  wait: number;
  panelMismatch(): string | null;
  toldMismatch(): string | null;
  showPanel(): void;
  remind<R extends ToolResult>(result: R, ...extra: (string | undefined)[]): R;
}

/**
 * F108-04: the Design Studio's tool (design.ts). Only with the panel: the server asks the notice, the reviews and the
 * authorisation there itself, so what is recorded is the user's answer, never the model's word (ADR-04).
 * `ponytail:` without the panel there is no tool; the client's forms can be added if a client needs them.
 */
export function registerDesign(server: McpServer, { panel, wait, panelMismatch, toldMismatch, showPanel, remind }: DesignSession) {
  const d = T.design;
  const text = (value: string, isError = false): ToolResult => ({ ...(isError ? { isError } : {}), content: [{ type: "text", text: value }] });
  /** No answer; with a panel of another version (F140-07) the notice says why, every time, as ask_user does. */
  function noAnswer(): ToolResult {
    return remind(text(d.noAnswer), toldMismatch() ?? undefined);
  }
  /** The user's choice among `options` (label → value), with the note; undefined without an answer. */
  async function choose<V extends string>(header: string, question: string, options: { label: string; description: string; value: V }[], signal: AbortSignal) {
    if (panelMismatch()) return undefined;
    showPanel();
    try {
      const answer = await panel.ask({ header, question, options: options.map(({ label, description }) => ({ label, description })), multiple: false }, AbortSignal.any([signal, AbortSignal.timeout(wait)]), { kind: "design", expiresAt: new Date(Date.now() + wait) });
      const picked = options.find((o) => o.label === answer.choices[0]);
      return picked ? { value: picked.value, note: answer.note } : undefined;
    } catch {
      return undefined;
    }
  }

  server.registerTool(
    "design",
    {
      title: d.title,
      description: d.description,
      inputSchema: {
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
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ action, project, name, text: brief, section, screen, device, html, path, extra: reason, route, source, stitch_screen, screens: stitchScreens }, extra) => {
      try {
        const root = realpathSync(process.cwd());
        if (action === "brief") {
          if (brief === undefined) return text(d.missing("text"), true);
          if (section) {
            saveBriefSection(root, project, section, brief);
            return remind(text(d.sectionSaved(project, section.trim())));
          }
          saveBrief(root, project, name, brief);
          return remind(text(d.briefSaved(project)));
        }
        if (action === "screens") {
          if (!readDesign(root, project)) throw new DesignError("no-project", project);
          const found = readPlanScreens(root);
          const { design, first, added, removed } = savePlanned(root, project, found.planned);
          const lines = found.skipped.map((s) => d.skippedLine(s.file, s.line, d.skipped[s.reason]!));
          if (!found.planned) return remind(text([d.noPlan, ...lines].join("\n")));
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
          return remind(
            text(
              [
                d.screensRead(found.planned.length, found.files.join(", ")),
                ...prompts.map((p) => d.screenLine(p.id, p.route, p.device, p.phase)),
                ...mismatches,
                !first && added.length ? d.added(added.join(", ")) : "",
                removed.length ? d.removed(removed.join(", ")) : "",
                ...lines,
              ]
                .filter(Boolean)
                .join("\n"),
            ),
          );
        }
        if (action === "notice") {
          if (!readDesign(root, project)) throw new DesignError("no-project", project);
          const n = d.notice;
          const answer = await choose(n.header, n.question, [
            { label: n.accept, description: n.acceptDescription, value: "yes" },
            { label: n.decline, description: n.declineDescription, value: "no" },
          ], extra.signal);
          if (!answer) return noAnswer();
          recordNotice(root, project, answer.value === "yes");
          return remind(text(answer.value === "yes" ? d.noticeAccepted : d.noticeDeclined));
        }
        if (action === "store") {
          if (!screen) return text(d.missing("screen"), true);
          if (html === undefined && path === undefined) return text(d.missing("path, html"), true);
          if (!source) return text(d.missing("source"), true);
          const stored = storeRevision(root, project, { screen, name, device, html, path, source, stitchScreen: stitch_screen, extra: reason, route });
          const off = stored.design.screens[screen]?.extra;
          const lines = [d.stored(project, screen, stored.n, stored.bytes, stored.sha256), stored.design.planned ? (off ? d.offPlan(off) : "") : d.noPlan];
          return remind(text(lines.filter(Boolean).join("\n")));
        }
        if (action === "review") {
          if (!screen) return text(d.missing("screen"), true);
          const n = beginReview(root, project, screen);
          const r = d.review;
          const answer = await choose(r.header, r.question(project, screen, n), [
            { label: r.approve, description: r.approveDescription, value: "approved" },
            { label: r.changes, description: r.changesDescription, value: "changes" },
            { label: r.reject, description: r.rejectDescription, value: "rejected" },
          ], extra.signal);
          // Without an answer the revision stays «in_review»: a later review asks again.
          if (!answer) return noAnswer();
          decideReview(root, project, screen, n, answer.value, answer.note);
          return remind(text([d.decided[answer.value], answer.note ? d.note(answer.note) : ""].filter(Boolean).join("\n")));
        }
        if (action === "import") {
          if (!stitchScreens) return text(d.missing("screens"), true);
          const design = readDesign(root, project);
          if (!design) throw new DesignError("no-project", project);
          if (design.stitch === false) throw new DesignError("without-stitch", project);
          if (!noticeAccepted(design)) throw new DesignError("no-notice", project);
          const todo = importable(design, stitchScreens);
          const i = d.import;
          if (!todo.length) return remind(text(i.nothing));
          // The plan's screens still without a revision; one picked in this sequence is not offered again.
          // `ponytail:` without tables in the plan the only choices are off plan and discard; a plain «import» if asked.
          const free = (design.planned ?? []).filter((p) => !design.screens[p.id]?.revisions.length);
          const taken = new Set([...(design.planned ?? []).map((p) => p.id), ...Object.keys(design.screens)]);
          const chosen: { stitch: string; screen: string; reason?: string }[] = [];
          const discarded: string[] = [];
          const pending: string[] = [];
          let stopped = false;
          for (const [k, s] of todo.entries()) {
            const left = free.filter((p) => !chosen.some((c) => c.screen === p.id));
            const options = importOptions(left, i);
            const header = i.header(k + 1, todo.length);
            const question = i.question(s.title, s.id);
            let answer = await choose(header, question, options, extra.signal);
            // Off plan without a reason, or «Plan screen» without a free id in the note: asked once more, then left pending.
            if (answer?.value === IMPORT_OFF && !answer.note) answer = await choose(header, `${question}\n\n${i.noteNeeded}`, options, extra.signal);
            else if (answer?.value === IMPORT_PLAN && !planScreenFromNote(answer.note, left)) answer = await choose(header, `${question}\n\n${i.planIdNeeded}`, options, extra.signal);
            if (!answer) {
              stopped = true;
              break;
            }
            const planned = answer.value === IMPORT_PLAN ? planScreenFromNote(answer.note, left) : undefined;
            if (answer.value === IMPORT_DISCARD) discarded.push(s.id);
            else if (answer.value === IMPORT_PLAN) {
              if (planned) chosen.push({ stitch: s.id, screen: planned });
              else pending.push(s.id);
            } else if (answer.value !== IMPORT_OFF) chosen.push({ stitch: s.id, screen: answer.value });
            else if (!answer.note) pending.push(s.id);
            else {
              const id = offPlanId(s.title, taken);
              taken.add(id);
              chosen.push({ stitch: s.id, screen: id, reason: answer.note.slice(0, 500) });
            }
          }
          if (discarded.length) ignoreStitch(root, project, discarded);
          const lines = [
            chosen.length ? i.steps(chosen.map((c) => i.line(c.stitch, c.screen, c.reason)).join("\n")) : "",
            discarded.length ? i.discarded(discarded.length) : "",
            pending.length ? i.pending(pending.join(", ")) : "",
            stopped ? i.stopped : "",
          ];
          return remind(text(lines.filter(Boolean).join("\n")));
        }
        const revisions = readyToAuthorise(root, project);
        const list = Object.entries(revisions).map(([key, n]) => `${key} ${n}`).join(", ");
        const a = d.authorise;
        const answer = await choose(a.header, a.question(project, list), [
          { label: a.yes, description: a.yesDescription, value: "yes" },
          { label: a.no, description: a.noDescription, value: "no" },
        ], extra.signal);
        if (!answer) return noAnswer();
        if (answer.value !== "yes") return remind(text(d.notAuthorised));
        authorise(root, project, revisions);
        return remind(text(d.authorised(list)));
      } catch (error) {
        if (error instanceof DesignError) return text(d.errors[error.code](error.detail, error.list.join(", ")), true);
        return text(d.errors["invalid-file"](`design/${project}`), true);
      }
    },
  );
}
