// «Update to vX.Y.Z» next to the version (F118-06, spec in plan/118 §3): only when the registry has a newer version
// (state.update, F23). Installed with npx and the version pinned: a confirmation, then the server changes the version in
// Claude Code's configuration (F118-04, POST /api/client/upgrade) and the page says to restart the client. Otherwise
// the Dialog gives the command to run. Nothing is written without the confirmation.
import { ArrowUpCircleIcon, CheckIcon, CopyIcon, LoaderIcon, RotateCwIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { usePanelContext } from "@/components/panel-context";
import { toast } from "@/components/toaster";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getJson, post } from "@/lib/api";
import { t } from "@/lib/i18n";

type Scope = "user" | "project" | "local";
type Kind = "npx" | "global" | "source";
export interface ClientState {
  stitch: Scope | null;
  upgrade: { latest: string; kind: Kind; scope: Scope | null; writable: boolean } | null;
  /** The Stitch notice of F108-03, in the server's language (F118-07). */
  notice: string;
}
type Step = { kind: "ask" } | { kind: "writing" } | { kind: "error"; reason: string };

/** The configuration state (F118-04): read again when the panel's state changes, so a newer version appears. */
export function useClient(): ClientState | null {
  const { state, project } = usePanelContext();
  const [client, setClient] = useState<ClientState | null>(null);
  const key = state?.update ?? "";
  // F140-06: the configuration is per project folder, so a new project reads it again.
  useEffect(() => {
    if (key) void getJson<ClientState>("/api/client").then(setClient);
  }, [key, project]);
  return key ? client : null;
}

function Command({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded-md border bg-muted p-2">
      <code className="min-w-0 flex-1 font-mono text-mono-sm break-all">{text}</code>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={copied ? t.upgrade.copied : t.upgrade.copy}
        onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}
      >
        {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
      </Button>
    </div>
  );
}

/** F147-05: how long the page waits for the restarted panel before saying it did not come back. */
const RESTART_WAIT_MS = 20_000;

/**
 * «Restart with vX.Y.Z» (F147-05): the panel starts the installed version with the same port and token and closes; the
 * page waits until the panel answers with that version, then reloads. No confirmation: nothing is lost, it takes seconds.
 */
export function RestartButton({ version }: { version: string }) {
  const [step, setStep] = useState<"idle" | "restarting" | "lost">("idle");
  const restart = async () => {
    setStep("restarting");
    const reply = await post("/api/panel/restart", {});
    if (reply.status !== 202) {
      setStep("idle");
      return toast(t.restart.refused(reply.text || t.noResponse));
    }
    for (const end = Date.now() + RESTART_WAIT_MS; Date.now() < end; ) {
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      if ((await getJson<{ version: string }>("/api/state"))?.version === version) return location.reload();
    }
    setStep("lost");
  };
  if (step === "lost")
    return (
      <p role="alert" className="text-body-sm text-destructive group-data-[collapsible=icon]:sr-only">
        {t.restart.lost}
      </p>
    );
  const busy = step === "restarting";
  return (
    <Button
      variant="outline"
      size="sm"
      title={t.restart.hint}
      disabled={busy}
      className="h-7 justify-start gap-1.5 border-warn/50 text-warn hover:text-warn group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0"
      onClick={() => void restart()}
    >
      {busy ? <LoaderIcon aria-hidden className="animate-spin" /> : <RotateCwIcon aria-hidden />}
      <span className="group-data-[collapsible=icon]:sr-only">{busy ? t.restart.restarting : t.restart.label(version)}</span>
    </Button>
  );
}

export function UpgradeButton({ version }: { version: string }) {
  const client = useClient();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>({ kind: "ask" });
  const [done, setDone] = useState<string | null>(null);
  const upgrade = client?.upgrade;
  if (!upgrade) return null;
  const { latest } = upgrade;

  if (done === latest) {
    return (
      // Not a live region: the toast already announces it (F76-A11Y-01).
      <p className="text-body-sm text-ok group-data-[collapsible=icon]:sr-only">
        {t.upgrade.done(latest)}
      </p>
    );
  }

  const confirm = async () => {
    setStep({ kind: "writing" });
    const reply = await post("/api/client/upgrade", {});
    const result = reply.json as { ok?: boolean; reason?: string } | null;
    if (result?.ok) {
      setOpen(false);
      setDone(latest);
      toast(t.upgrade.done(latest));
    } else setStep({ kind: "error", reason: result?.reason ?? (reply.status === 0 ? "offline" : "failed") });
  };
  const manual =
    upgrade.kind === "global" ? `npx -y @aigentrica/mcp@${latest} install` : upgrade.kind === "npx"
        ? `npx -y @aigentrica/mcp@${latest} add${upgrade.scope === "project" ? " --project" : upgrade.scope === "local" ? " --local" : ""}`
        : null;
  const scope = upgrade.scope ? t.upgrade.scopes[upgrade.scope] : null;

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="h-7 justify-start gap-1.5 border-warn/50 text-warn hover:text-warn group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0"
        onClick={() => {
          setStep({ kind: "ask" });
          setOpen(true);
        }}
      >
        <ArrowUpCircleIcon aria-hidden />
        <span className="group-data-[collapsible=icon]:sr-only">{t.upgrade.label(latest)}</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.upgrade.title(latest)}</DialogTitle>
            <DialogDescription>
              {upgrade.writable && scope
                ? t.upgrade.what(scope, version, latest)
                : upgrade.kind === "source"
                  ? t.upgrade.source
                  : upgrade.kind === "global"
                    ? t.upgrade.global
                    : t.upgrade.notPinned}
            </DialogDescription>
          </DialogHeader>
          {upgrade.writable && upgrade.scope === "project" && <p className="text-body-md text-muted-foreground">{t.upgrade.projectNote}</p>}
          {(!upgrade.writable || step.kind === "error") && manual && <Command text={manual} />}
          {step.kind === "error" && (
            <p role="alert" className="text-body-md text-destructive">
              {t.upgrade.failed(step.reason)}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" autoFocus onClick={() => setOpen(false)}>
              {upgrade.writable ? t.cancel : t.close}
            </Button>
            {upgrade.writable && (
              <Button onClick={() => void confirm()} disabled={step.kind === "writing"}>
                {step.kind === "writing" && <LoaderIcon aria-hidden className="animate-spin" />}
                {step.kind === "writing" ? t.upgrade.writing : t.upgrade.confirm}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
