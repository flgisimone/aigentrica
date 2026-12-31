// «Add project» (F151-06, F177-06), a page of the Workspace, «#/workspace/add»: two tabs, in the address, each a list of
// guided steps (components/add-steps.tsx; which one is open, lib/add-steps.ts). What is written and confirmed lives in the
// draft (lib/add-draft.ts); what is on disk and on GitHub is always asked to the server, which alone reads it (S151-05).
import { useCallback, useEffect, useRef, useState } from "react";
import type { Common } from "../../../mcp/src/common-settings.ts";
import type { CloneProject } from "../../../mcp/src/new-project.ts";
import type { SettingsView } from "../../../mcp/src/settings-api.ts";
import { CopyCommand, OpenTerminal, ShellLine, useShell } from "@/components/add-commands";
import { GitHubStep, Ready } from "@/components/add-github";
import { AddSteps, userGoes, type StepView } from "@/components/add-steps";
import { Inline } from "@/components/common";
import { DevRoomAnnouncer, DevRoomStrip } from "@/components/devroom";
import { FieldError, HINT, ids, OFF, Status } from "@/components/form-parts";
import type { Check } from "@/components/github-parts";
import { CreateStep, NameFields, useCreation, useNewProject, WhereFields } from "@/components/new-project";
import { usePanelContext } from "@/components/panel-context";
import { adoptTerminals, NewProjectTerminals, pairFirst, useNewProjectTerminal } from "@/components/terminals";
import { toast } from "@/components/toaster";
import { Button } from "@/components/ui/button";
import { FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { usePolling } from "@/hooks/use-polling";
import { draft, drop, keep, setPreparing, unconfirm, useDraft, usePreparing } from "@/lib/add-draft";
import { isCreated, openStep, stepsOf, type AddPath, type Step } from "@/lib/add-steps";
import { getJson, post } from "@/lib/api";
import { t } from "@/lib/i18n";
import { codeRepo } from "@/lib/new-project";
import { href, navigate } from "@/lib/route";
import { termHeaders } from "@/lib/terminal";
import { cn } from "@/lib/utils";

interface Found {
  id: string;
  name: string;
  root: string;
  exists: boolean;
}

/** The folder's name, whatever the system of the path. */
const nameOf = (path: string) => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? "";
const focus = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());

/** A field with its error under it, read through aria-describedby (A151-02). */
function PathField({ id, label, hint, value, error, errorId = "add-project-error", onChange }: { id: string; label: string; hint: string; value: string; error: string; errorId?: string; onChange: (value: string) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={ids(error && errorId, `${id}-hint`)} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} className="font-mono" />
      <FieldError id={errorId} text={error || undefined} />
      <p id={`${id}-hint`} className={HINT}>
        {hint}
      </p>
    </div>
  );
}

function Submit({ busy, offline, label, waiting }: { busy: boolean; offline: boolean; label: string; waiting: string }) {
  return (
    <Button type="submit" focusableWhenDisabled disabled={busy || offline} className={cn(OFF, "h-9 self-start")}>
      {busy && <Spinner aria-hidden />}
      {busy ? waiting : label}
    </Button>
  );
}

/** The path written, checked by the server, then the real path it found, which is the only one registered. */
function useFolder() {
  const { path, confirmed, added, tab, where } = useDraft();
  const [found, setFound] = useState<Found | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const refuse = (text: string) => {
    setError(text);
    // «On GitHub» has no path field: the focus stays on «Add».
    if (draft().where !== "github") focus("add-project-path");
  };
  const ask = async <T,>(route: string, body: object): Promise<T | null> => {
    setBusy(true);
    setError("");
    const reply = await post(route, body);
    setBusy(false);
    if (reply.status === 200 && reply.json) return reply.json as T;
    refuse((reply.status !== 0 && reply.status !== 200 && reply.text) || t.addProject.noAnswer);
    return null;
  };
  const check = async () => {
    if (busy) return;
    if (!path.trim()) return refuse(t.addProject.empty);
    const folder = await ask<Found>("/api/projects/check", { path });
    // Written again while the answer was on its way: not followed.
    if (!folder || draft().path !== path) return;
    setFound(folder);
    if (folder.exists) return;
    userGoes();
    keep({ confirmed: [...unconfirm("source"), "source"] });
  };
  // Back on the page after a confirmation: the folder is checked again.
  const stale = tab === "existing" && where === "computer" && confirmed.includes("source") && !added && !found;
  useEffect(() => {
    if (stale) void post("/api/projects/check", { path: draft().path }).then((reply) => (reply.status === 200 && reply.json ? setFound(reply.json as Found) : keep({ confirmed: unconfirm("source") })));
  }, [stale]);
  /** Registers the real path, checked or downloaded; false: the reason is in `error`. */
  const register = async (root: string, name: string) => {
    if (busy) return false;
    const reply = await ask<{ id: string }>("/api/projects/register", { root });
    if (!reply) return false;
    userGoes();
    keep({ added: { id: reply.id, name } });
    return true;
  };
  return { path, found, error, busy, setError, check, register, forget: () => setFound(null) };
}

