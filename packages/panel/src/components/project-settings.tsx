// System › «This project's settings» (F166-07): the language, squad and panel of the open project over the common ones,
// each with what is in effect and where it comes from, and its Stitch key; since F172-14 also «Agents as subagents». Every choice is saved at once; the first one,
// «Common value (…)», takes the project's own value away (R3). Design and texts: aigentrica-state docs/f166-design.md §2, §5.
import { LockIcon, TriangleAlertIcon } from "lucide-react";
import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Inline } from "@/components/common";
import { FieldError, HINT, ids, Reveal } from "@/components/form-parts";
import { CONTROL } from "@/components/forms";
import { focusGitHub } from "@/components/github-token";
import { usePanelContext } from "@/components/panel-context";
import { StitchKey } from "@/components/stitch";
import { SubagentFiles, SubagentsUse } from "@/components/subagents";
import { toast } from "@/components/toaster";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useResource } from "@/hooks/use-panel";
import { post } from "@/lib/api";
import { LANGS, serverLang, t, type Lang } from "@/lib/i18n";
import { currentProject } from "@/lib/route";
import { optionOf } from "@/lib/settings";
import type { ProjectSettingsView } from "../../../mcp/src/settings-api.ts";

type Entry = "lang" | "agents" | "panel" | "subagents";

/** «In effect: …»: the value and, in words, where it comes from (R4); the lock when an option of the command decides. */
function InEffect({ id, entry, view, text, mono }: { id: string; entry: Entry; view: ProjectSettingsView[Entry]; text: string; mono: boolean }) {
  const p = t.projectSettings;
  const { from, above, value } = view;
  return (
    <p id={id} className="text-body-sm wrap-anywhere">
      {from === "command" && <LockIcon aria-hidden className="mr-1.5 inline size-3.5 align-[-2px] text-muted-foreground" />}
      {p.now} <strong className={mono ? "font-mono font-medium" : "font-medium"}>{text}</strong>
      <Inline text={from === "command" ? p.fromCommand(optionOf(entry, value)) : above ? p.fromAbove(above) : p.from[from]} />
    </p>
  );
}

