// The canvas of the Prototypes studio: its size, zoom and pan, and what it shows: the revisions in frames of their
// device's real size, or why there is nothing to show (F131-UX-02).
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { DesignView } from "../../../../mcp/src/design.ts";
import { Empty, Failed } from "@/components/common";
import { AppFrame, AppMessage } from "@/components/studio/app";
import { deviceName, S } from "@/components/studio/common";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { App } from "@/hooks/use-app";
import type { Resource } from "@/hooks/use-panel";
import { withProject } from "@/lib/api";
import { t } from "@/lib/i18n";
import { arrowPan, CANVAS_MIN, fitScale, FRAME, GAP, LABEL, levelAbove, levelBelow, scaleOf, wheelZoom, type CompareMode, type Device, type Point, type Selection, type Size } from "@/lib/studio";
import { cn } from "@/lib/utils";

/** A key the studio must leave alone: typing in a field, or a dialog open over the page (not the studio's own Sheet, F153-09). */
const inField = (target: EventTarget | null) => {
  if (!(target instanceof HTMLElement)) return false;
  const dialog = target.closest("[role=dialog]");
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || (dialog !== null && !dialog.querySelector("[data-studio]"));
};

const CENTRE: Point = { x: 0, y: 0 };
/** What the tools at the bottom of the canvas take (CanvasTools), in px. */
const TOOLS = 52;
const SHORTCUTS: Record<string, "fit" | "actual" | "zoomIn" | "zoomOut" | "help" | "interact"> = { "0": "fit", "1": "actual", "+": "zoomIn", "=": "zoomIn", "-": "zoomOut", "?": "help", i: "interact", I: "interact" };
/**
 * F155-08 (#70): Ctrl/⌘ with these keys zooms the canvas, not the page, while the studio has the focus, also from inside
 * a prototype in «Interact» (the preview forwards them). Outside the studio, and from the browser's menu, the page zooms
 * as always (WCAG 1.4.4, A11Y-155-05).
 */
const BROWSER_ZOOM: Record<string, "zoomIn" | "zoomOut" | "actual"> = { "+": "zoomIn", "=": "zoomIn", "-": "zoomOut", _: "zoomOut", "0": "actual" };

export type Canvas = ReturnType<typeof useCanvas>;

/**
 * Size, zoom and pan of the canvas, with the wheel and the shortcuts of the whole studio. The zoom is the address's
 * (`zoom`, written by `setZoom`, null to fit), the pan stays in memory. `top`: the px that buttons on the canvas take there;
 * the fitted screen is between them and the tools at the bottom.
 */
export function useCanvas({ device, comparison, zoom, setZoom, onHelp, top }: { device: Device; comparison: CompareMode | null; zoom: string | undefined; setZoom: (percent: number | null) => void; onHelp: () => void; top: number }) {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [size, setSize] = useState<Size>({ w: 0, h: 0 });
  useEffect(() => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => entry && setSize({ w: entry.contentRect.width, h: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);

  const [pan, setPan] = useState(CENTRE);
  const scale = scaleOf(zoom, fitScale({ w: size.w, h: Math.max(0, size.h - top - TOOLS) }, device, comparison));
  const percent = Math.round(scale * 100);
  const toLevel = (level: number | undefined) => {
    if (level !== undefined) setZoom(level);
  };
  const zoomIn = () => toLevel(levelAbove(percent));
  const zoomOut = () => toLevel(levelBelow(percent));
  const centre = () => setPan(CENTRE);
  const fit = () => {
    centre();
    setZoom(null);
  };

  // Ctrl/⌘ + wheel (and a trackpad's pinch, which Chromium and Firefox send as one) zooms, the wheel alone pans; the
  // listener is not passive, so the page itself does not zoom. Safari's pinch comes as gesture events.
  useEffect(() => {
    if (!element) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) setZoom(wheelZoom(percent, e.deltaY));
      else setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
    };
    const onGesture = (e: Event) => e.preventDefault();
    element.addEventListener("wheel", onWheel, { passive: false });
    element.addEventListener("gesturestart", onGesture);
    element.addEventListener("gesturechange", onGesture);
    return () => {
      element.removeEventListener("wheel", onWheel);
      element.removeEventListener("gesturestart", onGesture);
      element.removeEventListener("gesturechange", onGesture);
    };
  }, [element, percent, setZoom]);

  // F155-08: «Interact» gives the clicks to the prototype; off at each opening (the user's choice, 2026-12-24).
  const [interact, setInteract] = useState(false);

  // Shortcuts of the whole studio, off while typing in a field or with a dialog open (F131-A11Y-01). `space`: held, so
  // the pointer drags the view.
  const [space, setSpace] = useState(false);
  const actions = { fit, actual: () => setZoom(100), zoomIn, zoomOut, help: onHelp, interact: () => setInteract((on) => !on), wheel: (deltaY: number) => setZoom(wheelZoom(percent, deltaY)) };
  const keys = useRef(actions);
  useEffect(() => {
    keys.current = actions;
  });
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const inStudio = e.target === document.body || (e.target instanceof Node && element?.closest("[data-studio]")?.contains(e.target) === true);
      const zoom = (e.ctrlKey || e.metaKey) && !e.altKey ? BROWSER_ZOOM[e.key] : undefined;
      if (zoom && inStudio && !inField(e.target)) {
        e.preventDefault();
        if (e.type === "keydown") keys.current[zoom]();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || inField(e.target) || !inStudio) return;
      if (e.key === " " && (e.target === document.body || e.target === element)) {
        e.preventDefault();
        setSpace(e.type === "keydown");
        return;
      }
      const action = SHORTCUTS[e.key];
      if (e.type !== "keydown" || !action) return;
      keys.current[action]();
      e.preventDefault();
    };
    const onBlur = () => setSpace(false);
    // F155-08: from a prototype in «Interact» the preview's script forwards Ctrl/⌘ + wheel and + − 0 (panel-api.ts,
    // PREVIEW_FORWARD). Only a frame of this canvas is listened to, and only these two shapes: a prototype that sends
    // them itself reaches the zoom and nothing else.
    const onMessage = (e: MessageEvent) => {
      // SEC-154-04: the previews only (their sandbox gives them the origin «null»), never the project's app.
      if (!element || e.origin !== "null" || ![...element.querySelectorAll<HTMLIFrameElement>("iframe[data-preview]")].some((frame) => frame.contentWindow === e.source)) return;
      const data = e.data as { aigentrica?: unknown; zoom?: unknown; key?: unknown } | null;
      if (data?.aigentrica !== 1) return;
      if (typeof data.zoom === "number" && Number.isFinite(data.zoom)) keys.current.wheel(data.zoom);
      else if (typeof data.key === "string" && Object.hasOwn(BROWSER_ZOOM, data.key)) keys.current[BROWSER_ZOOM[data.key]!]();
    };
    window.addEventListener("message", onMessage);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("message", onMessage);
    };
  }, [element]);

  return { setElement, scale, percent, shift: (top - TOOLS) / 2, pan, setPan, centre, space, zoomIn, zoomOut, fit, interact, setInteract };
}

