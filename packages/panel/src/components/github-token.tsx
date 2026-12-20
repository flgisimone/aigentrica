// «Save token» in System (F142-08, plan «Salva token dal pannello»): the presence and expiry of the read and write
// tokens, and a Dialog that saves one in the system keychain through POST /api/github/token. The token lives only in
// this Dialog's state and is emptied after every send, failed or not (R4); the server never sends it back (R2). A token
// already there is replaced only after a confirmation that shows its expiry (R3). After saving, the permissions on the
// registry's repositories and doctor's GitHub checks, in the server's language.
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
import { post } from "@/lib/api";
import { serverLang, t } from "@/lib/i18n";

type Tool = "github" | "github.write";
const TOOLS: readonly Tool[] = ["github", "github.write"];

/** writes.ts TokenStatus. */
interface TokenStatus {
  keychain: boolean;
  asks: boolean;
  tools: Record<Tool, { present: boolean; expires: string | null }>;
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
          <ul className="mt-1 grid gap-1" lang={serverLang}>
            {saved.checks.map((c, i) => {
              const Icon = ICON[c.level];
              return (
                <li key={i} className="flex gap-2">
                  <Icon aria-hidden className={`mt-0.5 size-4 shrink-0 ${TONE[c.level]}`} />
                  <span>
                    {c.text}
                    {c.fix && <span className="block text-muted-foreground">{c.fix}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <p className="text-muted-foreground">
        {g.removeHint} <code className="font-mono text-mono-sm">aigentrica-mcp token remove {saved.tool}</code>
      </p>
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
              <DialogDescription className="text-body-md">{g.replaceText(status.tools[tool].expires)}</DialogDescription>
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
              <DialogDescription className="text-body-md">{g.savedText(saved.expires)}</DialogDescription>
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

/** The GitHub card of System: one row per token, «Save token» or «Replace», the keychain's limits said where they apply. */
export function GitHubTokens() {
  const g = t.ghToken;
  const status = useResource<TokenStatus>("/api/github/token", true);
  // The Dialog stays mounted, so it closes with its animation; a new opening is a new component (round): empty field.
  const [tool, setTool] = useState<Tool>("github");
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0);
  const data = status.data;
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
        ) : !data.keychain ? (
          <Alert>
            <CircleAlertIcon aria-hidden className="text-warn" />
            <AlertDescription className="text-body-md text-foreground">{g.noKeychain}</AlertDescription>
          </Alert>
        ) : (
          <>
            <dl className="divide-y">
              {TOOLS.map((each) => {
                const { present, expires } = data.tools[each];
                return (
                  <div key={each} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div>
                      <dt className="text-body-md font-medium">{g.names[each]}</dt>
                      <dd className="text-body-md text-muted-foreground">{present ? g.present(expires) : g.absent}</dd>
                    </div>
                    <Button
                      variant={present ? "outline" : "default"}
                      size="sm"
                      onClick={() => {
                        setRound(round + 1);
                        setTool(each);
                        setOpen(true);
                      }}
                    >
                      {present ? g.replaceButton : g.saveButton}
                    </Button>
                  </div>
                );
              })}
            </dl>
            {!data.asks && <p className="text-body-md text-warn">{g.noSecondGesture}</p>}
            <SaveDialog key={round} tool={tool} status={data} open={open} onOpenChange={setOpen} onSaved={status.reload} />
          </>
        )}
      </CardContent>
    </Card>
  );
}
