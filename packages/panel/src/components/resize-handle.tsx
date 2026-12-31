// The handle between two areas: the studio's columns (F131-05), and in the Dev Room the terminals and the questions (F177-10).
import { useState } from "react";
import { sizeIn, type Range } from "@/lib/devroom";
import { cn } from "@/lib/utils";

/**
 * Drag, arrows ±16, Shift ±64, double click for the default (WCAG 2.5.7). `axis`: «x» between two columns, «y» between two
 * rows; `dir`: 1 when the area it sizes comes before the handle, -1 after. `onCommit`: the size to remember, null the default.
 */
export function ResizeHandle({ axis, label, value, range, dir, onChange, onCommit }: { axis: "x" | "y"; label: string; value: number; range: Range; dir: 1 | -1; onChange: (v: number) => void; onCommit: (v: number | null) => void }) {
  const [start, setStart] = useState<{ at: number; value: number } | null>(null);
  const x = axis === "x";
  const [less, more] = x ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
  return (
    <div
      role="separator"
      aria-orientation={x ? "vertical" : "horizontal"}
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={range.min}
      aria-valuemax={range.max}
      tabIndex={0}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        setStart({ at: x ? e.clientX : e.clientY, value });
      }}
      onPointerMove={(e) => start && onChange(sizeIn(start.value + dir * ((x ? e.clientX : e.clientY) - start.at), range))}
      onPointerUp={() => {
        // A click alone is not a choice: in a small window it would save the narrowed size over the user's own.
        if (start && start.value !== value) onCommit(value);
        setStart(null);
      }}
      onPointerCancel={() => setStart(null)}
      onDoubleClick={() => {
        onChange(range.def);
        onCommit(null);
      }}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 64 : 16;
        const delta = e.key === more ? step : e.key === less ? -step : 0;
        if (!delta) return;
        e.preventDefault();
        const next = sizeIn(value + dir * delta, range);
        onChange(next);
        onCommit(next);
      }}
      className={cn("group relative z-10 shrink-0 touch-none focus-visible:-outline-offset-2", x ? "-mx-1 w-2 cursor-col-resize" : "-my-1 h-2 cursor-row-resize")}
    >
      <span
        className={cn(
          "absolute bg-border transition-colors group-hover:bg-primary group-focus-visible:bg-ring",
          x ? "inset-y-0 left-1/2 w-px -translate-x-1/2 group-hover:w-1 group-focus-visible:w-1" : "inset-x-0 top-1/2 h-px -translate-y-1/2 group-hover:h-1 group-focus-visible:h-1",
        )}
      />
      {/* Between rows a short bar says it can be dragged. */}
      {!x && <span className="absolute top-1/2 left-1/2 h-1 w-12 -translate-1/2 rounded-full bg-muted-foreground/60 group-hover:bg-primary group-focus-visible:bg-ring" />}
    </div>
  );
}
