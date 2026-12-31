// F169: what the sheets over the Dev Room, the Design Studio and the last view, need at their edge: the studio's handle, which
// closes it, and where the focus goes back.
import { GripVerticalIcon } from "lucide-react";
import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { sheetInAddress } from "@/lib/focus";

/**
 * The handle on the sheet's edge (F153-A11Y-03): dragged away from it the sheet follows the pointer and beyond a third of
 * its size it closes, else it goes back; a click, Enter or Space closes it. The last view has none: its × closes it (F177).
 */
export function SheetHandle({ label, onClose }: { label: string; onClose: () => void }) {
  const drag = useRef<{ from: number; by: number } | null>(null);
  const dragged = useRef(false);
  const sheet = (e: ReactPointerEvent<HTMLElement>) => e.currentTarget.closest<HTMLElement>("[data-slot=sheet-content]")!;
  return (
    <button
      type="button"
      aria-label={label}
      className="absolute top-1/2 left-0 z-30 grid h-16 w-6 -translate-y-1/2 cursor-grab touch-none place-items-center rounded-r-md border border-l-0 bg-sidebar text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { from: e.clientX, by: 0 };
        dragged.current = false;
        sheet(e).style.transition = "none";
        // Over a frame of another origin the pointer's events go to that page, captured or not.
        sheet(e).dataset.dragging = "";
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        drag.current.by = Math.max(0, e.clientX - drag.current.from);
        sheet(e).style.transform = `translateX(${drag.current.by}px)`;
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        const el = sheet(e);
        el.style.transition = "";
        delete el.dataset.dragging;
        if (!d || d.by < 4) {
          el.style.transform = "";
          return; // a click: onClick closes
        }
        dragged.current = true;
        if (d.by > el.offsetWidth / 3) onClose();
        else el.style.transform = "";
      }}
      onPointerCancel={(e) => {
        drag.current = null;
        delete sheet(e).dataset.dragging;
        sheet(e).style.transition = "";
        sheet(e).style.transform = "";
      }}
      onClick={() => {
        if (dragged.current) dragged.current = false;
        else onClose();
      }}
    >
      <GripVerticalIcon aria-hidden className="size-4" />
    </button>
  );
}

/**
 * F153-A11Y-04: at the close the focus goes back where the sheet was opened from, taken when it opens; an address opened
 * directly goes back to the view's title. What opened it may have been drawn again meanwhile, so the
 * opener is found again by its id (R54). From one sheet to the other («Open in Design Studio» in the last view, Back) the
 * focus is the new one's: false leaves it there, and what was in the old sheet is no opener (F169-A11Y-01).
 */
export function useOpener(open: boolean) {
  const [wasOpen, setWasOpen] = useState(open);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  if (open !== wasOpen) {
    setWasOpen(open);
    const from = document.activeElement;
    if (open && !from?.closest("[data-slot=sheet-content]")) setOpener(from instanceof HTMLElement && from !== document.body ? from : null);
  }
  return () => {
    if (sheetInAddress()) return false;
    return opener?.isConnected ? opener : (opener?.id && document.getElementById(opener.id)) || document.getElementById("view-title");
  };
}
