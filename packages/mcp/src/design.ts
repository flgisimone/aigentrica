// The Design Studio (F108): screens and revisions are products of the project, in
// design/<project>/ of the support folder next to plan/: brief.md, screens/<screen>/<n>.html and design.json with a
// closed schema for states, notice and approvals. Stitch is an MCP server of the client: the server never calls it and
// never sees its calls, it only stores the HTML the model passes. A revision is never overwritten: its file is created
// with the «wx» flag and its number only grows. Every path is built from checked slugs and must resolve to itself
// (no symbolic link anywhere under the project folder). `ponytail:` only HTML, no images; add them on request.
import { createHash } from "node:crypto";
import { closeSync, constants, fstatSync, mkdirSync, openSync, readdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync, writeSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { z } from "zod";
import { readInside, table } from "./project.ts";

/** The version of the notice text (F108-03): a new text asks for the acknowledgment again (F108-PRIV-01). */
export const NOTICE_VERSION = 1;
export const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;
/** A screen's id in Stitch. */
export const STITCH_ID = /^[\w-]{1,200}$/;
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
  stitchScreen: z.string().regex(STITCH_ID).optional(),
  state: z.enum(STATES),
  reason: TEXT(2000).optional(),
  decidedAt: ISO.optional(),
});
const SCREEN = z.strictObject({
  name: TEXT(120).pipe(z.string().min(1)),
  device: z.enum(DEVICES),
  /** Why a screen outside the plan's list was stored (F121-05): the panel shows it as «off plan». */
  extra: TEXT(500).pipe(z.string().min(1)).optional(),
  /** F131-02: the route of a screen off the plan, so its device versions go together; a planned screen takes the plan's. */
  route: TEXT(200).pipe(z.string().startsWith("/")).optional(),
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
    /**
     * The screens of the plan's «## Screens» tables, in the plan's order (F121-03, written by the action screens).
     * Absent: the plan has no tables and store checks nothing against it.
     */
    planned: z
      .array(
        z.strictObject({
          id: z.string().regex(SLUG),
          route: TEXT(200).pipe(z.string().startsWith("/")),
          phase: z.string().regex(/^F\d{1,4}$/),
          device: z.enum(DEVICES),
          description: TEXT(500),
        }),
      )
      .refine((list) => new Set(list.map((p) => p.id)).size === list.length)
      .optional(),
    screens: z.record(z.string().regex(SLUG), SCREEN),
    /** The Stitch screens the user discarded at an import (F121-07): never asked again. */
    ignored: z
      .array(z.string().regex(STITCH_ID))
      .refine((list) => new Set(list).size === list.length)
      .optional(),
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
  | "not-approved"
  | "off-plan"
  | "mobile-first"
  | "not-a-file"
  | "path-and-html";

export class DesignError extends Error {
  readonly code: DesignErrorCode;
  readonly detail: string;
  /** The ids that go with the error: for «off-plan», the planned screens still without a revision. */
  readonly list: string[];
  constructor(code: DesignErrorCode, detail = "", list: string[] = []) {
    super(`${code}${detail ? `: ${detail}` : ""}`);
    this.name = "DesignError";
    this.code = code;
    this.detail = detail;
    this.list = list;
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

/**
 * F121-08: `text` as the body of the «## title» section of `brief`: replaces that section (up to the next «## » or
 * «# »), or adds it at the end.
 */
export function replaceSection(brief: string, title: string, text: string): string {
  const lines = brief.replace(/\n+$/, "").split("\n");
  const start = lines.findIndex((line) => line.trim() === `## ${title.trim()}`);
  const body = [`## ${title.trim()}`, "", ...text.replace(/^\n+|\n+$/g, "").split("\n")];
  if (start === -1) return `${[...lines, "", ...body].join("\n")}\n`;
  let end = start + 1;
  while (end < lines.length && !/^#{1,2} /.test(lines[end]!)) end++;
  const after = lines.slice(end);
  return `${[...lines.slice(0, start), ...body, ...(after.length ? ["", ...after] : [])].join("\n")}\n`;
}

/** brief.md of a project, "" if it does not exist yet. */
export function readBrief(root: string, project: string): string {
  const dir = projectDir(root, project);
  if (!dir) return "";
  try {
    return readInside(root, join(dir, "brief.md"));
  } catch {
    return "";
  }
}

/** The section of brief.md, as saveBrief writes it, without the rest; the project must exist. */
export function saveBriefSection(root: string, project: string, title: string, text: string): Design {
  return saveBrief(root, project, undefined, replaceSection(readBrief(root, project), title, text));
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

export type Planned = NonNullable<Design["planned"]>[number];
/** The headings of the plan's screen tables (F121-03), in both languages. */
export const SCREENS_HEADINGS = ["Schermate", "Screens"] as const;
const COLUMN = {
  id: /^id$/i,
  route: /^(rotta|route|percorso|path|url)$/i,
  device: /^(dispositivo|device)$/i,
  description: /^(descrizione|description|schermata|screen|contenuto|content)$/i,
};

/** The id of a route: «/checkout/pay» → «checkout-pay», «/» → «home», «/orders/[id]» → «orders-id». */
export function routeId(route: string): string {
  const id = route.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 63).replace(/-+$/, "");
  return id || "home";
}

export interface PlanScreens {
  /** null: no phase file has a screens table. */
  planned: Planned[] | null;
  files: string[];
  /** Rows left out, with file and line: no valid route or id, unknown device, an id already taken. */
  skipped: { file: string; line: number; reason: "route" | "device" | "duplicate" }[];
}

/**
 * F121-03: the «## Screens» tables of plan/NN-*.md, in the order of the files and of the rows. The phase is the file's
 * number (05-x.md → F5). Without an Id column the id comes from the route; a second row with the same id gets the
 * device as a suffix (checkout-pay, checkout-pay-mobile).
 */
export function readPlanScreens(root: string): PlanScreens {
  let names: string[];
  try {
    names = readdirSync(join(root, "plan")).filter((n) => /^\d+-[^/]*\.md$/.test(n)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10) || a.localeCompare(b));
  } catch {
    return { planned: null, files: [], skipped: [] };
  }
  const planned: Planned[] = [];
  const files: string[] = [];
  const skipped: PlanScreens["skipped"] = [];
  for (const name of names) {
    let lines: string[];
    try {
      lines = readInside(root, join(root, "plan", name)).split("\n");
    } catch {
      continue;
    }
    const start = lines.findIndex((line) => SCREENS_HEADINGS.some((h) => line.trim() === `## ${h}`));
    if (start === -1) continue;
    let end = start + 1;
    while (end < lines.length && !lines[end]!.startsWith("## ")) end++;
    const { header, rows } = table(lines.slice(start + 1, end));
    const at = (key: keyof typeof COLUMN) => header.findIndex((cell) => COLUMN[key].test(cell.replaceAll("*", "").trim()));
    const [idAt, routeAt, deviceAt, descriptionAt] = [at("id"), at("route"), at("device"), at("description")];
    if (routeAt === -1 && idAt === -1) continue;
    const file = `plan/${name}`;
    files.push(file);
    // The line of each data row: the table's rows in order, after its header and separator.
    const rowLines = lines.slice(start + 1, end).flatMap((line, i) => (line.trim().startsWith("|") ? [start + 2 + i] : [])).slice(2);
    rows.forEach((cells, i) => {
      const line = rowLines[i] ?? start + 1;
      const clean = (k: number) => (k === -1 ? "" : (cells[k] ?? "").replace(/`/g, "").trim());
      const route = clean(routeAt).replace(/[\p{Cc}\s]/gu, "");
      // F131-03: mobile first, without exceptions: a row without a device is the mobile version.
      const device = (clean(deviceAt).toLowerCase() || "mobile") as Planned["device"];
      if (!(DEVICES as readonly string[]).includes(device)) return skipped.push({ file, line, reason: "device" });
      const given = clean(idAt).toLowerCase();
      if ((route && !route.startsWith("/")) || (!route && !given) || (given && !SLUG.test(given))) return skipped.push({ file, line, reason: "route" });
      let id = given || routeId(route);
      if (!given && planned.some((p) => p.id === id)) id = `${id}-${device}`.slice(0, 63);
      if (planned.some((p) => p.id === id || (route && p.route === route && p.device === device))) return skipped.push({ file, line, reason: "duplicate" });
      planned.push({ id, route: (route || `/${id}`).slice(0, 200), phase: `F${parseInt(name, 10)}`, device, description: clean(descriptionAt).replace(/[\p{Cc}]/gu, " ").slice(0, 500) });
    });
  }
  return { planned: files.length ? planned : null, files, skipped };
}

/** The hexadecimal colours of the Design Brief: every #rgb or #rrggbb of brief.md, lower case, without repeats. */
export function briefColours(brief: string): string[] {
  return [...new Set([...brief.matchAll(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi)].map((m) => m[0].toLowerCase()))];
}

/**
 * F121-03, step 2: the plan's list in design.json (null removes it: a plan without tables checks nothing). The screens
 * already stored stay; those no longer in the list are off plan until a reason is given.
 */
export function savePlanned(root: string, project: string, planned: Planned[] | null): { design: Design; first: boolean; added: string[]; removed: string[] } {
  const design = existing(root, project);
  const before = new Set((design.planned ?? []).map((p) => p.id));
  const after = new Set((planned ?? []).map((p) => p.id));
  if (planned) design.planned = planned;
  else delete design.planned;
  writeDesign(root, project, design);
  return { design, first: before.size === 0, added: [...after].filter((id) => !before.has(id)), removed: [...before].filter((id) => !after.has(id)) };
}

/** True if a screen from Stitch can be stored: the current notice was accepted (F108-PRIV-01). */
export const noticeAccepted = (design: Design) => design.notice?.version === NOTICE_VERSION;

export interface RevisionInput {
  screen: string;
  name?: string | undefined;
  device?: (typeof DEVICES)[number] | undefined;
  /** The HTML itself, or `path`: a file inside the project, read byte for byte (F121-04). One of the two. */
  html?: string | undefined;
  path?: string | undefined;
  source: (typeof SOURCES)[number];
  stitchScreen?: string | undefined;
  /** The reason to store a screen outside the plan's list (F121-05). */
  extra?: string | undefined;
  /** F131-02: the route of a screen off the plan, at its first revision; ignored for a planned screen. */
  route?: string | undefined;
}

/**
 * The bytes of a file inside `root` (a realpath), for store with path: a regular .html or .htm file whose real path is
 * inside the project, so a link may point anywhere within it but never outside; at most MAX_HTML_BYTES. Only HTML:
 * design/ is versioned, and a mistaken path must not copy a .env there (F121-04, security check).
 */
function readHtmlFile(root: string, path: string): Buffer {
  let real: string;
  try {
    real = realpathSync(resolve(root, path));
  } catch {
    throw new DesignError("not-a-file", path);
  }
  if (!real.startsWith(root + sep)) throw new DesignError("unsafe-path", path);
  // The stat before opening: opening a FIFO would wait for a writer.
  if (!/\.html?$/i.test(real) || !statSync(real).isFile()) throw new DesignError("not-a-file", path);
  // O_NOFOLLOW and the checks again on the open file: a link put in its place meanwhile is not followed. On Windows the
  // two flags are undefined (0): there only the realpath check above holds.
  let fd: number;
  try {
    fd = openSync(real, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch {
    throw new DesignError("unsafe-path", path);
  }
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile()) throw new DesignError("not-a-file", path);
    if (stat.size > MAX_HTML_BYTES) throw new DesignError("too-large", path);
    return readFileSync(fd);
  } finally {
    closeSync(fd);
  }
}

/**
 * F121-07: the Stitch screens of `list_screens` not yet in the Design Studio: neither stored (a revision's stitchScreen)
 * nor discarded, without repeats, in Stitch's order.
 */
export function importable(design: Design, screens: { id: string; title: string }[]): { id: string; title: string }[] {
  const known = new Set([...(design.ignored ?? []), ...Object.values(design.screens).flatMap((s) => s.revisions.flatMap((r) => (r.stitchScreen ? [r.stitchScreen] : [])))]);
  const found: { id: string; title: string }[] = [];
  for (const s of screens) {
    if (known.has(s.id)) continue;
    known.add(s.id);
    found.push(s);
  }
  return found;
}

// ":" is not in a slug: these values never match a screen's id.
export const IMPORT_PLAN = ":plan";
export const IMPORT_OFF = ":off";
export const IMPORT_DISCARD = ":discard";
export interface ImportLabels {
  plan: string;
  planDescription: (ids: string) => string;
  offPlan: string;
  offPlanDescription: string;
  discard: string;
  discardDescription: string;
}

/**
 * F140-CR-02: the choices of import's question, at most 4 as the question contract wants (questions.ts): up to 2 free
 * screens of the plan as options of their own, more as one «Plan screen» option with the id written in the note.
 */
export function importOptions(free: readonly Pick<Planned, "id" | "route" | "device">[], t: ImportLabels): { label: string; description: string; value: string }[] {
  const plan =
    free.length <= 2
      ? free.map((p) => ({ label: p.id, description: `${p.route} · ${p.device}`, value: p.id }))
      : [{ label: t.plan, description: t.planDescription(free.map((p) => p.id).join(", ")).slice(0, 500), value: IMPORT_PLAN }];
  return [...plan, { label: t.offPlan, description: t.offPlanDescription, value: IMPORT_OFF }, { label: t.discard, description: t.discardDescription, value: IMPORT_DISCARD }];
}

/** F140-CR-02: the free plan screen written in the note of «Plan screen», undefined if it is not one of them. */
export const planScreenFromNote = (note: string, free: readonly Pick<Planned, "id">[]) => free.find((p) => p.id === note.trim().toLowerCase())?.id;

/** F121-07: the id of a screen stored off plan, from its Stitch title as for routes, not one already taken. */
export function offPlanId(title: string, taken: Set<string>): string {
  const base = routeId(title);
  let id = base;
  for (let k = 2; taken.has(id); k++) id = `${base.slice(0, 60).replace(/-+$/, "")}-${k}`;
  return id;
}

/** F121-07: the Stitch screens the user discarded, added to `ignored`. */
export function ignoreStitch(root: string, project: string, ids: string[]): Design {
  const design = existing(root, project);
  design.ignored = [...new Set([...(design.ignored ?? []), ...ids])];
  writeDesign(root, project, design);
  return design;
}

type Device = (typeof DEVICES)[number];
const RANK: Record<Device, number> = { mobile: 0, tablet: 1, desktop: 2 };

/** F131-02: the device versions of one route; route null for a screen off the plan stored without one. */
export interface RouteGroup {
  route: string | null;
  planned: boolean;
  versions: { id: string; device: Device; toDo: boolean }[];
}

/**
 * F131-02: the screens grouped by route, computed and never stored: the plan's routes in its order, then the off-plan
 * routes, then the off-plan screens without one; in each group mobile, tablet, desktop. A stored screen's device wins
 * over the plan's.
 */
export function routes(design: Design): RouteGroup[] {
  const groups = new Map<string, RouteGroup>();
  const loose: RouteGroup[] = [];
  const add = (route: string, planned: boolean, id: string, device: Device) => {
    const group = groups.get(route) ?? { route, planned, versions: [] };
    group.planned ||= planned;
    group.versions.push({ id, device, toDo: !design.screens[id]?.revisions.length });
    groups.set(route, group);
  };
  const inPlan = new Set<string>();
  for (const p of design.planned ?? []) {
    inPlan.add(p.id);
    add(p.route, true, p.id, design.screens[p.id]?.device ?? p.device);
  }
  for (const [id, screen] of Object.entries(design.screens)) {
    if (inPlan.has(id)) continue;
    if (screen.route) add(screen.route, false, id, screen.device);
    else loose.push({ route: null, planned: false, versions: [{ id, device: screen.device, toDo: !screen.revisions.length }] });
  }
  const all = [...groups.values(), ...loose];
  for (const g of all) g.versions.sort((a, b) => RANK[a.device] - RANK[b.device]);
  return all;
}

/** The planned screens still without a revision: the ids store suggests when it refuses one off the list. */
export const plannedToDo = (design: Design) => (design.planned ?? []).filter((p) => !design.screens[p.id]?.revisions.length).map((p) => p.id);

/** F108-PRIV-01: nothing from Stitch without the current notice, or after «continue without Stitch». */
function checkSource(design: Design, project: string, source: RevisionInput["source"]): void {
  if (source !== "stitch") return;
  if (design.stitch === false) throw new DesignError("without-stitch", project);
  if (!noticeAccepted(design)) throw new DesignError("no-notice", project);
}

/** F131-03: a new tablet or desktop version only after the mobile one of its route has a revision. */
function checkMobileFirst(design: Design, key: string, screen: Screen, route: string | undefined): void {
  if (screen.revisions.length || screen.device === "mobile") return;
  const group = route ? routes(design).find((g) => g.route === route) : undefined;
  const mobile = group?.versions.filter((v) => v.device === "mobile" && v.id !== key) ?? [];
  if (!mobile.some((v) => !v.toDo)) throw new DesignError("mobile-first", route ?? key, mobile.map((v) => v.id));
}

/** The screen as design.json has it, or a new one from the input and the plan's row; only a screen off the plan has a route of its own. */
function screenFor(design: Design, key: string, input: RevisionInput, planned: Planned | undefined): Screen {
  const stored = design.screens[key];
  if (stored) return stored;
  const route = planned ? undefined : input.route?.trim();
  return {
    name: input.name?.trim() || planned?.description.slice(0, 120).trim() || key,
    device: input.device ?? planned?.device ?? "mobile",
    ...(route ? { route } : {}),
    revisions: [],
  };
}

/** Every check of a new revision, before any file is written: its screen with the name and reason updated, and its content. */
function checkRevision(design: Design, root: string, project: string, key: string, input: RevisionInput): { screen: Screen; content: Buffer } {
  // F121-05: with a list from the plan, an id off it needs a reason, unless the screen was already stored with one.
  const planned = design.planned?.find((p) => p.id === key);
  const reason = input.extra?.trim().slice(0, 500);
  if (design.planned && !planned && !reason && !design.screens[key]?.extra) throw new DesignError("off-plan", key, plannedToDo(design));
  const content = input.path !== undefined ? readHtmlFile(root, input.path) : Buffer.from(input.html ?? "");
  if (content.length > MAX_HTML_BYTES) throw new DesignError("too-large", `${input.screen}.html`);
  const screen = screenFor(design, key, input, planned);
  checkMobileFirst(design, key, screen, planned?.route ?? screen.route);
  if (design.screens[key] && input.device && input.device !== screen.device) throw new DesignError("screen-mismatch", key);
  if (input.name?.trim()) screen.name = input.name.trim();
  // A screen that entered the plan loses its reason; one off the plan keeps the last reason given.
  if (planned) delete screen.extra;
  else if (reason) screen.extra = reason;
  return { screen, content };
}

/** Writes revision `n`: with «wx», if the file is there (a design.json out of step with the files) it is refused, never overwritten. */
function writeRevisionFile(root: string, project: string, key: string, n: number, content: Buffer): void {
  const dir = folder(root, "design", slug(project), "screens", key);
  let fd: number;
  try {
    fd = openSync(join(dir, `${n}.html`), "wx");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") throw new DesignError("invalid-file", `design/${project}/screens/${key}/${n}.html`);
    throw error;
  }
  try {
    writeSync(fd, content);
  } finally {
    closeSync(fd);
  }
}

/**
 * Step 4 and 6: a new revision, never overwriting one. The earlier revisions still «generated» or «in_review» become
 * «superseded»; an approved one stays approved until another is approved (F108-UX-04).
 */
export function storeRevision(root: string, project: string, input: RevisionInput): { design: Design; n: number; bytes: number; sha256: string } {
  const design = existing(root, project);
  checkSource(design, project, input.source);
  if (input.html !== undefined && input.path !== undefined) throw new DesignError("path-and-html");
  const key = slug(input.screen);
  const { screen, content } = checkRevision(design, root, project, key, input);
  const n = screen.revisions.length + 1;
  writeRevisionFile(root, project, key, n, content);
  for (const r of screen.revisions) if (r.state === "generated" || r.state === "in_review") r.state = "superseded";
  screen.revisions.push({ n, createdAt: now(), source: input.source, ...(input.stitchScreen ? { stitchScreen: input.stitchScreen } : {}), state: "generated" });
  design.screens[key] = screen;
  writeDesign(root, project, design);
  return { design, n, bytes: content.length, sha256: createHash("sha256").update(content).digest("hex") };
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

/** The approved revision of each screen; the screens without one, and the planned ones never stored, are in `missing`. */
export function approvedRevisions(design: Design): { revisions: Record<string, number>; missing: string[] } {
  const revisions: Record<string, number> = {};
  // F121 (user's decision on the spec): a planned screen never generated blocks the authorisation too.
  const missing: string[] = (design.planned ?? []).filter((p) => !design.screens[p.id]).map((p) => p.id);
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
export type DesignView = { id: string; design: Design; brief: string | null; routes: RouteGroup[] } | { id: string; error: string };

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
      return { id, design, brief, routes: routes(design) };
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
