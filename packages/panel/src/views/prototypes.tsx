// Prototypes (F108-02, F131-05): the Design Studio of design/, read only, full screen outside the shell. A bar (back to
// the panel, project, device, zoom), three columns: Layers (projects, then the routes with their device versions, mobile
// first), the canvas (the screen in a frame of its device's real size, zoom and pan) and the Inspector (revisions,
// comparison, brief). Spec in aigentrica-site plan/131-studio-prototipi.md, «Specifica dello studio (F131-01)». The
// preview is an iframe on the server's own route, sandboxed without allow-same-origin and with its own CSP (F108-UX-01):
// it cannot read the page or its API. Approving happens in the client (design tool); the page shows the outcome. The
// selection is in the address (?project=&screen=&rev=&tab=&compare=&device=&zoom=); the pan stays in memory.
// `ponytail:` «generating» and «failed» are not shown: no observed event ties a Stitch call to a screen yet (F108-UX-03
// forbids guessing them); add them when one does.
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { DesignView } from "../../../mcp/src/design.ts";
import { Empty, Failed } from "@/components/common";
import { usePanelContext } from "@/components/panel-context";
import { CanvasMessage, Frame } from "@/components/studio/canvas";
import { Handle, useWide } from "@/components/studio/columns";
import { deviceName, ICON, ProjectBadge, S } from "@/components/studio/common";
import { Inspector } from "@/components/studio/inspector";
import { Layers } from "@/components/studio/layers";
import { Shortcuts } from "@/components/studio/shortcuts";
import { toast } from "@/components/toaster";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useResource } from "@/hooks/use-panel";
import { t } from "@/lib/i18n";
import { setPrefs, usePrefs } from "@/lib/prefs";
import { href, navigate, pick } from "@/lib/route";
import { CANVAS_MIN, clamp, COLUMNS, currentRevision, DEVICES, FRAME, GAP, LABEL, TABS, type Device, type Version } from "@/lib/studio";
import { cn } from "@/lib/utils";
import { ArrowLeftIcon, KeyboardIcon, MessageCircleQuestionIcon, MinusIcon, PanelLeftIcon, PanelRightIcon, PlusIcon, RefreshCwIcon, ScanIcon, XIcon } from "lucide-react";

const LEVELS = [50, 75, 100, 150, 200];
const MARGIN = 32; // around the stage when it fits

/** A key the studio must leave alone: typing in a field, or a dialog open over the page. */
const inField = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.closest("[role=dialog]") !== null);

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
