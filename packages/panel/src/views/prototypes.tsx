// Prototypes (F108-02, F131-05): the Design Studio of design/, read only, full screen outside the shell. A bar (back to
// the panel, project, device, zoom), three columns: Layers (projects, then the routes with their device versions, mobile
// first), the canvas (the screen in a frame of its device's real size, zoom and pan) and the Inspector (revisions,
// comparison, brief). Spec in aigentrica-site plan/131-studio-prototipi.md, «Specifica dello studio (F131-01)». The
// preview is an iframe on the server's own route, sandboxed without allow-same-origin and with its own CSP (F108-UX-01):
// it cannot read the page or its API. Approving happens in the client (design tool); the page shows the outcome. The
// selection is in the address (?project=&screen=&rev=&tab=&compare=&device=&zoom=); the pan stays in memory.
// `ponytail:` «generating» and «failed» are not shown: no observed event ties a Stitch call to a screen yet (F108-UX-03
// forbids guessing them); add them when one does.
import { Fragment, useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { Design, DesignView, RevisionState, RouteGroup } from "../../../mcp/src/design.ts";
import { Empty, Failed } from "@/components/common";
import { usePanelContext } from "@/components/panel-context";
import { StitchStatus } from "@/components/stitch";
import { toast } from "@/components/toaster";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Kbd } from "@/components/ui/kbd";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useResource } from "@/hooks/use-panel";
import { withProject } from "@/lib/api";
import { date, t } from "@/lib/i18n";
import { setPrefs, usePrefs } from "@/lib/prefs";
import { href, navigate, pick } from "@/lib/route";
import { cn } from "@/lib/utils";
import {
  ArrowLeftIcon,
  KeyboardIcon,
  MessageCircleQuestionIcon,
  MinusIcon,
  MonitorIcon,
  PanelLeftIcon,
  PanelRightIcon,
  PlusIcon,
  RefreshCwIcon,
  ScanIcon,
  SmartphoneIcon,
  TabletIcon,
  XIcon,
} from "lucide-react";

type Project = Extract<DesignView, { design: Design }>;
type Screen = Design["screens"][string];
type Device = Screen["device"];
type Version = RouteGroup["versions"][number] & { group: RouteGroup };

const S = t.design.studio;
/** Mobile first (F131-02): the order of the selector and of the versions in Layers. */
const DEVICES: readonly Device[] = ["mobile", "tablet", "desktop"];
const ICON = { mobile: SmartphoneIcon, tablet: TabletIcon, desktop: MonitorIcon } as const;
/** The frame of each device at its real size (F131-05 structure): width, height, corner radius in px. */
const FRAME: Record<Device, { w: number; h: number; r: number }> = { mobile: { w: 390, h: 844, r: 24 }, tablet: { w: 820, h: 1180, r: 16 }, desktop: { w: 1440, h: 900, r: 8 } };
const TABS = ["revisions", "compare", "brief"] as const;
const LEVELS = [50, 75, 100, 150, 200];
const LABEL = 24; // the label above a frame, in screen px
const GAP = 48; // between the two frames of a comparison
const MARGIN = 32; // around the stage when it fits
const COLUMNS = { layers: { def: 264, min: 200, max: 400 }, inspector: { def: 320, min: 260, max: 480 } } as const;
const CANVAS_MIN = 360;

const TONE: Record<RevisionState, string> = {
  generated: "",
  // Opaque fills: on a selected row (bg-accent) a translucent one fell below 4.5:1 in the light theme (F131-07).
  in_review: "border-warn/40 bg-[color-mix(in_oklab,var(--warn)_10%,var(--background))] text-warn",
  approved: "border-ok/40 bg-[color-mix(in_oklab,var(--ok)_10%,var(--background))] text-ok",
  rejected: "border-destructive/40 bg-[color-mix(in_oklab,var(--destructive)_10%,var(--background))] text-destructive",
  superseded: "text-muted-foreground",
};

function StateBadge({ state }: { state: RevisionState | "toDo" }) {
  return (
    <Badge variant="outline" className={state === "toDo" ? "" : TONE[state]}>
      {state === "toDo" ? t.design.toDo : t.design.states[state]}
    </Badge>
  );
}

/** The project's state from its screens: draft without any stored, approved when every screen, plan's included, has an approved revision. */
function projectState(view: Project): "draft" | "generated" | "in_review" | "approved" {
  const stored = Object.values(view.design.screens);
  if (stored.length === 0) return "draft";
  if (stored.some((s) => s.revisions.some((r) => r.state === "in_review"))) return "in_review";
  const all = view.routes.flatMap((g) => g.versions);
  if (all.every((v) => view.design.screens[v.id]?.revisions.some((r) => r.state === "approved"))) return "approved";
  return "generated";
}

/** A project's state has its own words (a project is «approved» when all its screens are). */
function ProjectBadge({ view }: { view: Project }) {
  const state = projectState(view);
  return (
    <Badge variant="outline" className={state === "draft" ? "" : TONE[state]}>
      {t.design.projectStates[state === "generated" ? "working" : state]}
    </Badge>
  );
}

/** The revision a screen shows first: the approved one, else the last. */
const currentRevision = (screen: Screen) => screen.revisions.find((r) => r.state === "approved") ?? screen.revisions.at(-1);

const stateOf = (view: Project, id: string): RevisionState | "toDo" => {
  const screen = view.design.screens[id];
  return (screen && currentRevision(screen)?.state) ?? "toDo";
};

const deviceName = (d: Device) => t.design.devices[d];
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Below 1024 px the side columns become Sheets (F131-UI-01). */
const wide = "(min-width: 1024px)";
const subscribeWide = (onChange: () => void) => {
  const mql = window.matchMedia(wide);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
};
const useWide = () => useSyncExternalStore(subscribeWide, () => window.matchMedia(wide).matches);