/** A repository to download: asked with `look` once, then every 2 seconds while the download step is open. */
function useClone(parent: string, shell: ReturnType<typeof useShell>) {
  const { repo, confirmed, tab, where, added } = useDraft();
  const [answer, setAnswer] = useState<CloneProject | null>(null);
  const [errors, setErrors] = useState<{ repo?: string; folder?: string }>({});
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const { know } = shell;

  const request = useCallback(
    async (name: string, look: boolean) => {
      const reply = await post("/api/projects/clone", { repo: name, folder: parent, shell: shell.shell, ...(look ? { look } : {}), project: undefined }, look ? termHeaders() : {});
      if (look && reply.status === 403) return "unpaired";
      if (reply.status === 200 && reply.json) {
        const value = reply.json as CloneProject;
        setErrors({});
        setProblem("");
        know(value.shells);
        return value;
      }
      if (reply.status === 422 && reply.json) {
        setErrors((reply.json as { errors: { repo?: string; folder?: string } }).errors);
        setProblem("");
        if (look) focus("add-project-repo");
      } else setProblem((reply.status !== 200 && reply.text) || t.steps.noAnswer);
      return null;
    },
    [parent, shell.shell, know],
  );
  const submit = async () => {
    if (busy) return;
    setBusy(true);
    // Emptied, so the same failure is said again.
    setProblem("");
    const value = await request(repo.trim(), true);
    setBusy(false);
    // Written again while the answer was on its way: not followed.
    if (draft().repo !== repo || !value) return;
    if (value === "unpaired") return void pairFirst(() => void submit(), "clone");
    setAnswer(value);
    keep({ repo: value.repo });
    // «empty», «registered» and «taken» stay on this step, which says what to do.
    if (value.contents !== "empty" && value.state !== "registered" && value.state !== "taken") {
      userGoes();
      keep({ confirmed: [...unconfirm("source"), "source"] });
    }
  };
  const waiting = tab === "existing" && where === "github" && confirmed.includes("source") && !added;
  const read = useCallback(
    async (live: () => boolean) => {
      if (!waiting) return;
      const value = await request(repo, false);
      if (value && value !== "unpaired" && live()) setAnswer((before) => ({ ...value, contents: before?.repo === value.repo ? before.contents : null }));
    },
    [waiting, repo, request],
  );
  const again = usePolling(read, 2000);
  const write = (value: string) => {
    keep({ repo: value });
    setAnswer(null);
    setErrors({});
    setProblem("");
  };
  return { repo, write, answer, errors, problem, busy, submit, again };
}

/** The address's tab, unless a project is added. With no project yet, most likely there is no folder either (F161-03 §2). */
function tabOf(kept: ReturnType<typeof useDraft>, asked: string | null, projects: number | undefined) {
  if (kept.added && kept.tab) return kept.tab;
  return asked === "new" || asked === "existing" ? asked : kept.tab || (projects === 0 ? "new" : "existing");
}

