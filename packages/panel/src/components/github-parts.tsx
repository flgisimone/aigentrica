// The parts of System's GitHub card used outside it too (F177-06): the forms that save a token and link the repositories,
// with their logic and without a dialog. The project is always the caller's: in the Workspace there is none in the address,
// so nothing here reads it, or the server would answer about the common tokens. The token lives only in useTokenForm's
// state and is emptied after every send, failed or not (R4); the server never sends it back (R2).
import { CircleAlertIcon, CircleCheckIcon, CircleXIcon, EyeIcon, EyeOffIcon } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "@/components/toaster";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Inline } from "@/components/common";
import { ids, RepoChoice, Reveal } from "@/components/form-parts";
import { post } from "@/lib/api";
import { list, serverLang, t } from "@/lib/i18n";

export type Tool = "github" | "github.write";

/** `own`: the token of the projects' owner, not the common one (F166-05). */
export interface Token {
  present: boolean;
  expires: string | null;
  expired: boolean;
  own: boolean;
}
export type Tokens = Record<Tool, Token>;
export interface Owner {
  owner: string;
  projects: { id: string; name: string; state: string; code: string }[];
  tools: Tokens;
}
/** writes.ts TokenStatus. */
export interface TokenStatus {
  keychain: boolean;
  asks: boolean;
  /** The tokens this project uses; `common` and `owners`: all those of the registry (F166-07). */
  tools: Tokens;
  common: Tokens;
  owners: Owner[];
  owner: string | null;
  repos: { state: string; code: string } | null;
  /** «owner/name» of the origin of the project's folder. */
  origin: string | null;
  links: Record<Tool, string> | null;
  expiry: Record<Tool, string>;
}
export interface Check {
  level: "ok" | "warn" | "fail";
  text: string;
  fix?: string;
  /** GitHub does not accept the read token (F166-07). */
  refused?: true;
}
export interface Saved {
  tool: Tool;
  expires: string;
  asks: boolean;
  permissions: { state: string; code: string; permissions: Record<string, boolean> }[];
  checks: Check[];
}

/** The same rule as the server's (credentials.ts TOKEN), only to say what is wrong before sending. */
const TOKEN = /^github_pat_\w{1,1013}$/;
export const REPO = /^[\w.-]+\/[\w.-]+$/;
/** GitHub ignores the case: written twice, it is one repository (as projects.ts oneRepo). */
export const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const ICON = { ok: CircleCheckIcon, warn: CircleAlertIcon, fail: CircleXIcon } as const;
const TONE = { ok: "text-ok", warn: "text-warn", fail: "text-destructive" } as const;