/** A key the studio must leave alone: typing in a field, or a dialog open over the page. */
const inField = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.closest("[role=dialog]") !== null);

function noticeText(design: Design) {
  return design.notice ? t.design.notice.accepted(date(design.notice.acceptedAt)) : design.stitch === false ? t.design.notice.declined : t.design.notice.missing;
}

/* ---------------------------------------------------------------- Layers */

/** Projects, then the tree of routes and versions (F131-A11Y-01: role tree, arrows, Enter). */
function Layers({ list, project, selected, onPick }: { list: DesignView[]; project: DesignView | undefined; selected: Version | undefined; onPick: (v: Version) => void }) {
  const base = useId();
  const groups = project && "design" in project ? project.routes : [];
  const keyOf = (g: number, id?: string) => (id === undefined ? `${base}g${g}` : `${base}v${id}`);
  const [collapsed, setCollapsed] = useState<ReadonlySet<number>>(new Set());
  // The visible items in order, each with its parent, for the arrows.
  const order: { key: string; parent?: string; group: number; version?: RouteGroup["versions"][number] }[] = [];
  groups.forEach((g, i) => {
    if (g.route === null) order.push({ key: keyOf(i, g.versions[0]!.id), group: i, version: g.versions[0]! });
    else {
      order.push({ key: keyOf(i), group: i });
      if (!collapsed.has(i)) for (const v of g.versions) order.push({ key: keyOf(i, v.id), parent: keyOf(i), group: i, version: v });
    }
  });
  const selectedKey = selected && keyOf(groups.indexOf(selected.group), selected.id);
  const [focusKey, setFocusKey] = useState<string | undefined>(undefined);
  const current = order.find((o) => o.key === focusKey) ?? order.find((o) => o.key === selectedKey) ?? order[0];

  const pickItem = (item: (typeof order)[number]) => {
    const g = groups[item.group]!;
    const version = item.version ?? g.versions[0]!;
    onPick({ ...version, group: g });
  };
  const move = (key: string | undefined) => {
    if (!key) return;
    setFocusKey(key);
    document.getElementById(key)?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!current) return;
    const i = order.indexOf(current);
    const isParent = !current.version;
    const actions: Record<string, () => void> = {
      ArrowDown: () => move(order[i + 1]?.key),
      ArrowUp: () => move(order[i - 1]?.key),
      Home: () => move(order[0]?.key),
      End: () => move(order.at(-1)?.key),
      ArrowRight: () => {
        if (!isParent) return;
        if (collapsed.has(current.group)) setCollapsed(new Set([...collapsed].filter((g) => g !== current.group)));
        else move(order[i + 1]?.key);
      },
      ArrowLeft: () => {
        if (current.parent) move(current.parent);
        else if (isParent) setCollapsed(new Set([...collapsed, current.group]));
      },
      Enter: () => pickItem(current),
      " ": () => pickItem(current),
    };
    const action = actions[e.key];
    if (!action) return;
    e.preventDefault();
    e.stopPropagation();
    action();
  };

  const row = (item: (typeof order)[number], content: ReactNode, isSelected: boolean) => (
    <div
      onClick={() => {
        setFocusKey(item.key);
        pickItem(item);
      }}
      className={cn(
        "relative flex h-8 cursor-pointer items-center gap-2 rounded-md px-2 text-body-sm hover:bg-muted max-lg:h-10",
        isSelected && "bg-accent before:absolute before:inset-y-1 before:left-0 before:w-0.5 before:rounded-full before:bg-primary",
      )}
    >
      {content}
    </div>
  );
  const firstOffPlan = groups.findIndex((g) => !g.planned);
  const view = project && "design" in project ? project : undefined;

  return (
    <div className="flex flex-col gap-4 p-3">
      <nav aria-labelledby={`${base}projects`} className="flex flex-col gap-1">
        <p id={`${base}projects`} className="eyebrow px-2">
          {t.design.projects}
        </p>
        {list.map((v) => (
          <a
            key={v.id}
            href={href("prototypes", "", { design: v.id })}
            aria-current={v === project ? "true" : undefined}
            className="flex min-h-8 items-center justify-between gap-2 rounded-md px-2 py-1 text-body-sm no-underline outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current]:bg-accent aria-[current]:font-medium max-lg:min-h-10"
          >
            <span className="truncate">{"design" in v ? v.design.name : v.id}</span>
            {"design" in v ? <ProjectBadge view={v} /> : <Badge variant="outline">{t.design.invalidShort}</Badge>}
          </a>
        ))}
      </nav>
      {view && groups.length > 0 && (
        <div className="flex flex-col gap-1">
          <p id={`${base}tree`} className="eyebrow px-2">
            {t.design.screens}
          </p>
          <ul role="tree" aria-labelledby={`${base}tree`} onKeyDown={onKeyDown} className="flex flex-col gap-0.5">
            {groups.map((g, i) => {
              const offPlan = !g.planned;
              const label = offPlan ? (
                <li role="none" aria-hidden className="eyebrow mt-3 px-2">
                  {S.offPlanGroup}
                </li>
              ) : null;
              const offPlanName = offPlan ? <span className="sr-only">, {S.offPlanGroup}</span> : null;
              if (g.route === null) {
                const v = g.versions[0]!;
                const item = order.find((o) => o.key === keyOf(i, v.id))!;
                const screen = view.design.screens[v.id];
                return (
                  <Fragment key={item.key}>
                  {i === firstOffPlan && label}
                    <li id={item.key} role="treeitem" aria-level={1} aria-selected={item.key === selectedKey} tabIndex={item === current ? 0 : -1} onFocus={() => setFocusKey(item.key)} className="outline-none [&:focus-visible>div]:ring-3 [&:focus-visible>div]:ring-ring/50">
                      {row(
                        item,
                        <VersionRow device={v.device} name={screen?.name ?? v.id} n={screen && currentRevision(screen)?.n} state={stateOf(view, v.id)} extra={offPlanName} />,
                        item.key === selectedKey,
                      )}
                    </li>
                  </Fragment>
                );
              }
              const parent = order.find((o) => o.key === keyOf(i))!;
              const open = !collapsed.has(i);
              return (
                <Fragment key={parent.key}>
                  {i === firstOffPlan && label}
                  <li id={parent.key} role="treeitem" aria-level={1} aria-expanded={open} aria-selected={false} tabIndex={parent === current ? 0 : -1} onFocus={(e) => e.target === e.currentTarget && setFocusKey(parent.key)} className="outline-none [&:focus-visible>div]:ring-3 [&:focus-visible>div]:ring-ring/50">
                    {row(
                      parent,
                      <>
                        <span className="min-w-0 flex-1 truncate font-mono">{g.route}</span>
                        {offPlanName}
                        <StateBadge state={stateOf(view, g.versions[0]!.id)} />
                      </>,
                      false,
                    )}
                    {open && (
                      <ul role="group" className="flex flex-col gap-0.5 pl-4">
                        {g.versions.map((v) => {
                          const key = keyOf(i, v.id);
                          const item = order.find((o) => o.key === key)!;
                          const screen = view.design.screens[v.id];
                          return (
                            <li key={key} id={key} role="treeitem" aria-level={2} aria-selected={key === selectedKey} tabIndex={item === current ? 0 : -1} onFocus={(e) => (e.stopPropagation(), setFocusKey(key))} className="outline-none [&:focus-visible>div]:ring-3 [&:focus-visible>div]:ring-ring/50">
                              {row(item, <VersionRow device={v.device} name={deviceName(v.device)} n={screen && currentRevision(screen)?.n} state={stateOf(view, v.id)} />, key === selectedKey)}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </li>
                </Fragment>
              );
            })}
          </ul>
          {view.design.ignored?.length ? <p className="px-2 pt-2 text-body-sm text-muted-foreground">{t.design.ignored(view.design.ignored.length)}</p> : null}
        </div>
      )}
    </div>
  );
}

function VersionRow({ device, name, n, state, extra }: { device: Device; name: string; n: number | undefined; state: RevisionState | "toDo"; extra?: ReactNode }) {
  const Icon = ICON[device];
  return (
    <>
      <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">
        {name}
        {extra}
      </span>
      {n !== undefined && <span className="font-mono text-label-sm text-muted-foreground">R{n}</span>}
      <StateBadge state={state} />
    </>
  );
}

/* ---------------------------------------------------------------- Canvas */

/** One frame: the preview of a revision at the device's real size, or why it cannot be shown (F131-UX-02). */
function Frame({ project, screen, name, n, device, scale }: { project: string; screen: string; name: string; n: number; device: Device; scale: number }) {
  // F140-06: the design project goes in «design=», the panel's project in «project=» (withProject).
  const src = withProject(`/design/preview?${new URLSearchParams({ design: project, screen, n: String(n) })}`);
  const [check, setCheck] = useState<"loading" | "ok" | "missing">("loading");
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // ponytail: the sandboxed iframe cannot say that the file is missing (a 404 loads too), so the page asks once first;
  // the revision is read twice. Revisit if large screens make it slow.
  useEffect(() => {
    let live = true;
    void fetch(src)
      .then((r) => live && setCheck(r.ok ? "ok" : "missing"))
      .catch(() => live && setCheck("missing"));
    return () => {
      live = false;
    };
  }, [src, attempt]);
  const frame = FRAME[device];
  const title = t.design.previewTitle(name, n, deviceName(device));
  return (
    <figure className="relative" style={{ width: frame.w }}>
      {/* Above the frame, out of the stage's size, and the same size on screen at any zoom. */}
      <figcaption className="absolute bottom-full left-0 w-full truncate text-muted-foreground" style={{ fontSize: 13 / scale, lineHeight: 1.4, paddingBottom: 6 / scale }}>
        {name} · {t.design.revision(n)} · {deviceName(device)}
      </figcaption>
      <div className="relative overflow-hidden border border-border bg-white shadow-xl" style={{ width: frame.w, height: frame.h, borderRadius: frame.r }}>
        {check === "missing" ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 bg-card p-8 text-center" style={{ fontSize: 14 / scale }}>
            <p className="max-w-[40ch] text-foreground">{S.revisionUnreadable(n)}</p>
            <Button
              variant="outline"
              style={{ transform: `scale(${1 / scale})` }}
              onClick={() => {
                setCheck("loading");
                setLoaded(false);
                setAttempt(attempt + 1);
              }}
            >
              {t.retry}
            </Button>
          </div>
        ) : (
          <>
            {check === "ok" && (
              <iframe
                key={`${src}#${attempt}`}
                src={src}
                title={title}
                // A scaled iframe ignored the rounded corners of overflow-hidden in Chromium (F131-08).
                sandbox="allow-scripts"
                referrerPolicy="no-referrer"
                onLoad={() => setLoaded(true)}
                style={{ clipPath: `inset(0 round ${Math.max(0, frame.r - 1)}px)` }}
                className="block size-full border-0"
              />
            )}
            {!loaded && <Skeleton aria-hidden className="absolute inset-0 rounded-none" />}
          </>
        )}
      </div>
    </figure>
  );
}

function CanvasMessage({ children }: { children: ReactNode }) {
  return <div className="absolute inset-0 flex items-center justify-center p-6 [&>*]:max-w-md [&>*]:bg-background">{children}</div>;
}

/* ---------------------------------------------------------------- Columns */

/** A resize handle (F131-05 structure, WCAG 2.5.7): drag, arrows ±16, Shift ±64, double click for the default. */
function Handle({ label, value, range, dir, onChange, onCommit }: { label: string; value: number; range: { def: number; min: number; max: number }; dir: 1 | -1; onChange: (v: number) => void; onCommit: (v: number | null) => void }) {
  const [start, setStart] = useState<{ x: number; value: number } | null>(null);
  const set = (v: number) => onChange(clamp(v, range.min, range.max));
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={range.min}
      aria-valuemax={range.max}
      tabIndex={0}
      onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        setStart({ x: e.clientX, value });
      }}
      onPointerMove={(e) => start && set(start.value + dir * (e.clientX - start.x))}
      onPointerUp={() => {
        setStart(null);
        onCommit(value);
      }}
      onDoubleClick={() => {
        onChange(range.def);
        onCommit(null);
      }}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 64 : 16;
        const delta = e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0;
        if (!delta) return;
        e.preventDefault();
        const next = clamp(value + dir * delta, range.min, range.max);
        onChange(next);
        onCommit(next);
      }}
      className="group relative z-10 -mx-1 w-2 shrink-0 cursor-col-resize touch-none focus-visible:-outline-offset-2"
    >
      <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-border transition-colors group-hover:w-1 group-hover:bg-primary group-focus-visible:w-1 group-focus-visible:bg-ring" />
    </div>
  );
}

