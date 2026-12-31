// «Save token» in System (F142-08, plan «Salva token dal pannello»): the presence and expiry of the read and write
// tokens, and a Dialog that saves one in the system keychain through POST /api/github/token. A token already there is
// replaced only after a confirmation that shows its expiry (R3). After saving, the permissions on the registry's
// repositories and doctor's GitHub checks, in the server's language. Since F142-09 the rest of the setup without a shell
// (plan «Collegamento GitHub dal pannello»): «Link» and «Unlink» the repositories as `projects github`, «Remove» a token
// as `token remove`, «Check» as doctor's GitHub items; each change after a confirmation in the page. Since F166-07 one
// token per owner: every row names whose token it is, and «All saved tokens» lists them with the common ones
// (aigentrica-state docs/f166-design.md §3). The forms themselves are in github-parts.tsx (F177-06).
import { CircleAlertIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "@/components/toaster";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useResource } from "@/hooks/use-panel";
import { NoKeychain } from "@/components/no-keychain";
import { Inline } from "@/components/common";
import { OFF } from "@/components/form-parts";
import { Checks, LinkFields, LinkOutcome, same, TokenFields, TokenGuide, TokenResult, useLinkForm, useTokenForm, type Check, type Owner, type Token, type Tokens, type TokenStatus, type Tool } from "@/components/github-parts";
import { usePanelContext } from "@/components/panel-context";
import { getJson, post } from "@/lib/api";
import { currentProject, href } from "@/lib/route";
import { day, list, t } from "@/lib/i18n";

export type { TokenStatus };

const TOOLS: readonly Tool[] = ["github", "github.write"];

/** The version of the first release with one token per owner: an earlier one finds only the common tokens. */
const OWNERS_SINCE = "2.22.0";

/** «Read token of acme», «Common read token»: whose token a row, a title or a notice is about. */
const nameOf = (tool: Tool, token: Token, owner: string | null) => t.ghToken.name(tool, token.own ? owner : null);

/** What a row says of the token in use, and whether it needs the user (F166 K3: an unusable own token has no substitute). */
function stateOf(tool: Tool, token: Token, owner: string | null, refused: boolean): { text: string; warn: boolean } {
  const g = t.ghToken;
  const { present, own, expired } = token;
  const expires = token.expires && day(token.expires);
  if (!present) return { text: g.absent, warn: false };
  if (own && refused) return { text: g.refused, warn: true };
  if (owner === null) return { text: g.present(expires), warn: false };
  if (expired && expires) return { text: own ? g.expired(tool, expires) : g.commonExpired(tool, expires), warn: true };
  return { text: own ? g.present(expires) : g.common(expires), warn: false };
}

/** Deletes the tokens an owner has of their own; false if one stays. */
async function dropTokens({ owner, tools }: Owner): Promise<boolean> {
  let all = true;
  for (const tool of TOOLS) if (tools[tool].own && (await post("/api/github/token/remove", { tool, owner })).status !== 200) all = false;
  return all;
}
const removeCommands = ({ owner, tools }: Owner) => TOOLS.filter((tool) => tools[tool].own).map((tool) => `aigentrica-mcp token remove ${tool} --owner ${owner}`).join("; ");

/** «Also delete acme's tokens»: off until the user ticks it. */
function DropBox({ owner, checked, onChange }: { owner: string; checked: boolean; onChange: (on: boolean) => void }) {
  const g = t.ghToken;
  return (
    <div className="flex items-start gap-2.5">
      <Checkbox id="gh-drop" aria-describedby="gh-drop-help" checked={checked} onCheckedChange={(on) => onChange(on)} className="mt-0.5" />
      <div className="flex min-w-0 flex-col gap-0.5">
        <FieldLabel htmlFor="gh-drop">{g.dropTokens(owner)}</FieldLabel>
        <p id="gh-drop-help" className="text-body-sm text-muted-foreground">
          {g.dropTokensHelp}
        </p>
      </div>
    </div>
  );
}

