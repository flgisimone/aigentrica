// «New project» (F161-06, F177-06), the steps of a tab of «Add project»: name and folder, where the code lives, then
// «Check and create», done by the panel (first-push.tsx) or with the commands to copy. Design: aigentrica-state
// docs/f161-design.md §2 and docs/f177-design.md §2.
import { CheckIcon, TriangleAlertIcon } from "lucide-react";
import { useCallback, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { NewProject } from "../../../mcp/src/new-project.ts";
import type { Common } from "../../../mcp/src/common-settings.ts";
import { CopyCommand, OpenTerminal, ShellLine, type useShell } from "@/components/add-commands";
import { Inline } from "@/components/common";
import { FirstPushStep, PublicWarning, useFirstPush } from "@/components/first-push";
import { Choices, FieldError, HINT, ids, OFF, OptionCards, Reveal, Status } from "@/components/form-parts";
import { CONTROL } from "@/components/forms";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { usePolling } from "@/hooks/use-polling";
import { draft, keep, unconfirm, useDraft } from "@/lib/add-draft";
import { isCreated } from "@/lib/add-steps";
import { post } from "@/lib/api";
import { currentLang, t } from "@/lib/i18n";
import { codeRepo, FIELDS, previewPath, requestOf, startForm, type NewProjectField, type NewProjectForm } from "@/lib/new-project";
import { cn } from "@/lib/utils";

const fieldId = (key: string) => `new-project-${key}`;
/** After the render that shows it. */
const focusField = (key: NewProjectField) => requestAnimationFrame(() => document.getElementById(fieldId(key))?.focus());
type Errors = Partial<Record<NewProjectField, string>>;

/** The form of steps 1 and 2: what the draft holds over the common settings, and its checks. `userGo`: the user moves on. */
export function useNewProject(common: Common | null, userGo: () => void) {
  const written = useDraft().form;
  const [errors, setErrors] = useState<Errors>({});
  /** The folder already there, with something in it: «Use as existing folder». */
  const [taken, setTaken] = useState("");
  /** The project the form describes is already in the registry. */
  const [registered, setRegistered] = useState<{ id: string; root: string } | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const form: NewProjectForm = { ...startForm(common, currentLang()), ...written };

  const set = (patch: Partial<NewProjectForm>) => {
    keep({ form: { ...draft().form, ...patch } });
    // The folder already there depends on both.
    const wrong = taken && ("name" in patch || "folder" in patch) ? ["name"] : [];
    if (wrong.length > 0) setTaken("");
    setRegistered(null);
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([key]) => !(key in patch) && !wrong.includes(key))));
  };
  const refuse = (wrong: Errors) => {
    setErrors(wrong);
    const first = FIELDS.find((key) => wrong[key]);
    if (first) focusField(first);
  };

  const submit = async (step: "source" | "where", github: boolean) => {
    if (busy) return;
    const sent = { ...form, github };
    setBusy(true);
    setErrors({});
    setTaken("");
    setProblem("");
    // Not the project of the address, which post() adds: this route takes only the form.
    const reply = await post("/api/new-project", { ...requestOf(sent), project: undefined });
    setBusy(false);
    // An answer about a form changed meanwhile, or given up, is not followed.
    if (JSON.stringify(draft().form) !== JSON.stringify(written)) return;
    if (reply.status === 422 && reply.json) return refuse((reply.json as { errors: Errors }).errors);
    if (reply.status !== 200 || !reply.json) return setProblem(reply.text && reply.status !== 200 ? reply.text : t.newProject.noAnswer);
    const { id, root, state } = reply.json as NewProject;
    if (step === "source") {
      if (state === "taken") {
        setTaken(root);
        return refuse({ name: t.newProject.taken(form.name) });
      }
      if (state === "registered") return setRegistered({ id, root });
    }
    userGo();
    // The whole form, so common settings changed later do not change what was confirmed. Step 1 asks without GitHub
    // and keeps the choice of step 2 as it was.
    keep({ form: step === "source" ? form : sent, confirmed: [...unconfirm("name", "where"), ...(step === "source" ? (["name"] as const) : (["name", "where"] as const))] });
  };
  return { form, set, errors, taken, registered, problem, busy, submit };
}
type State = ReturnType<typeof useNewProject>;

