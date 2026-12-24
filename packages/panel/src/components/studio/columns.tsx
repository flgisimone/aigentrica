// The side columns of the Prototypes studio, Layers and Inspector, around the canvas: beside it with a handle that
// resizes them, or in a Sheet where there is no room.
import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent, type ReactNode } from "react";
import { S } from "@/components/studio/common";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { setPrefs, usePrefs } from "@/lib/prefs";
import { clamp, columnRange, columnWidth, fitColumns, type Column, type StudioView } from "@/lib/studio";

/** Below 1024 px the side columns become Sheets (F131-UI-01). */
const wide = "(min-width: 1024px)";
const subscribeWide = (onChange: () => void) => {
  const mql = window.matchMedia(wide);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
};
export const useWide = () => useSyncExternalStore(subscribeWide, () => window.matchMedia(wide).matches);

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

/** `sheet`: the column open in the Sheet, below 1024 px; `children` is the canvas. */
export function StudioColumns({
  isWide,
  sheet,
  onCloseSheet,
  layers,
  inspector,
  view,
  label = S.layers,
  resizeLabel = S.resizeLayers,
  children,
}: {
  isWide: boolean;
  sheet: Column | null;
  onCloseSheet: () => void;
  layers: ReactNode;
  /** F154: none in the Dev Room, where the agents' questions have a full-height column of their own. */
  inspector?: ReactNode;
  /** F155-07: each view keeps its own widths and defaults. */
  view: StudioView;
  /** F154-04: the names of the left column and of its handle, when it is not only Layers. */
  label?: string;
  resizeLabel?: string;
  children: ReactNode;
}) {
  const { studioWidths } = usePrefs();
  const saved = studioWidths[view];
  const [stored, setWidths] = useState(() => ({ layers: columnWidth(view, "layers", saved.layers), inspector: columnWidth(view, "inspector", saved.inspector) }));
  const commit = (column: Column) => (v: number | null) => setPrefs({ studioWidths: { ...studioWidths, [view]: { ...saved, [column]: v } } });
  // F155-09: the view's own width, not the window's (the sidebar takes part of it): a narrower room narrows the saved
  // widths that are shown, as a lower window does with the terminals' height; a wider one gives them back.
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(() => window.innerWidth);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setRoom(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const right = inspector !== undefined;
  const widths = fitColumns(view, stored, room);
  return (
    <>
      <div ref={box} className="flex min-h-0 flex-1">
        {isWide && (
          <>
            <aside aria-label={label} className="flex min-h-0 shrink-0 flex-col border-r bg-sidebar" style={{ width: widths.layers }}>
              {/* The Dev Room's column scrolls by itself, section by section. */}
              {right ? <ScrollArea className="min-h-0 flex-1">{layers}</ScrollArea> : layers}
            </aside>
            <Handle
              label={resizeLabel}
              value={widths.layers}
              range={columnRange(view, "layers", widths.inspector, room)}
              dir={1}
              onChange={(v) => setWidths((w) => ({ ...w, layers: v }))}
              onCommit={commit("layers")}
            />
          </>
        )}
        {children}
        {isWide && right && (
          <>
            <Handle
              label={S.resizeInspector}
              value={widths.inspector}
              range={columnRange(view, "inspector", widths.layers, room)}
              dir={-1}
              onChange={(v) => setWidths((w) => ({ ...w, inspector: v }))}
              onCommit={commit("inspector")}
            />
            <aside aria-label={S.inspector} className="flex min-h-0 shrink-0 flex-col border-l bg-sidebar" style={{ width: widths.inspector }}>
              {inspector}
            </aside>
          </>
        )}
      </div>
      {!isWide && (
        <Sheet open={sheet !== null} onOpenChange={(open) => !open && onCloseSheet()}>
          <SheetContent side={sheet === "inspector" ? "right" : "left"} className="gap-0 p-0">
            <SheetHeader className="border-b">
              <SheetTitle>{sheet === "inspector" ? S.inspector : S.layers}</SheetTitle>
            </SheetHeader>
            {sheet === "inspector" ? inspector : <ScrollArea className="min-h-0 flex-1">{layers}</ScrollArea>}
          </SheetContent>
        </Sheet>
      )}
    </>
  );
}
