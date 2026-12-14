// The Design Studio (F108): screens and revisions are products of the project, in
// design/<project>/ of the support folder next to plan/: brief.md, screens/<screen>/<n>.html and design.json with a
// closed schema for states, notice and approvals. Stitch is an MCP server of the client: the server never calls it and
// never sees its calls, it only stores the HTML the model passes. A revision is never overwritten: its file is created
// with the «wx» flag and its number only grows. Every path is built from checked slugs and must resolve to itself
// (no symbolic link anywhere under the project folder). `ponytail:` only HTML, no images; add them on request.
import { closeSync, mkdirSync, openSync, readdirSync, realpathSync, renameSync, writeFileSync, writeSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { readInside } from "./project.ts";

/** The version of the notice text (F108-03): a new text asks for the acknowledgment again (F108-PRIV-01). */
export const NOTICE_VERSION = 1;
export const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;
/** The same limit as every file read in the project (project.ts). */
export const MAX_HTML_BYTES = 1_000_000;
export const MAX_BRIEF_BYTES = 100_000;
export const DEVICES = ["desktop", "tablet", "mobile"] as const;
export const SOURCES = ["stitch", "model"] as const;
export const STATES = ["generated", "in_review", "approved", "rejected", "superseded"] as const;
export type RevisionState = (typeof STATES)[number];
/** The outcomes of a review the user can pick (F108-02, step 5): changes put the revision back to «generated». */
export const OUTCOMES = ["approved", "changes", "rejected"] as const;
export type Outcome = (typeof OUTCOMES)[number];

const ISO = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/);
const TEXT = (max: number) => z.string().max(max).refine((s) => !/[\p{Cc}]/u.test(s.replace(/[\n\t]/g, "")));
const REVISION = z.strictObject({
  n: z.number().int().min(1),
  createdAt: ISO,
  source: z.enum(SOURCES),
  /** The screen's id in Stitch, to edit it again; never a URL. */
  stitchScreen: z.string().regex(/^[\w-]{1,200}$/).optional(),
  state: z.enum(STATES),
  reason: TEXT(2000).optional(),
  decidedAt: ISO.optional(),
});
const SCREEN = z.strictObject({
  name: TEXT(120).pipe(z.string().min(1)),
  device: z.enum(DEVICES),
  // Numbered 1, 2, 3…: the file of revision n is screens/<screen>/<n>.html.
  revisions: z.array(REVISION).refine((list) => list.every((r, i) => r.n === i + 1)),
});
export const DESIGN_SCHEMA = z
  .strictObject({
    version: z.literal(1),
    name: TEXT(120).pipe(z.string().min(1)),
    createdAt: ISO,
    updatedAt: ISO,
    /** The acknowledgment of the notice (F108-03): version of the text and date, nothing about the person. */
    notice: z.strictObject({ version: z.number().int().min(1), acceptedAt: ISO }).optional(),
    /** «Continue without Stitch»: the screens are written by the model. */
    stitch: z.literal(false).optional(),
    screens: z.record(z.string().regex(SLUG), SCREEN),
    /** The authorisation to implement (F108-UX-02), separate from the approvals: the approved revision of each screen. */
    implementation: z.strictObject({ authorisedAt: ISO, revisions: z.record(z.string().regex(SLUG), z.number().int().min(1)) }).optional(),
  })
  .refine((d) => !(d.notice && d.stitch === false));
export type Design = z.infer<typeof DESIGN_SCHEMA>;
export type Screen = Design["screens"][string];

export type DesignErrorCode =
  | "slug"
  | "unsafe-path"
  | "no-project"
  | "invalid-file"
  | "too-large"
  | "no-notice"
  | "without-stitch"
  | "no-screen"
  | "screen-mismatch"
  | "not-reviewable"
  | "not-in-review"
  | "not-approved";

export class DesignError extends Error {
  readonly code: DesignErrorCode;
  readonly detail: string;
  constructor(code: DesignErrorCode, detail = "") {
    super(`${code}${detail ? `: ${detail}` : ""}`);
    this.name = "DesignError";
    this.code = code;
    this.detail = detail;
  }
}

const now = () => new Date().toISOString();

function slug(value: string): string {
  if (!SLUG.test(value)) throw new DesignError("slug", value);
  return value;
}