/** One entry: name, help and, for those with a common value (`view`), what is in effect on the left, the choices on the right, what goes with it below. */
function Row({ entry, view, label, help, text = "", mono = false, choice, options, describedBy, onChoose, children }: { entry: Entry | "conversation"; view?: ProjectSettingsView[Entry]; label: string; help: string; text?: string; mono?: boolean; choice: string; options: readonly (readonly [value: string, label: string])[]; describedBy?: string | undefined; onChoose: (value: string) => void; children?: ReactNode }) {
  const base = useId();
  return (
    <div data-entry={entry} className="grid items-start gap-x-6 gap-y-2 py-3.5 lg:grid-cols-[minmax(0,1fr)_auto]">
      <div className="flex min-w-0 flex-col gap-0.5">
        <p id={`${base}-label`} className="text-title-md font-medium">
          {label}
        </p>
        <p id={`${base}-help`} className={HINT}>
          {help}
        </p>
        {view && entry !== "conversation" && <InEffect id={`${base}-now`} entry={entry} view={view} text={text} mono={mono} />}
      </div>
      <ToggleGroup aria-labelledby={`${base}-label`} aria-describedby={ids(`${base}-help`, view && `${base}-now`, describedBy)} variant="outline" size="sm" value={choice ? [choice] : []} onValueChange={(v) => v[0] && onChoose(String(v[0]))} className="max-w-full flex-wrap">
        {options.map(([value, name]) => (
          <ToggleGroupItem key={value} value={value} className="max-w-full" lang={entry === "lang" && value !== "common" ? value : undefined}>
            <span className="truncate">{name}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {children}
    </div>
  );
}

/** «Only some»: the codes and ids, saved with their own button; an error stays under the field, which takes the focus. */
function SquadField({ saved, save }: { saved: string; save: (agents: string) => Promise<string | null> }) {
  const s = t.settings;
  const base = useId();
  const [value, setValue] = useState(saved);
  const [error, setError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    // An empty field is not «All the agents», which has its own choice.
    const wrong = value.trim() === "" ? s.squadEmpty : await save(value);
    setError(wrong ?? undefined);
    if (wrong) input.current?.focus();
  };
  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-1.5">
      <FieldLabel htmlFor={base}>{s.agentsField}</FieldLabel>
      <div className="flex flex-wrap gap-2">
        <Input
          ref={input}
          id={base}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          maxLength={500}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={ids(error && `${base}-error`, `${base}-hint`)}
          className={`min-w-48 flex-1 font-mono ${CONTROL}`}
        />
        <Button type="submit" variant="outline">
          {t.projectSettings.saveAgents}
        </Button>
      </div>
      <FieldError id={`${base}-error`} text={error} />
      <p id={`${base}-hint`} className={HINT}>
        <Inline text={s.agentsHint} />
      </p>
    </form>
  );
}

/** What the project's panel brings with it, said as long as it is so (PRIV-165-04). */
function panelNote({ panel, history }: ProjectSettingsView): string {
  const p = t.projectSettings;
  if (!panel.value) return history.here ? p.offRecorded : p.offNotRecorded;
  return panel.from === "project" && history.here && !history.common ? p.onRecorded : "";
}

function Entries({ name, view, reload }: { name: string; view: ProjectSettingsView; reload: () => void }) {
  const p = t.projectSettings;
  const s = t.settings;
  const { refresh } = usePanelContext();
  const { lang, agents, panel, subagents } = view;
  const use = useId();
  // «Only some» is chosen before it is saved: it opens the field.
  const [some, setSome] = useState(false);

  /** Null if saved; else why not. A wrong squad is an error of the field, the rest a notice. */
  const save = async (entry: Entry, path: string, body: object): Promise<string | null> => {
    const reply = await post(path, body);
    if (reply.status === 200) {
      reload();
      void refresh();
      toast(p.savedToast(name, p.saved[entry]));
      return null;
    }
    const wrong = (reply.json as { errors?: { agents?: string } } | null)?.errors?.agents;
    if (wrong) return wrong;
    toast(p.notSaved(reply.text || t.noResponse));
    return "";
  };
  const own = (entry: "agents" | "panel" | "subagents", value: string | boolean | null) => save(entry, "/api/projects/settings", { [entry]: value });

  /** The page's own, at once: it touches no session (F177-10). */
  const converse = async (on: boolean) => {
    const reply = await post("/api/projects/settings", { conversation: on });
    if (reply.status === 200) reload();
    toast(reply.status === 200 ? p.conversationSaved(name, on) : p.notSaved(reply.text || t.noResponse));
  };

  const squad = (value: string) => value || s.allAgents;
  const onOff = (on: boolean) => (on ? s.on : s.off);
  const squadChoice = some || agents.own ? "some" : agents.own === null ? "common" : "all";
  const note = panelNote(view);
  return (
    <>
      <Row
        entry="lang"
        view={lang}
        label={p.lang}
        help={p.langHelp}
        text={t.langNames[lang.value]}
        choice={lang.own ?? "common"}
        options={[["common", p.follow(t.langNames[lang.common])], ...LANGS.map((l): [Lang, string] => [l, t.langNames[l]])]}
        onChoose={(v) => void save("lang", "/api/projects/lang", { lang: v === "common" ? null : v })}
      />
      <Row
        entry="agents"
        view={agents}
        label={p.agents}
        help={p.agentsHelp}
        text={squad(agents.value)}
        mono={agents.value !== ""}
        choice={squadChoice}
        options={[["common", p.follow(agents.common || p.all)], ["all", s.allAgents], ["some", s.someAgents]]}
        onChoose={(v) => {
          if (v === "some") return setSome(true);
          setSome(false);
          // Back from a field opened and never saved: nothing to write.
          if ((v === "common" ? null : "") !== agents.own) void own("agents", v === "common" ? null : "");
        }}
      >
        {squadChoice === "some" && (
          <Reveal>
            <SquadField saved={agents.own || agents.common} save={(value) => own("agents", value)} />
          </Reveal>
        )}
      </Row>
      <Row
        entry="panel"
        view={panel}
        label={p.panel}
        help={p.panelHelp}
        text={onOff(panel.value)}
        choice={panel.own === null ? "common" : panel.own ? "on" : "off"}
        options={[["common", p.follow(onOff(panel.common))], ["on", s.on], ["off", s.off]]}
        onChoose={(v) => void own("panel", v === "common" ? null : v === "on")}
      >
        {note && (
          <Reveal>
            <p className="rounded-lg border px-3 py-2 text-body-sm">{note}</p>
          </Reveal>
        )}
      </Row>
      <Row
        entry="conversation"
        label={p.conversation}
        help={p.conversationHelp}
        // Neither until the Dev Room's question is answered.
        choice={view.conversation === null ? "" : view.conversation ? "on" : "off"}
        options={[["on", s.on], ["off", s.off]]}
        onChoose={(v) => void converse(v === "on")}
      />
      <Row
        entry="subagents"
        view={subagents}
        label={s.form.subagents}
        help={s.form.subagentsHelp}
        text={onOff(subagents.value)}
        choice={subagents.own === null ? "common" : subagents.own ? "on" : "off"}
        options={[["common", p.follow(onOff(subagents.common))], ["on", s.on], ["off", s.off]]}
        describedBy={subagents.files ? use : undefined}
        onChoose={(v) => void own("subagents", v === "common" ? null : v === "on")}
      >
        {subagents.files && (
          <Reveal>
            <div className="flex flex-col gap-2">
              <p id={use} className="text-body-sm">
                <SubagentsUse squad={agents.value} />
              </p>
              <SubagentFiles name={name} files={subagents.files} reload={reload} />
            </div>
          </Reveal>
        )}
      </Row>
    </>
  );
}

/** F170 (R45): where the tasks and findings go, read only: it is changed in the GitHub card, on the same page. */
function Destination() {
  const p = t.projectSettings;
  const { state } = usePanelContext();
  if (!state?.source) return null;
  const { repo, code } = state.source;
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-3.5">
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="text-title-md font-medium">{p.destination}</p>
        <p className="text-body-sm wrap-anywhere">{repo && code ? t.ghToken.repos(repo, code) : t.ghToken.notLinked}</p>
      </div>
      <Button variant="link" size="sm" className="px-0" onClick={focusGitHub}>
        {p.toGitHub}
      </Button>
    </div>
  );
}

/** The card: the project's settings, or how to register it when it is not in the registry. */
export function ProjectSettings() {
  const p = t.projectSettings;
  const { panel } = usePanelContext();
  const id = currentProject();
  const project = panel?.projects.find((each) => each.id === id);
  const view = useResource<ProjectSettingsView>("/api/projects/settings", project !== undefined && !project.missing);
  // Without its folder no session starts there: the page already says it is missing.
  if (!panel || project?.missing) return null;
  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>
          <h2 className="text-headline-md font-semibold">{p.title}</h2>
        </CardTitle>
        <CardDescription className="wrap-anywhere">{project ? p.text(project.name) : <Inline text={p.unregistered} />}</CardDescription>
      </CardHeader>
      {project && (
        <CardContent>
          {!view.data ? (
            <p className="text-body-md text-muted-foreground">{view.failed ? p.unreadable : t.loading}</p>
          ) : (
            <div className="divide-y">
              {view.data.problem && (
                <Alert className="mb-3">
                  <TriangleAlertIcon aria-hidden className="text-warn" />
                  <AlertDescription lang={serverLang} className="wrap-anywhere text-foreground">
                    {view.data.problem}
                  </AlertDescription>
                </Alert>
              )}
              <Entries name={project.name} view={view.data} reload={view.reload} />
              <Destination />
              <StitchKey name={project.name} />
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
}
