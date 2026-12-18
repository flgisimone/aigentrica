// Stitch in the Design Studio (F118-07, spec in plan/118 §5–6, PRIV-STITCH-01..03): a status line in three states and,
// when Stitch is not configured, a guided activation in two steps: first the F108-03 notice (the server's own text, in
// its language), then the key, which goes once to POST /api/client/stitch and from there to `claude mcp add-json` at user
// scope. The key lives only in this component's state for the length of the dialog: the field is emptied after every
// write, failed or not, and nothing echoes it back. Accepting the notice per project stays in design.json, at the first
// screen (F108-03): the dialog records nothing.
import { CircleAlertIcon, CircleCheckIcon, CircleDashedIcon, EyeIcon, EyeOffIcon, LoaderIcon } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "@/components/toaster";
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useResource } from "@/hooks/use-panel";
import { post } from "@/lib/api";
import { serverLang, t } from "@/lib/i18n";
import type { ClientState } from "@/components/upgrade";

/** The same rule as the server's (client-config.ts, SEC-CFG-03), only to say what is wrong before sending. */
const KEY = /^[\x21-\x7E]{10,512}$/;

function Activation({ notice, onlyNotice, open, onOpenChange, onWritten }: { notice: string; onlyNotice: boolean; open: boolean; onOpenChange: (open: boolean) => void; onWritten: () => void }) {
  const [step, setStep] = useState<1 | 2>(1);
  const [key, setKey] = useState("");
  const [shown, setShown] = useState(false);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);

  // A new step moves the focus to its title (spec §6). Each opening is a new component (key in StitchStatus): step 1,
  // empty field.
  useEffect(() => {
    if (open) title.current?.focus();
  }, [open, step]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!KEY.test(key)) return setInvalid(key === "" ? t.studio.keyEmpty : t.studio.keyInvalid);
    setInvalid(null);
    setFailed(null);
    setWriting(true);
    const reply = await post("/api/client/stitch", { key });
    // Emptied after every write, failed or not (PRIV-STITCH-03).
    setKey("");
    setWriting(false);
    const result = reply.json as { ok?: boolean; reason?: string } | null;
    if (result?.ok) {
      onOpenChange(false);
      onWritten();
      toast(t.studio.written);
    } else setFailed(result?.reason ?? (reply.status === 0 ? "offline" : "failed"));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" initialFocus={title}>
        {step === 1 ? (
          <>
            <DialogHeader>
              {!onlyNotice && <p className="text-label-sm text-muted-foreground">{t.studio.step(1)}</p>}
              <DialogTitle ref={title} tabIndex={-1} className="outline-none">
                {t.studio.noticeTitle}
              </DialogTitle>
              <DialogDescription lang={serverLang} className="text-body-md">
                {notice}
              </DialogDescription>
            </DialogHeader>
            {onlyNotice && <p className="text-body-md text-muted-foreground">{t.studio.noticeOnly}</p>}
            <DialogFooter>
              {onlyNotice ? (
                <Button variant="outline" onClick={() => onOpenChange(false)}>
                  {t.close}
                </Button>
              ) : (
                <>
                  <Button variant="outline" onClick={() => onOpenChange(false)}>
                    {t.studio.skip}
                  </Button>
                  <Button onClick={() => setStep(2)}>{t.studio.read}</Button>
                </>
              )}
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={(event) => void submit(event)} className="grid gap-4" noValidate>
            <DialogHeader>
              <p className="text-label-sm text-muted-foreground">{t.studio.step(2)}</p>
              <DialogTitle ref={title} tabIndex={-1} className="outline-none">
                {t.studio.keyTitle}
              </DialogTitle>
              <DialogDescription className="text-body-md">{t.studio.keyPrivacy}</DialogDescription>
            </DialogHeader>
            <Field data-invalid={invalid ? true : undefined}>
              <FieldLabel htmlFor="stitch-key">{t.studio.keyLabel}</FieldLabel>
              <div className="flex gap-2">
                <Input
                  id="stitch-key"
                  type={shown ? "text" : "password"}
                  autoComplete="off"
                  spellCheck={false}
                  autoCapitalize="off"
                  value={key}
                  onChange={(event) => setKey(event.target.value)}
                  aria-invalid={invalid ? true : undefined}
                  aria-describedby={invalid ? "stitch-key-help stitch-key-error" : "stitch-key-help"}
                  className="font-mono"
                />
                <Button type="button" variant="outline" size="icon" aria-label={shown ? t.studio.hide : t.studio.show} aria-pressed={shown} onClick={() => setShown(!shown)}>
                  {shown ? <EyeOffIcon aria-hidden /> : <EyeIcon aria-hidden />}
                </Button>
              </div>
              <FieldDescription id="stitch-key-help">
                {t.studio.keyHelp}{" "}
                <a href="https://stitch.google.com/settings" target="_blank" rel="noreferrer" className="underline underline-offset-4">
                  {t.studio.keyLink}
                </a>
              </FieldDescription>
              {invalid && <FieldError id="stitch-key-error">{invalid}</FieldError>}
            </Field>
            {failed && (
              <div role="alert" className="grid gap-2 text-body-md text-destructive">
                <p>{t.studio.failed(failed)}</p>
                {(failed === "failed" || failed === "no-claude") && <code className="rounded-md border bg-muted p-2 font-mono text-mono-sm break-all text-foreground">{t.studio.manual}</code>}
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setStep(1)} disabled={writing}>
                {t.studio.back}
              </Button>
              <Button type="submit" disabled={writing}>
                {writing && <LoaderIcon aria-hidden className="animate-spin" />}
                {writing ? t.studio.writing : t.studio.write}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * The status line at the top of the Design Studio: not configured, configured with the notice still to accept, in use
 * (notice accepted in n projects). Not a live region (spec §5): the toast announces a change. Without /api/client
 * (a panel started without the client's configuration) there is no line.
 */
export function StitchStatus({ accepted }: { accepted: number }) {
  const client = useResource<ClientState>("/api/client", true);
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0);
  const [written, setWritten] = useState(false);
  const data = client.data;
  if (!data) return null;
  const scope = data.stitch;
  const Icon = scope === null ? CircleDashedIcon : accepted > 0 ? CircleCheckIcon : CircleAlertIcon;
  const tone = scope === null ? "" : accepted > 0 ? "text-ok" : "text-warn";
  const text = written ? t.studio.written : scope === null ? t.studio.none : accepted > 0 ? t.studio.inUse(accepted) : t.studio.configured(t.upgrade.scopes[scope]);
  return (
    // Not a live region (F118-02 spec): the status is read where it is, not announced on load.
    <Alert role={undefined}>
      <Icon aria-hidden className={tone} />
      <AlertDescription className="text-body-md text-foreground">{text}</AlertDescription>
      {(scope === null || accepted === 0) && (
        <AlertAction>
          <Button variant={scope === null ? "default" : "link"} size="sm" onClick={() => {
              setRound(round + 1);
              setOpen(true);
            }}
          >
            {scope === null ? t.studio.use : t.studio.readNotice}
          </Button>
        </AlertAction>
      )}
      <Activation
        key={round}
        notice={data.notice}
        onlyNotice={scope !== null}
        open={open}
        onOpenChange={setOpen}
        onWritten={() => {
          setWritten(true);
          client.reload();
        }}
      />
    </Alert>
  );
}
