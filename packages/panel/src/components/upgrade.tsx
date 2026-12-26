// The version in the sidebar and the automatic update (F150-09, in place of F118's «Update to vX.Y.Z», which wrote the
// pinned version in Claude Code's configuration). With the launcher the sidebar shows «Restart with vX.Y.Z» or, when
// something stopped the automatic update, a signal that leads to System, where AutoUpdateCard shows update.json and the
// switch. Without the launcher «Update to vX.Y.Z» only gives the install command: the page writes no configuration.
import { AlertTriangleIcon, ArrowUpCircleIcon, CheckIcon, CopyIcon, ExternalLinkIcon, LoaderIcon, RotateCwIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { usePanelContext } from "@/components/panel-context";
import { panelRestarted } from "@/components/terminals";
import { toast } from "@/components/toaster";
import { UnsavedDialog } from "@/components/unsaved";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { getJson, post } from "@/lib/api";
import { termHeaders } from "@/lib/terminal";
import { date, t, time } from "@/lib/i18n";
import { href } from "@/lib/route";
import { discardAll, unsaved } from "@/lib/settings-store";

type Scope = "user" | "project" | "local";
/** /api/client (F118-04): Stitch only since F150-09. */
export interface ClientState {
  stitch: Scope | null;
  /** The Stitch notice of F108-03, in the server's language (F118-07). */
  notice: string;
}

/** /api/update (packages/mcp/src/auto-update.ts). */
export interface AutoUpdate {
  kind: "launcher" | "global" | "npx" | "source";
  version: string;
  latest: string | null;
  install: string | null;
  /** This Node's npm, too old for the automatic update (SEC-150-13): `install` updates by hand. */
  oldNpm: string | null;
  problem: boolean;
  /** F161-15: this panel's Node, when it has known vulnerabilities; `own`: the copy AIgentrica's installer placed. */
  node: { version: string; minimum: string; own: boolean } | null;
  launcher: {
    autoUpdate: boolean;
    updateCheck: boolean;
    configLocked: boolean;
    waitHours: number;
    current: string | null;
    previous: string | null;
    lastCheck: string | null;
    lastCheckOk: string | null;
    latestSeen: string | null;
    lastUpdate: { version: string; at: string } | null;
    lastError: { at: string; message: string } | null;
    inactive: "off" | "root" | "npm" | "old-npm" | "other" | null;
    deprecated: boolean;
    refused: { version: string; reason: string }[];
  } | null;
}

/** Read again when the panel's notice changes or after the switch, so the sidebar and System agree. */
let shared: AutoUpdate | null = null;
const listeners = new Set<(value: AutoUpdate | null) => void>();
async function loadUpdate(): Promise<void> {
  shared = await getJson<AutoUpdate>("/api/update");
  for (const listener of listeners) listener(shared);
}
export function useAutoUpdate(): AutoUpdate | null {
  const { state } = usePanelContext();
  const [value, setValue] = useState(shared);
  useEffect(() => {
    listeners.add(setValue);
    return () => void listeners.delete(setValue);
  }, []);
  const key = state?.update ?? "";
  useEffect(() => {
    void loadUpdate();
  }, [key]);
  return value;
}

const when = (iso: string | null) => (iso ? `${date(iso)} ${time(iso)}` : t.auto.never);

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
 * page waits until the panel answers with that version, then reloads. No confirmation while nothing is lost; F153-08:
 * with open terminals the panel answers 409 with how many, and the page asks before restarting with `force`.
 * F161-23: without `version` it is «Restart the panel» of the common settings, which may start this same version again;
 * the page then waits until the panel works with the saved entries. Changes not saved there are asked about first.
 */
export function RestartButton({ version }: { version?: string }) {
  const { panel } = usePanelContext();
  const [unsavedAsk, setUnsavedAsk] = useState(false);
  const [step, setStep] = useState<"idle" | "restarting" | "lost">("idle");
  const [ask, setAsk] = useState<number | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const restart = async (force: boolean) => {
    setAsk(null);
    setStep("restarting");
    const reply = await post("/api/panel/restart", force ? { force: true } : {}, termHeaders());
    const open = (reply.json as { terminals?: unknown } | null)?.terminals;
    if (reply.status === 409 && typeof open === "number") {
      setStep("idle");
      // Forced and refused again: the terminals are another browser's, which this page cannot close (SEC-153-08).
      return force ? toast(t.restart.refused(t.restart.elsewhere)) : setAsk(open);
    }
    if (reply.status !== 202) {
      setStep("idle");
      return toast(t.restart.refused(reply.text || t.noResponse));
    }
    if (force) panelRestarted();
    const to = (reply.json as { version: string }).version;
    const back = async () =>
      (await getJson<{ version: string }>("/api/state"))?.version === to && (to !== panel?.version || (await getJson<{ restart: boolean }>("/api/settings"))?.restart === false);
    for (const end = Date.now() + RESTART_WAIT_MS; Date.now() < end; ) {
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      if (await back()) {
        discardAll();
        return location.reload();
      }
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
    <>
      <Button
        variant="outline"
        size="sm"
        title={version ? t.restart.hint : undefined}
        disabled={busy}
        className={version ? sidebarButton : undefined}
        onClick={() => (unsaved().length > 0 ? setUnsavedAsk(true) : void restart(false))}
      >
        {busy ? <LoaderIcon aria-hidden className="animate-spin" /> : <RotateCwIcon aria-hidden />}
        <span className="group-data-[collapsible=icon]:sr-only">{busy ? t.restart.restarting : version ? t.restart.label(version) : t.settings.restart}</span>
      </Button>
      <UnsavedDialog
        restart
        open={unsavedAsk}
        onStay={() => setUnsavedAsk(false)}
        onConfirm={() => {
          setUnsavedAsk(false);
          void restart(false);
        }}
      />
      <Dialog open={ask !== null} onOpenChange={(open) => !open && setAsk(null)}>
        <DialogContent initialFocus={cancel}>
          <DialogHeader>
            <DialogTitle>{t.restart.askTitle}</DialogTitle>
            <DialogDescription>{ask !== null ? t.restart.askText(ask) : ""}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button ref={cancel} variant="outline" onClick={() => setAsk(null)}>
              {t.restart.askCancel}
            </Button>
            <Button variant="destructive" onClick={() => void restart(true)}>
              {t.restart.askConfirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

const sidebarButton =
  "h-7 justify-start gap-1.5 border-warn/50 text-warn hover:text-warn group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0";

const NOTICE_KEY = "aigentrica.panel.autoUpdateNotice";

/**
 * PRIV-150-05 (F150-05): once per browser, the panel says that AIgentrica updates by itself and where to turn it off.
 * Closed, it does not come back; the setting itself stays in System.
 */
function AutoNotice() {
  const [seen, setSeen] = useState(() => {
    try {
      return localStorage.getItem(NOTICE_KEY) === "1";
    } catch {
      return true;
    }
  });
  if (seen) return null;
  const close = () => {
    try {
      localStorage.setItem(NOTICE_KEY, "1");
    } catch {
      // without storage it comes back at the next load: harmless
    }
    setSeen(true);
  };
  return (
    <div className="flex items-start gap-1 rounded-md border p-2 text-body-sm text-muted-foreground group-data-[collapsible=icon]:hidden">
      <p className="min-w-0 flex-1">
        {t.upgrade.notice}{" "}
        <a href={href("system")} className="underline">
          {t.upgrade.noticeLink}
        </a>
      </p>
      <Button variant="ghost" size="icon-sm" aria-label={t.upgrade.noticeClose} onClick={close}>
        <XIcon aria-hidden />
      </Button>
    </div>
  );
}

/** A signal of the sidebar that leads to System, where the card says what to do. */
function SystemSignal({ text, title }: { text: string; title?: string }) {
  return (
    <Button variant="outline" size="sm" className={sidebarButton} title={title} nativeButton={false} render={<a href={href("system")} />}>
      <AlertTriangleIcon aria-hidden />
      <span className="group-data-[collapsible=icon]:sr-only">{text}</span>
    </Button>
  );
}

/**
 * The sidebar under the version: a problem with the automatic update first, then a Node to update (F161-15), then
 * «Update to vX.Y.Z» without the launcher; otherwise nothing.
 */
export function UpdateSignal() {
  const update = useAutoUpdate();
  const [open, setOpen] = useState(false);
  if (!update) return null;
  if (update.problem) return <SystemSignal text={t.upgrade.problem} title={t.upgrade.problemHint} />;
  if (update.node) return <SystemSignal text={t.nodeUpdate.signal} />;
  if (update.launcher) return update.launcher.autoUpdate ? <AutoNotice /> : null;
  const { latest } = update;
  if (!latest) return null;
  return (
    <>
      <Button variant="outline" size="sm" className={sidebarButton} onClick={() => setOpen(true)}>
        <ArrowUpCircleIcon aria-hidden />
        <span className="group-data-[collapsible=icon]:sr-only">{t.upgrade.label(latest)}</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.upgrade.title(latest)}</DialogTitle>
            <DialogDescription>{update.oldNpm ? t.auto.oldNpm(update.oldNpm) : update.install ? t.upgrade.install : t.upgrade.source}</DialogDescription>
          </DialogHeader>
          {update.install && <Command text={update.install} />}
          <DialogFooter>
            <Button variant="outline" autoFocus onClick={() => setOpen(false)}>
              {t.close}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * System, at the top (SEC-161-23): this panel's Node has known vulnerabilities. A section with its heading, not an alert
 * repeated at every opening (A11Y-161-34); it goes away by itself when Node is updated.
 */
export function NodeCard() {
  const node = useAutoUpdate()?.node;
  if (!node) return null;
  const n = t.nodeUpdate;
  return (
    <Alert role="region" aria-labelledby="node-update" className="gap-3 border-warn/50 bg-warn/10 p-4 lg:col-span-2">
      <h2 id="node-update" className="flex items-center gap-2 text-headline-md font-semibold text-warn">
        <AlertTriangleIcon aria-hidden className="size-4 shrink-0" />
        {n.head}
      </h2>
      <p>{(node.own ? n.own : n.user)(node.version, node.minimum)}</p>
      {node.own && (
        <Button className="justify-self-start" nativeButton={false} render={<a href={n.url} target="_blank" rel="noreferrer" />}>
          {n.download}
          <ExternalLinkIcon aria-hidden />
          <span className="sr-only">{t.app.newTab}</span>
        </Button>
      )}
    </Alert>
  );
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-2 sm:grid-cols-[12rem_1fr]">
      <dt className="text-body-md text-muted-foreground">{label}</dt>
      <dd className="text-body-md">{children}</dd>
    </div>
  );
}

/** Why this installation does not update by itself, without the launcher. */
const noLauncher = (oldNpm: string | null) => (oldNpm ? t.auto.oldNpm(oldNpm) : t.auto.noLauncher);

/** System › «Automatic update» (F150-09): update.json as it is, the switch (autoUpdate in config.json) and «Update now». */
export function AutoUpdateCard() {
  const update = useAutoUpdate();
  const [saving, setSaving] = useState(false);
  const a = t.auto;
  if (!update) return null;
  const l = update.launcher;

  const turn = async (on: boolean) => {
    setSaving(true);
    const reply = await post("/api/update/auto", { on });
    setSaving(false);
    if (reply.status === 200) {
      toast(a.saved(on));
      await loadUpdate();
    } else toast(a.failed(reply.text || t.noResponse));
  };

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>
          <h2 className="text-headline-md font-semibold">{a.head}</h2>
        </CardTitle>
        <CardDescription>{l ? a.hint(l.waitHours) : noLauncher(update.oldNpm)}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!l && (update.install ? <Command text={update.install} /> : <p className="text-body-md">{t.upgrade.source}</p>)}
        {l && (
          <>
            {l.updateCheck && !l.configLocked ? (
              <Field orientation="horizontal" className="items-start justify-between gap-4">
                <FieldContent>
                  <FieldLabel id="auto-update-label" htmlFor="auto-update">
                    {a.switchLabel}
                  </FieldLabel>
                  <FieldDescription id="auto-update-hint">{a.switchHint}</FieldDescription>
                </FieldContent>
                <Switch id="auto-update" aria-labelledby="auto-update-label" aria-describedby="auto-update-hint" checked={l.autoUpdate} disabled={saving} onCheckedChange={(on) => void turn(on)} />
              </Field>
            ) : (
              <p className="text-body-md text-warn">{l.configLocked ? a.locked : a.checkOff}</p>
            )}
            {(l.refused.length > 0 || l.deprecated || (l.autoUpdate && l.inactive && l.inactive !== "off")) && (
              <div role="status" className="flex flex-col gap-1 rounded-md border border-warn/50 p-3 text-body-md">
                {l.refused.map((r) => (
                  <p key={r.version}>
                    {a.refused(r.version, l.current ?? update.version)} <span className="font-mono text-mono-sm text-muted-foreground">{r.reason}</span>
                  </p>
                ))}
                {l.deprecated && <p>{a.deprecated(l.current ?? update.version)}</p>}
                {l.autoUpdate && l.inactive && l.inactive !== "off" && <p>{a.inactive[l.inactive]}</p>}
              </div>
            )}
            <dl className="divide-y">
              <Line label={a.inUse}>
                <span className="font-mono">v{l.current ?? update.version}</span>
                {l.previous && <span className="text-muted-foreground"> · {a.previous(l.previous)}</span>}
              </Line>
              <Line label={a.lastCheck}>
                {when(l.lastCheck)}
                {l.lastCheck && l.lastCheck !== l.lastCheckOk && <span className="text-muted-foreground"> · {a.notReached}</span>}
                {l.latestSeen && <span className="text-muted-foreground"> · {a.latestSeen(l.latestSeen)}</span>}
              </Line>
              <Line label={a.lastUpdate}>{l.lastUpdate ? a.updated(l.lastUpdate.version, when(l.lastUpdate.at)) : a.never}</Line>
              {l.lastError && (
                <Line label={a.lastError}>
                  {when(l.lastError.at)} · <span className="font-mono text-mono-sm break-all">{l.lastError.message}</span>
                </Line>
              )}
            </dl>
            <div className="flex flex-col gap-2">
              <p className="text-body-md">{update.install ? a.byHand : a.now}</p>
              <Command text={update.install ?? "aigentrica-mcp update"} />
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
