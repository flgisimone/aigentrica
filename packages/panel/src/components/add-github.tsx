// The GitHub step of «Add project» (F177-06, RQ4), with System's parts (github-parts.tsx), always about the project just
// added: the address names none here. Then «ready», or what is still to finish.
import { useEffect, useRef, useState } from "react";
import { HINT, OFF } from "@/components/form-parts";
import { Checks, LinkFields, LinkOutcome, REPO, TokenFields, TokenGuide, TokenResult, useLinkForm, useTokenForm, type Check, type TokenStatus, type Tool } from "@/components/github-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useResource } from "@/hooks/use-panel";
import { getJson } from "@/lib/api";
import { day, t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const query = (id: string) => new URLSearchParams({ project: id }).toString();
/** The paragraph that says the repositories, before and after «Link»: where the focus goes. */
const REPOS = "add-repos";
const focusRepos = () => document.getElementById(REPOS)?.focus();

interface Code {
  /** The code's repository when the path already says it. */
  codeRepo: string;
  codePublic: boolean;
  /** The second repository is chosen from the start. */
  separate: boolean;
}

/** Where tasks and findings go: the fields, then the outcome of the check and «Link». */
function Where({ id, name, origin, codeRepo, codePublic, separate, onLinked }: Code & { id: string; name: string; origin: string | null; onLinked: () => void }) {
  const g = t.ghToken;
  const known = codeRepo || origin || "";
  const form = useLinkForm({ project: id, projectName: name, repos: null, start: { code: known, state: separate && known ? `${known}-state` : "", separate }, onLinked });
  // A public repository alone would leave the issues unused: there is no «Link», and why is said.
  const unusable = codePublic && !form.separate;
  // «Next» and «Back» take their button away: the focus follows. Not at the first drawing.
  const fields = useRef<HTMLFormElement>(null);
  const before = useRef(form.step);
  useEffect(() => {
    if (before.current === form.step) return;
    before.current = form.step;
    if (form.step === "confirm") focusRepos();
    // Back by itself, the server refused the repository: the field to correct, not the choice.
    else (fields.current?.querySelector<HTMLElement>('input[aria-invalid="true"]') ?? fields.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]'))?.focus();
  }, [form.step]);
  const choose = (on: boolean) => {
    form.choose(on);
    const code = known || form.code.trim();
    if (on && !form.second && REPO.test(code)) form.setSecond(`${code}-state`);
  };
  if (form.step === "confirm")
    return (
      <div className="flex flex-col gap-3">
        <p id={REPOS} tabIndex={-1} className="text-body-sm wrap-anywhere outline-none">
          {g.repos(form.state, form.code)}
        </p>
        <div role="status" className="flex flex-col gap-2">
          <LinkOutcome repo={form.state} found={form.found} />
        </div>
        {form.failed && (
          <p role="alert" className="text-body-sm text-destructive">
            {g.failed(form.failed)}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="h-9" onClick={form.back}>
            {g.back}
          </Button>
          {form.found && form.found.visibility !== "public" && (
            <Button className="h-9" disabled={form.busy} onClick={() => void form.link()}>
              {form.busy && <Spinner aria-hidden />}
              {g.link}
            </Button>
          )}
        </div>
      </div>
    );
  const second = form.second.trim();
  const [owner = "", repo = ""] = second.split("/");
  return (
    <form ref={fields} noValidate onSubmit={(e) => (unusable ? e.preventDefault() : void form.next(e))} className="flex flex-col gap-3">
      {known && <p className="text-body-sm wrap-anywhere">{t.addSteps.codeIn(known)}</p>}
      <LinkFields form={{ ...form, choose }} codeKnown={known !== ""} />
      {form.separate && REPO.test(second) && (
        <a href={`https://github.com/new?${new URLSearchParams({ owner, name: repo, visibility: "private" })}`} target="_blank" rel="noreferrer" className="inline-flex min-h-6 items-center self-start text-body-sm wrap-anywhere underline underline-offset-3">
          {t.addSteps.createState(repo)}
          <span className="sr-only"> {t.app.newTab}</span>
        </a>
      )}
      {unusable ? (
        <p role="status" className="text-body-sm">
          {t.newProject.publicOne}
        </p>
      ) : (
        <Button type="submit" className="h-9 self-start">
          {g.next}
        </Button>
      )}
    </form>
  );
}

function badgeOf(token: TokenStatus["tools"][Tool], own: boolean) {
  if (token.present && token.expired) return t.addSteps.expired;
  if (!token.present) return t.ghToken.absent;
  const expires = token.expires && day(token.expires);
  return own ? t.ghToken.present(expires) : t.ghToken.common(expires);
}

/** A refused token does not look saved, whatever is stored. */
function TokenBadge({ token, own, refused }: { token: TokenStatus["tools"][Tool]; own: boolean; refused: boolean }) {
  const tone = refused || token.expired ? "border-destructive/50 text-destructive" : token.present && "border-ok/50 text-ok";
  return (
    <Badge variant="outline" className={cn("h-auto min-h-5 max-w-full shrink text-left whitespace-normal wrap-anywhere", tone)}>
      {refused ? t.addSteps.refused : badgeOf(token, own)}
    </Badge>
  );
}

/** One token: its state, what it is for and its fields. `onOpen`: whether they are open, with their own primary button. */
function TokenCard({ id, tool, status, locked, refused = false, onSaved, onOpen }: { id: string; tool: Tool; status: TokenStatus; locked: boolean; refused?: boolean; onSaved: () => void; onOpen: (open: boolean) => void }) {
  const g = t.ghToken;
  const a = t.addSteps;
  const form = useTokenForm({ project: id, tool, status, onSaved });
  const token = status.tools[tool];
  const own = token.present && (token.own || status.owner === null);
  const usable = token.present && !token.expired;
  // What was saved when «Replace» was pressed: the fields close at the next save, not at a refused one.
  const [asked, setAsked] = useState<typeof form.saved | false>(false);
  const write = tool === "github.write";
  // The fields close at a save: the focus goes to the card's title.
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (form.saved) title.current?.focus();
  }, [form.saved]);
  // R3: an own token already there is replaced only after «Replace».
  // The write token is optional: its fields open only on request.
  const open = !locked && (asked === form.saved || (!write && !own && !usable && !form.saved));
  useEffect(() => onOpen(open), [open, onOpen]);
  // The button goes away: the focus follows to the field it opens.
  const ask = () => {
    setAsked(form.saved);
    requestAnimationFrame(() => document.getElementById(`add-${tool}-token`)?.focus());
  };
  return (
    <section aria-labelledby={`add-${tool}`} className="flex flex-col gap-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 ref={title} id={`add-${tool}`} tabIndex={-1} className="text-body-sm font-semibold outline-none">
          {write ? a.writeToken : a.readToken}
        </h3>
        <TokenBadge token={token} own={own} refused={refused} />
        {write && <Badge variant="outline">{a.optional}</Badge>}
      </div>
      <p className={HINT}>{write ? a.writeFor : a.readFor}</p>
      {write && !status.asks && <p className="text-body-sm text-warn">{g.noSecondGesture}</p>}
      {locked && <p className={HINT}>{a.readFirst}</p>}
      {!locked && !open && (
        <Button variant="outline" className="h-auto min-h-9 max-w-full shrink self-start py-1 text-left whitespace-normal wrap-anywhere" onClick={ask}>
          {own ? g.replace : write && !token.present ? a.addWriteToken : g.saveButton(status.owner)}
        </Button>
      )}
      {open && (
        <form noValidate onSubmit={(e) => void form.submit(e)} className="flex flex-col gap-3">
          {own && <p className="text-body-sm">{g.replaceText(token.expires && day(token.expires))}</p>}
          <ol className="flex list-decimal flex-col gap-3 pl-5">
            <li>
              <div className="flex flex-col gap-2">
                <TokenGuide form={form} />
              </div>
            </li>
            <li>
              <div className="flex flex-col gap-3">
                <TokenFields form={form} base={`add-${tool}`} />
                <Button type="submit" className="h-9 self-start" disabled={form.saving}>
                  {form.saving && <Spinner aria-hidden />}
                  {form.saving ? g.saving : g.save}
                </Button>
              </div>
            </li>
          </ol>
        </form>
      )}
      {form.saved && !refused && <TokenResult saved={form.saved} />}
    </section>
  );
}

/** `onSkip`: without a check. `onChecked`: a check that leaves nothing to fix. */
export function GitHubStep({ id, name, onSkip, onChecked, ...code }: Code & { id: string; name: string; onSkip: () => void; onChecked: (checks: Check[]) => void }) {
  const a = t.addSteps;
  const { data, failed, reload } = useResource<TokenStatus>(`/api/github/token?${query(id)}`, true);
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState(false);
  /** What the last check left to fix. */
  const [still, setStill] = useState<Check[] | null>(null);
  const [readOpen, setReadOpen] = useState(false);
  const [writeOpen, setWriteOpen] = useState(false);
  const linked = !!data?.repos;
  const refused = !!still?.some((c) => c.refused);
  const readUsable = !!data?.tools.github.present && !data.tools.github.expired && !refused;
  const primary = readUsable && !readOpen && !writeOpen;
  // «Link» takes its button away: the focus follows once the repositories are read, not at any other reading.
  const linking = useRef(false);
  useEffect(() => {
    if (!linking.current || !linked) return;
    linking.current = false;
    focusRepos();
  }, [linked]);
  const onLinked = () => {
    linking.current = true;
    reload();
  };
  // The last check's list speaks of the token before.
  const onSaved = () => {
    setStill(null);
    reload();
  };
  const check = async () => {
    setChecking(true);
    setProblem(false);
    const reply = await getJson<{ ok: boolean; checks?: Check[] }>(`/api/github/check?${query(id)}`);
    setChecking(false);
    if (!reply?.checks) return setProblem(true);
    const left = reply.checks.filter((c) => c.level !== "ok");
    if (left.length === 0) onChecked(reply.checks);
    else setStill(left);
  };
  return (
    <>
      {!data ? (
        failed ? (
          <>
            <p role="alert" className="text-body-sm text-destructive">
              {t.ghToken.unreadable}
            </p>
            <Button variant="outline" className="h-9 self-start" onClick={reload}>
              {t.steps.retry}
            </Button>
          </>
        ) : (
          <p className={HINT}>{t.loading}</p>
        )
      ) : (
        <>
          {data.repos ? (
            <p id={REPOS} tabIndex={-1} className="text-body-sm wrap-anywhere outline-none">
              {t.ghToken.repos(data.repos.state, data.repos.code)}
            </p>
          ) : (
            <Where id={id} name={name} origin={data.origin} onLinked={onLinked} {...code} />
          )}
          {!data.keychain ? (
            // Not NoKeychain, which reads the project of the address: here there is none.
            <p className="rounded-lg border px-3 py-2 text-body-sm">{t.ghToken.noKeychain}</p>
          ) : (
            data.repos && (
              <>
                <TokenCard id={id} tool="github" status={data} locked={false} refused={refused} onSaved={onSaved} onOpen={setReadOpen} />
                <TokenCard id={id} tool="github.write" status={data} locked={!readUsable} onSaved={onSaved} onOpen={setWriteOpen} />
              </>
            )
          )}
        </>
      )}
      {problem && (
        <p role="alert" className="text-body-sm text-destructive">
          {a.checkFailed}
        </p>
      )}
      {/* One box, so the empty status region takes no room. */}
      <div className="flex flex-col">
        <div role="status">
          {still && (
            <div className="flex flex-col gap-2 pb-4">
              <h3 className="text-body-md font-semibold">{a.stillTitle}</h3>
              <p className={HINT}>{a.stillText}</p>
              <Checks checks={still} />
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {/* Without a keychain the check can never be all «ok». */}
          {linked && data?.keychain && (
            <Button variant={primary ? "default" : "outline"} focusableWhenDisabled className={cn(OFF, "h-9")} disabled={checking} onClick={() => void check()}>
              {checking && <Spinner aria-hidden />}
              {still ? t.steps.recheck : a.checkFinish}
            </Button>
          )}
          <Button variant="ghost" className="h-9" onClick={onSkip}>
            {linked ? a.later : t.newProject.without}
          </Button>
        </div>
      </div>
    </>
  );
}

/** The end of every path. `checks`: those that passed, when GitHub was just checked. */
export function Ready({ name, checks, onOpen }: { name: string; checks: Check[] | null; onOpen: () => void }) {
  const a = t.addSteps;
  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
      <h2 data-step-title tabIndex={-1} className="text-headline-md font-semibold wrap-anywhere outline-none">
        {a.ready(name)}
      </h2>
      <p className={HINT}>{a.readyText}</p>
      {checks && <Checks checks={checks} />}
      <Button className="h-9 self-start" onClick={onOpen}>
        {t.addProject.open}
      </Button>
    </div>
  );
}
