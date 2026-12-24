// F155-06 (#69): a project linked to GitHub on a computer without a keychain (Windows, Linux without secret-tool). No
// text asks for a token that cannot be saved: the notice says that the state comes from plan/ and how fresh it is, and
// in two clicks «Update plan/» (git pull --ff-only after a confirmation, POST /api/plan/pull) or the choice on the link:
// keep it (a quiet line, remembered in this browser) or unlink it on this computer only (POST /api/github/link, remove).
// Flows, accessibility and copy: F155-03 (AIWDA-03, AIWDA-08, AIWDA-10).
import { FileTextIcon, InfoIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { usePanelContext } from "@/components/panel-context";
import { toast } from "@/components/toaster";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FieldLegend, FieldSet } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { post } from "@/lib/api";
import { date, t } from "@/lib/i18n";
import type { Freshness, PullResult } from "@/lib/model";
import { setPrefs, usePrefs } from "@/lib/prefs";
import { currentProject } from "@/lib/route";

/** What plan/'s freshness says, in one line or two. */
function freshText(fresh: Freshness | null): string {
  const n = t.noKeychain;
  if (!fresh?.lastCommit) return "";
  const behind = fresh.behind === null ? (fresh.branch ? n.noUpstream(fresh.branch) : "") : fresh.behind > 0 ? n.behind(fresh.behind) : "";
  return [n.fresh(date(fresh.lastCommit)), behind].filter(Boolean).join(" ");
}

/** The failure of a pull, as the page says it. */
function pullError(reason: string, branch: string, folder: string): string {
  const e = t.noKeychain.errors;
  if (reason === "noUpstream") return e.noUpstream(branch);
  if (reason === "notFastForward") return e.notFastForward(folder);
  return reason in e && typeof e[reason as keyof typeof e] === "string" ? (e[reason as keyof typeof e] as string) : e.failed;
}

/**
 * The notice with its two actions; `actionsOnly` in System › GitHub, where the notice text is already there. Nothing
 * when the project has GitHub and a keychain, or no GitHub at all.
 */
export function NoKeychain({ actionsOnly = false }: { actionsOnly?: boolean }) {
  const n = t.noKeychain;
  const { state, refresh } = usePanelContext();
  const { keptLinks } = usePrefs();
  const [dialog, setDialog] = useState<"pull" | "link" | null>(null);
  const source = state?.source;
  if (!source?.noKeychain || !state) return null;
  const project = currentProject();
  const kept = keptLinks.includes(project);
  const folder = state.project.root;
  const branch = source.fresh?.branch ?? n.unknownBranch;
  const fresh = freshText(source.fresh);
  const close = (open: boolean) => !open && setDialog(null);
  const actions = (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant={kept || actionsOnly ? "outline" : "default"} onClick={() => setDialog("pull")}>
        <RefreshCwIcon aria-hidden />
        {n.update}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setDialog("link")}>
        {n.link}
      </Button>
    </div>
  );
  return (
    <>
      {actionsOnly ? (
        <div className="grid gap-2">
          {fresh && <p className="text-body-md text-muted-foreground">{fresh}</p>}
          {actions}
        </div>
      ) : kept ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-body-sm text-muted-foreground motion-safe:animate-in motion-safe:fade-in-0">
          <FileTextIcon aria-hidden className="size-4" />
          <span>{source.fresh?.lastCommit ? n.quiet(date(source.fresh.lastCommit)) : n.quietUndated}</span>
          {actions}
        </div>
      ) : (
        <Alert className="motion-safe:animate-in motion-safe:fade-in-0">
          <InfoIcon aria-hidden />
          <AlertTitle>{n.title}</AlertTitle>
          <AlertDescription className="grid gap-2">
            <p>{t.ghToken.noKeychain}</p>
            {fresh && <p>{fresh}</p>}
            {actions}
          </AlertDescription>
        </Alert>
      )}
      <PullDialog key={`pull-${dialog === "pull"}`} open={dialog === "pull"} onOpenChange={close} folder={folder} branch={branch} onDone={() => void refresh(true)} />
      <LinkDialog key={`link-${dialog === "link"}`} open={dialog === "link"} onOpenChange={close} project={project} kept={kept} onDone={() => void refresh(true)} />
    </>
  );
}

/**
 * Click 2 of «Update plan/» (A11Y-155-01): the button keeps the focus and says it is busy; an error takes the focus,
 * with «Try again». Esc and «Cancel» stay active: the pull ends on the server and its outcome arrives as a toast.
 */
