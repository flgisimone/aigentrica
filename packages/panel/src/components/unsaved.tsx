// The question before losing the changes of «Common settings» (F161-23): when the address leaves the page, before a
// restart, which reloads it (UX-161-09), and, by the browser, when the window closes or reloads.
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { t } from "@/lib/i18n";
import { href, parseHash } from "@/lib/route";
import { discardAll, stopLeaving, unsaved, useSettings } from "@/lib/settings-store";

/** «AIgentrica, Working rules». */
const names = () => unsaved().map((id) => t.settings.sections[id]).join(", ");

export function UnsavedDialog({ open, restart = false, onStay, onConfirm }: { open: boolean; restart?: boolean; onStay: () => void; onConfirm: () => void }) {
  const stay = useRef<HTMLButtonElement>(null);
  // A new view gives the focus to its own title; otherwise it goes back where it was (A11Y-161-21).
  const back = useRef(true);
  const s = t.settings;
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onStay()}>
      <DialogContent initialFocus={stay} finalFocus={() => back.current} className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{s.leave}</DialogTitle>
          <DialogDescription>{restart ? s.restartText(names()) : s.leaveText(names())}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              back.current = restart || parseHash(location.hash).view === "workspace";
              onConfirm();
            }}
          >
            {restart ? s.restartConfirm : s.leaveConfirm}
          </Button>
          <Button
            ref={stay}
            onClick={() => {
              back.current = true;
              onStay();
            }}
          >
            {s.stay}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** At the root of the page: the dialog for a change of view and the browser's question. */
export function UnsavedHost() {
  const { leaving } = useSettings();
  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => {
      if (unsaved().length === 0) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, []);
  return (
    <UnsavedDialog
      open={leaving}
      onStay={() => {
        // ponytail: the address already changed and cannot be refused in every browser, so it is put back in place of
        // the new one: after «Stay» on the browser's Back, Forward finds this page twice.
        history.replaceState(null, "", href("workspace", "settings"));
        stopLeaving();
      }}
      onConfirm={() => {
        discardAll();
        stopLeaving();
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      }}
    />
  );
}