/** One frame: the preview of a revision at the device's real size, or why it cannot be shown (F131-UX-02). */
export function Frame({ project, screen, name, n, device, scale, interact, label }: { project: string; screen: string; name: string; n: number; device: Device; scale: number; interact: boolean; label?: string | undefined }) {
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
    <figure className="relative shrink-0" style={{ width: frame.w, height: frame.h }}>
      {/* Above the frame, out of the stage's size, and the same size on screen at any zoom. */}
      <figcaption className="absolute bottom-full left-0 w-full truncate text-muted-foreground" style={{ fontSize: 13 / scale, lineHeight: 1.4, paddingBottom: 6 / scale }}>
        {label ?? `${name} · ${t.design.revision(n)} · ${deviceName(device)}`}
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
                data-preview
                key={`${src}#${attempt}`}
                src={src}
                title={title}
                // A scaled iframe ignored the rounded corners of overflow-hidden in Chromium (F131-08).
                sandbox="allow-scripts"
                referrerPolicy="no-referrer"
                // A11Y-155-04: outside «Interact» the frame takes no clicks, so Tab does not enter it either.
                tabIndex={interact ? undefined : -1}
                onLoad={() => setLoaded(true)}
                style={{ clipPath: `inset(0 round ${frame.r - 1}px)` }}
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

/** Above the layer that drags the view, so its buttons take the click. */
export function CanvasMessage({ children }: { children: ReactNode }) {
  return <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-6 [&>*]:pointer-events-auto [&>*]:max-w-md [&>*]:bg-background">{children}</div>;
}

/** The frames, moved and scaled together. `still`: no transition, the pointer moves them. */
function Stage({ canvas: { pan, scale, shift }, stack, still, children }: { canvas: Canvas; stack: boolean; still: boolean; children: ReactNode }) {
  return (
    <div
      className={cn("absolute top-1/2 left-1/2 flex origin-center", stack ? "flex-col" : "flex-row", !still && "transition-transform duration-[120ms] ease-out")}
      style={{ gap: stack ? GAP + LABEL / scale : GAP, transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y + LABEL / 2 + shift}px)) scale(${scale})` }}
    >
      {children}
    </div>
  );
}

/** F154-04, F177: the project's app on the canvas, alone or beside the prototype. */
export interface AppOnCanvas {
  app: App;
  beside: boolean;
  device: Device;
}

/** Why there is no prototype to show (F131-UX-02); null when there is one. */
export function noPrototype(designs: Resource<DesignView[]>, { project, version, screen, rev }: Selection): ReactNode {
  if (designs.loading && !designs.data) return <Skeleton aria-hidden className="absolute top-1/2 left-1/2 h-[70%] -translate-1/2 rounded-3xl" style={{ aspectRatio: "390 / 844" }} />;
  if (designs.failed && !designs.data) return <CanvasMessage><Failed text={t.design.failed} onRetry={designs.reload} /></CanvasMessage>;
  if (!project) return <CanvasMessage><Empty>{t.design.empty}</Empty></CanvasMessage>;
  if ("error" in project)
    return (
      <CanvasMessage>
        <Alert variant="destructive">
          <AlertDescription>{t.design.invalid(project.error)}</AlertDescription>
        </Alert>
      </CanvasMessage>
    );
  if (!version) return <CanvasMessage><Empty>{t.design.onlyBrief}</Empty></CanvasMessage>;
  if (!screen || rev === undefined) return <CanvasMessage><Empty>{t.design.screenToDo}</Empty></CanvasMessage>;
  return null;
}

/** What the canvas shows: a state or the frames. */
function CanvasContent({ designs, selection, mode, canvas, still, live }: { designs: Resource<DesignView[]>; selection: Selection; mode: CompareMode; canvas: Canvas; still: boolean; live: AppOnCanvas | undefined }) {
  const { project, version, screen, rev, compare, comparing } = selection;
  const app = live && <AppFrame app={live.app} device={live.device} scale={canvas.scale} interact={canvas.interact} />;
  if (live && !live.beside) return live.app.shown ? <Stage canvas={canvas} stack={false} still={still}>{app}</Stage> : <CanvasMessage><AppMessage app={live.app} /></CanvasMessage>;
  const none = noPrototype(designs, selection);
  if (none || !project || !version || !screen || rev === undefined) return none;
  const frame = { project: project.id, screen: version.id, name: screen.name, device: version.device, scale: canvas.scale, interact: canvas.interact };
  const state = screen.revisions.find((r) => r.n === rev)?.state;
  // Beside the app a revision not approved says its state (f154-design.md §2).
  const label = app && [t.app.prototypeLabel(screen.name, rev), ...(state && state !== "approved" ? [t.design.states[state]] : [])].join(" · ");
  return (
    <Stage canvas={canvas} stack={!app && mode === "stack"} still={still}>
      {!app && comparing && compare !== undefined && <Frame key={`c${compare}`} {...frame} n={compare} />}
      <Frame key={`r${rev}`} {...frame} n={rev} label={label} />
      {app}
    </Stage>
  );
}

/** The canvas itself, with the ways to move the view; `children` lies above the frames. */
export function StudioCanvas({ canvas, designs, selection, mode, isWide, live, children }: { canvas: Canvas; designs: Resource<DesignView[]>; selection: Selection; mode: CompareMode; isWide: boolean; live?: AppOnCanvas | undefined; children: ReactNode }) {
  const { setElement, scale, pan, setPan, space, interact } = canvas;
  // F155-08 (#70): the left button drags the view anywhere, the frames included, under a layer that covers them; the
  // middle button and Space + drag in «Interact» too, where the layer goes and the clicks reach the prototype. The
  // arrows are the alternative to dragging (WCAG 2.5.7).
  const [drag, setDrag] = useState<(Point & { pan: Point }) | null>(null);
  const onKeyDown = (e: KeyboardEvent) => {
    const by = arrowPan(e.key, e.shiftKey);
    if (!by) return;
    e.preventDefault();
    setPan((p) => ({ x: p.x + by.x, y: p.y + by.y }));
  };
  return (
    <section
      ref={setElement}
      aria-label={S.canvas}
      aria-describedby="studio-canvas-keys"
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => {
        if (e.button !== 0 && e.button !== 1) return;
        if (interact && !space && e.button !== 1) return;
        // A captured pointer sends its click here: a button or a link above the frames keeps its own (F148-06, F154-04).
        if ((e.target as Element).closest("button, a")) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag({ x: e.clientX, y: e.clientY, pan });
      }}
      onPointerMove={(e) => drag && setPan({ x: drag.pan.x + e.clientX - drag.x, y: drag.pan.y + e.clientY - drag.y })}
      onPointerUp={() => setDrag(null)}
      // Released outside the window, or taken by the system: the drag ends.
      onPointerCancel={() => setDrag(null)}
      onLostPointerCapture={() => setDrag(null)}
      className={cn("studio-grid relative min-w-0 flex-1 overflow-hidden bg-canvas outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset", (space || !interact) && (drag ? "cursor-grabbing" : "cursor-grab"), interact && "outline-2 -outline-offset-2 outline-primary")}
      style={{ minWidth: isWide ? CANVAS_MIN : undefined, backgroundSize: `${16 * scale}px ${16 * scale}px`, backgroundPosition: `calc(50% + ${pan.x}px) calc(50% + ${pan.y}px)` }}
    >
      <p id="studio-canvas-keys" className="sr-only">
        {`${S.keys.pan}: ← ↑ → ↓ · ${S.keys.fit}: 0 · ${S.keys.actual}: 1 · ${S.keys.interact}: I · ${S.shortcuts}: ?`}
      </p>
      <CanvasContent designs={designs} selection={selection} mode={mode} canvas={canvas} still={drag !== null} live={live} />
      {(!interact || space || drag) && <div aria-hidden className="absolute inset-0 z-10" />}
      {children}
    </section>
  );
}
