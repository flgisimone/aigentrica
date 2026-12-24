// The canvas of the Prototypes studio: its size, zoom and pan, and what it shows: the revisions in frames of their
// device's real size, or why there is nothing to show (F131-UX-02).
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { DesignView } from "../../../../mcp/src/design.ts";
import { Empty, Failed } from "@/components/common";
import { deviceName, S } from "@/components/studio/common";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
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
const SHORTCUTS: Record<string, "fit" | "actual" | "zoomIn" | "zoomOut" | "help"> = { "0": "fit", "1": "actual", "+": "zoomIn", "=": "zoomIn", "-": "zoomOut", "?": "help" };

export type Canvas = ReturnType<typeof useCanvas>;

/**
 * Size, zoom and pan of the canvas, with the wheel and the shortcuts of the whole studio. The zoom is the address's
 * (`zoom`, written by `setZoom`, null to fit), the pan stays in memory.
 */
export function useCanvas({ device, comparison, zoom, setZoom, onHelp }: { device: Device; comparison: CompareMode | null; zoom: string | undefined; setZoom: (percent: number | null) => void; onHelp: () => void }) {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [size, setSize] = useState<Size>({ w: 0, h: 0 });
  useEffect(() => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => entry && setSize({ w: entry.contentRect.width, h: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);

  const [pan, setPan] = useState(CENTRE);
  const scale = scaleOf(zoom, fitScale(size, device, comparison));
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

  // Ctrl/⌘ + wheel zooms, the wheel alone pans; the listener is not passive, so the page itself does not zoom.
  useEffect(() => {
    if (!element) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) setZoom(wheelZoom(percent, e.deltaY));
      else setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [element, percent, setZoom]);

  // Shortcuts of the whole studio, off while typing in a field or with a dialog open (F131-A11Y-01). `space`: held, so
  // the pointer drags the view.
  const [space, setSpace] = useState(false);
  const actions = { fit, actual: () => setZoom(100), zoomIn, zoomOut, help: onHelp };
  const keys = useRef(actions);
  useEffect(() => {
    keys.current = actions;
  });
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || inField(e.target)) return;
      // F153-14: in the Dev Room the page has other controls next to the studio: only the studio's own or none focused.
      if (e.target !== document.body && !(e.target instanceof Node && element?.closest("[data-studio]")?.contains(e.target))) return;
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
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", onBlur);
    };
  }, [element]);

  return { setElement, scale, percent, pan, setPan, centre, space, zoomIn, zoomOut, fit };
}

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

/** What the canvas shows: a state (F131-UX-02) or the frames. `still`: no transition, the pointer moves them. */
function CanvasContent({ designs, selection, mode, canvas, still }: { designs: Resource<DesignView[]>; selection: Selection; mode: CompareMode; canvas: Canvas; still: boolean }) {
  const { project, version, screen, rev, compare, comparing } = selection;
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
  const { pan, scale } = canvas;
  const stack = mode === "stack";
  const frame = { project: project.id, screen: version.id, name: screen.name, device: version.device, scale };
  return (
    <div
      className={cn("absolute top-1/2 left-1/2 flex origin-center", stack ? "flex-col" : "flex-row", !still && "transition-transform duration-[120ms] ease-out")}
      style={{ gap: stack ? GAP + LABEL / scale : GAP, transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px + ${LABEL / 2}px)) scale(${scale})` }}
    >
      {comparing && compare !== undefined && <Frame key={`c${compare}`} {...frame} n={compare} />}
      <Frame key={`r${rev}`} {...frame} n={rev} />
    </div>
  );
}

/** The canvas itself, with the ways to move the view; `children` lies above the frames. */
export function StudioCanvas({ canvas, designs, selection, mode, isWide, children }: { canvas: Canvas; designs: Resource<DesignView[]>; selection: Selection; mode: CompareMode; isWide: boolean; children: ReactNode }) {
  const { setElement, scale, pan, setPan, space } = canvas;
  // Space + drag pans (with the arrows as the alternative, WCAG 2.5.7). While it is held a layer covers the frames, so
  // the iframes do not take the pointer.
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
        if (!space && e.button !== 1) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag({ x: e.clientX, y: e.clientY, pan });
      }}
      onPointerMove={(e) => drag && setPan({ x: drag.pan.x + e.clientX - drag.x, y: drag.pan.y + e.clientY - drag.y })}
      onPointerUp={() => setDrag(null)}
      className={cn("studio-grid relative min-w-0 flex-1 overflow-hidden bg-canvas outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset", space && (drag ? "cursor-grabbing" : "cursor-grab"))}
      style={{ minWidth: isWide ? CANVAS_MIN : undefined, backgroundSize: `${16 * scale}px ${16 * scale}px`, backgroundPosition: `calc(50% + ${pan.x}px) calc(50% + ${pan.y}px)` }}
    >
      <p id="studio-canvas-keys" className="sr-only">
        {`${S.keys.pan}: ← ↑ → ↓ · ${S.keys.fit}: 0 · ${S.keys.actual}: 1 · ${S.shortcuts}: ?`}
      </p>
      <CanvasContent designs={designs} selection={selection} mode={mode} canvas={canvas} still={drag !== null} />
      {(space || drag) && <div aria-hidden className="absolute inset-0 z-10" />}
      {children}
    </section>
  );
}