function SaveDialog({ project, tool, status, open, onOpenChange: change, onSaved }: { project: string; tool: Tool; status: TokenStatus; open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void }) {
  const g = t.ghToken;
  const form = useTokenForm({ project, tool, status, onSaved });
  const { owner, name, projects, saved, saving } = form;
  const [first, setFirst] = useState<"replace" | "form">(form.present ? "replace" : "form");
  const step = saved ? "done" : first;
  const title = useRef<HTMLHeadingElement>(null);
  // The owner changed under the dialog: the card behind it is read again, but only once it closes.
  const onOpenChange = (next: boolean) => {
    change(next);
    if (!next && form.failed === "ownerChanged") onSaved();
  };

  // A new step moves the focus to its title, as in Stitch's activation.
  useEffect(() => {
    if (open) title.current?.focus();
  }, [open, step]);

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
              {head(g.replaceTitle(g.inText(name)))}
              <DialogDescription className="text-body-md">{g.replaceText(status.tools[tool].expires && day(status.tools[tool].expires))}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                {g.cancel}
              </Button>
              <Button onClick={() => setFirst("form")}>{g.replace}</Button>
            </DialogFooter>
          </>
        )}
        {step === "form" && (
          <form onSubmit={(event) => void form.submit(event)} className="grid gap-4" noValidate>
            <DialogHeader>
              {head(g.saveTitle(g.inText(name)))}
              <DialogDescription className="text-body-md">{owner ? g.privacyOwner(owner, list(projects.map((p) => p.name))) : g.privacy}</DialogDescription>
            </DialogHeader>
            <TokenGuide form={form} />
            <TokenFields form={form} base="gh" />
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
              {head(g.savedTitle(name))}
              <DialogDescription className="text-body-md">{g.savedText(day(saved.expires), saved.permissions.length > 0, saved.checks.length > 0)}</DialogDescription>
            </DialogHeader>
            <TokenResult saved={saved} />
            <DialogFooter>
              <Button onClick={() => onOpenChange(false)}>{t.close}</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * «Link» (F142-09 L1, L3): the repositories, then a confirmation that says where the tasks and findings will go, whether
 * that repository is private and what stays in the one before. A public one is not linked (C3). `last`: the owner left
 * without projects by a change to another one, with tokens of their own to delete or leave (F166-07).
 */
function LinkDialog({ project, projectName, repos, origin, last, open, onOpenChange, onDone }: { project: string; projectName: string; repos: TokenStatus["repos"]; origin: string | null; last: Owner | null; open: boolean; onOpenChange: (open: boolean) => void; onDone: () => void }) {
  const g = t.ghToken;
  const [drop, setDrop] = useState(false);
  const leavingFor = (state: string) => (last !== null && !same(state.split("/")[0]!, last.owner) ? last : null);
  const form = useLinkForm({
    project,
    projectName,
    repos,
    start: origin ? { code: origin, state: "", separate: false } : undefined,
    onLinked: async (state) => {
      const left = leavingFor(state);
      if (left && drop && !(await dropTokens(left))) toast(g.tokensLeft(left.owner, removeCommands(left)));
      onOpenChange(false);
      onDone();
    },
  });
  const { step, state, found, failed, busy } = form;
  const leaving = leavingFor(state);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (open) title.current?.focus();
  }, [open, step]);
  const isPublic = found?.visibility === "public";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" initialFocus={title}>
        {step === "form" ? (
          <form onSubmit={(event) => void form.next(event)} className="grid gap-4" noValidate>
            <DialogHeader>
              <DialogTitle ref={title} tabIndex={-1} className="outline-none">
                {g.linkTitle(projectName)}
              </DialogTitle>
              <DialogDescription className="text-body-md">{g.linkText}</DialogDescription>
            </DialogHeader>
            <LinkFields form={form} />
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
                {isPublic ? g.publicRepoTitle : g.linkConfirmTitle}
              </DialogTitle>
              {!isPublic && (
                <DialogDescription className="text-body-md wrap-anywhere">
                  <Inline text={g.linkConfirm(projectName, state)} />
                </DialogDescription>
              )}
            </DialogHeader>
            <div role="status" className="grid gap-2">
              <LinkOutcome repo={state} found={found} />
            </div>
            {leaving && !isPublic && <DropBox owner={leaving.owner} checked={drop} onChange={setDrop} />}
            {failed && (
              <p role="alert" className="text-body-md text-destructive">
                {g.linkFailed(failed)}
              </p>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={form.back} disabled={busy}>
                {g.back}
              </Button>
              {!isPublic && (
                <Button onClick={() => void form.link()} focusableWhenDisabled disabled={busy || !found} className={OFF}>
                  {busy && <Spinner aria-hidden />}
                  {g.link}
                </Button>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

const HEAD = "gh-tokens-head";
/** «Change in GitHub» of the project's settings leads here (F170). */
export const focusGitHub = () => document.getElementById(HEAD)?.focus();

/**
 * A change confirmed in the page (F142-09 L3): «Unlink» and «Remove» say what they change before doing it. `last`: the
 * owner left without projects, whose tokens can go too. Once done, the button that opened it may be gone with its row:
 * the focus goes to the card's title.
 */
function Confirm({ open, onOpenChange, title: heading, text, action, last = null, run }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; text: string; action: string; last?: Owner | null; run: (drop: boolean) => Promise<string | null> }) {
  const g = t.ghToken;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [drop, setDrop] = useState(false);
  const done = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" initialFocus={title} finalFocus={() => (done.current && document.getElementById(HEAD)) || true}>
        <DialogHeader>
          <DialogTitle ref={title} tabIndex={-1} className="outline-none">
            {heading}
          </DialogTitle>
          <DialogDescription className="text-body-md">{text}</DialogDescription>
        </DialogHeader>
        {last && <DropBox owner={last.owner} checked={drop} onChange={setDrop} />}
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
              const error = await run(drop);
              setBusy(false);
              if (error) return setFailed(error);
              done.current = true;
              onOpenChange(false);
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

/** «All saved tokens»: every owner of the registry with their projects, and the common tokens; only with an owner's token. */
function AllTokens({ owners, common }: { owners: Owner[]; common: Tokens }) {
  const g = t.ghToken;
  const cell = (token: Token, own: boolean) => {
    const expires = token.expires && day(token.expires);
    if (!token.present) return <span className="text-muted-foreground">{g.absent}</span>;
    if (!own) return <span className="text-muted-foreground">{g.usesCommon}</span>;
    if (token.expired && expires) return <span className="text-destructive">{g.expiredOn(expires)}</span>;
    return expires ?? g.noExpiry;
  };
  return (
    <section aria-labelledby="gh-all" className="grid gap-1">
      <h3 id="gh-all" className="text-title-md font-medium">
        {g.allHead}
      </h3>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{g.allCols.owner}</TableHead>
            <TableHead>{g.allCols.projects}</TableHead>
            {TOOLS.map((tool) => (
              <TableHead key={tool}>{g.allCols[tool]}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {owners.map(({ owner, projects, tools }) => (
            <TableRow key={owner}>
              <TableHead scope="row" className="font-mono font-normal">
                {owner}
              </TableHead>
              <TableCell className="whitespace-normal">
                {projects.map(({ id, name }, i) => (
                  <span key={id}>
                    {i > 0 && ", "}
                    <a href={href("system", "", { project: id })} className="underline underline-offset-4">
                      {name}
                    </a>
                  </span>
                ))}
              </TableCell>
              {TOOLS.map((tool) => (
                <TableCell key={tool}>{cell(tools[tool], tools[tool].own)}</TableCell>
              ))}
            </TableRow>
          ))}
          <TableRow>
            <TableHead scope="row" className="font-normal">
              {g.allCommon}
            </TableHead>
            <TableCell className="whitespace-normal text-muted-foreground">{g.allCommonProjects}</TableCell>
            {TOOLS.map((tool) => (
              <TableCell key={tool}>{cell(common[tool], true)}</TableCell>
            ))}
          </TableRow>
        </TableBody>
      </Table>
    </section>
  );
}

/** Every owner of the registry has both tokens, so no project uses the common ones still there. */
const commonUseless = ({ owners, common }: TokenStatus) => owners.length > 0 && owners.every(({ tools }) => TOOLS.every((tool) => tools[tool].own)) && TOOLS.some((tool) => common[tool].present);

/** This project's owner, if no other project has them and they have tokens of their own (S8). */
function lastOwner({ owner, owners }: TokenStatus): Owner | null {
  const mine = owners.find((each) => each.owner === owner);
  return mine?.projects.length === 1 && TOOLS.some((tool) => mine.tools[tool].own) ? mine : null;
}

/** What happens to the projects once the token this project uses is gone. */
function afterwards({ tools, common, owner, owners }: TokenStatus, tool: Tool): string {
  const g = t.ghToken;
  if (owner !== null && tools[tool].own) return g.afterOwn(tool, owner, common[tool].present);
  const users = owners.filter((each) => !each.tools[tool].own).flatMap(({ projects }) => projects.map((p) => p.name));
  return users.length > 0 ? g.afterCommon(tool, list(users)) : "";
}

function TokenRow({ tool, token, owner, refused, onRemove, onSave }: { tool: Tool; token: Token; owner: string | null; refused: boolean; onRemove: () => void; onSave: () => void }) {
  const g = t.ghToken;
  const { text, warn } = stateOf(tool, token, owner, refused);
  // Saving writes the owner's token: the common one in use is not replaced by it.
  const replaces = token.present && (token.own || owner === null);
  const id = tool === "github" ? "gh-row-read" : "gh-row-write";
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div className="min-w-0 max-w-prose">
        <p id={id} className="text-body-md font-medium wrap-anywhere">
          {g.name(tool, owner)}
        </p>
        <p className={`text-body-md ${warn ? "" : "text-muted-foreground"}`}>
          {warn && <CircleAlertIcon aria-hidden className="mr-1.5 inline size-4 align-[-3px] text-warn" />}
          {text}
        </p>
      </div>
      <div className="flex min-w-0 flex-wrap gap-2">
        {token.present && (
          <Button variant="ghost" size="sm" aria-describedby={id} onClick={onRemove}>
            {g.remove}
          </Button>
        )}
        <Button variant={token.present ? "outline" : "default"} size="sm" aria-describedby={id} onClick={onSave} className="h-auto min-h-7 max-w-full shrink py-1 text-left whitespace-normal wrap-anywhere">
          {replaces ? g.replaceButton : g.saveButton(owner)}
        </Button>
      </div>
    </li>
  );
}

type Checked = Check[] | "busy" | "failed" | null;

/** «Check» and its outcome. */
function CheckNow({ checks, onCheck }: { checks: Checked; onCheck: () => void }) {
  const g = t.ghToken;
  return (
    <div className="grid gap-2">
      <div>
        <Button variant="outline" size="sm" onClick={onCheck} disabled={checks === "busy"}>
          {checks === "busy" && <Spinner aria-hidden />}
          {g.check}
        </Button>
      </div>
      <div aria-live="polite">
        {checks === "failed" && <p className="text-body-md text-destructive">{g.checkFailed}</p>}
        {Array.isArray(checks) && (checks.length > 0 ? <Checks checks={checks} /> : <p className="text-body-md text-muted-foreground">{g.noChecks}</p>)}
      </div>
    </div>
  );
}

/** The GitHub card of System: the project's repositories, one row per token, «Check»; each change after a confirmation. */
export function GitHubTokens() {
  const g = t.ghToken;
  const { state, refresh, route } = usePanelContext();
  const status = useResource<TokenStatus>("/api/github/token", true);
  // F171: «Go to System › GitHub» of the Plan leads here, once the card has its place; not again when the tokens are
  // read after a change (MIRFAK-171-01).
  const asked = route.params.get("github") === "1";
  const ready = status.data !== null || status.failed;
  useEffect(() => {
    if (asked && ready) focusGitHub();
  }, [asked, ready]);
  // The Dialogs stay mounted, so they close with their animation; a new opening is a new component (round).
  const [tool, setTool] = useState<Tool>("github");
  const [dialog, setDialog] = useState<"save" | "link" | "unlink" | "remove" | "common" | null>(null);
  const [round, setRound] = useState(0);
  const [checks, setChecks] = useState<Checked>(null);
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
  const refused = Array.isArray(checks) && checks.some((c) => c.refused);
  // After a change of the tokens the last «Check» is no longer about them.
  const changed = () => {
    status.reload();
    void refresh(); // F170 (C11): the state of the new repository, at once
    setChecks(null);
  };
  const owner = data?.owner ?? null;
  const last = data && lastOwner(data);
  const failure = (reply: { status: number; json: unknown }) => g.changeFailed((reply.json as { reason?: string } | null)?.reason ?? (reply.status === 0 ? "offline" : "failed"));

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>
          <h2 id={HEAD} tabIndex={-1} className="text-headline-md font-semibold outline-none">
            {g.head}
          </h2>
        </CardTitle>
        <CardDescription>{g.hint}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {!data ? (
          <p className="text-body-md text-muted-foreground">{status.failed ? g.unreadable : g.loading}</p>
        ) : (
          <>
            <ul className="divide-y">
              <li className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="text-body-md font-medium wrap-anywhere">{g.reposHead(project)}</p>
                  <p className="text-body-md text-muted-foreground break-all">{data.repos ? g.repos(data.repos.state, data.repos.code) : g.notLinked}</p>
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
              </li>
              {data.keychain &&
                TOOLS.map((each) => (
                  <TokenRow key={each} tool={each} token={data.tools[each]} owner={owner} refused={each === "github" && refused} onRemove={() => show("remove", each)} onSave={() => show("save", each)} />
                ))}
            </ul>
            {!data.keychain && (
              <Alert>
                <CircleAlertIcon aria-hidden className="text-warn" />
                <AlertDescription className="text-body-md text-foreground">{g.noKeychain}</AlertDescription>
              </Alert>
            )}
            {!data.keychain && data.repos && <NoKeychain actionsOnly />}
            {data.keychain && !data.asks && <p className="text-body-md text-warn">{g.noSecondGesture}</p>}
            {data.repos && <CheckNow checks={checks} onCheck={() => void check()} />}
            {data.keychain && data.owners.some(({ tools }) => TOOLS.some((each) => tools[each].own)) && <AllTokens owners={data.owners} common={data.common} />}
            {commonUseless(data) && (
              <Alert className="flex flex-wrap items-center justify-between gap-3">
                <AlertDescription className="text-body-md text-foreground">{g.useless}</AlertDescription>
                <Button variant="outline" size="sm" onClick={() => show("common")}>
                  {g.removeCommon}
                </Button>
              </Alert>
            )}
            {data.keychain && <SaveDialog key={`save-${round}`} project={id} tool={tool} status={data} open={dialog === "save"} onOpenChange={close} onSaved={changed} />}
            <LinkDialog key={`link-${round}`} project={id} projectName={project} repos={data.repos} origin={data.origin} last={last} open={dialog === "link"} onOpenChange={close} onDone={changed} />
            <Confirm
              key={`unlink-${round}`}
              open={dialog === "unlink"}
              onOpenChange={close}
              title={g.unlinkTitle(project)}
              text={last ? g.unlinkLastText : g.unlinkText}
              action={g.unlink}
              last={last}
              run={async (drop) => {
                const reply = await post("/api/github/link", { remove: true });
                if (reply.status !== 200) return failure(reply);
                toast(last && drop && !(await dropTokens(last)) ? g.tokensLeft(last.owner, removeCommands(last)) : g.unlinked(project));
                changed();
                return null;
              }}
            />
            <Confirm
              key={`remove-${round}`}
              open={dialog === "remove"}
              onOpenChange={close}
              title={g.removeTitle(g.inText(nameOf(tool, data.tools[tool], owner)))}
              text={[g.removeText, afterwards(data, tool)].filter(Boolean).join(" ")}
              action={g.remove}
              run={async () => {
                const reply = await post("/api/github/token/remove", data.tools[tool].own ? { tool, owner } : { tool });
                if (reply.status !== 200) return failure(reply);
                toast(g.removed(nameOf(tool, data.tools[tool], owner)));
                changed();
                return null;
              }}
            />
            <Confirm
              key={`common-${round}`}
              open={dialog === "common"}
              onOpenChange={close}
              title={g.removeCommonTitle}
              text={g.removeCommonText(OWNERS_SINCE)}
              action={g.removeCommon}
              run={async () => {
                const there = TOOLS.filter((each) => data.common[each].present);
                for (const [i, each] of there.entries()) {
                  const reply = await post("/api/github/token/remove", { tool: each });
                  if (reply.status === 200) continue;
                  if (i === 0) return failure(reply);
                  changed();
                  return g.commonHalf;
                }
                toast(g.commonRemoved);
                changed();
                return null;
              }}
            />
          </>
        )}
      </CardContent>
    </Card>
  );
}
