// The side columns of the Prototypes studio, Layers and Inspector, around the canvas: beside it with a handle that
// resizes them, or in a Sheet where there is no room.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ResizeHandle } from "@/components/resize-handle";
import { S } from "@/components/studio/common";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { setPrefs, usePrefs } from "@/lib/prefs";
import { columnRange, columnWidth, fitColumns, type Column } from "@/lib/studio";

const view = "studio";

/** Below 1024 px the side columns become Sheets (F131-UI-01). */
const wide = "(min-width: 1024px)";
const subscribeWide = (onChange: () => void) => {
  const mql = window.matchMedia(wide);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
};
export const useWide = () => useSyncExternalStore(subscribeWide, () => window.matchMedia(wide).matches);

/** `sheet`: the column open in the Sheet, below 1024 px; `children` is the canvas. */
export function StudioColumns({
  isWide,
  sheet,
  onCloseSheet,
  layers,
  inspector,
  children,
}: {
  isWide: boolean;
  sheet: Column | null;
  onCloseSheet: () => void;
  layers: ReactNode;
  inspector: ReactNode;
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
  const widths = fitColumns(view, stored, room);
  return (
    <>
      <div ref={box} className="flex min-h-0 flex-1">
        {isWide && (
          <>
            <aside aria-label={S.layers} className="flex min-h-0 shrink-0 flex-col border-r bg-sidebar" style={{ width: widths.layers }}>
              <ScrollArea className="min-h-0 flex-1">{layers}</ScrollArea>
            </aside>
            <ResizeHandle
              axis="x"
              label={S.resizeLayers}
              value={widths.layers}
              range={columnRange(view, "layers", widths.inspector, room)}
              dir={1}
              onChange={(v) => setWidths((w) => ({ ...w, layers: v }))}
              onCommit={commit("layers")}
            />
          </>
        )}
        {children}
        {isWide && (
          <>
            <ResizeHandle
              axis="x"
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