/** A folder under `root` (already a realpath), created if missing; it must resolve to itself: no symbolic links. */
function folder(root: string, ...parts: string[]): string {
  // One level at a time, checked before going down: a link never leads a mkdir outside the project folder.
  let path = root;
  for (const part of parts) {
    path = join(path, part);
    try {
      mkdirSync(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    if (realpathSync(path) !== path) throw new DesignError("unsafe-path", parts.join("/"));
  }
  return path;
}

/** The project's folder, without creating it; null if it does not exist. */
function projectDir(root: string, project: string): string | null {
  const path = join(root, "design", slug(project));
  try {
    if (realpathSync(path) !== path) throw new DesignError("unsafe-path", `design/${project}`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  return path;
}

/** design.json of a project; null if the project does not exist, an error if the file is unusable. */
export function readDesign(root: string, project: string): Design | null {
  const dir = projectDir(root, project);
  if (!dir) return null;
  let text: string;
  try {
    text = readInside(root, join(dir, "design.json"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw new DesignError("invalid-file", `design/${project}/design.json`);
  }
  try {
    return DESIGN_SCHEMA.parse(JSON.parse(text));
  } catch {
    throw new DesignError("invalid-file", `design/${project}/design.json`);
  }
}

/** Writes design.json after checking it with the schema, through a temporary file and a rename. */
function writeDesign(root: string, project: string, design: Design): void {
  const dir = folder(root, "design", slug(project));
  const data = DESIGN_SCHEMA.parse({ ...design, updatedAt: now() });
  const temporary = join(dir, ".design.json.tmp");
  writeFileSync(temporary, `${JSON.stringify(data, null, 2)}\n`);
  renameSync(temporary, join(dir, "design.json"));
}

function existing(root: string, project: string): Design {
  const design = readDesign(root, project);
  if (!design) throw new DesignError("no-project", project);
  return design;
}

/**
 * Step 1–2: writes brief.md (Product Brief and Design Brief) and creates the project in «draft» if it is new. The brief
 * is a working document: it is replaced, and git keeps its history.
 */
export function saveBrief(root: string, project: string, name: string | undefined, text: string): Design {
  if (Buffer.byteLength(text) > MAX_BRIEF_BYTES) throw new DesignError("too-large", "brief.md");
  const time = now();
  const design = readDesign(root, project) ?? { version: 1 as const, name: name?.trim() || project, createdAt: time, updatedAt: time, screens: {} };
  if (name?.trim()) design.name = name.trim();
  const dir = folder(root, "design", slug(project));
  writeFileSync(join(dir, "brief.md"), text.endsWith("\n") ? text : `${text}\n`);
  writeDesign(root, project, design);
  return design;
}

/** Step 3: the user's answer to the notice. Accepting records the version and the date; declining, «stitch: false». */
export function recordNotice(root: string, project: string, accepted: boolean): Design {
  const design = existing(root, project);
  if (accepted) {
    design.notice = { version: NOTICE_VERSION, acceptedAt: now() };
    delete design.stitch;
  } else {
    design.stitch = false;
    delete design.notice;
  }
  writeDesign(root, project, design);
  return design;
}

/** True if a screen from Stitch can be stored: the current notice was accepted (F108-PRIV-01). */
export const noticeAccepted = (design: Design) => design.notice?.version === NOTICE_VERSION;

export interface RevisionInput {
  screen: string;
  name?: string | undefined;
  device?: (typeof DEVICES)[number] | undefined;
  html: string;
  source: (typeof SOURCES)[number];
  stitchScreen?: string | undefined;
}

/**
 * Step 4 and 6: a new revision, never overwriting one. The earlier revisions still «generated» or «in_review» become
 * «superseded»; an approved one stays approved until another is approved (F108-UX-04).
 */
export function storeRevision(root: string, project: string, input: RevisionInput): { design: Design; n: number } {
  const design = existing(root, project);
  if (input.source === "stitch" && design.stitch === false) throw new DesignError("without-stitch", project);
  if (input.source === "stitch" && !noticeAccepted(design)) throw new DesignError("no-notice", project);
  if (Buffer.byteLength(input.html) > MAX_HTML_BYTES) throw new DesignError("too-large", `${input.screen}.html`);
  const key = slug(input.screen);
  const screen: Screen = design.screens[key] ?? { name: input.name?.trim() || key, device: input.device ?? "desktop", revisions: [] };
  if (design.screens[key] && input.device && input.device !== screen.device) throw new DesignError("screen-mismatch", key);
  if (input.name?.trim()) screen.name = input.name.trim();
  const n = screen.revisions.length + 1;
  const dir = folder(root, "design", slug(project), "screens", key);
  // «wx»: if the file is there (a design.json out of step with the files), the revision is refused, never overwritten.
  let fd: number;
  try {
    fd = openSync(join(dir, `${n}.html`), "wx");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") throw new DesignError("invalid-file", `design/${project}/screens/${key}/${n}.html`);
    throw error;
  }
  try {
    writeSync(fd, input.html);
  } finally {
    closeSync(fd);
  }
  for (const r of screen.revisions) if (r.state === "generated" || r.state === "in_review") r.state = "superseded";
  screen.revisions.push({ n, createdAt: now(), source: input.source, ...(input.stitchScreen ? { stitchScreen: input.stitchScreen } : {}), state: "generated" });
  design.screens[key] = screen;
  writeDesign(root, project, design);
  return { design, n };
}

function lastRevision(design: Design, screen: string) {
  const found = design.screens[slug(screen)];
  if (!found) throw new DesignError("no-screen", screen);
  return found.revisions.at(-1)!;
}

/** Step 5, before asking: the last revision, if «generated», goes «in_review» and its number is returned. */
export function beginReview(root: string, project: string, screen: string): number {
  const design = existing(root, project);
  const last = lastRevision(design, screen);
  if (last.state !== "generated" && last.state !== "in_review") throw new DesignError("not-reviewable", `${screen} ${last.n}: ${last.state}`);
  last.state = "in_review";
  writeDesign(root, project, design);
  return last.n;
}

/** Step 5, with the user's answer: approved (an earlier approved one becomes superseded), rejected or back to generated. */
export function decideReview(root: string, project: string, screen: string, n: number, outcome: Outcome, reason: string): Design {
  const design = existing(root, project);
  const revisions = design.screens[slug(screen)]?.revisions ?? [];
  const target = revisions.find((r) => r.n === n);
  if (!target || target.state !== "in_review") throw new DesignError("not-in-review", `${screen} ${n}`);
  if (outcome === "approved") for (const r of revisions) if (r.state === "approved") r.state = "superseded";
  target.state = outcome === "changes" ? "generated" : outcome;
  const note = reason.trim().slice(0, 2000);
  if (note) target.reason = note;
  else delete target.reason;
  target.decidedAt = now();
  writeDesign(root, project, design);
  return design;
}

/** The approved revision of each screen; the screens without one are listed in `missing`. */
export function approvedRevisions(design: Design): { revisions: Record<string, number>; missing: string[] } {
  const revisions: Record<string, number> = {};
  const missing: string[] = [];
  for (const [key, screen] of Object.entries(design.screens)) {
    const approved = screen.revisions.find((r) => r.state === "approved");
    if (approved) revisions[key] = approved.n;
    else missing.push(key);
  }
  return { revisions, missing };
}

/** Step 7: checks that every screen has an approved revision, before the question (F108-UX-02). */
export function readyToAuthorise(root: string, project: string): Record<string, number> {
  const design = existing(root, project);
  const { revisions, missing } = approvedRevisions(design);
  if (missing.length > 0 || Object.keys(revisions).length === 0) throw new DesignError("not-approved", missing.join(", "));
  return revisions;
}

/** Step 7, after the user's yes: records the authorisation with the approved revisions. */
export function authorise(root: string, project: string, revisions: Record<string, number>): Design {
  const design = existing(root, project);
  design.implementation = { authorisedAt: now(), revisions };
  writeDesign(root, project, design);
  return design;
}

/** A project as the panel sees it: its design.json, or the path of an unusable one (never a partial preview). */
export type DesignView = { id: string; design: Design; brief: string | null } | { id: string; error: string };

/** The design projects of `root` for the panel, sorted by last change; none without design/. */
export function listDesigns(root: string): DesignView[] {
  let names: string[];
  try {
    const dir = join(root, "design");
    if (realpathSync(dir) !== dir) return [];
    names = readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && SLUG.test(e.name)).map((e) => e.name);
  } catch {
    return [];
  }
  const views = names.map((id): DesignView => {
    try {
      const design = readDesign(root, id);
      if (!design) return { id, error: `design/${id}/design.json` };
      let brief: string | null = null;
      try {
        brief = readInside(root, join(root, "design", id, "brief.md"));
      } catch {
        brief = null;
      }
      return { id, design, brief };
    } catch (error) {
      return { id, error: error instanceof DesignError ? error.detail : `design/${id}` };
    }
  });
  const time = (v: DesignView) => ("design" in v ? v.design.updatedAt : "");
  return views.sort((a, b) => time(b).localeCompare(time(a)));
}

/** The HTML of a revision listed in design.json; null if the project, the screen or the revision is not there. */
export function readRevision(root: string, project: string, screen: string, n: number): string | null {
  if (!SLUG.test(project) || !SLUG.test(screen) || !Number.isInteger(n) || n < 1) return null;
  try {
    const design = readDesign(root, project);
    if (!design?.screens[screen]?.revisions.some((r) => r.n === n)) return null;
    return readInside(root, join(root, "design", project, "screens", screen, `${n}.html`));
  } catch {
    return null;
  }
}