function PullDialog({ open, onOpenChange, folder, branch, onDone }: { open: boolean; onOpenChange: (open: boolean) => void; folder: string; branch: string; onDone: () => void }) {
  const n = t.noKeychain;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const shown = useRef(open);
  useEffect(() => {
    shown.current = open;
  }, [open]);
  // The dialog is mounted again at each opening: one closed while git runs gives its outcome as a toast.
  useEffect(
    () => () => {
      shown.current = false;
    },
    [],
  );
  useEffect(() => {
    if (error) alert.current?.focus();
  }, [error]);
  const run = async () => {
    setBusy(true);
    setError(null);
    const reply = await post("/api/plan/pull", {});
    setBusy(false);
    const result = reply.json as PullResult | null;
    if (result?.ok) {
      onOpenChange(false);
      toast(n.pulled(result.commits));
      onDone();
      return;
    }
    const text = pullError(result?.reason ?? (reply.status === 0 ? "offline" : "failed"), result?.branch ?? branch, folder);
    if (shown.current) setError(text);
    else toast(text);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" initialFocus={title}>
        <DialogHeader>
          <DialogTitle ref={title} tabIndex={-1} className="outline-none">
            {n.pullTitle}
          </DialogTitle>
          <DialogDescription className="text-body-md [overflow-wrap:anywhere]">{n.pullText(folder, branch)}</DialogDescription>
        </DialogHeader>
        <p aria-live="polite" className="sr-only">
          {busy ? n.pulling : ""}
        </p>
        {error && (
          <p ref={alert} role="alert" tabIndex={-1} className="text-body-md text-destructive outline-none [overflow-wrap:anywhere]">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {n.cancel}
          </Button>
          <Button aria-busy={busy} disabled={busy} onClick={() => void run()}>
            {busy && <Spinner aria-hidden />}
            {busy ? n.pulling : error ? n.retry : n.pullAction}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Click 2 of «GitHub link…» (A11Y-155-02): two options with their consequences; the button names the action chosen. */
function LinkDialog({ open, onOpenChange, project, kept, onDone }: { open: boolean; onOpenChange: (open: boolean) => void; project: string; kept: boolean; onDone: () => void }) {
  const n = t.noKeychain;
  const { keptLinks } = usePrefs();
  const [choice, setChoice] = useState<"keep" | "unlink">("keep");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const confirm = async () => {
    if (choice === "keep") {
      if (!kept) setPrefs({ keptLinks: [...keptLinks, project] });
      onOpenChange(false);
      return;
    }
    setBusy(true);
    setFailed(false);
    const reply = await post("/api/github/link", { remove: true });
    setBusy(false);
    if (!(reply.json as { ok?: boolean } | null)?.ok) return setFailed(true);
    setPrefs({ keptLinks: keptLinks.filter((id) => id !== project) });
    onOpenChange(false);
    toast(n.unlinked);
    onDone();
  };
  const options = [
    { value: "keep", label: n.keep, hint: n.keepHint },
    { value: "unlink", label: n.unlink, hint: n.unlinkHint },
  ] as const;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" initialFocus={title}>
        <DialogHeader>
          <DialogTitle ref={title} tabIndex={-1} className="outline-none">
            {n.linkTitle}
          </DialogTitle>
        </DialogHeader>
        <FieldSet>
          <FieldLegend variant="label">{n.linkLegend}</FieldLegend>
          <RadioGroup value={choice} onValueChange={(v) => setChoice(v === "unlink" ? "unlink" : "keep")}>
            {options.map((o) => (
              <div key={o.value} className="flex items-start gap-2">
                <RadioGroupItem id={`link-${o.value}`} value={o.value} aria-describedby={`link-${o.value}-hint`} className="mt-1" />
                <div className="grid gap-1">
                  <Label htmlFor={`link-${o.value}`}>{o.label}</Label>
                  <p id={`link-${o.value}-hint`} className="text-body-sm text-muted-foreground">
                    {o.hint}
                  </p>
                </div>
              </div>
            ))}
          </RadioGroup>
        </FieldSet>
        {failed && (
          <p role="alert" className="text-body-md text-destructive">
            {n.unlinkFailed}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {n.cancel}
          </Button>
          <Button variant={choice === "unlink" ? "destructive" : "default"} disabled={busy} onClick={() => void confirm()}>
            {busy && <Spinner aria-hidden />}
            {choice === "unlink" ? n.unlinkAction : n.keepAction}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
