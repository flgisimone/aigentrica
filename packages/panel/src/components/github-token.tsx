// «Save token» in System (F142-08, plan «Salva token dal pannello»): the presence and expiry of the read and write
// tokens, and a Dialog that saves one in the system keychain through POST /api/github/token. The token lives only in
// this Dialog's state and is emptied after every send, failed or not (R4); the server never sends it back (R2). A token
// already there is replaced only after a confirmation that shows its expiry (R3). After saving, the permissions on the
// registry's repositories and doctor's GitHub checks, in the server's language. Since F142-09 the rest of the setup
// without a shell (plan «Collegamento GitHub dal pannello»): «Link» and «Unlink» the repositories as `projects github`,
// «Remove» a token as `token remove`, «Check» as doctor's GitHub items; each change after a confirmation in the page.
import { CircleAlertIcon, CircleCheckIcon, CircleXIcon, EyeIcon, EyeOffIcon } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "@/components/toaster";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useResource } from "@/hooks/use-panel";
import { NoKeychain } from "@/components/no-keychain";
import { usePanelContext } from "@/components/panel-context";
import { getJson, post } from "@/lib/api";
import { currentProject } from "@/lib/route";
import { day, serverLang, t } from "@/lib/i18n";

type Tool = "github" | "github.write";
const TOOLS: readonly Tool[] = ["github", "github.write"];

/** writes.ts TokenStatus. */
interface TokenStatus {
  keychain: boolean;
  asks: boolean;
  tools: Record<Tool, { present: boolean; expires: string | null }>;
  repos: { state: string; code: string } | null;
  links: Record<Tool, string> | null;
  expiry: Record<Tool, string>;
}
interface Check {
  level: "ok" | "warn" | "fail";
  text: string;
  fix?: string;
}
interface Saved {
  tool: Tool;
  expires: string;
  asks: boolean;
  permissions: { state: string; code: string; permissions: Record<string, boolean> }[];
  checks: Check[];
}

/** The same rule as the server's (credentials.ts TOKEN), only to say what is wrong before sending. */
const TOKEN = /^github_pat_\w{1,1013}$/;
const ICON = { ok: CircleCheckIcon, warn: CircleAlertIcon, fail: CircleXIcon } as const;
const TONE = { ok: "text-ok", warn: "text-warn", fail: "text-destructive" } as const;

