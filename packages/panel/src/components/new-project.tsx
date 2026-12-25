// «New project» (F161-06), the second tab of «Add project»: the form, checked by the server, which writes nothing; then the
// Dev Room with the commands to copy. Design, answers and texts: aigentrica-state docs/f161-design.md §2, §5 and §6.
import { TriangleAlertIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { NewProject } from "../../../mcp/src/new-project.ts";
import type { Common } from "../../../mcp/src/common-settings.ts";
import type { SettingsView } from "../../../mcp/src/settings-api.ts";
import { Choices, FieldError, HINT, ids, OFF, Reveal } from "@/components/form-parts";
import { CONTROL } from "@/components/forms";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogFooter } from "@/components/ui/dialog";
import { FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { getJson, post } from "@/lib/api";
import { currentLang, t } from "@/lib/i18n";
import { codeRepo, FIELDS, previewPath, requestOf, startForm, stateRepoName, type NewProjectField, type NewProjectForm } from "@/lib/new-project";
import { preparation, prepare } from "@/lib/preparation";
import { cn } from "@/lib/utils";

const fieldId = (key: string) => `new-project-${key}`;
/** After the render that shows it. */
const focusField = (key: NewProjectField) => requestAnimationFrame(() => document.getElementById(fieldId(key))?.focus());

/** What the server found, when the form alone does not say it: a step with its own title and actions. */
export interface Found {
  kind: "inside" | "noGit" | "registered";
  id: string;
  root: string;
  /** What was checked: the fields may have changed since. */
  form: NewProjectForm;
}

/**
 * The state of the form, held by the Dialog so that changing tab keeps what is written. `toSteps` closes the Dialog and
 * opens the Dev Room; `title` is the Dialog's, which takes the focus when the step changes (A151-03).
 */
export function useNewProject({ open, title, toSteps }: { open: boolean; title: RefObject<HTMLElement | null>; toSteps: () => void }) {
  const [common, setCommon] = useState<Common | null>(null);
  // Only what the user wrote, so the common settings can arrive after the Dialog opens.
  const [written, setWritten] = useState<Partial<NewProjectForm>>({});
  const [errors, setErrors] = useState<Partial<Record<NewProjectField, string>>>({});
  /** The folder already there, with something in it: «Use as existing folder». */
  const [taken, setTaken] = useState("");
  const [problem, setProblem] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [busy, setBusy] = useState(false);
  // An answer that arrives after «Cancel» or a change of tab is not followed.
  const attempt = useRef(0);
  const form: NewProjectForm = { ...startForm(common, currentLang()), ...written };

  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setWritten(preparation() ?? {});
      setErrors({});
      setTaken("");
      setProblem("");
      setFound(null);
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!open) return;
    let live = true;
    void getJson<SettingsView>("/api/settings").then((view) => live && setCommon(view?.newProjects.values ?? null));
    return () => {
      live = false;
    };
  }, [open]);

  const set = (patch: Partial<NewProjectForm>) => {
    setWritten((w) => ({ ...w, ...patch }));
    // The folder already there depends on both.
    const wrong = taken && ("name" in patch || "folder" in patch) ? ["name"] : [];
    if (wrong.length > 0) setTaken("");
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([key]) => !(key in patch) && !wrong.includes(key))));
  };
  const go = (values: NewProjectForm) => {
    prepare(values);
    toSteps();
  };
  const refuse = (wrong: Partial<Record<NewProjectField, string>>) => {
    setErrors(wrong);
    const first = FIELDS.find((key) => wrong[key]);
    if (first) focusField(first);
  };

  const submit = async () => {
    if (busy) return;
    const n = ++attempt.current;
    setBusy(true);
    setErrors({});
    setTaken("");
    setProblem("");
    // Not the project of the address, which post() adds: this route takes only the form.
    const reply = await post("/api/new-project", { ...requestOf(form), project: undefined });
    if (n !== attempt.current) return;
    setBusy(false);
    if (reply.status === 422 && reply.json) return refuse((reply.json as { errors: Partial<Record<NewProjectField, string>> }).errors);
    if (reply.status !== 200 || !reply.json) return setProblem(reply.text && reply.status !== 200 ? reply.text : t.newProject.noAnswer);
    const { id, root, state, repo } = reply.json as NewProject;
    if (state === "taken") {
      setTaken(root);
      return refuse({ name: t.newProject.taken(form.name) });
    }
    const kind = state === "registered" ? "registered" : repo === "inside" || repo === "noGit" ? repo : null;
    if (!kind) return go(form);
    title.current?.focus();
    setFound({ kind, id, root, form });
  };
  const back = () => {
    const kind = found?.kind;
    // The button with the focus goes: from the title, or the Dialog would take the focus for itself after the field has it.
    title.current?.focus();
    setFound(null);
    focusField(kind === "inside" ? "folder" : "name");
  };
  const stop = () => {
    attempt.current++;
    setBusy(false);
  };
  return { stop, form, set, errors, taken, problem, found, busy, submit, back, go };
}
type State = ReturnType<typeof useNewProject>;