/** Adds the new project once it is registered; returns the folder being prepared, after telling the panel its id. */
function useFolderPrepared(tab: string, creation: ReturnType<typeof useCreation>, clone: CloneProject | null) {
  const { confirmed, where, added } = useDraft();
  const { refresh, adding } = usePanelContext();
  const registeredId = tab === "new" && confirmed.includes("where") && !added && creation.answer?.state === "registered" ? creation.answer.id : "";
  useEffect(() => {
    if (!registeredId) return;
    keep({ added: { id: registeredId, name: draft().form.name ?? "" } });
    void refresh();
  }, [registeredId, refresh]);

  // Only the folder being prepared, the new project or the download: never one of another project.
  const downloading = where === "github" && clone && (clone.state === "free" || clone.state === "cloning" || clone.state === "ready") ? clone.id : "";
  const folderId = adding ? (added?.id ?? (tab === "new" ? (creation.answer && creation.answer.state !== "taken" ? creation.answer.id : "") : downloading)) : "";
  useEffect(() => setPreparing(folderId), [folderId]);
  return usePreparing();
}

/** An answer that stops the step: its notice is the way on, until the field is written again. */
function stopOf(answer: ReturnType<typeof useClone>["answer"]) {
  const inTheWay = answer?.state === "registered" || answer?.state === "taken";
  return { inTheWay, stopped: inTheWay || answer?.contents === "empty" };
}

/** `asked`: opened from the guide; a shell already open shows it too. */
function TerminalRegion({ asked }: { asked: boolean }) {
  const { shell } = useNewProjectTerminal();
  const region = useRef<HTMLElement>(null);
  useEffect(() => {
    if (asked) region.current?.scrollIntoView({ block: "nearest" });
  }, [asked]);
  if (!asked && !shell) return null;
  return (
    <section ref={region} aria-label={t.term.tabs} className="flex h-80 flex-col overflow-hidden rounded-xl border bg-card">
      <NewProjectTerminals />
    </section>
  );
}

/** «Start again» mounts the guide anew, so nothing its hooks remember is left. */
export function AddProject() {
  const [round, setRound] = useState(0);
  return <Guide key={round} onRestart={() => setRound(round + 1)} />;
}

