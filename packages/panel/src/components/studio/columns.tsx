// The side columns of the Prototypes studio: when there is room for them, and the handle that resizes one.
import { useState, useSyncExternalStore, type PointerEvent } from "react";
import { clamp } from "@/lib/studio";

/** Below 1024 px the side columns become Sheets (F131-UI-01). */
const wide = "(min-width: 1024px)";
const subscribeWide = (onChange: () => void) => {
  const mql = window.matchMedia(wide);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
};
export const useWide = () => useSyncExternalStore(subscribeWide, () => window.matchMedia(wide).matches);

/** A resize handle (F131-05 structure, WCAG 2.5.7): drag, arrows ±16, Shift ±64, double click for the default. */
export function Handle({ label, value, range, dir, onChange, onCommit }: { label: string; value: number; range: { def: number; min: number; max: number }; dir: 1 | -1; onChange: (v: number) => void; onCommit: (v: number | null) => void }) {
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