/** What the server says of the confirmed form, asked again every 3 seconds while a step needs it. */
export function useCreation(form: NewProjectForm, withGitHub: boolean, active: boolean, shell: ReturnType<typeof useShell>) {
  const [answer, setAnswer] = useState<{ asked: string; key: string; value: NewProject } | null>(null);
  const [problem, setProblem] = useState("");
  const request = requestOf({ ...form, github: withGitHub && form.github });
  const asked = JSON.stringify(request);
  const key = JSON.stringify({ ...request, shell: shell.shell });
  const { know } = shell;
  // F177-07: while the panel creates the project its folder is half-made, and would be read as «taken».
  const held = useRef(false);
  // All done: nothing more to ask.
  const finished = answer?.key === key && isCreated(withGitHub && form.github ? "published" : "local", answer.value.done);
  const read = useCallback(
    async (live: () => boolean) => {
      if (!active || finished || held.current) return;
      const reply = await post("/api/new-project", { ...(JSON.parse(key) as object), project: undefined });
      if (!live() || held.current) return;
      if (reply.status !== 200 || !reply.json) {
        const errors = reply.status === 422 ? Object.values((reply.json as { errors: Record<string, string> }).errors).join(" ") : "";
        return setProblem(errors || (reply.status !== 200 && reply.text) || t.steps.noAnswer);
      }
      const value = reply.json as NewProject;
      setProblem("");
      setAnswer({ asked, key, value });
      know(value.shells);
    },
    [asked, key, active, finished, know],
  );
  const again = usePolling(read, 3000);
  const hold = useCallback(
    (on: boolean) => {
      held.current = on;
      if (!on) again();
    },
    [again],
  );
  // Another shell, same form: the last answer stays while the new one comes, or the step would go back.
  return { answer: answer?.asked === asked ? answer.value : null, problem, again, hold };
}

function TextField({ state, field, label, help, value, onChange, mono = false, maxLength }: { state: State; field: NewProjectField; label: string; help?: string; value: string; onChange: (value: string) => void; mono?: boolean; maxLength: number }) {
  const base = fieldId(field);
  const error = state.errors[field];
  return (
    <div className="flex flex-col gap-1.5">
      <FieldLabel htmlFor={base}>{label}</FieldLabel>
      <Input
        id={base}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={maxLength}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        aria-invalid={error ? true : undefined}
        aria-describedby={ids(error && `${base}-error`, help && `${base}-help`)}
        className={cn(mono && "font-mono", CONTROL)}
      />
      <FieldError id={`${base}-error`} text={error} />
      {help && (
        <p id={`${base}-help`} className={HINT}>
          {help}
        </p>
      )}
    </div>
  );
}

function Submit({ state, offline }: { state: State; offline: boolean }) {
  return (
    <>
      {state.problem && (
        <p role="alert" className="text-body-sm text-destructive">
          {state.problem}
        </p>
      )}
      <Button type="submit" focusableWhenDisabled disabled={state.busy || offline} className={cn(OFF, "h-9 self-start")}>
        {state.busy && <Spinner aria-hidden />}
        {state.busy ? t.newProject.checking : t.newProject.go}
      </Button>
    </>
  );
}

const onSubmit = (send: () => Promise<void>) => (e: FormEvent) => {
  e.preventDefault();
  void send();
};