function Guide({ onRestart }: { onRestart: () => void }) {
  const { route, panel, refresh, offline } = usePanelContext();
  const kept = useDraft();
  const tab = tabOf(kept, route.params.get("tab"), panel?.projects.length);
  const [common, setCommon] = useState<Common | null>(null);
  useEffect(() => {
    void getJson<SettingsView>("/api/settings").then((view) => setCommon(view?.newProjects.values ?? null));
  }, []);
  // A project in the draft and no longer in the registry starts again; looked at once, at the return.
  const atReturn = useRef(panel?.projects);
  useEffect(() => {
    const { added } = draft();
    if (added && !atReturn.current?.some((p) => p.id === added.id)) drop();
  }, []);
  // The tab of the address is the draft's; each tab keeps its own steps.
  useEffect(() => {
    if (tab !== draft().tab) keep({ tab });
  }, [tab]);

  const [checks, setChecks] = useState<Check[] | null>(null);
  const [terminal, setTerminal] = useState(false);
  const shell = useShell();
  const folder = useFolder();
  const parent = kept.parent || common?.parent || "~";
  const [parentText, setParentText] = useState<string | null>(null);
  const clone = useClone(parent, shell);
  const created = useNewProject(common, userGoes);

  const { confirmed, added } = kept;
  const path: AddPath = tab === "new" ? (created.form.github ? "published" : "local") : kept.where === "github" ? "github" : "computer";
  const confirmedSource = confirmed.includes(tab === "new" ? "name" : "source");
  const confirmedWhere = confirmed.includes("where");
  const skipped = confirmed.includes("skipped");
  const githubClosed = skipped || confirmed.includes("github");
  const creation = useCreation(created.form, confirmedWhere, tab === "new" && confirmedSource && !githubClosed, shell);
  const open = openStep(path, {
    source: confirmedSource,
    where: confirmedWhere,
    cloned: clone.answer?.state === "ready",
    added: !!added,
    created: isCreated(path, creation.answer?.done ?? []),
    github: confirmed.includes("github"),
    skipped,
  });

  const preparing = useFolderPrepared(tab, creation, clone.answer);

  const restart = () => {
    drop();
    keep({ tab });
    onRestart();
    requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-step-title]")?.focus());
  };
  const openProject = (id: string) => {
    if (added) adoptTerminals(added.id, added.name);
    drop();
    void refresh();
    navigate(href("overview", "", { project: id }));
  };
  const change = (patch: Parameters<typeof keep>[0]) => {
    userGoes();
    keep(patch);
  };
  /** The folder is already there with something in it: the same path, on this computer. */
  const asExisting = (root: string) => {
    userGoes();
    // From the new project's tab its steps are given up.
    keep({ tab: "existing", where: "computer", path: root, confirmed: tab === "new" ? unconfirm("source", "name", "where") : unconfirm("source") });
    folder.forget();
    location.replace(href("workspace", "add", { tab: "existing" }));
    focus("add-project-path");
  };
  const asNew = ({ repo }: CloneProject) => {
    const [owner = "", name = ""] = repo.split("/");
    userGoes();
    keep({ tab: "new", confirmed: unconfirm("source", "name", "where"), form: { ...draft().form, name, owner, repo: name, folder: parent, github: true, exists: true } });
    location.replace(href("workspace", "add", { tab: "new" }));
    focus("new-project-name");
  };
  const add = async (name: string, root: string) => {
    if (await folder.register(root, name)) {
      toast(t.ws.added(name));
      void refresh();
    } else if (path === "computer") {
      // Changed, refused or not written: back to the path with the reason (F151-01 §1, step 6).
      folder.forget();
      change({ confirmed: unconfirm("source") });
      focus("add-project-path");
    }
  };
  const skipGitHub = () => change({ confirmed: [...unconfirm("github", "skipped"), "skipped"] });
  const onChecked = (result: Check[]) => {
    setChecks(result);
    change({ confirmed: [...unconfirm("github", "skipped"), "github"] });
  };

  const s = t.addSteps;
  const answer = clone.answer;
  const { inTheWay, stopped } = stopOf(answer);
  const summary = (name: string, root: string) => (
    <dl className="grid gap-x-4 gap-y-1 text-body-sm sm:grid-cols-[auto_1fr]">
      <dt className="font-medium">{t.addProject.project}</dt>
      <dd className="wrap-anywhere">{name}</dd>
      <dt className="font-medium">{t.addProject.folder}</dt>
      <dd className="font-mono break-all">{root}</dd>
    </dl>
  );
  const addContent = (name: string, root: string) => (
    <>
      <p className={HINT}>{t.addProject.confirmText}</p>
      {summary(name, root)}
      {folder.error && (
        <p id="add-project-error" role="alert" className="text-body-sm text-destructive">
          {folder.error}
        </p>
      )}
      <Button focusableWhenDisabled disabled={folder.busy || offline || !root} onClick={() => void add(name, root)} className={cn(OFF, "h-9 self-start")}>
        {folder.busy && <Spinner aria-hidden />}
        {folder.busy ? t.addProject.adding : t.addProject.add}
      </Button>
    </>
  );
  const existsNotice = (id: string, variant: "default" | "outline" = "default") => (
    <div className="flex flex-col items-start gap-2 text-body-sm">
      <p className="font-medium">{t.addProject.existsTitle}</p>
      <p>{t.addProject.existsText(panel?.projects.find((p) => p.id === id)?.name ?? "")}</p>
      <Button type="button" variant={variant} className="h-9" onClick={() => openProject(id)}>
        {t.addProject.open}
      </Button>
    </div>
  );

  const cloneProblem = clone.problem && (
    <p role="alert" className="text-body-sm text-destructive">
      {clone.problem}
    </p>
  );
  // The command and the wait are about an answer the last request did not confirm.
  const cloneFailed = !!(clone.errors.folder || clone.problem);

  // One function for each step: what it answered, how to change it, what it shows.
  const views: Record<Step, () => Pick<StepView, "answer" | "onChange" | "content" | "skipped"> & Partial<Pick<StepView, "done">>> = {
    folder: () => ({
      answer: folder.found?.root ?? kept.path,
      onChange: added ? undefined : () => (folder.forget(), change({ confirmed: unconfirm("source") })),
      content: (
        <form noValidate onSubmit={(e) => (e.preventDefault(), void folder.check())} className="flex flex-col gap-4">
          <PathField id="add-project-path" label={t.addProject.label} hint={t.addProject.hint} value={kept.path} error={folder.error} onChange={(value) => (folder.forget(), folder.setError(""), keep({ path: value }))} />
          <Status>{folder.found?.exists && existsNotice(folder.found.id)}</Status>
          {!folder.found?.exists && <Submit busy={folder.busy} offline={offline} label={t.addProject.check} waiting={t.addProject.checking} />}
        </form>
      ),
    }),
    repo: () => ({
      answer: kept.repo,
      onChange: added ? undefined : () => change({ confirmed: unconfirm("source") }),
      content: (
        <form noValidate onSubmit={(e) => (e.preventDefault(), void clone.submit())} className="flex flex-col gap-4">
          <PathField id="add-project-repo" label={s.repository} hint={s.repoHelp} value={clone.repo} error={clone.errors.repo ?? ""} onChange={clone.write} />
          {cloneProblem}
          {/* The parent folder is of the next step, unless it is what stops this one. */}
          {clone.errors.folder && <PathField id="add-project-parent" errorId="add-project-parent-error" label={s.parent} hint={t.newProject.folderHelp} value={parent} error={clone.errors.folder} onChange={(value) => keep({ parent: value })} />}
          <Status className="flex flex-col gap-4">
            {answer?.contents === "empty" && (
              <div className="flex flex-col items-start gap-2 text-body-sm">
                <p className="font-medium">{s.emptyTitle}</p>
                <p>{s.emptyText}</p>
                <Button type="button" variant={inTheWay ? "outline" : "default"} className="h-9" onClick={() => asNew(answer)}>
                  {s.asNew}
                </Button>
              </div>
            )}
            {answer?.state === "registered" && existsNotice(answer.id)}
            {answer?.state === "taken" && (
              <div className="flex flex-col items-start gap-2 text-body-sm">
                <p className="text-destructive wrap-anywhere">{s.cloneTaken(answer.root)}</p>
                <Button type="button" className="h-9" onClick={() => asExisting(answer.root)}>
                  {t.newProject.useExisting}
                </Button>
              </div>
            )}
          </Status>
          {!stopped && <Submit busy={clone.busy} offline={offline} label={t.newProject.go} waiting={t.newProject.checking} />}
        </form>
      ),
    }),
    download: () => ({
      answer: answer?.root ?? "",
      content: (
        <>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (parentText !== null) keep({ parent: parentText });
              clone.again();
            }}
            onBlur={() => parentText !== null && keep({ parent: parentText })}
            className="flex flex-col gap-2"
          >
            <PathField id="add-project-parent" label={s.parent} hint={t.newProject.folderHelp} value={parentText ?? parent} error={clone.errors.folder ?? ""} onChange={setParentText} />
            {cloneProblem}
            <Button type="submit" variant="outline" className="h-9 self-start">
              {s.update}
            </Button>
          </form>
          {answer?.contents === "unknown" && (
            <p className="text-body-sm wrap-anywhere">
              <Inline text={s.notChecked} />
            </p>
          )}
          {answer && <ShellLine answer={answer} state={shell} />}
          {answer?.refused && <p className="text-body-sm wrap-anywhere">{answer.refused}</p>}
          {!cloneFailed && answer?.command && <CopyCommand key={answer.command} label={s.steps.download.title} line={answer.command} />}
          <Status>
            {answer?.state === "registered" && existsNotice(answer.id, "outline")}
            {answer?.state === "taken" && (
              <div className="flex flex-col items-start gap-2 text-body-sm">
                <p className="text-destructive wrap-anywhere">{s.cloneTaken(answer.root)}</p>
                <Button variant="outline" className="h-9" onClick={() => asExisting(answer.root)}>
                  {t.newProject.useExisting}
                </Button>
              </div>
            )}
          </Status>
          <OpenTerminal onOpen={() => setTerminal(true)} />
          {!cloneFailed && (answer?.state === "free" || answer?.state === "cloning") && (
            <p className="flex items-center gap-2 text-body-sm">
              <Spinner aria-hidden />
              {answer.state === "cloning" ? s.downloading : s.waitingFolder}
            </p>
          )}
        </>
      ),
    }),
    add: () => ({
      answer: added?.name ?? "",
      content: path === "computer" ? addContent(folder.found?.name ?? "", folder.found?.root ?? "") : addContent(nameOf(answer?.root ?? ""), answer?.root ?? ""),
    }),
    name: () => ({
      answer: `${created.form.name}, ${creation.answer?.root ?? created.form.folder}`,
      onChange: added ? undefined : () => change({ confirmed: unconfirm("name", "where") }),
      content: <NameFields state={created} offline={offline} asExisting={asExisting} onOpen={openProject} />,
    }),
    where: () => ({
      answer: created.form.github ? `${s.also}: ${created.form.owner}/${codeRepo(created.form)}` : s.local,
      // Also once registered, while the repository is not there: it may have been created by hand meanwhile.
      onChange: (added && !created.form.github) || creation.answer?.done.includes("repo") || githubClosed ? undefined : () => change({ confirmed: unconfirm("where") }),
      content: <WhereFields state={created} offline={offline} repo={creation.answer?.repo ?? null} />,
    }),
    create: () => ({
      answer: added?.name ?? "",
      ...(path === "published" ? { what: s.createWhatPublished, done: s.createDonePublished } : {}),
      content: <CreateStep form={created.form} creation={creation} shell={shell} added={!!added} offline={offline} onTerminal={() => setTerminal(true)} onSkip={skipGitHub} onAsExisting={asExisting} onDone={userGoes} onHere={() => change({ form: { ...draft().form, github: false } })} />,
    }),
    github: () => ({
      skipped,
      answer: skipped ? s.skippedAnswer : s.linkedAnswer,
      onChange: skipped ? () => change({ confirmed: unconfirm("skipped") }) : undefined,
      content: added ? (
        <GitHubStep
          id={added.id}
          name={added.name}
          codeRepo={path === "github" ? kept.repo : path === "published" ? `${created.form.owner}/${codeRepo(created.form)}` : ""}
          codePublic={path === "published" && created.form.visibility === "public"}
          separate={(path === "published" && created.form.visibility === "public") || !!common?.stateRepo}
          onSkip={skipGitHub}
          onChecked={onChecked}
        />
      ) : null,
    }),
  };
  const view = (key: Step): StepView => ({ key, ...s.steps[key], ...views[key]() });

  // Added and not finished: the project stays registered, and the step has its own way out.
  const restartable = added ? open === "ready" : confirmedSource;
  return (
    <div className="flex max-w-[51.25rem] min-w-0 flex-col gap-4">
      {preparing && (
        <>
          <DevRoomAnnouncer />
          <DevRoomStrip />
        </>
      )}
      <Tabs value={tab} onValueChange={(v) => location.replace(href("workspace", "add", { tab: v === "new" ? "new" : "existing" }))} className="min-w-0 gap-4">
        {!added && (
          <TabsList aria-label={t.addProject.title}>
            <TabsTrigger value="existing">{t.addProject.existingTab}</TabsTrigger>
            <TabsTrigger value="new">{t.addProject.newTab}</TabsTrigger>
          </TabsList>
        )}
        <TabsContent value={tab} className="flex min-w-0 flex-col gap-4">
          {tab === "existing" && !added && (
            <div className="flex flex-wrap items-center gap-2">
              <p id="add-where" className="text-body-sm font-medium">
                {s.whereTitle}
              </p>
              <ToggleGroup aria-labelledby="add-where" variant="outline" value={[kept.where]} onValueChange={(v) => v[0] && keep({ where: v[0] === "github" ? "github" : "computer", confirmed: unconfirm("source") })}>
                <ToggleGroupItem value="computer">{s.computer}</ToggleGroupItem>
                <ToggleGroupItem value="github">{s.onGitHub}</ToggleGroupItem>
              </ToggleGroup>
            </div>
          )}
          {/* A list of its own for each path: changing path is not moving on a step. */}
          <AddSteps
            key={tab === "new" ? "new" : kept.where}
            steps={stepsOf(path).map(view)}
            open={open}
            readyText={added ? s.ready(added.name) : ""}
            ready={added && <Ready name={added.name} checks={checks} onOpen={() => openProject(added.id)} />}
          />
        </TabsContent>
      </Tabs>
      {/* A sibling of the list, so a change of step never mounts it again. */}
      <TerminalRegion asked={terminal} />
      {restartable && (
        <Button variant="ghost" className="h-9 self-start" onClick={restart}>
          {open === "ready" ? s.another : s.startAgain}
        </Button>
      )}
    </div>
  );
}