/** The title and the text of the Dialog on a step of its own; `name`, the project's in the registry. */
export function foundTexts({ kind }: Found, name: string): { title: string; text: string } {
  const s = t.newProject;
  if (kind === "registered") return { title: t.addProject.existsTitle, text: t.addProject.existsText(name) };
  return kind === "inside" ? { title: s.insideTitle, text: s.insideText } : { title: s.noGitTitle, text: s.noGitText };
}

function TextField({ state, field, label, help, value, onChange, mono = false, maxLength, children }: { state: State; field: NewProjectField; label: string; help?: string; value: string; onChange: (value: string) => void; mono?: boolean; maxLength: number; children?: ReactNode }) {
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
      {children}
      {help && (
        <p id={`${base}-help`} className={HINT}>
          {help}
        </p>
      )}
    </div>
  );
}

function PathShown({ path }: { path: string }) {
  return (
    <div className="rounded-lg border px-3 py-2 text-body-sm">
      <p className="text-muted-foreground">{t.newProject.preview}</p>
      <p className="font-mono break-all">{path}</p>
    </div>
  );
}

function GitHubFields({ state }: { state: State }) {
  const s = t.newProject;
  const { form, set } = state;
  const visibility = fieldId("visibility");
  const stateRepo = fieldId("stateRepo");
  return (
    <FieldSet className="gap-5 pt-1">
      <FieldLegend className="sr-only">GitHub</FieldLegend>
      <TextField state={state} field="owner" label={s.owner} help={s.ownerHelp} value={form.owner} onChange={(owner) => set({ owner })} maxLength={100} />
      <TextField state={state} field="repo" label={s.repo} value={codeRepo(form)} onChange={(repo) => set({ repo })} maxLength={100} />
      <div className="flex flex-col gap-1.5">
        <p id={`${visibility}-label`} className="text-sm font-medium">
          {s.visibility}
        </p>
        <Choices
          base={visibility}
          value={form.visibility}
          options={[["private", s.private], ["public", s.public]]}
          labelledBy={`${visibility}-label`}
          describedBy={form.visibility === "public" ? `${visibility}-warning` : undefined}
          onChange={(v) => set({ visibility: v === "public" ? "public" : "private" })}
        />
        {/* SEC-161-02: said as soon as «Public» is chosen, without moving the focus. */}
        <div role="status">
          {form.visibility === "public" && (
            <Reveal>
              <Alert id={`${visibility}-warning`} role="none" className="mt-1 border-warn/50">
                <TriangleAlertIcon aria-hidden className="text-warn" />
                <AlertTitle>{s.publicTitle}</AlertTitle>
                <AlertDescription>{s.publicText}</AlertDescription>
              </Alert>
            </Reveal>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <div className="flex items-start gap-2.5">
          <Checkbox id={stateRepo} aria-describedby={`${stateRepo}-help`} checked={form.stateRepo} onCheckedChange={(on) => set({ stateRepo: on })} className={cn("mt-0.5", CONTROL)} />
          <div className="flex min-w-0 flex-col gap-0.5">
            <FieldLabel htmlFor={stateRepo}>{s.stateRepo}</FieldLabel>
            <p id={`${stateRepo}-help`} className={HINT}>
              {s.stateRepoHelp}
            </p>
          </div>
        </div>
        {form.stateRepo && (
          <Reveal>
            <TextField state={state} field="state" label={s.state} value={stateRepoName(form)} onChange={(value) => set({ state: value })} maxLength={100} />
          </Reveal>
        )}
      </div>
    </FieldSet>
  );
}

/** The form with its buttons. `asExisting`: the folder written here, in the other tab. */
export function NewProjectFields({ state, offline, onCancel, asExisting }: { state: State; offline: boolean; onCancel: () => void; asExisting: (root: string) => void }) {
  const s = t.newProject;
  const { form, set, taken, problem, busy } = state;
  const lang = fieldId("lang");
  const github = fieldId("github");
  const path = previewPath(form);
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void state.submit();
      }}
      className="flex flex-col gap-5"
    >
      <TextField state={state} field="name" label={s.name} help={s.nameHelp} value={form.name} onChange={(name) => set({ name })} maxLength={200}>
        {taken && (
          <Button variant="outline" size="sm" className="self-start" onClick={() => asExisting(taken)}>
            {s.useExisting}
          </Button>
        )}
      </TextField>
      <TextField state={state} field="folder" label={s.folder} help={s.folderHelp} value={form.folder} onChange={(folder) => set({ folder })} mono maxLength={4096} />
      {path && <PathShown path={path} />}
      <div className="flex flex-col gap-1.5">
        <p id={`${lang}-label`} className="text-sm font-medium">
          {s.lang}
        </p>
        <Choices base={lang} value={form.lang} options={[["it", t.langNames.it], ["en", t.langNames.en]]} labelledBy={`${lang}-label`} onChange={(v) => set({ lang: v === "it" ? "it" : "en" })} />
      </div>
      <div className="flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <Switch id={github} aria-labelledby={`${github}-label`} aria-describedby={`${github}-help`} checked={form.github} onCheckedChange={(on) => set({ github: on })} className="mt-0.5" />
          <div className="flex min-w-0 flex-col gap-0.5">
            <FieldLabel id={`${github}-label`} htmlFor={github}>
              {s.github}
            </FieldLabel>
            <p id={`${github}-help`} className={HINT}>
              {s.githubHelp}
            </p>
          </div>
        </div>
        {form.github && (
          <Reveal>
            <GitHubFields state={state} />
          </Reveal>
        )}
      </div>
      {problem && (
        <p role="alert" className="text-body-sm text-destructive">
          {problem}
        </p>
      )}
      <p role="status" className="sr-only">
        {busy ? s.checking : ""}
      </p>
      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>
          {t.addProject.cancel}
        </Button>
        <Button type="submit" focusableWhenDisabled disabled={busy || offline} className={OFF}>
          {busy && <Spinner aria-hidden />}
          {busy ? s.checking : s.go}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** The step after the check: the real path and what can be done. */
export function NewProjectFound({ state, found, onOpen }: { state: State; found: Found; onOpen: () => void }) {
  const s = t.newProject;
  const { kind, root, form } = found;
  return (
    <>
      {kind === "registered" ? <p className="font-mono text-body-sm break-all">{root}</p> : <PathShown path={root} />}
      <DialogFooter className="flex-wrap">
        <Button variant="outline" onClick={state.back}>
          {s.back}
        </Button>
        {kind === "registered" ? (
          <>
            <Button variant={form.github ? "outline" : "default"} onClick={onOpen}>
              {t.addProject.open}
            </Button>
            {/* R-161-34: the GitHub commands not used yet, for a project already created. */}
            {form.github && <Button onClick={() => state.go(form)}>{s.steps}</Button>}
          </>
        ) : (
          <Button onClick={() => state.go({ ...form, github: false })}>{form.github ? s.without : s.go}</Button>
        )}
      </DialogFooter>
    </>
  );
}