/** Step 1. `asExisting`: the folder written here, in the other tab. */
export function NameFields({ state, offline, asExisting, onOpen }: { state: State; offline: boolean; asExisting: (root: string) => void; onOpen: (id: string) => void }) {
  const s = t.newProject;
  const { form, set, taken, registered } = state;
  const lang = fieldId("lang");
  const path = previewPath(form);
  return (
    <form noValidate onSubmit={onSubmit(() => state.submit("source", false))} className="flex flex-col gap-4">
      <TextField state={state} field="name" label={s.name} help={s.nameHelp} value={form.name} onChange={(name) => set({ name })} maxLength={200} />
      {taken && (
        <Button type="button" variant="outline" className="h-9 self-start" onClick={() => asExisting(taken)}>
          {s.useExisting}
        </Button>
      )}
      <TextField state={state} field="folder" label={s.folder} help={s.folderHelp} value={form.folder} onChange={(folder) => set({ folder })} mono maxLength={4096} />
      {path && (
        <div className="rounded-lg border px-3 py-2 text-body-sm">
          <p className="text-muted-foreground">{s.preview}</p>
          <p className="font-mono break-all">{path}</p>
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <p id={`${lang}-label`} className="text-sm font-medium">
          {s.lang}
        </p>
        <Choices base={lang} value={form.lang} options={[["it", t.langNames.it], ["en", t.langNames.en]]} labelledBy={`${lang}-label`} onChange={(v) => set({ lang: v === "it" ? "it" : "en" })} />
      </div>
      <Status>
        {registered && (
          <div className="flex flex-col items-start gap-2 rounded-lg border px-3 py-2 text-body-sm">
            <p className="font-medium">{t.addProject.existsTitle}</p>
            <p>{t.addProject.existsText(form.name)}</p>
            <p className="font-mono break-all">{registered.root}</p>
            <Button type="button" className="h-9" onClick={() => onOpen(registered.id)}>
              {t.addProject.open}
            </Button>
          </div>
        )}
      </Status>
      {!registered && <Submit state={state} offline={offline} />}
    </form>
  );
}

/** Step 2. `repo`: what git says of the folder, which can rule GitHub out. */
export function WhereFields({ state, offline, repo }: { state: State; offline: boolean; repo: NewProject["repo"] }) {
  const s = t.newProject;
  const a = t.addSteps;
  const { form, set } = state;
  const blocked = repo === "inside" ? s.insideText : repo === "noGit" ? s.noGitText : "";
  const github = form.github && !blocked;
  const visibility = fieldId("visibility");
  const exists = fieldId("exists");
  return (
    <form noValidate onSubmit={onSubmit(() => state.submit("where", github))} className="flex flex-col gap-4">
      <OptionCards base={fieldId("where")} title={a.whereCode} hideTitle value={github ? "github" : "local"} options={[["local", a.local, a.localHelp], ["github", a.also, a.alsoHelp]]} off={blocked ? "github" : undefined} describedBy={blocked ? fieldId("blocked") : undefined} onChange={(v) => set({ github: v === "github" })} />
      {blocked && (
        <p id={fieldId("blocked")} className="text-body-sm">
          {blocked}
        </p>
      )}
      {github && (
        <Reveal>
          <div className="flex flex-col gap-4">
            <TextField state={state} field="owner" label={s.owner} help={s.ownerHelp} value={form.owner} onChange={(owner) => set({ owner })} maxLength={100} />
            <TextField state={state} field="repo" label={s.repo} value={codeRepo(form)} onChange={(value) => set({ repo: value })} maxLength={100} />
            <div className="flex flex-col gap-1.5">
              <p id={`${visibility}-label`} className="text-sm font-medium">
                {s.visibility}
              </p>
              <Choices base={visibility} value={form.visibility} options={[["private", s.private], ["public", s.public]]} labelledBy={`${visibility}-label`} describedBy={form.visibility === "public" ? `${visibility}-warning` : undefined} onChange={(v) => set({ visibility: v === "public" ? "public" : "private" })} />
              {/* SEC-161-02: said as soon as «Public» is chosen, without moving the focus. */}
              <div role="status">{form.visibility === "public" && <PublicWarning id={`${visibility}-warning`} />}</div>
            </div>
            <div className="flex min-h-6 items-center gap-2">
              <Checkbox id={exists} checked={form.exists} onCheckedChange={(on) => set({ exists: on === true })} />
              <FieldLabel htmlFor={exists} className="font-normal">
                {a.exists}
              </FieldLabel>
            </div>
          </div>
        </Reveal>
      )}
      <Submit state={state} offline={offline} />
    </form>
  );
}

function Done({ label }: { label: string }) {
  return (
    <p className="flex flex-wrap items-center gap-2 text-body-sm font-medium">
      {label}
      <Badge variant="outline" className="border-ok/50 text-ok">
        <CheckIcon aria-hidden />
        {t.steps.done}
      </Badge>
    </p>
  );
}

/** Why there are no GitHub commands. */
function noCommands(repo: NewProject["repo"]) {
  if (repo === "noBranches") return t.steps.noBranches;
  if (repo === "inside") return t.steps.inside;
  if (repo === "noGit") return t.steps.noGit;
  return repo === "otherRemote" ? t.addSteps.otherRemote : t.steps.gone;
}

/** The first command, «create», or what takes its place. */
function CreateCommand({ answer, registered, recheck, onAsExisting }: { answer: NewProject | null; registered: boolean; recheck: ReactNode; onAsExisting: (root: string) => void }) {
  const s = t.steps;
  if (registered) return <Done label={s.commands.create} />;
  if (answer?.commands.create) {
    return (
      <div className="flex flex-col gap-2">
        <h3 className="text-body-sm font-medium">{s.commands.create}</h3>
        <CopyCommand key={answer.commands.create} label={s.commands.create} line={answer.commands.create} />
        <p className={HINT}>{s.waitingHelp}</p>
      </div>
    );
  }
  if (answer?.state !== "taken") return null;
  return (
    <div className="flex flex-col items-start gap-2">
      <p className="text-body-sm">{s.taken}</p>
      <Button variant="outline" className="h-9" onClick={() => onAsExisting(answer.root)}>
        {s.addExisting}
      </Button>
      {recheck}
    </div>
  );
}

/** The commands to copy: the same step done in a terminal, one after the other. */
function Commands({ form, creation, shell, added, onAsExisting }: { form: NewProjectForm; creation: ReturnType<typeof useCreation>; shell: ReturnType<typeof useShell>; added: boolean; onAsExisting: (root: string) => void }) {
  const s = t.steps;
  const a = t.addSteps;
  const { answer, problem, again } = creation;
  const registered = added || answer?.state === "registered";
  const github = form.github;
  const recheck = (
    <Button variant="outline" className="h-9 self-start" onClick={again}>
      {s.recheck}
    </Button>
  );
  const why = answer && registered && github && answer.repo !== "ready" ? noCommands(answer.repo) : "";
  return (
    <>
      {problem && (
        <Alert variant="destructive">
          <TriangleAlertIcon aria-hidden />
          <AlertDescription className="flex flex-col items-start gap-2 wrap-anywhere">
            <span>{problem}</span>
            <Button variant="outline" className="h-9" onClick={again}>
              {s.retry}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {!answer && !problem && <p className={HINT}>{t.loading}</p>}
      {answer && <ShellLine answer={answer} state={shell} />}
      {answer?.refused && <p className="text-body-sm wrap-anywhere">{answer.refused}</p>}
      <CreateCommand answer={answer} registered={registered} recheck={recheck} onAsExisting={onAsExisting} />
      {registered &&
        github &&
        (["repo", "main", "develop"] as const).map((k) => {
          const label = k === "repo" && form.exists ? a.linkRepo : s.commands[k];
          if (answer?.done.includes(k)) return <Done key={k} label={label} />;
          const line = answer?.commands[k];
          if (!line) return null;
          return (
            <div key={k} className="flex flex-col gap-2">
              <h3 className="text-body-sm font-medium">{label}</h3>
              {k === "repo" && !form.exists && (
                <p className={HINT}>
                  <Inline text={s.gh} />{" "}
                  <a href="https://cli.github.com" target="_blank" rel="noreferrer" className="underline underline-offset-3">
                    {s.installGh}
                    <span className="sr-only"> {t.app.newTab}</span>
                  </a>
                </p>
              )}
              <CopyCommand key={line} label={label} line={line} />
              {k === "repo" && !form.exists && (
                <a href={`https://github.com/new?${new URLSearchParams({ owner: form.owner, name: codeRepo(form), visibility: form.visibility })}`} target="_blank" rel="noreferrer" className="inline-block min-h-6 text-body-sm underline underline-offset-3">
                  {a.thenTick}
                  <span className="sr-only"> {t.app.newTab}</span>
                </a>
              )}
              {k === "main" && (
                <>
                  <p className={HINT}>
                    {s.order} <Inline text={s.password} />
                  </p>
                  {form.visibility === "private" && <p className={HINT}>{s.checks}</p>}
                </>
              )}
            </div>
          );
        })}
      {why && (
        <>
          <p className="text-body-sm">{why}</p>
          {recheck}
        </>
      )}
    </>
  );
}

/** Step 3 (F177-07): the panel creates and sends, or the commands to copy. */
export function CreateStep({ form, creation, shell, added, offline, onTerminal, onSkip, onAsExisting, onDone, onHere }: { form: NewProjectForm; creation: ReturnType<typeof useCreation>; shell: ReturnType<typeof useShell>; added: boolean; offline: boolean; onTerminal: () => void; onSkip: () => void; onAsExisting: (root: string) => void; onDone: () => void; onHere: () => void }) {
  const { answer, hold } = creation;
  // A command run in a terminal went further than what the step shows.
  const state = useFirstPush(form, (view) => (answer?.state === "registered" && !view.done.includes("files")) || (["main", "develop"] as const).some((branch) => answer?.done.includes(branch) && !view.done.includes(branch)), hold);
  return (
    <FirstPushStep form={form} state={state} offline={offline} onDone={onDone} onHere={onHere} onSkip={onSkip} onAsExisting={onAsExisting}>
      <Commands form={form} creation={creation} shell={shell} added={added} onAsExisting={onAsExisting} />
      <OpenTerminal onOpen={onTerminal} />
    </FirstPushStep>
  );
}