/* ---------------------------------------------------------------- Inspector */

function Inspector({
  project,
  version,
  rev,
  compare,
  others,
  tab,
  mode,
  setMode,
  accepted,
  go,
}: {
  project: DesignView | undefined;
  version: Version | undefined;
  rev: number | undefined;
  compare: number | undefined;
  others: number[];
  tab: (typeof TABS)[number];
  mode: "side" | "stack";
  setMode: (m: "side" | "stack") => void;
  accepted: number;
  go: (changes: Record<string, string>) => void;
}) {
  const view = project && "design" in project ? project : undefined;
  const screen = view && version ? view.design.screens[version.id] : undefined;
  const params = usePanelContext().route.params;
  return (
    <Tabs value={tab} onValueChange={(value) => go({ tab: String(value) })} className="flex h-full min-h-0 flex-col gap-0">
      <TabsList className="m-3 mb-0 w-[calc(100%-1.5rem)]">
        {TABS.map((k) => (
          <TabsTrigger key={k} value={k}>
            {k === "revisions" ? S.revisions : k === "compare" ? t.design.tabs.compare : t.design.brief}
          </TabsTrigger>
        ))}
      </TabsList>
      <ScrollArea className="min-h-0 flex-1">
        <TabsContent value="revisions" className="flex flex-col gap-3 p-3">
          {version && (
            <header className="flex flex-col gap-1">
              {/* A screen still to do has no name yet: the plan's description says what it is (F131-08). */}
              <h2 className="text-title-md font-semibold">{screen?.name ?? view?.design.planned?.find((p) => p.id === version.id)?.description ?? version.id}</h2>
              <p className="font-mono text-body-sm text-muted-foreground">
                {version.group.route ?? version.id} · {deviceName(version.device)}
              </p>
              {/* The reason is visible text, not a tooltip; the colour only adds to the words (WCAG 1.4.1, 1.3.1). */}
              {!version.group.planned && view?.design.planned && (
                <Badge variant="outline" className="h-auto self-start whitespace-normal rounded-md border-warn/40 bg-warn/10 text-left text-warn">
                  {t.design.offPlan(screen?.extra)}
                </Badge>
              )}
            </header>
          )}
          {screen?.revisions.length ? (
            <ItemGroup className="gap-1">
              {/* The list's items are links: each in a listitem (WCAG 1.3.1, F131-07). */}
              {[...screen.revisions].reverse().map((r) => (
                <div key={r.n} role="listitem">
                <Item
                  size="xs"
                  variant={r.n === rev ? "muted" : "default"}
                  render={<a href={href("prototypes", "", { ...Object.fromEntries(params), rev: String(r.n), compare: "" })} aria-current={r.n === rev ? "true" : undefined} />}
                  className={cn(r.n === rev && "bg-accent")}
                >
                  <ItemContent>
                    <ItemTitle className="flex w-full items-center justify-between gap-2">
                      {t.design.revision(r.n)} <StateBadge state={r.state} />
                    </ItemTitle>
                    <ItemDescription>
                      {date(r.createdAt)} · {t.design.sources[r.source]}
                    </ItemDescription>
                    {r.reason && <p className="text-body-sm text-foreground">{r.reason}</p>}
                  </ItemContent>
                </Item>
                </div>
              ))}
            </ItemGroup>
          ) : version ? (
            <Empty>{t.design.screenToDo}</Empty>
          ) : null}
        </TabsContent>
        <TabsContent value="compare" className="flex flex-col gap-4 p-3">
          {compare === undefined ? (
            <Empty>{t.design.noCompare}</Empty>
          ) : (
            <>
              <div className="flex flex-col gap-2">
                <span id="studio-compare" className="text-body-sm font-medium">
                  {t.design.compareWith}
                </span>
                <ToggleGroup aria-labelledby="studio-compare" variant="outline" size="sm" value={[String(compare)]} onValueChange={(v) => v[0] && go({ compare: String(v[0]) })} className="flex-wrap">
                  {others.map((n) => (
                    <ToggleGroupItem key={n} value={String(n)}>
                      {t.design.revision(n)}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
              <div className="flex flex-col gap-2">
                <span id="studio-mode" className="text-body-sm font-medium">
                  {S.compareMode}
                </span>
                <ToggleGroup aria-labelledby="studio-mode" variant="outline" size="sm" value={[mode]} onValueChange={(v) => v[0] && setMode(v[0] as "side" | "stack")}>
                  <ToggleGroupItem value="side">{S.compareSide}</ToggleGroupItem>
                  <ToggleGroupItem value="stack">{S.compareStack}</ToggleGroupItem>
                </ToggleGroup>
              </div>
              {mode === "side" && <p className="text-body-sm text-muted-foreground">{t.design.compareHint}</p>}
            </>
          )}
        </TabsContent>
        <TabsContent value="brief" className="flex flex-col gap-4 p-3">
          {/* After the list is read, so the count of the notices accepted is never a wrong 0 (F118-07). */}
          {/* In a column of 260–480 px the action goes under the text instead of over it (F131-08). */}
          <div className="[&_[data-slot=alert-action]]:static! [&_[data-slot=alert-action]]:col-start-2 [&_[data-slot=alert-action]]:mt-2 [&_[data-slot=alert]]:pr-2.5!">
            <StitchStatus accepted={accepted} />
          </div>
          {view && (
            <p className="text-body-sm text-muted-foreground">
              {noticeText(view.design)}
              {view.design.implementation ? ` · ${t.design.authorised(date(view.design.implementation.authorisedAt))}` : ""}
            </p>
          )}
          <p className="text-body-sm text-muted-foreground">{t.design.hosts}</p>
          {view && !view.design.planned && (
            <Alert>
              <AlertDescription>{t.design.noPlan}</AlertDescription>
            </Alert>
          )}
          {view?.brief != null && <pre className="whitespace-pre-wrap font-sans text-body-md">{view.brief}</pre>}
        </TabsContent>
      </ScrollArea>
    </Tabs>
  );
}

/* ---------------------------------------------------------------- Shortcuts */

function Shortcuts({ open, setOpen }: { open: boolean; setOpen: (open: boolean) => void }) {
  const rows: [ReactNode, string][] = [
    [<Kbd key="0">0</Kbd>, S.keys.fit],
    [<Kbd key="1">1</Kbd>, S.keys.actual],
    [
      <span key="pm" className="flex gap-1">
        <Kbd>+</Kbd>
        <Kbd>−</Kbd>
      </span>,
      S.keys.zoomStep,
    ],
    [
      <span key="w" className="flex gap-1">
        <Kbd>Ctrl</Kbd>
        <Kbd>⌘</Kbd>
      </span>,
      S.keys.zoom,
    ],
    [
      <span key="a" className="flex gap-1">
        <Kbd>←</Kbd>
        <Kbd>↑</Kbd>
        <Kbd>→</Kbd>
        <Kbd>↓</Kbd>
      </span>,
      S.keys.pan,
    ],
    [<Kbd key="s">Space</Kbd>, S.keys.panDrag],
    [<Kbd key="q">?</Kbd>, S.keys.help],
  ];
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{S.shortcuts}</DialogTitle>
          <DialogDescription>{S.shortcutsOff}</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2">
          {rows.map(([keys, text]) => (
            <div key={text} className="contents">
              <dt>{keys}</dt>
              <dd className="text-body-sm">{text}</dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------------------------------------------------------- Studio */

export function Prototypes({ back }: { back: string }) {
  const { route, state, panel, setAttentionOpen } = usePanelContext();
  const designs = useResource<DesignView[]>("/api/design", true);
  // F131-06: design/ changed (the state is read at every server change and every 10 s in view): read the projects
  // again. Selection, zoom and pan live in the address and in memory, so they stay.
  const designAt = state?.designAt;
  const seenAt = useRef(designAt);
  const reloadDesigns = designs.reload;
  useEffect(() => {
    if (designAt === undefined || designAt === seenAt.current) return;
    if (seenAt.current !== undefined) reloadDesigns();
    seenAt.current = designAt;
  }, [designAt, reloadDesigns]);
  const isWide = useWide();
  const prefs = usePrefs();
  const params = Object.fromEntries(route.params);
  const address = useCallback((changes: Record<string, string>) => href("prototypes", "", { ...Object.fromEntries(route.params), ...changes }), [route.params]);
  const go = (changes: Record<string, string>) => navigate(address(changes));
  const replace = useCallback((changes: Record<string, string>) => location.replace(address(changes)), [address]);

  // Selection: project → route → version (device) → revision.
  const list = designs.data ?? [];
  // F140-09: `design` names the design project; `project` is the registry's, kept by href() in every link.
  const project = list.find((v) => v.id === params.design) ?? list[0];
  const view = project && "design" in project ? project : undefined;
  const versions: Version[] = view ? view.routes.flatMap((g) => g.versions.map((v) => ({ ...v, group: g }))) : [];
  const version = versions.find((v) => v.id === params.screen) ?? (params.device ? versions.find((v) => v.device === params.device) : undefined) ?? versions[0];
  const screen = view && version ? view.design.screens[version.id] : undefined;
  const numbers = screen?.revisions.map((r) => r.n) ?? [];
  // A new revision of the screen in view does not replace it by itself (F131-01 flows): the revision shown stays held
  // until «Show» or another choice, and a notice says it arrived.
  const latest = screen?.revisions.at(-1)?.n;
  const [held, setHeld] = useState<{ id: string; latest: number; rev: number } | null>(null);
  const [notice, setNotice] = useState<{ id: string; name: string; n: number } | null>(null);
  const kept = held?.id === version?.id && numbers.includes(held?.rev ?? NaN) ? held?.rev : undefined;
  const rev = numbers.includes(Number(params.rev)) ? Number(params.rev) : (kept ?? (screen && currentRevision(screen)?.n));
  if (version && screen && latest !== undefined && rev !== undefined && (held?.id !== version.id || held.latest !== latest)) {
    const grew = held?.id === version.id && latest > held.latest;
    setHeld({ id: version.id, latest, rev });
    if (grew) setNotice({ id: version.id, name: screen.name, n: latest });
  }
  const others = numbers.filter((n) => n !== rev);
  const compare = others.includes(Number(params.compare)) ? Number(params.compare) : (others.filter((n) => n < (rev ?? 0)).at(-1) ?? others[0]);
  const tab = pick(params.tab ?? (view && versions.length === 0 ? "brief" : ""), TABS);
  const comparing = tab === "compare" && rev !== undefined && compare !== undefined;
  const accepted = list.filter((v) => "design" in v && v.design.notice).length;
  // Every project's questions (F140-IA-01), like the attention button of the shell.
  const waiting = panel?.questions.length ?? 0;
  const projectName = panel?.current?.name ?? "";

  // A selection no longer valid (after a refresh) moves to the project's first, with a notice (F131-01 flows).
  const gone = Boolean(view && params.screen && !versions.some((v) => v.id === params.screen));
  useEffect(() => {
    if (!gone) return;
    toast(S.screenGone);
    replace({ screen: "", rev: "", compare: "", device: "" });
  }, [gone, replace]);

  useEffect(() => {
    const where = [t.views.prototypes, projectName].filter(Boolean).join(" · ");
    document.title = waiting ? `(${waiting}) ${where} · ${t.title}` : `${where} · ${t.title}`;
  }, [waiting, projectName]);

  // Devices: the versions of the selected route; a missing one says why (F131-UX-01).
  const group = version?.group;
  const versionFor = (d: Device) => group?.versions.find((v) => v.device === d);
  const reasonFor = (d: Device) => (!group || group.versions.every((v) => v.toDo) ? S.deviceMissingAll : d === "mobile" ? S.deviceMissingMobile : S.deviceMissing(deviceName(d).toLowerCase()));
  const [hint, setHint] = useState<Device | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const chooseDevice = (d: Device) => {
    const target = versionFor(d);
    if (!target) return setHint(d);
    setHint(null);
    setPan({ x: 0, y: 0 });
    go({ screen: target.id, device: d, rev: "", compare: "" });
  };

  // Columns and Sheets.
  const [widths, setWidths] = useState(() => {
    // Stored widths are this browser's, clamped to the columns' range (a hand-edited value cannot break the layout).
    const of = (key: "layers" | "inspector") => clamp(prefs.studioWidths[key] ?? COLUMNS[key].def, COLUMNS[key].min, COLUMNS[key].max);
    return { layers: of("layers"), inspector: of("inspector") };
  });
  const commit = (key: "layers" | "inspector") => (v: number | null) => setPrefs({ studioWidths: { ...prefs.studioWidths, [key]: v } });
  const [sheet, setSheet] = useState<"layers" | "inspector" | null>(null);
  const [mode, setMode] = useState<"side" | "stack">("side");
  const [help, setHelp] = useState(false);

  // Canvas: its size, the zoom (fit or a level in the address), the pan in memory.
  const [canvas, setCanvas] = useState<HTMLElement | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!canvas) return;
    const observer = new ResizeObserver(([entry]) => entry && setSize({ w: entry.contentRect.width, h: entry.contentRect.height }));
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [canvas]);
  const device = version?.device ?? "mobile";
  const frame = FRAME[device];
  // The labels stay LABEL px on screen: in a stack the gap leaves room for the second one at any zoom.
  const stage = !comparing ? { w: frame.w, h: frame.h } : mode === "side" ? { w: frame.w * 2 + GAP, h: frame.h } : { w: frame.w, h: frame.h * 2 + GAP };
  const fit = size.w ? clamp(Math.min((size.w - MARGIN * 2) / stage.w, (size.h - MARGIN * 2 - LABEL * (comparing && mode === "stack" ? 2 : 1)) / stage.h), 0.05, 1) : 1;
  const manual = Number(params.zoom);
  const scale = params.zoom && manual >= 10 && manual <= 400 ? manual / 100 : fit;
  const percent = Math.round(scale * 100);
  const setZoom = useCallback((p: number | null) => replace({ zoom: p === null ? "" : String(Math.round(p)) }), [replace]);
  const zoomIn = () => {
    const next = LEVELS.find((l) => l > percent);
    if (next) setZoom(next);
  };
  const zoomOut = () => {
    const next = LEVELS.findLast((l) => l < percent);
    if (next) setZoom(next);
  };
  const fitNow = () => {
    setPan({ x: 0, y: 0 });
    setZoom(null);
  };

  // Ctrl/⌘ + wheel zooms, the wheel alone pans; the listener is not passive, so the page itself does not zoom.
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) setZoom(clamp(percent * Math.exp(-e.deltaY * 0.002), 50, 200));
      else setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [canvas, percent, setZoom]);

  // Space + drag pans (with the arrows as the alternative, WCAG 2.5.7). While it is held a layer covers the frames, so
  // the iframes do not take the pointer.
  const [space, setSpace] = useState(false);
  const [drag, setDrag] = useState<{ x: number; y: number; pan: { x: number; y: number } } | null>(null);

  // Shortcuts of the whole studio, off while typing in a field or with a dialog open (F131-A11Y-01).
  const keys = useRef({ fitNow, zoomIn, zoomOut, setZoom });
  useEffect(() => {
    keys.current = { fitNow, zoomIn, zoomOut, setZoom };
  });
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || inField(e.target)) return;
      if (e.key === " " && (e.target === document.body || e.target === canvas)) {
        e.preventDefault();
        if (e.type === "keydown") setSpace(true);
        else setSpace(false);
        return;
      }
      if (e.type !== "keydown") return;
      if (e.key === "0") keys.current.fitNow();
      else if (e.key === "1") keys.current.setZoom(100);
      else if (e.key === "+" || e.key === "=") keys.current.zoomIn();
      else if (e.key === "-") keys.current.zoomOut();
      else if (e.key === "?") setHelp(true);
      else return;
      e.preventDefault();
    };
    const onBlur = () => setSpace(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", onBlur);
    };
  }, [canvas]);

  const onCanvasKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 128 : 32;
    const d = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (!d) return;
    e.preventDefault();
    setPan((p) => ({ x: p.x + d[0]!, y: p.y + d[1]! }));
  };

  const choose = (v: Version) => {
    setSheet(null);
    setHint(null);
    if (v.device !== version?.device) setPan({ x: 0, y: 0 });
    go({ screen: v.id, device: v.device, rev: "", compare: "" });
  };

  const layers = <Layers list={list} project={project} selected={version} onPick={choose} />;
  const inspector = <Inspector project={project} version={version} rev={rev} compare={compare} others={others} tab={tab} mode={mode} setMode={setMode} accepted={accepted} go={go} />;

  // What the canvas shows: a state (F131-UX-02) or the frames.
  let content: ReactNode;
  if (designs.loading && !designs.data) content = <Skeleton aria-hidden className="absolute top-1/2 left-1/2 h-[70%] -translate-1/2 rounded-3xl" style={{ aspectRatio: "390 / 844" }} />;
  else if (designs.failed && !designs.data) content = <CanvasMessage><Failed text={t.design.failed} onRetry={designs.reload} /></CanvasMessage>;
  else if (list.length === 0) content = <CanvasMessage><Empty>{t.design.empty}</Empty></CanvasMessage>;
  else if (project && "error" in project)
    content = (
      <CanvasMessage>
        <Alert variant="destructive">
          <AlertDescription>{t.design.invalid(project.error)}</AlertDescription>
        </Alert>
      </CanvasMessage>
    );
  else if (!version) content = <CanvasMessage><Empty>{t.design.onlyBrief}</Empty></CanvasMessage>;
  else if (!screen || rev === undefined) content = <CanvasMessage><Empty>{t.design.screenToDo}</Empty></CanvasMessage>;
  else
    content = (
      <div
        className={cn("absolute top-1/2 left-1/2 flex origin-center", mode === "stack" ? "flex-col" : "flex-row", !drag && "transition-transform duration-[120ms] ease-out")}
        style={{ gap: mode === "stack" ? GAP + LABEL / scale : GAP, transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px + ${LABEL / 2}px)) scale(${scale})` }}
      >
        {comparing && <Frame key={`c${compare}`} project={project!.id} screen={version.id} name={screen.name} n={compare} device={device} scale={scale} />}
        <Frame key={`r${rev}`} project={project!.id} screen={version.id} name={screen.name} n={rev} device={device} scale={scale} />
      </div>
    );

  const zoomButton = (label: string, Icon: typeof PlusIcon, onClick: () => void, disabled = false) => (
    <Tooltip>
      <TooltipTrigger render={<Button variant="ghost" size="icon-sm" aria-label={label} onClick={onClick} disabled={disabled} />}>
        <Icon aria-hidden />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-background">
      <h1 className="sr-only">{view ? `${t.views.prototypes}: ${view.design.name}` : t.views.prototypes}</h1>
      {/* The bar (48 px): back first in the focus order (F131-A11Y-02), project, devices, zoom and the rest. */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b bg-sidebar px-2 md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <div className="flex min-w-0 shrink-0 items-center gap-2 md:shrink">
          <Button variant="ghost" size="sm" render={<a href={back} aria-label={S.back} />}>
            <ArrowLeftIcon aria-hidden data-icon="inline-start" />
            <span className="max-md:hidden">{S.back}</span>
          </Button>
          <Separator orientation="vertical" className="h-5 max-md:hidden" />
          {view && (
            <span className="flex min-w-0 items-center gap-2 max-md:hidden">
              <span className="truncate font-medium">{view.design.name}</span>
              <ProjectBadge view={view} />
            </span>
          )}
        </div>
        <ToggleGroup aria-label={t.design.deviceLabel} variant="outline" size="sm" spacing={0} value={version ? [device] : []} onValueChange={(v) => v[0] && chooseDevice(v[0] as Device)}>
          {DEVICES.map((d) => {
            const Icon = ICON[d];
            const missing = !versionFor(d);
            const name = missing ? `${deviceName(d)}, ${reasonFor(d)}` : deviceName(d);
            const item = (
              <ToggleGroupItem key={d} value={d} aria-label={name} aria-disabled={missing || undefined} className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50">
                <Icon aria-hidden />
                <span className="max-sm:hidden">{deviceName(d)}</span>
              </ToggleGroupItem>
            );
            return missing ? (
              <Tooltip key={d}>
                <TooltipTrigger render={item} />
                <TooltipContent>{reasonFor(d)}</TooltipContent>
              </Tooltip>
            ) : (
              item
            );
          })}
        </ToggleGroup>
        <div className="flex shrink-0 items-center justify-end gap-1 md:min-w-0 md:shrink">
          {/* Below 640 px the canvas starts fitted and only «Fit» stays; the levels are in the wider bar. */}
          <span className="contents max-sm:hidden">{zoomButton(S.zoomOut, MinusIcon, zoomOut, !LEVELS.some((l) => l < percent))}</span>
          <output aria-label={S.zoomLevel(percent)} className="w-12 text-center font-mono text-body-sm tabular-nums max-sm:hidden">
            {percent} %
          </output>
          <span className="contents max-sm:hidden">{zoomButton(S.zoomIn, PlusIcon, zoomIn, !LEVELS.some((l) => l > percent))}</span>
          {zoomButton(S.zoomFit, ScanIcon, fitNow)}
          <Separator orientation="vertical" className="mx-1 h-5 max-sm:hidden" />
          {zoomButton(t.design.refresh, RefreshCwIcon, designs.reload, designs.loading)}
          <span className="contents max-lg:hidden">{zoomButton(S.shortcuts, KeyboardIcon, () => setHelp(true))}</span>
          {waiting > 0 && (
            <Button variant="outline" size="sm" onClick={() => setAttentionOpen(true)} aria-label={S.questions(waiting)}>
              <MessageCircleQuestionIcon aria-hidden data-icon="inline-start" className="text-warn" />
              <span className="tabular-nums">{waiting}</span>
            </Button>
          )}
          {!isWide && (
            <>
              {zoomButton(S.openLayers, PanelLeftIcon, () => setSheet("layers"))}
              {zoomButton(S.openInspector, PanelRightIcon, () => setSheet("inspector"))}
            </>
          )}
        </div>
      </header>
      {/* On touch there is no hover: below 1024 px the reason of a missing device is text under the bar. */}
      {!isWide && hint && (
        <p role="status" className="border-b bg-sidebar px-3 py-1.5 text-body-sm text-muted-foreground">
          {reasonFor(hint)}
        </p>
      )}
      <div className="flex min-h-0 flex-1">
        {isWide && (
          <>
            <aside aria-label={S.layers} className="flex min-h-0 shrink-0 flex-col border-r bg-sidebar" style={{ width: widths.layers }}>
              <ScrollArea className="min-h-0 flex-1">{layers}</ScrollArea>
            </aside>
            <Handle
              label={S.resizeLayers}
              value={widths.layers}
              range={{ ...COLUMNS.layers, max: Math.min(COLUMNS.layers.max, window.innerWidth - widths.inspector - CANVAS_MIN) }}
              dir={1}
              onChange={(v) => setWidths({ ...widths, layers: v })}
              onCommit={commit("layers")}
            />
          </>
        )}
        <section
          ref={setCanvas}
          aria-label={S.canvas}
          aria-describedby="studio-canvas-keys"
          tabIndex={0}
          onKeyDown={onCanvasKey}
          onPointerDown={(e) => {
            if (!space && e.button !== 1) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            setDrag({ x: e.clientX, y: e.clientY, pan });
            setMoving(true);
          }}
          onPointerMove={(e) => drag && setPan({ x: drag.pan.x + e.clientX - drag.x, y: drag.pan.y + e.clientY - drag.y })}
          onPointerUp={() => {
            setDrag(null);
            setMoving(false);
          }}
          className={cn("studio-grid relative min-w-0 flex-1 overflow-hidden bg-canvas outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset", space && (moving ? "cursor-grabbing" : "cursor-grab"))}
          style={{ minWidth: isWide ? CANVAS_MIN : undefined, backgroundSize: `${16 * scale}px ${16 * scale}px`, backgroundPosition: `calc(50% + ${pan.x}px) calc(50% + ${pan.y}px)` }}
        >
          <p id="studio-canvas-keys" className="sr-only">
            {`${S.keys.pan}: ← ↑ → ↓ · ${S.keys.fit}: 0 · ${S.keys.actual}: 1 · ${S.shortcuts}: ?`}
          </p>
          {content}
          {(space || drag) && <div aria-hidden className="absolute inset-0 z-10" />}
          {/* A polite status: the new revision is announced, the one in view stays until «Show». */}
          <div role="status" className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center px-3">
            {notice && notice.id === version?.id && rev !== notice.n && (
              <div className="pointer-events-auto flex items-center gap-2 rounded-lg border bg-popover py-1 pr-1 pl-3 text-body-sm text-popover-foreground shadow-lg animate-in fade-in-0 slide-in-from-top-2">
                <span>{S.newRevision(notice.name, notice.n)}</span>
                <Button
                  size="sm"
                  onClick={() => {
                    setNotice(null);
                    go({ rev: String(notice.n), compare: "" });
                  }}
                >
                  {S.showRevision}
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label={t.close} onClick={() => setNotice(null)}>
                  <XIcon aria-hidden />
                </Button>
              </div>
            )}
          </div>
        </section>
        {isWide && (
          <>
            <Handle
              label={S.resizeInspector}
              value={widths.inspector}
              range={{ ...COLUMNS.inspector, max: Math.min(COLUMNS.inspector.max, window.innerWidth - widths.layers - CANVAS_MIN) }}
              dir={-1}
              onChange={(v) => setWidths({ ...widths, inspector: v })}
              onCommit={commit("inspector")}
            />
            <aside aria-label={S.inspector} className="flex min-h-0 shrink-0 flex-col border-l bg-sidebar" style={{ width: widths.inspector }}>
              {inspector}
            </aside>
          </>
        )}
      </div>
      {!isWide && (
        <Sheet open={sheet !== null} onOpenChange={(open) => !open && setSheet(null)}>
          <SheetContent side={sheet === "inspector" ? "right" : "left"} className="gap-0 p-0">
            <SheetHeader className="border-b">
              <SheetTitle>{sheet === "inspector" ? S.inspector : S.layers}</SheetTitle>
            </SheetHeader>
            {sheet === "inspector" ? inspector : <ScrollArea className="min-h-0 flex-1">{layers}</ScrollArea>}
          </SheetContent>
        </Sheet>
      )}
      <Shortcuts open={help} setOpen={setHelp} />
    </div>
  );
}