/** doctor's GitHub items with their fixes, in the server's language. */
export function Checks({ checks }: { checks: Check[] }) {
  return (
    <ul className="mt-1 grid gap-1 text-body-md" lang={serverLang}>
      {checks.map((c, i) => {
        const Icon = ICON[c.level];
        return (
          <li key={i} className="flex gap-2">
            <Icon aria-hidden className={`mt-0.5 size-4 shrink-0 ${TONE[c.level]}`} />
            <span className="min-w-0 wrap-anywhere">
              {c.text}
              {c.fix && <span className="block wrap-anywhere text-muted-foreground">{c.fix}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** The token of one tool: what is typed, and its sending. */
export function useTokenForm({ project, tool, status, onSaved }: { project: string; tool: Tool; status: TokenStatus; onSaved: () => void }) {
  const g = t.ghToken;
  // What is saved is the owner's token, so the common one is not replaced (F166-05).
  const { owner } = status;
  const present = status.tools[tool].present && (status.tools[tool].own || owner === null);
  const name = g.name(tool, owner);
  const projects = status.owners.find((each) => each.owner === owner)?.projects ?? [];
  // The token serves every project of the owner, so its repositories are all theirs.
  const repos = projects.flatMap(({ state, code }) => (tool === "github" ? [state, code] : [state]));
  const shared = [...new Set(projects.filter(({ state, code }) => same(state, code)).map(({ state }) => state))];
  const [token, setToken] = useState("");
  const [expires, setExpires] = useState(status.expiry[tool]);
  const [shown, setShown] = useState(false);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!TOKEN.test(token.trim())) return setInvalid(token === "" ? g.empty : g.invalid);
    setInvalid(null);
    setFailed(null);
    setSaving(true);
    const reply = await post("/api/github/token", { project: project || undefined, tool, owner, token: token.trim(), expires, replace: present });
    setToken(""); // R4: emptied after every send, failed or not
    setShown(false);
    setSaving(false);
    const result = reply.json as ({ ok: true } & Saved) | { ok: false; reason: string } | null;
    if (result?.ok) {
      setSaved(result);
      onSaved();
      toast(g.saved(name));
    } else setFailed(result?.reason ?? (reply.status === 0 ? "offline" : "failed"));
  };

  return { tool, status, owner, present, name, projects, repos, shared, token, setToken, expires, setExpires, shown, setShown, invalid, failed, saving, saved, submit };
}
type TokenForm = ReturnType<typeof useTokenForm>;

/** How to create the token on GitHub. */
export function TokenGuide({ form: { tool, status, projects, repos, shared } }: { form: TokenForm }) {
  const g = t.ghToken;
  return (
    <>
      <p className="text-body-md">
        {status.links ? (
          <a href={status.links[tool]} target="_blank" rel="noreferrer" className="underline underline-offset-4">
            {g.create(tool)}
          </a>
        ) : (
          g.noLink
        )}{" "}
        {(projects.length > 1 ? g.scopeOwner : g.scope)[tool]}
      </p>
      {/* F170 (SEC-170-06): with one repository the write permission reaches the code's issues too. */}
      {tool === "github.write" && shared.length > 0 && <p className="text-body-md wrap-anywhere">{g.writeOne(list(shared))}</p>}
      {/* F142-07: GitHub's link cannot preselect repositories, and a read token on the state repository only passed unnoticed in the real test. */}
      {repos.length > 0 && (
        <Alert>
          <CircleAlertIcon aria-hidden className="text-warn" />
          <AlertDescription className="text-body-md wrap-anywhere text-foreground">{g.pick(repos)}</AlertDescription>
        </Alert>
      )}
    </>
  );
}

/** `base` starts the fields' ids, so two tokens can be on one page. */
export function TokenFields({ form, base }: { form: TokenForm; base: string }) {
  const g = t.ghToken;
  const { token, setToken, expires, setExpires, shown, setShown, invalid, failed } = form;
  return (
    <>
      <Field data-invalid={invalid ? true : undefined}>
        <FieldLabel htmlFor={`${base}-token`}>{g.tokenLabel}</FieldLabel>
        <div className="flex gap-2">
          <Input
            id={`${base}-token`}
            type={shown ? "text" : "password"}
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="off"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            aria-invalid={invalid ? true : undefined}
            aria-describedby={ids(`${base}-token-help`, !!invalid && `${base}-token-error`)}
            className="font-mono"
          />
          <Button type="button" variant="outline" size="icon" aria-label={shown ? g.hide : g.show} aria-pressed={shown} onClick={() => setShown(!shown)}>
            {shown ? <EyeOffIcon aria-hidden /> : <EyeIcon aria-hidden />}
          </Button>
        </div>
        <FieldDescription id={`${base}-token-help`}>{g.tokenHelp}</FieldDescription>
        {invalid && <FieldError id={`${base}-token-error`}>{invalid}</FieldError>}
      </Field>
      <Field>
        <FieldLabel htmlFor={`${base}-expires`}>{g.expiresLabel}</FieldLabel>
        <Input id={`${base}-expires`} type="date" value={expires} onChange={(event) => setExpires(event.target.value)} aria-describedby={`${base}-expires-help`} className="w-fit" />
        <FieldDescription id={`${base}-expires-help`}>{g.expiresHelp}</FieldDescription>
      </Field>
      {failed && (
        <p role="alert" className="text-body-md text-destructive">
          {g.failed(failed)}
        </p>
      )}
    </>
  );
}

/** The permissions on the registry's repositories and doctor's GitHub checks, after saving. */
export function TokenResult({ saved }: { saved: Saved }) {
  const g = t.ghToken;
  return (
    <div className="grid min-w-0 gap-3 text-body-md wrap-anywhere">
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

/** What POST /api/github/link/check says of the destination; `left`, the open issues staying in the one before. */
interface Found {
  visibility: "private" | "public" | "unknown";
  before?: string;
  left?: number | null;
}

/**
 * One repository or two (F170), then the check of where the tasks and findings will go. `start` fills the form of a project
 * not linked yet. `onLinked` runs before the toast, with the state repository just linked.
 */
export function useLinkForm({ project, projectName, repos, start, onLinked }: { project: string; projectName: string; repos: TokenStatus["repos"]; start?: { code: string; state: string; separate: boolean } | undefined; onLinked: (state: string) => void | Promise<void> }) {
  const g = t.ghToken;
  const from = repos ? { ...repos, separate: !same(repos.state, repos.code) } : start;
  const [separate, setSeparate] = useState(from?.separate ?? false);
  const [second, setSecond] = useState(from?.separate ? from.state : "");
  const [code, setCode] = useState(from?.code ?? "");
  const [step, setStep] = useState<"form" | "confirm">("form");
  const [found, setFound] = useState<Found | null>(null);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Each «Next» is a check of its own: a late answer about other repositories is dropped.
  const attempt = useRef(0);
  const state = separate ? second : code;

  const choose = (on: boolean) => {
    setSeparate(on);
    setInvalid(null);
  };
  const back = () => {
    attempt.current++;
    setFailed(null);
    setStep("form");
  };
  const next = async (event: FormEvent) => {
    event.preventDefault();
    const c = code.trim();
    const s = separate ? second.trim() : c;
    if (!REPO.test(s) || !REPO.test(c)) return setInvalid(separate ? g.badRepo : g.badOne);
    if (!same(s.split("/")[0]!, c.split("/")[0]!)) return setInvalid(g.otherOwner);
    setInvalid(null);
    setCode(c);
    if (separate) setSecond(s);
    setFound(null);
    setStep("confirm");
    const n = ++attempt.current;
    const reply = await post("/api/github/link/check", { project: project || undefined, state: s, code: c });
    if (n !== attempt.current) return;
    const result = reply.json as (Found & { ok: true }) | { ok: false; reason: string } | null;
    if (result?.ok) return setFound(result);
    if (result && !result.ok && result.reason === "badRepo") {
      setInvalid(separate ? g.badRepo : g.badOne);
      return setStep("form");
    }
    // Without an answer it says so and lets the user go on.
    setFound({ visibility: "unknown", ...(repos && !same(repos.state, s) ? { before: repos.state, left: null } : {}) });
  };
  const link = async () => {
    if (busy || !found) return;
    setBusy(true);
    setFailed(null);
    const reply = await post("/api/github/link", { project: project || undefined, state, code });
    const result = reply.json as { ok: true; repos: { state: string; code: string } } | { ok: false; reason: string } | null;
    if (result?.ok) {
      await onLinked(state);
      toast(g.linked(result.repos.state, result.repos.code));
    } else setFailed(result?.reason ?? (reply.status === 0 ? "offline" : "failed"));
    setBusy(false);
  };

  return { projectName, separate, choose, second, setSecond, code, setCode, state, step, found, invalid, failed, busy, next, back, link };
}

function RepoField({ id, label, help, value, invalid, onChange }: { id: string; label: string; help?: string; value: string; invalid: boolean; onChange: (value: string) => void }) {
  return (
    <Field data-invalid={invalid ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder="owner/repo" spellCheck={false} autoCapitalize="off" autoComplete="off" aria-invalid={invalid ? true : undefined} aria-describedby={ids(help && `${id}-help`, invalid && "gh-link-error")} className="font-mono" />
      {help && <FieldDescription id={`${id}-help`}>{help}</FieldDescription>}
    </Field>
  );
}

/** `codeKnown`: the caller already knows the code's repository, so it is not asked. */
export function LinkFields({ form, codeKnown = false }: { form: ReturnType<typeof useLinkForm>; codeKnown?: boolean }) {
  const g = t.ghToken;
  const { separate, choose, second, setSecond, code, setCode, invalid } = form;
  return (
    <>
      <RepoChoice base="gh-choice" separate={separate} onChange={choose} />
      {separate && (
        <Reveal>
          <RepoField id="gh-state" label={g.stateLabel} value={second} invalid={invalid !== null} onChange={setSecond} />
        </Reveal>
      )}
      {(!codeKnown || invalid) && (
        <div className="grid gap-2">
          {!codeKnown && <RepoField id="gh-code" label={separate ? g.codeLabel : g.oneLabel} {...(separate ? { help: g.sameOwner } : {})} value={code} invalid={invalid !== null} onChange={setCode} />}
          {invalid && <FieldError id="gh-link-error">{invalid}</FieldError>}
        </div>
      )}
    </>
  );
}

function LinkNote({ bad = false, text }: { bad?: boolean; text: string }) {
  return (
    <Alert role="none" className={`transition-opacity duration-(--duration-enter) starting:opacity-0 ${bad ? "border-destructive/50" : "border-warn/50"}`}>
      {bad ? <CircleXIcon aria-hidden className="text-destructive" /> : <CircleAlertIcon aria-hidden className="text-warn" />}
      <AlertDescription className="text-body-md wrap-anywhere text-foreground">
        <Inline text={text} />
      </AlertDescription>
    </Alert>
  );
}

/** The outcome of the check, in the only status region of the step (F170, A5). */
export function LinkOutcome({ repo, found }: { repo: string; found: Found | null }) {
  const g = t.ghToken;
  if (!found)
    return (
      <p className="flex items-center gap-2 text-body-md text-muted-foreground">
        <Spinner aria-hidden />
        {g.checkingRepos}
      </p>
    );
  const { visibility, before, left } = found;
  if (visibility === "public") return <LinkNote bad text={g.publicRepo(repo)} />;
  return (
    <>
      {before && (left ? <LinkNote text={g.left(left, before)} /> : left === 0 ? <p className="text-body-md text-muted-foreground"><Inline text={g.noneLeft(before)} /></p> : <LinkNote text={g.notCounted(before)} />)}
      {visibility === "unknown" && <LinkNote text={g.notVerified(repo)} />}
    </>
  );
}
