// «New session» (F151-07, F151-01 §2): in the header of Operations, a Dialog with the folder and the link that opens
// Claude Code there with no message. A Dialog and not a direct link: the page cannot know whether the link opened
// anything, so the folder to copy is the fallback (F151-UX-02). The folder is the root the server serves.
import { TerminalIcon } from "lucide-react";
import { useState } from "react";
import { CopyButton, prose } from "@/components/common";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { t } from "@/lib/i18n";
import type { PanelState } from "@/lib/model";
import { newSessionLink } from "@/lib/resume";
import { href } from "@/lib/route";

export function NewSession({ state }: { state: PanelState }) {
  const [open, setOpen] = useState(false);
  const root = state.project.root;
  const phase = state.project.openPhase;
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <TerminalIcon aria-hidden />
        {t.newSession.button}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.newSession.title}</DialogTitle>
            <DialogDescription>{t.newSession.text}</DialogDescription>
          </DialogHeader>
          <dl className="flex flex-col gap-1 text-body-sm">
            <dt className="eyebrow">{t.newSession.folder}</dt>
            <dd className="font-mono break-all">{root}</dd>
          </dl>
          {/* Only with a phase in progress: resuming it is the Plan's link, with its message. */}
          {phase && (
            <p className="text-body-sm">
              {t.newSession.resume(phase.id)}{" "}
              <a href={href("plan")} onClick={() => setOpen(false)}>
                {t.newSession.plan}
              </a>
              .
            </p>
          )}
          <p className="text-body-sm text-muted-foreground">{prose(t.newSession.hint)}</p>
          <DialogFooter>
            {/* PRIV-02: the folder goes to the clipboard only with this click. */}
            <CopyButton text={root} label={t.newSession.copy} />
            {/* A151-10: it opens a URL, so a plain <a> with the button style. */}
            <a href={newSessionLink(root)} className={buttonVariants({ size: "sm" })}>
              {t.newSession.terminal}
            </a>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
