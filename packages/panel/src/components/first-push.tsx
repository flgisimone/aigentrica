// F177-07: «Check and create» done by the panel (docs/f177-design.md §2): what would be created and sent, the confirmation,
// how far it got after a stop and how to go on. The server reads everything again before it acts; here only its answers.
import { CircleAlertIcon, CircleCheckIcon, CircleIcon, CircleXIcon, GlobeIcon, LockIcon, SendIcon, TriangleAlertIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { FirstPush, Stop } from "../../../mcp/src/first-push.ts";
import { CopyCommand } from "@/components/add-commands";
import { Inline } from "@/components/common";
import { OFF } from "@/components/form-parts";
import { pairFirst } from "@/components/terminals";
import { toast } from "@/components/toaster";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { postExact } from "@/lib/api";
import { t } from "@/lib/i18n";
import { codeRepo, fileGroups, previewPath, pushActions, requestOf, type NewProjectForm } from "@/lib/new-project";
import { termHeaders, termStatus } from "@/lib/terminal";
import { cn } from "@/lib/utils";

const DETAILS = "-my-1 cursor-pointer rounded-sm py-1 underline-offset-3 hover:underline";

export function PublicWarning({ id, unknown = false }: { id?: string; unknown?: boolean }) {
  return (
    <Alert id={id} role="none" className="border-warn/50">
      <TriangleAlertIcon aria-hidden className="text-warn" />
      <AlertTitle>{t.newProject.publicTitle}</AlertTitle>
      <AlertDescription>
        {unknown && `${t.firstPush.unknownText} `}
        {t.newProject.publicText}
      </AlertDescription>
    </Alert>
  );
}

/**
 * The server's answer for this form, asked when the step opens and when `ahead` says that a command run in a terminal went
 * further. `acting`: true while the panel creates and sends, when a half-made folder must not be read as someone else's.
 */
export function useFirstPush(form: NewProjectForm, ahead: (view: FirstPush) => boolean, acting: (on: boolean) => void) {
  const [answer, setAnswer] = useState<{ key: string; view: FirstPush } | null>(null);
  const [problem, setProblem] = useState("");
  const [unpaired, setUnpaired] = useState(false);
  const [busy, setBusy] = useState<"" | "look" | "send" | "local">("look");
  const key = JSON.stringify(requestOf(form));
  const live = useRef(key);
  // Two clicks can come before the button is drawn disabled: the second would find its approval used.
  const going = useRef(false);
  useEffect(() => {
    live.current = key;
    return () => void (live.current = "");
  }, [key]);

  /** The view, or null with the reason shown. */
  const ask = useCallback(
    async (path: "prepare" | "approve", body: unknown): Promise<FirstPush | null> => {
      const reply = await postExact(`/api/new-project/${path}`, body, termHeaders());
      if (live.current !== key) return null;
      setUnpaired(reply.status === 403);
      if (reply.status === 200) {
        const view = reply.json as FirstPush;
        setAnswer({ key, view });
        return view;
      }
      const errors = reply.status === 422 ? Object.values((reply.json as { errors: Record<string, string> }).errors).join(" ") : "";
      if (reply.status !== 403) setProblem(errors || (reply.status !== 0 && reply.text) || t.steps.noAnswer);
      return null;
    },
    [key],
  );
  const read = useCallback(
    async (status: Awaited<ReturnType<typeof termStatus>>): Promise<FirstPush | null> => {
      if (live.current !== key) return null;
      let found: FirstPush | null = null;
      // An unpaired page gets the way to pair, not a refusal.
      if (status && !status.off && status.supported && !status.paired) setUnpaired(true);
      else found = await ask("prepare", JSON.parse(key));
      if (live.current === key) setBusy("");
      return found;
    },
    [ask, key],
  );
  const recheck = () => {
    setBusy("look");
    setProblem("");
    return termStatus().then(read);
  };

  const view = answer?.key === key ? answer.view : null;
  const behind = view !== null && ahead(view);
  useEffect(() => void termStatus().then(read), [read]);
  useEffect(() => {
    if (!behind) return;
    void termStatus().then((status) => {
      // What stopped here before is no longer how things are.
      setProblem("");
      return read(status);
    });
  }, [behind, read]);

  const act = async (send: boolean): Promise<FirstPush | null> => {
    if (going.current || !view?.approval) return null;
    going.current = true;
    setBusy(send ? "send" : "local");
    setProblem("");
    acting(true);
    const end = await ask("approve", { approval: view.approval, send });
    acting(false);
    going.current = false;
    if (live.current !== key) return null;
    // The approval is used: what there is now, under the reason, to confirm again.
    if (end) setBusy("");
    else await read(await termStatus());
    return end;
  };
  return { view, problem, unpaired, busy, recheck, act };
}

function Summary({ form, view }: { form: NewProjectForm; view: FirstPush | null }) {
  const p = t.firstPush;
  const a = t.addSteps;
  const visibility = view?.visibility ?? form.visibility;
  return (
    <dl className="grid gap-x-4 gap-y-1 text-body-sm sm:grid-cols-[auto_1fr] sm:items-baseline">
      <dt className="font-medium">{t.addProject.folder}</dt>
      <dd className="font-mono break-all">{view?.root ?? previewPath(form)}</dd>
      <dt className="font-medium">{a.repository}</dt>
      <dd className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {form.github ? (
          <>
            <span className="font-mono wrap-anywhere">{`${form.owner}/${codeRepo(form)}`}</span>
            <Badge variant="outline" className={cn(visibility !== "private" && "border-warn/50")}>
              {visibility === "private" ? <LockIcon aria-hidden /> : visibility === "public" ? <GlobeIcon aria-hidden /> : <CircleAlertIcon aria-hidden />}
              {visibility === "private" ? t.newProject.private : visibility === "public" ? t.newProject.public : p.unknown}
            </Badge>
            {view?.sendable && !view.done.includes("main") && <Badge variant="outline">{p.empty}</Badge>}
          </>
        ) : (
          a.local
        )}
      </dd>
      {view && view.authors.length > 0 && (
        <>
          <dt className="font-medium">{p.author}</dt>
          <dd>
            {view.authors.map((author) => (
              <span key={author} className="block wrap-anywhere">
                {author}
              </span>
            ))}
          </dd>
        </>
      )}
      {view?.message && (
        <>
          <dt className="font-medium">{p.message}</dt>
          <dd>
            <div className="max-h-60 overflow-y-auto whitespace-pre-wrap wrap-anywhere" tabIndex={0} role="region" aria-label={p.message}>
              {view.message}
            </div>
          </dd>
        </>
      )}
      <dt className="font-medium">{t.newProject.lang}</dt>
      <dd>{t.langNames[form.lang]}</dd>
      {view?.rules && (
        <>
          <dt className="font-medium">{a.rules}</dt>
          <dd>
            {a.rulesText}
            <details>
              <summary className={DETAILS}>{p.readRules}</summary>
              <div className="mt-1 max-h-60 overflow-y-auto rounded-md border bg-background px-2.5 py-2 whitespace-pre-wrap wrap-anywhere" tabIndex={0} role="region" aria-label={a.rules}>
                {view.rules}
              </div>
            </details>
          </dd>
        </>
      )}
    </dl>
  );
}

function Files({ files }: { files: string[] }) {
  const { top, folders } = fileGroups(files);
  return (
    <div className="flex flex-col gap-1 text-body-sm">
      <h3 className="font-medium">{t.firstPush.files(files.length)}</h3>
      <ul className="flex flex-col font-mono text-mono-sm">
        {top.length > 0 && <li className="py-1 wrap-anywhere">{top.join(", ")}</li>}
        {folders.map(({ name, paths }) => (
          <li key={name} className="py-1">
            {paths.length === 1 ? (
              <span className="wrap-anywhere">{paths[0]}</span>
            ) : (
              <details>
                <summary className={DETAILS}>
                  {name}/ <span className="font-sans text-muted-foreground">{t.firstPush.count(paths.length)}</span>
                </summary>
                <ul className="mt-1 max-h-60 overflow-y-auto rounded-md border bg-background px-2.5 py-2" tabIndex={0} aria-label={`${name}/`}>
                  {paths.map((path) => (
                    <li key={path} className="wrap-anywhere">
                      {path}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

const MARK = { done: <CircleCheckIcon aria-hidden className="size-4 shrink-0 text-ok" />, stopped: <CircleXIcon aria-hidden className="size-4 shrink-0 text-destructive" />, left: <CircleIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" /> };

/** What is done and what is not, in words too: the marks alone say nothing to a screen reader. */
function Progress({ view }: { view: FirstPush }) {
  const p = t.firstPush;
  const { done, files } = view;
  const rows: [keyof typeof MARK, string][] = [
    ["done", files.length > 0 ? p.madeFiles(files.length) : p.madeFolder],
    done.includes("commit") ? ["done", p.commit] : ["stopped", p.noCommit],
  ];
  let stopped = !done.includes("commit");
  for (const branch of ["main", "develop"] as const) {
    if (done.includes(branch)) rows.push(["done", p.branchSent(branch)]);
    else {
      rows.push(stopped ? ["left", p.branchLeft(branch)] : ["stopped", p.branchStopped(branch)]);
      stopped = true;
    }
  }
  return (
    <ul className="flex flex-col gap-1.5 text-body-sm">
      {rows.map(([mark, text]) => (
        <li key={text} className="flex gap-2">
          {MARK[mark]}
          {text}
        </li>
      ))}
    </ul>
  );
}

/** The command that fixes the stop, where one does. */
function fixCommand(stopped: Stop, repo: string, visibility: string): string {
  if (stopped === "auth") return "gh auth login -h github.com";
  if (stopped === "workflow") return "gh auth refresh -h github.com -s workflow";
  // `owner/name` was checked by the server: letters, digits and . _ - only.
  return stopped === "notFound" ? `gh repo create github.com/${repo} --${visibility}` : "";
}

/** Why it is not on GitHub, what is already done and the way on. */
function Stopped({ form, view, stopped }: { form: NewProjectForm; view: FirstPush; stopped: Stop }) {
  const p = t.firstPush;
  const { title, fix } = p.stops[stopped];
  const made = view.done.includes("files");
  const repo = `${form.owner}/${codeRepo(form)}`;
  const command = fixCommand(stopped, repo, form.visibility);
  return (
    <>
      <Alert variant="destructive">
        <CircleAlertIcon aria-hidden />
        <AlertTitle>{made ? p.stopped(title) : p.notYet(title)}</AlertTitle>
        <AlertDescription>{made ? p.safe : p.nothing}</AlertDescription>
      </Alert>
      {made && <Progress view={view} />}
      <div className="flex flex-col gap-2 text-body-sm">
        <p>
          <Inline text={fix} />
        </p>
        {command && <CopyCommand key={command} label={title} line={command} />}
        {stopped === "notFound" && (
          <a href={`https://github.com/new?${new URLSearchParams({ owner: form.owner, name: codeRepo(form), visibility: form.visibility })}`} target="_blank" rel="noreferrer" className="inline-block min-h-6 self-start underline underline-offset-3">
            {p.onGitHub}
            <span className="sr-only"> {t.app.newTab}</span>
          </a>
        )}
      </div>
    </>
  );
}

function Pair({ onPaired }: { onPaired: () => void }) {
  const p = t.firstPush;
  return (
    <div className="flex flex-col items-start gap-2 text-body-sm">
      <p>{p.pairText}</p>
      <Button className="h-9" onClick={() => void pairFirst(onPaired, "project")}>
        {p.pair}
      </Button>
    </div>
  );
}

/** Why the files cannot be created or sent, if there is a reason. */
function Notice({ form, view }: { form: NewProjectForm; view: FirstPush }) {
  const { stopped, done } = view;
  if (!stopped) return null;
  if (stopped === "taken") return <p className="text-body-sm">{t.steps.taken}</p>;
  if (form.github) return <Stopped form={form} view={view} stopped={stopped} />;
  const here: Partial<Record<Stop, string>> = done.includes("files") ? {} : t.firstPush.here;
  return (
    <p className="text-body-sm">
      <Inline text={here[stopped] ?? t.firstPush.stops[stopped].fix} />
    </p>
  );
}

type Busy = ReturnType<typeof useFirstPush>["busy"];

function Actions({ github, view, busy, offline, run, onRecheck, onSkip, onAsExisting }: { github: boolean; view: FirstPush | null; busy: Busy; offline: boolean; run: (send: boolean) => void; onRecheck: () => void; onSkip: () => void; onAsExisting: (root: string) => void }) {
  const p = t.firstPush;
  const { main, here, skip, existing } = pushActions(view, github);
  const made = view?.done.includes("files") ?? false;
  const labels = {
    send: made ? (view?.stopped ? p.resume : p.send) : p.createSend,
    create: p.create,
    recheck: t.steps.recheck,
  };
  const waiting: Record<Exclude<Busy, "">, string> = { send: made ? p.sending : p.working, local: p.creating, look: p.looking };
  const click = { send: () => run(true), create: () => run(false), recheck: onRecheck }[main];
  // The one pressed says what it is doing; «create on this computer only» is not the main one.
  const mine = busy !== "" && (busy !== "local" || main === "create");
  return (
    <div className="flex flex-wrap items-center gap-2">
      {existing && view && (
        <Button className="h-9" onClick={() => onAsExisting(view.root)}>
          {t.steps.addExisting}
        </Button>
      )}
      <Button variant={existing ? "outline" : "default"} focusableWhenDisabled disabled={busy !== "" || offline} className={cn(OFF, "h-9")} onClick={click}>
        {mine ? <Spinner aria-hidden /> : main === "send" && <SendIcon aria-hidden />}
        {mine ? waiting[busy] : labels[main]}
      </Button>
      {here && (
        <Button variant="outline" focusableWhenDisabled disabled={busy !== "" || offline} className={cn(OFF, "h-9")} onClick={() => run(false)}>
          {busy === "local" && <Spinner aria-hidden />}
          {busy === "local" ? p.creating : p.createHere}
        </Button>
      )}
      {skip && (
        <Button variant="ghost" focusableWhenDisabled disabled={busy === "send"} className={cn(OFF, "h-9")} onClick={onSkip}>
          {t.newProject.without}
        </Button>
      )}
    </div>
  );
}

/** The commands to copy, which stay the other way; open at once where they are the only one. */
function Manual({ only, children }: { only: boolean; children: ReactNode }) {
  const [chosen, choose] = useState<boolean | null>(null);
  const shown = chosen ?? only;
  return (
    <>
      <Button variant="ghost" aria-expanded={shown} className="-ml-2.5 h-9 self-start" onClick={() => choose(!shown)}>
        {shown ? t.firstPush.hideCommands : t.firstPush.showCommands}
      </Button>
      {shown && children}
    </>
  );
}

/** The step's content; `children`: the commands to copy. */
export function FirstPushStep({ form, state, offline, onDone, onHere, onSkip, onAsExisting, children }: { form: NewProjectForm; state: ReturnType<typeof useFirstPush>; offline: boolean; onDone: () => void; onHere: () => void; onSkip: () => void; onAsExisting: (root: string) => void; children: ReactNode }) {
  const p = t.firstPush;
  const { view, problem, unpaired, busy, recheck, act } = state;
  const { github } = form;

  /** Stopped for the same reason, nothing on the page changes: it says so. */
  const still = (now: FirstPush | null) => {
    if (!github || !now?.stopped || now.stopped !== view?.stopped || now.stopped === "taken") return;
    const { title } = p.stops[now.stopped];
    toast(now.done.includes("files") ? p.stopped(title) : p.notYet(title));
  };
  const run = async (send: boolean) => {
    const end = await act(send);
    still(end);
    if (!end?.done.includes(send ? "develop" : "files")) return;
    toast(send ? p.sent(end.files.length) : p.created(end.files.length));
    if (github && !send) onHere();
    else onDone();
  };

  const risky = github && (view?.visibility ?? form.visibility) !== "private";
  const reviewed = view !== null && view.files.length > 0 && !(view.stopped && view.done.includes("files"));
  return (
    <>
      {unpaired ? (
        <Pair onPaired={() => void recheck().then(() => requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-step-title]")?.focus()))} />
      ) : (
        <>
          <Summary form={form} view={view} />
          {risky && <PublicWarning unknown={view?.visibility === "unknown"} />}
          {problem && (
            <Alert variant="destructive">
              <CircleAlertIcon aria-hidden />
              <AlertDescription className="wrap-anywhere">{problem}</AlertDescription>
            </Alert>
          )}
          {view && <Notice form={form} view={view} />}
          {reviewed && <Files files={view.files} />}
          <Actions github={github} view={view} busy={busy} offline={offline} run={(send) => void run(send)} onRecheck={() => void recheck().then(still)} onSkip={onSkip} onAsExisting={onAsExisting} />
        </>
      )}
      <Manual only={view?.stopped === "changed" || view?.stopped === "filled"}>{children}</Manual>
    </>
  );
}