/** doctor's GitHub items with their fixes, in the server's language. */
function Checks({ checks }: { checks: Check[] }) {
  return (
    <ul className="mt-1 grid gap-1 text-body-md" lang={serverLang}>
      {checks.map((c, i) => {
        const Icon = ICON[c.level];
        return (
          <li key={i} className="flex gap-2">
            <Icon aria-hidden className={`mt-0.5 size-4 shrink-0 ${TONE[c.level]}`} />
            <span>
              {c.text}
              {c.fix && <span className="block break-all text-muted-foreground">{c.fix}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Result({ saved }: { saved: Saved }) {
  const g = t.ghToken;
  return (
    <div className="grid gap-3 text-body-md">
      {!saved.asks && saved.tool === "github.write" && <p className="text-warn">{g.noSecondGesture}</p>}
      {saved.permissions.length === 0 && <p className="text-muted-foreground">{g.noRepos}</p>}
      {saved.permissions.map((r) => (
        <div key={`${r.state} ${r.code}`}>
          <p className="font-medium">{saved.tool === "github" ? g.on(r.state, r.code) : g.onState(r.state)}</p>
          <ul className="mt-1 grid gap-1">
            {Object.entries(r.permissions).map(([name, ok]) => {
              const Icon = ok ? CircleCheckIcon : CircleXIcon;
              return (
                <li key={name} className="flex items-center gap-2">
                  <Icon aria-hidden className={ok ? "size-4 text-ok" : "size-4 text-destructive"} />
                  {g.permission(g.permissions[name] ?? name, ok)}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {saved.checks.length > 0 && (
        <div>
          <p className="font-medium">{g.checksHead}</p>
          <Checks checks={saved.checks} />
        </div>
      )}
    </div>
  );
}

function SaveDialog({ tool, status, open, onOpenChange, onSaved }: { tool: Tool; status: TokenStatus; open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void }) {
  const g = t.ghToken;
  const present = status.tools[tool].present;
  const [step, setStep] = useState<"replace" | "form" | "done">(present ? "replace" : "form");
  const [token, setToken] = useState("");
  const [expires, setExpires] = useState(status.expiry[tool]);
  const [shown, setShown] = useState(false);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  const title = useRef<HTMLHeadingElement>(null);

  // A new step moves the focus to its title, as in Stitch's activation.
  useEffect(() => {
    if (open) title.current?.focus();
  }, [open, step]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!TOKEN.test(token.trim())) return setInvalid(token === "" ? g.empty : g.invalid);
    setInvalid(null);
    setFailed(null);
    setSaving(true);
    const reply = await post("/api/github/token", { tool, token: token.trim(), expires, replace: present });
    setToken(""); // R4: emptied after every send, failed or not
    setShown(false);
    setSaving(false);
    const result = reply.json as ({ ok: true } & Saved) | { ok: false; reason: string } | null;
    if (result?.ok) {
      setSaved(result);
      setStep("done");
      onSaved();
      toast(g.saved(g.names[tool]));
    } else setFailed(result?.reason ?? (reply.status === 0 ? "offline" : "failed"));
  };

  const head = (text: string) => (
    <DialogTitle ref={title} tabIndex={-1} className="outline-none">
      {text}
    </DialogTitle>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" initialFocus={title}>
        {step === "replace" && (
          <>
            <DialogHeader>
              {head(g.replaceTitle(g.names[tool]))}
              <DialogDescription className="text-body-md">{g.replaceText(status.tools[tool].expires && day(status.tools[tool].expires))}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                {g.cancel}
              </Button>
              <Button onClick={() => setStep("form")}>{g.replace}</Button>
            </DialogFooter>
          </>
        )}
        {step === "form" && (
          <form onSubmit={(event) => void submit(event)} className="grid gap-4" noValidate>
            <DialogHeader>
              {head(g.saveTitle(g.names[tool]))}
              <DialogDescription className="text-body-md">{g.privacy}</DialogDescription>
            </DialogHeader>
            <p className="text-body-md">
              {status.links ? (
                <a href={status.links[tool]} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                  {g.create(g.names[tool])}
                </a>
              ) : (
                g.noLink
              )}{" "}
              {g.scope[tool]}
            </p>
            {/* F142-07: GitHub's link cannot preselect repositories, and a read token on the state repository only passed unnoticed in the real test. */}
            {status.repos && (
              <Alert>
                <CircleAlertIcon aria-hidden className="text-warn" />
                <AlertDescription className="text-body-md wrap-anywhere text-foreground">{g.pick(tool === "github" ? [status.repos.state, status.repos.code] : [status.repos.state])}</AlertDescription>
              </Alert>
            )}
            <Field data-invalid={invalid ? true : undefined}>
              <FieldLabel htmlFor="gh-token">{g.tokenLabel}</FieldLabel>
              <div className="flex gap-2">
                <Input
                  id="gh-token"
                  type={shown ? "text" : "password"}
                  autoComplete="off"
                  spellCheck={false}
                  autoCapitalize="off"
                  value={token}
                  onChange={(event) => setToken(event.target.value)}
                  aria-invalid={invalid ? true : undefined}
                  aria-describedby={invalid ? "gh-token-help gh-token-error" : "gh-token-help"}
                  className="font-mono"
                />
                <Button type="button" variant="outline" size="icon" aria-label={shown ? g.hide : g.show} aria-pressed={shown} onClick={() => setShown(!shown)}>
                  {shown ? <EyeOffIcon aria-hidden /> : <EyeIcon aria-hidden />}
                </Button>
              </div>
              <FieldDescription id="gh-token-help">{g.tokenHelp}</FieldDescription>
              {invalid && <FieldError id="gh-token-error">{invalid}</FieldError>}
            </Field>
            <Field>
              <FieldLabel htmlFor="gh-expires">{g.expiresLabel}</FieldLabel>
              <Input id="gh-expires" type="date" value={expires} onChange={(event) => setExpires(event.target.value)} aria-describedby="gh-expires-help" className="w-fit" />
              <FieldDescription id="gh-expires-help">{g.expiresHelp}</FieldDescription>
            </Field>
            {failed && (
              <p role="alert" className="text-body-md text-destructive">
                {g.failed(failed)}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
                {g.cancel}
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Spinner aria-hidden />}
                {saving ? g.saving : g.save}
              </Button>
            </DialogFooter>
          </form>
        )}
        {step === "done" && saved && (
          <>
            <DialogHeader>
              {head(g.savedTitle(g.names[tool]))}
              <DialogDescription className="text-body-md">{g.savedText(day(saved.expires), saved.permissions.length > 0, saved.checks.length > 0)}</DialogDescription>
            </DialogHeader>
            <Result saved={saved} />
            <DialogFooter>
              <Button onClick={() => onOpenChange(false)}>{t.close}</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

const REPO = /^[\w.-]+\/[\w.-]+$/;

/** «Link the repositories» (F142-09 L1, L3): two fields, then a confirmation with what goes into the registry. */
function LinkDialog({ project, repos, open, onOpenChange, onDone }: { project: string; repos: TokenStatus["repos"]; open: boolean; onOpenChange: (open: boolean) => void; onDone: () => void }) {
  const g = t.ghToken;
  const [state, setState] = useState(repos?.state ?? "");
  const [code, setCode] = useState(repos?.code ?? "");
  const [step, setStep] = useState<"form" | "confirm">("form");
  const [invalid, setInvalid] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (open) title.current?.focus();
  }, [open, step]);

  const next = (event: FormEvent) => {
    event.preventDefault();
    const s = state.trim();
    const c = code.trim();
    if (!REPO.test(s) || !REPO.test(c)) return setInvalid(g.badRepo);
    if (s.split("/")[0]!.toLowerCase() !== c.split("/")[0]!.toLowerCase()) return setInvalid(g.otherOwner);
    setInvalid(null);
    setState(s);
    setCode(c);
    setStep("confirm");
  };
  const link = async () => {
    setBusy(true);
    setFailed(null);
    const reply = await post("/api/github/link", { state, code });
    setBusy(false);
    const result = reply.json as { ok: true; repos: { state: string; code: string } } | { ok: false; reason: string } | null;
    if (result?.ok) {
      onOpenChange(false);
      onDone();
      toast(g.linked(result.repos.state, result.repos.code));
    } else setFailed(result?.reason ?? (reply.status === 0 ? "offline" : "failed"));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" initialFocus={title}>
        {step === "form" ? (
          <form onSubmit={next} className="grid gap-4" noValidate>
            <DialogHeader>
              <DialogTitle ref={title} tabIndex={-1} className="outline-none">
                {g.linkTitle(project)}
              </DialogTitle>
              <DialogDescription className="text-body-md">{g.linkText}</DialogDescription>
            </DialogHeader>
            <Field data-invalid={invalid ? true : undefined}>
              <FieldLabel htmlFor="gh-state">{g.stateLabel}</FieldLabel>
              <Input id="gh-state" value={state} onChange={(e) => setState(e.target.value)} placeholder="owner/repo" spellCheck={false} autoCapitalize="off" autoComplete="off" aria-invalid={invalid ? true : undefined} aria-describedby={invalid ? "gh-state-help gh-link-error" : "gh-state-help"} className="font-mono" />
              <FieldDescription id="gh-state-help">{g.stateHelp}</FieldDescription>
            </Field>
            <Field data-invalid={invalid ? true : undefined}>
              <FieldLabel htmlFor="gh-code">{g.codeLabel}</FieldLabel>
              <Input id="gh-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="owner/repo" spellCheck={false} autoCapitalize="off" autoComplete="off" aria-invalid={invalid ? true : undefined} aria-describedby={invalid ? "gh-code-help gh-link-error" : "gh-code-help"} className="font-mono" />
              <FieldDescription id="gh-code-help">{g.codeHelp}</FieldDescription>
              {invalid && <FieldError id="gh-link-error">{invalid}</FieldError>}
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {g.cancel}
              </Button>
              <Button type="submit">{g.next}</Button>
            </DialogFooter>
          </form>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle ref={title} tabIndex={-1} className="outline-none">
                {g.linkConfirmTitle}
              </DialogTitle>
              <DialogDescription className="text-body-md">{g.linkConfirm(project)}</DialogDescription>
            </DialogHeader>
            <dl className="grid gap-1 text-body-md">
              <div className="flex flex-wrap gap-2">
                <dt className="text-muted-foreground">{g.stateLabel}</dt>
                <dd className="font-mono break-all">{state}</dd>
              </div>
              <div className="flex flex-wrap gap-2">
                <dt className="text-muted-foreground">{g.codeLabel}</dt>
                <dd className="font-mono break-all">{code}</dd>
              </div>
            </dl>
            {failed && (
              <p role="alert" className="text-body-md text-destructive">
                {g.linkFailed(failed)}
              </p>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setStep("form")} disabled={busy}>
                {g.back}
              </Button>
              <Button onClick={() => void link()} disabled={busy}>
                {busy && <Spinner aria-hidden />}
                {g.link}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** A change confirmed in the page (F142-09 L3): «Unlink» and «Remove» say what they change before doing it. */
function Confirm({ open, onOpenChange, title: heading, text, action, run }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; text: string; action: string; run: () => Promise<string | null> }) {
  const g = t.ghToken;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" initialFocus={title}>
        <DialogHeader>
          <DialogTitle ref={title} tabIndex={-1} className="outline-none">
            {heading}
          </DialogTitle>
          <DialogDescription className="text-body-md">{text}</DialogDescription>
        </DialogHeader>
        {failed && (
          <p role="alert" className="text-body-md text-destructive">
            {failed}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {g.cancel}
          </Button>
          <Button
            variant="destructive"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const error = await run();
              setBusy(false);
              if (error) setFailed(error);
              else onOpenChange(false);
            }}
          >
            {busy && <Spinner aria-hidden />}
            {action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The GitHub card of System: the project's repositories, one row per token, «Check»; each change after a confirmation. */
export function GitHubTokens() {
  const g = t.ghToken;
  const { state } = usePanelContext();
  const status = useResource<TokenStatus>("/api/github/token", true);
  // The Dialogs stay mounted, so they close with their animation; a new opening is a new component (round).
  const [tool, setTool] = useState<Tool>("github");
  const [dialog, setDialog] = useState<"save" | "link" | "unlink" | "remove" | null>(null);
  const [round, setRound] = useState(0);
  const [checks, setChecks] = useState<Check[] | "busy" | "failed" | null>(null);
  const data = status.data;
  const project = state?.project.name ?? "";
  // AISA-12: another project in the address, so the last «Check» is not its own.
  const id = currentProject();
  const [checked, setChecked] = useState(id);
  if (checked !== id) {
    setChecked(id);
    setChecks(null);
  }
  const show = (which: NonNullable<typeof dialog>, each: Tool = tool) => {
    setRound(round + 1);
    setTool(each);
    setDialog(which);
  };
  const close = (open: boolean) => !open && setDialog(null);
  const check = async () => {
    setChecks("busy");
    const reply = await getJson<{ ok: boolean; checks?: Check[] }>("/api/github/check");
    if (currentProject() === id) setChecks(reply?.checks ?? "failed"); // a late answer for the project left
  };
  const failure = (reply: { status: number; json: unknown }) => g.changeFailed((reply.json as { reason?: string } | null)?.reason ?? (reply.status === 0 ? "offline" : "failed"));

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>
          <h2 className="text-headline-md font-semibold">{g.head}</h2>
        </CardTitle>
        <CardDescription>{g.hint}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {!data ? (
          <p className="text-body-md text-muted-foreground">{status.failed ? g.unreadable : g.loading}</p>
        ) : (
          <>
            <dl className="divide-y">
              <div className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <dt className="text-body-md font-medium">{g.reposHead(project)}</dt>
                  <dd className="text-body-md text-muted-foreground break-all">{data.repos ? g.repos(data.repos.state, data.repos.code) : g.notLinked}</dd>
                </div>
                <div className="flex gap-2">
                  {data.repos && (
                    <Button variant="ghost" size="sm" onClick={() => show("unlink")}>
                      {g.unlink}
                    </Button>
                  )}
                  <Button variant={data.repos ? "outline" : "default"} size="sm" onClick={() => show("link")}>
                    {data.repos ? g.change : g.linkButton}
                  </Button>
                </div>
              </div>
              {data.keychain &&
                TOOLS.map((each) => {
                  const { present, expires } = data.tools[each];
                  return (
                    <div key={each} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <div>
                        <dt className="text-body-md font-medium">{g.names[each]}</dt>
                        <dd className="text-body-md text-muted-foreground">{present ? g.present(expires && day(expires)) : g.absent}</dd>
                      </div>
                      <div className="flex gap-2">
                        {present && (
                          <Button variant="ghost" size="sm" onClick={() => show("remove", each)}>
                            {g.remove}
                          </Button>
                        )}
                        <Button variant={present ? "outline" : "default"} size="sm" onClick={() => show("save", each)}>
                          {present ? g.replaceButton : g.saveButton}
                        </Button>
                      </div>
                    </div>
                  );
                })}
            </dl>
            {!data.keychain && (
              <Alert>
                <CircleAlertIcon aria-hidden className="text-warn" />
                <AlertDescription className="text-body-md text-foreground">{g.noKeychain}</AlertDescription>
              </Alert>
            )}
            {!data.keychain && data.repos && <NoKeychain actionsOnly />}
            {data.keychain && !data.asks && <p className="text-body-md text-warn">{g.noSecondGesture}</p>}
            {data.repos && (
              <div className="grid gap-2">
                <div>
                  <Button variant="outline" size="sm" onClick={() => void check()} disabled={checks === "busy"}>
                    {checks === "busy" && <Spinner aria-hidden />}
                    {g.check}
                  </Button>
                </div>
                <div aria-live="polite">
                  {checks === "failed" && <p className="text-body-md text-destructive">{g.checkFailed}</p>}
                  {Array.isArray(checks) && (checks.length > 0 ? <Checks checks={checks} /> : <p className="text-body-md text-muted-foreground">{g.noChecks}</p>)}
                </div>
              </div>
            )}
            {data.keychain && <SaveDialog key={`save-${round}`} tool={tool} status={data} open={dialog === "save"} onOpenChange={close} onSaved={status.reload} />}
            <LinkDialog key={`link-${round}`} project={project} repos={data.repos} open={dialog === "link"} onOpenChange={close} onDone={() => (status.reload(), setChecks(null))} />
            <Confirm
              key={`unlink-${round}`}
              open={dialog === "unlink"}
              onOpenChange={close}
              title={g.unlinkTitle(project)}
              text={g.unlinkText}
              action={g.unlink}
              run={async () => {
                const reply = await post("/api/github/link", { remove: true });
                if (reply.status !== 200) return failure(reply);
                status.reload();
                setChecks(null);
                toast(g.unlinked(project));
                return null;
              }}
            />
            <Confirm
              key={`remove-${round}`}
              open={dialog === "remove"}
              onOpenChange={close}
              title={g.removeTitle(g.names[tool])}
              text={g.removeText}
              action={g.remove}
              run={async () => {
                const reply = await post("/api/github/token/remove", { tool });
                if (reply.status !== 200) return failure(reply);
                status.reload();
                toast(g.removed(g.names[tool]));
                return null;
              }}
            />
          </>
        )}
      </CardContent>
    </Card>
  );
}
