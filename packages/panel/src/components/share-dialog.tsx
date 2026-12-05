// Sending to the site (F66-UX-07): one Dialog in three states, the same for the token totals (F27) and the measurements
// (F61). The preview fixes the rows in the server; «Confirm sending» sends only its code, so exactly what the window
// showed leaves. Nothing leaves without the confirmation in the window.
import { SendIcon } from "lucide-react";
import { useState } from "react";
import { brandify } from "@/components/common";
import { usePanelContext } from "@/components/panel-context";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { post } from "@/lib/api";
import { num, t } from "@/lib/i18n";
import type { ShareResult } from "@/lib/model";

type What = "totals" | "measurements";

interface Preview {
  code: string;
  rows: Record<string, unknown>[];
  omitted: number;
  version: string;
  notice: string;
}

type Step = { kind: "loading" } | { kind: "preview"; preview: Preview } | { kind: "sending"; preview: Preview } | { kind: "done"; text: string } | { kind: "error"; text: string; preview: Preview | null };

const cells = (what: What, r: Record<string, unknown>): string[] => {
  const s = (v: unknown) => (typeof v === "number" ? num(v) : String(v ?? "—"));
  if (what === "totals") return [r.day, r.agent, r.model, r.effort, r.input, r.output, r.cacheRead, r.cacheWrite].map(s);
  const found = Array.isArray(r.found) ? r.found.length : 0;
  return [r.day, `${String(r.case)} · ${String(r.agent)}`, r.model, r.effort, r.client, r.version, `${found} / ${String(r.defects)}`, r.false, r.extra, r.acceptable].map(s);
};

/** With `open` and `onOpenChange` the Dialog is controlled from outside (top bar and palette, F76-02); `compact` shows
 *  the short label of the top bar. */
export function ShareDialog({ what, open: openProp, onOpenChange: setOpenProp, compact = false }: { what: What; open?: boolean; onOpenChange?: (open: boolean) => void; compact?: boolean }) {
  const { offline } = usePanelContext();
  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = setOpenProp ?? setOpenState;
  const [step, setStep] = useState<Step>({ kind: "loading" });
  const totals = what === "totals";

  const preview = async () => {
    setStep({ kind: "loading" });
    const reply = await post("/api/share/preview", { what });
    const p = reply.json as Preview | null;
    if (!p) setStep({ kind: "error", text: reply.status === 0 ? t.noResponse : reply.text || t.noResponse, preview: null });
    else setStep({ kind: "preview", preview: p });
  };

  const confirm = async (p: Preview) => {
    setStep({ kind: "sending", preview: p });
    const reply = await post("/api/share", { code: p.code });
    const result = reply.json as ShareResult | null;
    if (result?.ok) setStep({ kind: "done", text: totals ? t.share.totalsSent(result.rows) : t.share.measuresSent(result.rows) });
    else setStep({ kind: "error", text: result?.message ?? (reply.text || t.noResponse), preview: p });
  };

  const onOpenChange = (next: boolean) => setOpen(next);

  // The preview is prepared at every opening, whoever opened the Dialog (button, top bar or palette); after closing
  // the window goes back to «preparing».
  const onOpenChangeComplete = (opened: boolean) => (opened ? void preview() : setStep({ kind: "loading" }));

  const shown = step.kind === "preview" || step.kind === "sending" ? step.preview : step.kind === "error" ? step.preview : null;
  const columns = totals ? t.share.totalsColumns : t.share.measuresColumns;

  return (
    <>
      <Button variant="outline" size={compact ? "sm" : "default"} onClick={() => onOpenChange(true)} disabled={offline}>
        <SendIcon aria-hidden />
        {compact ? <span className="hidden lg:inline">{t.shareTotals}</span> : totals ? t.shareTotals : t.sendMeasures}
        {compact && <span className="sr-only lg:hidden">{t.shareTotals}</span>}
      </Button>
      <Dialog open={open} onOpenChange={onOpenChange} onOpenChangeComplete={onOpenChangeComplete}>
        <DialogContent className="max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{totals ? t.share.totalsTitle : t.share.measuresTitle}</DialogTitle>
            <DialogDescription>
              {shown
                ? shown.rows.length === 0
                  ? totals
                    ? t.share.nothingTotals
                    : t.share.nothingMeasures
                  : totals
                    ? t.share.totalsHead(shown.rows.length, shown.version)
                    : t.share.measuresHead(shown.rows.length, shown.version)
                : step.kind === "loading"
                  ? t.share.preparing
                  : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="flex min-h-0 flex-col gap-3 overflow-auto" aria-live="polite">
            {step.kind === "loading" && <Skeleton className="h-40 w-full" />}
            {shown && shown.rows.length > 0 && (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      {columns.map((c) => (
                        <TableHead key={c}>{c}</TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shown.rows.map((r, i) => (
                      <TableRow key={i}>
                        {cells(what, r).map((c, k) => (
                          <TableCell key={k} className={k === 0 ? "font-mono" : "tabular-nums"}>
                            {c}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {shown.omitted > 0 && <p className="text-sm text-muted-foreground">{totals ? t.share.totalsOmitted(shown.omitted) : t.share.measuresOmitted(shown.omitted)}</p>}
                <p className="text-sm text-muted-foreground">{brandify(shown.notice)}</p>
              </>
            )}
            {step.kind === "done" && <p className="text-sm">{step.text}</p>}
            {step.kind === "error" && (
              <p role="alert" className="text-sm text-destructive">
                {step.text}
              </p>
            )}
          </div>
          <DialogFooter>
            {step.kind === "done" ? (
              <Button onClick={() => setOpen(false)}>{t.close}</Button>
            ) : (
              <>
                <Button variant="outline" onClick={() => setOpen(false)}>
                  {t.cancel}
                </Button>
                {step.kind === "error" && !step.preview ? (
                  <Button onClick={() => void preview()}>{t.retry}</Button>
                ) : (
                  shown &&
                  shown.rows.length > 0 && (
                    <Button onClick={() => void confirm(shown)} disabled={step.kind === "sending" || offline}>
                      {step.kind === "sending" ? t.share.sending : step.kind === "error" ? t.retry : t.share.confirm}
                    </Button>
                  )
                )}
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
