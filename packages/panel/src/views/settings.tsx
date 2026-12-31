// «Common settings» (F161-23), the Workspace's «#/workspace/settings»: since F177 (RQ6) everything that is not of one
// project. First what saves at once (settings-cards.tsx, upgrade.tsx), then config.json and new-projects.json in three
// sections, each with its own save. Design, states, accessibility and texts: aigentrica-state
// docs/f161-impostazioni-design.md. State in lib/settings-store.ts, logic in lib/settings.ts.
import { LockIcon, TriangleAlertIcon } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Failed, Inline } from "@/components/common";
import { MigrationCard } from "@/components/migrate";
import { usePanelContext } from "@/components/panel-context";
import { BrowserCard, goToSection, PanelCard, SectionNav } from "@/components/settings-cards";
import { Choices, FieldError, HINT, ids, OFF, RepoChoice, Reveal } from "@/components/form-parts";
import { CONTROL } from "@/components/forms";
import { SubagentsUse } from "@/components/subagents";
import { RestartButton } from "@/components/restart";
import { NodeCard, UpdateCard } from "@/components/upgrade";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { num, t, time } from "@/lib/i18n";
import { href, SETTINGS_SECTIONS, type SettingsTarget } from "@/lib/route";
import { conflicts, dirty, idle, lineRange, MAX_RULES_BYTES, optionOf, rulesBytes, SECTION_KEYS, shown, type ConfigKey, type Key, type ProjectKey, type Section, type SectionId, type Value } from "@/lib/settings";
import { discard, editEntry, fileProblem, loadSettings, saveSection, useSettings, type Outcome } from "@/lib/settings-store";
import { cn } from "@/lib/utils";

const WHEN: Record<ConfigKey, "session" | "both" | "check" | "restart"> = {
  lang: "both", agents: "session", subagents: "session", updateCheck: "both", updateWaitHours: "check", panel: "session", history: "both", terminal: "restart",
};
const SHOWN_ERRORS = 5;

const fieldId = (id: SectionId, key: Key) => `settings-${id}-${key}`;
const focusSave = (id: SectionId) => document.getElementById(`settings-${id}-save`)?.focus();

function labelOf(id: SectionId, key: Key): string {
  const s = t.settings;
  if (id === "config") return s.form[key as ConfigKey];
  if (key === "rules") return s.rulesField;
  if (key === "stateRepo") return t.repoChoice.title;
  return key === "lang" ? s.projectLang : s[key as Exclude<ProjectKey, "lang" | "stateRepo">];
}

function valueText(id: SectionId, key: Key, value: Value): string {
  const s = t.settings;
  if (key === "stateRepo") return value === true ? t.repoChoice.two : t.repoChoice.one;
  if (typeof value === "boolean") return value ? s.on : s.off;
  if (key === "lang") return value === "it" ? s.form.langNames[0]! : value === "en" ? s.form.langNames[1]! : s.eachTime;
  return value || (key === "agents" && value === "" ? s.allAgents : "—");
}

function Note({ id, warn = false, children }: { id?: string; warn?: boolean; children: ReactNode }) {
  return (
    <p id={id} className={cn("rounded-lg border px-3 py-2 text-body-sm", warn && "border-warn/50")}>
      {children}
    </p>
  );
}

interface EntryProps {
  id: SectionId;
  section: Section;
  outcome: Outcome;
}

/** Why an entry of config.json is only read here; undefined if it can be changed. */
function readOnly(section: Section, key: ConfigKey): string | undefined {
  const s = t.settings;
  if (idle(section, key)) return s.checkOff;
  if (key in section.file.fixed) return s.fixed(optionOf(key, section.file.fixed[key]!));
  if (key === "terminal" && section.file.values?.terminal === false) return s.terminalBack;
  return section.file.state === "locked" ? "" : undefined;
}

/** «Only some»: the field with codes and ids. */
function AgentsField({ outcome, value }: { outcome: Outcome; value: Value }) {
  const s = t.settings;
  const base = fieldId("config", "agents");
  const error = outcome.errors.agents;
  return (
    <div className="flex flex-col gap-1.5 pt-2">
      <FieldLabel htmlFor={base}>{s.agentsField}</FieldLabel>
      <Input
        id={base}
        value={typeof value === "string" ? value : ""}
        onChange={(e) => editEntry("config", "agents", e.target.value === "" ? null : e.target.value)}
        maxLength={500}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        aria-invalid={error ? true : undefined}
        aria-describedby={ids(error && `${base}-error`, `${base}-hint`)}
        className={cn("font-mono", CONTROL)}
      />
      <FieldError id={`${base}-error`} text={error} />
      <p id={`${base}-hint`} className={HINT}>
        <Inline text={s.agentsHint} />
      </p>
    </div>
  );
}

function ConfigControl({ k, section, value, base, describedBy, error }: { k: ConfigKey; section: Section; value: Value; base: string; describedBy: string | undefined; error: string | undefined }) {
  const s = t.settings;
  const set = (v: Value) => editEntry("config", k, v);
  if (k === "lang") return <Choices base={base} value={String(value)} options={[["it", s.form.langNames[0]!], ["en", s.form.langNames[1]!]]} labelledBy={`${base}-label`} describedBy={describedBy} onChange={set} />;
  if (k === "agents") {
    // Back to «Only some» gives back the agents saved, if any.
    const some = () => set(section.file.values?.agents || null);
    return <Choices base={`${base}-of`} value={value === "" ? "all" : "some"} options={[["all", s.allAgents], ["some", s.someAgents]]} labelledBy={`${base}-label`} describedBy={describedBy} onChange={(v) => (v === "all" ? set("") : some())} />;
  }
  if (k === "updateWaitHours")
    return <Input id={base} inputMode="numeric" value={String(value ?? "")} onChange={(e) => set(e.target.value)} maxLength={9} autoComplete="off" aria-invalid={error ? true : undefined} aria-describedby={describedBy} className={cn("w-20", CONTROL)} />;
  return <Switch id={base} aria-labelledby={`${base}-label`} aria-describedby={describedBy} checked={value === true} onCheckedChange={(on) => set(on)} className="mt-0.5" />;
}

/** What the user must know before saving: what turning off the panel or its terminal brings, and the history that goes with the panel. */
function noteOf(section: Section, key: ConfigKey): string {
  const s = t.settings;
  if (readOnly(section, key) !== undefined) return "";
  if (key === "history" && section.file.historyUnchosen && section.edits.history === undefined) return shown(section, "panel") ? s.historyWithPanel : s.historyUnchosen;
  if (section.edits[key] !== false) return "";
  // F165-07: the panel off does not stop the history, which has its own switch (PRIV-165-04).
  if (key === "panel") return `${s.panelOff} ${shown(section, "history") ? s.historyGoesOn : s.historyStaysOff}`;
  return key === "terminal" ? s.terminalOff : "";
}

/** One entry of config.json: name, help, when it applies, the control or, where it cannot be changed, its value. */
function ConfigEntry({ k, section, outcome }: { k: ConfigKey } & Omit<EntryProps, "id">) {
  const s = t.settings;
  const base = fieldId("config", k);
  const value = shown(section, k);
  const why = readOnly(section, k);
  const error = outcome.errors[k];
  const help = k === "agents" ? "" : k === "terminal" ? s.terminalHelp : s.form[`${k}Help`];
  const warning = noteOf(section, k);
  const radios = k === "lang" || k === "agents";
  // F172-14: what the subagents use, read before saving too.
  const use = k === "subagents" && value === true;
  const describedBy = ids(error && `${base}-error`, help && `${base}-help`, `${base}-when`, (warning || use) && `${base}-note`);
  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-6 gap-y-1", radios && why === undefined && "max-sm:grid-cols-1 max-sm:gap-y-2")}>
      <div className="flex min-w-0 flex-col gap-0.5">
        {why === undefined && !radios ? (
          <FieldLabel id={`${base}-label`} htmlFor={base}>
            {s.form[k]}
          </FieldLabel>
        ) : (
          <p id={`${base}-label`} className="text-sm font-medium">
            {s.form[k]}
          </p>
        )}
        {help && (
          <p id={`${base}-help`} className={HINT}>
            {help}
          </p>
        )}
        <p id={`${base}-when`} className={HINT}>
          {s.when[WHEN[k]]}
        </p>
      </div>
      {why === undefined ? (
        <ConfigControl k={k} section={section} value={value} base={base} describedBy={describedBy} error={k === "agents" ? undefined : error} />
      ) : (
        <p className={cn("flex items-center gap-1.5 text-sm break-all", k === "agents" && value && "font-mono")}>
          {k in section.file.fixed && !idle(section, k) && <LockIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />}
          {valueText("config", k, value)}
        </p>
      )}
      {k !== "agents" && error && (
        <div className="col-span-full">
          <FieldError id={`${base}-error`} text={error} />
        </div>
      )}
      {k === "agents" && why === undefined && value !== "" && (
        <Reveal>
          <AgentsField outcome={outcome} value={value} />
        </Reveal>
      )}
      {why && (
        <Reveal>
          <p className={HINT}>
            <Inline text={why} />
          </p>
        </Reveal>
      )}
      {warning && (
        <Reveal>
          <Note id={`${base}-note`} warn>
            <Inline text={warning} />
          </Note>
        </Reveal>
      )}
      {use && (
        <Reveal>
          <div className="flex flex-col gap-1.5">
            <Note id={`${base}-note`}>
              <SubagentsUse squad={shown(section, "agents")} />
            </Note>
            <p className={HINT}>{s.subagentsFiles}</p>
          </div>
        </Reveal>
      )}
    </div>
  );
}

function Group({ legend, hint, children }: { legend: string; hint?: string; children: ReactNode }) {
  return (
    <FieldSet className="gap-5">
      <FieldLegend className="mb-4 w-full border-b pb-1.5 text-sm! text-muted-foreground">{legend}</FieldLegend>
      {hint && (
        <p className={`${HINT} -mt-2`}>
          <Inline text={hint} />
        </p>
      )}
      {children}
    </FieldSet>
  );
}

function ConfigEntries({ section, outcome, restart }: Omit<EntryProps, "id"> & { restart: boolean }) {
  const s = t.settings;
  const entry = (k: ConfigKey) => <ConfigEntry key={k} k={k} section={section} outcome={outcome} />;
  return (
    <>
      <Group legend={s.groups.agents}>{(["lang", "agents", "subagents"] as const).map(entry)}</Group>
      <Group legend={s.groups.updates}>
        {(["updateCheck", "updateWaitHours"] as const).map(entry)}
      </Group>
      <Group legend={s.groups.panel}>{(["panel", "history", "terminal"] as const).map(entry)}</Group>
      {Object.keys(section.file.fixed).length > 0 && <p className={HINT}>{s.limits}</p>}
      {restart && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2">
          <p className="text-body-sm">{s.restartNeeded}</p>
          <RestartButton />
        </div>
      )}
    </>
  );
}

/** A text of new-projects.json, with its error under the field. */
function TextEntry({ k, section, outcome, help, mono = false, maxLength }: { k: "parent" | "owner"; help: string; mono?: boolean; maxLength: number } & Omit<EntryProps, "id">) {
  const base = fieldId("projects", k);
  const error = outcome.errors[k];
  const locked = section.file.state === "locked";
  const value = shown(section, k);
  return (
    <div className="flex flex-col gap-1.5">
      {locked ? <p className="text-sm font-medium">{labelOf("projects", k)}</p> : <FieldLabel htmlFor={base}>{labelOf("projects", k)}</FieldLabel>}
      {locked ? (
        <p className={cn("text-sm break-all", mono && "font-mono")}>{valueText("projects", k, value)}</p>
      ) : (
        <Input
          id={base}
          value={String(value ?? "")}
          onChange={(e) => editEntry("projects", k, e.target.value)}
          maxLength={maxLength}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={ids(error && `${base}-error`, `${base}-hint`)}
          className={cn(mono && "font-mono", CONTROL)}
        />
      )}
      <FieldError id={`${base}-error`} text={error} />
      <p id={`${base}-hint`} className={HINT}>
        {help}
      </p>
    </div>
  );
}

function CheckEntry({ k, section, help }: { k: "subagents" | "reminder" | "stopCheck"; section: Section; help: string }) {
  const base = fieldId("projects", k);
  const value = shown(section, k);
  if (section.file.state === "locked")
    return (
      <div className="flex items-start justify-between gap-6">
        <div>
          <p className="text-sm font-medium">{labelOf("projects", k)}</p>
          <p className={HINT}>{help}</p>
        </div>
        <p className="text-sm">{valueText("projects", k, value)}</p>
      </div>
    );
  return (
    <div className="flex items-start gap-2.5">
      <Checkbox id={base} aria-describedby={`${base}-hint`} checked={value === true} onCheckedChange={(on) => editEntry("projects", k, on)} className={cn("mt-0.5", CONTROL)} />
      <div className="flex min-w-0 flex-col gap-0.5">
        <FieldLabel htmlFor={base}>{labelOf("projects", k)}</FieldLabel>
        <p id={`${base}-hint`} className={HINT}>
          {help}
        </p>
      </div>
    </div>
  );
}

function ProjectEntries({ section, outcome, subagentsOn }: Omit<EntryProps, "id"> & { subagentsOn: boolean }) {
  const s = t.settings;
  const lang = fieldId("projects", "lang");
  return (
    <>
      <Group legend={s.inForm} hint={s.inFormHint}>
        {/* The server refuses a folder over 1024 bytes and says so; the field only keeps the request within its limit. */}
        <TextEntry k="parent" section={section} outcome={outcome} help={s.parentHelp} mono maxLength={2000} />
        <div className="flex flex-col gap-1.5">
          <p id={`${lang}-label`} className="text-sm font-medium">
            {s.projectLang}
          </p>
          {section.file.state === "locked" ? (
            <p className="text-sm">{valueText("projects", "lang", shown(section, "lang"))}</p>
          ) : (
            <Choices
              base={lang}
              value={String(shown(section, "lang") ?? "")}
              options={[["", s.eachTime], ["it", s.form.langNames[0]!], ["en", s.form.langNames[1]!]]}
              labelledBy={`${lang}-label`}
              onChange={(v) => editEntry("projects", "lang", v)}
            />
          )}
        </div>
        <TextEntry k="owner" section={section} outcome={outcome} help={s.ownerHelp} maxLength={100} />
        {section.file.state === "locked" ? (
          <div className="flex flex-col gap-1.5">
            <p className="text-sm font-medium">{t.repoChoice.title}</p>
            <p className="text-sm">{valueText("projects", "stateRepo", shown(section, "stateRepo"))}</p>
          </div>
        ) : (
          <RepoChoice base={fieldId("projects", "stateRepo")} separate={shown(section, "stateRepo") === true} onChange={(separate) => editEntry("projects", "stateRepo", separate)} />
        )}
      </Group>
      <Group legend={s.inFiles} hint={s.inFilesHint}>
        <CheckEntry k="subagents" section={section} help={subagentsOn ? s.subagentsHelpOn : s.subagentsHelp} />
        <CheckEntry k="reminder" section={section} help={s.reminderHelp} />
        <CheckEntry k="stopCheck" section={section} help={s.stopCheckHelp} />
      </Group>
    </>
  );
}

/** «Go to line»: selects it in the field and brings it into view. */
function goToLine(line: number): void {
  const field = document.getElementById(fieldId("rules", "rules")) as HTMLTextAreaElement | null;
  if (!field) return;
  field.focus();
  field.setSelectionRange(...lineRange(field.value, line));
  // ponytail: by the share of lines, so long lines that wrap make it approximate; the selection is exact.
  const lines = field.value.split("\n").length;
  field.scrollTop = Math.max(0, ((line - 1) / lines) * field.scrollHeight - field.clientHeight / 3);
}

/** The focus goes to what a save brought (errors, a changed file), once per save and not when the page is mounted. */
function useAttention(attempt: number) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useRef(attempt);
  useEffect(() => {
    if (attempt !== seen.current) ref.current?.focus();
    seen.current = attempt;
  }, [attempt]);
  return ref;
}

/** The reasons the rules were refused, above the field: line and what to do, never the line's text (SEC-161-18). */
function RulesErrors({ outcome }: { outcome: Outcome }) {
  const s = t.settings;
  const title = useAttention(outcome.attempt);
  const { rules } = outcome;
  if (rules.length === 0) return null;
  return (
    <Alert role="group" aria-labelledby="settings-rules-errors" variant="destructive">
      <TriangleAlertIcon aria-hidden />
      <AlertTitle id="settings-rules-errors" ref={title} tabIndex={-1} className="outline-none">
        {s.notSaved(rules.length)}
      </AlertTitle>
      <AlertDescription className="text-foreground!">
        <ul className="mt-1 flex flex-col gap-2">
          {rules.slice(0, SHOWN_ERRORS).map(({ line, text }, i) => (
            <li key={i} className="flex flex-col items-start wrap-anywhere">
              {text}
              {line !== null && (
                <Button variant="link" size="sm" className="h-6 px-0" onClick={() => goToLine(line)}>
                  {s.goTo(line)}
                </Button>
              )}
            </li>
          ))}
          {rules.length > SHOWN_ERRORS && <li>{s.more(rules.length - SHOWN_ERRORS)}</li>}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

/** The bytes used: read with the field, not announced at every key; going over the limit is announced once (A11Y-161-20). */
function RulesBytes({ id, text }: { id: string; text: string }) {
  const s = t.settings;
  const used = rulesBytes(text);
  const over = used - MAX_RULES_BYTES;
  const [said, setSaid] = useState("");
  if (over > 0 !== (said !== "")) setSaid(over > 0 ? s.rulesLong(over) : "");
  return (
    <>
      <p id={id} className={over > 0 ? "text-body-sm text-destructive" : HINT}>
        {over > 0 ? s.rulesLong(over) : s.bytes(num(used))}
      </p>
      <p role="status" className="sr-only">
        {said}
      </p>
    </>
  );
}

function RulesDate({ section }: { section: Section }) {
  const s = t.settings;
  const { values, changedAt } = section.file;
  if (!values?.rules) return <p className={HINT}>{s.noRules}</p>;
  if (!changedAt) return <p className={HINT}>{s.noDate}</p>;
  const at = `${new Date(changedAt).toLocaleDateString(t.locale, { day: "numeric", month: "long", year: "numeric" })}, ${time(changedAt)}`;
  return (
    <p className={HINT}>
      <strong className="font-medium text-foreground">{s.changedAt(at)}</strong> {s.changedAtHelp}
    </p>
  );
}

const PRE = "font-mono text-mono-sm whitespace-pre-wrap wrap-anywhere text-muted-foreground";

function Disclosure({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Accordion className="rounded-lg border px-3">
      <AccordionItem value="open">
        <AccordionTrigger>{title}</AccordionTrigger>
        <AccordionContent>{children}</AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

function RulesEntries({ section, outcome }: Omit<EntryProps, "id">) {
  const s = t.settings;
  const base = fieldId("rules", "rules");
  const text = String(shown(section, "rules") ?? "");
  const invalid = outcome.rules.length > 0 || rulesBytes(text) > MAX_RULES_BYTES;
  return (
    <>
      <Alert role="note" className="border-warn/50">
        <TriangleAlertIcon aria-hidden className="text-warn" />
        <AlertTitle>{s.secrets}</AlertTitle>
        <AlertDescription>{s.secretsText}</AlertDescription>
      </Alert>
      <RulesErrors outcome={outcome} />
      <div className="flex flex-col gap-1.5">
        {section.file.state === "locked" ? (
          <>
            <p className="text-sm font-medium">{s.rulesField}</p>
            <pre className={PRE}>{text || "—"}</pre>
          </>
        ) : (
          <>
            <FieldLabel htmlFor={base}>{s.rulesField}</FieldLabel>
            <Textarea
              id={base}
              value={text}
              onChange={(e) => editEntry("rules", "rules", e.target.value)}
              spellCheck={false}
              aria-invalid={invalid ? true : undefined}
              aria-describedby={ids(outcome.rules.length > 0 && "settings-rules-errors", `${base}-bytes`)}
              // Not in dvh: with it Safari's engine keeps the old styles of the whole page when the window narrows (UX-161-13).
              className={cn("max-h-96 min-h-48", CONTROL)}
            />
            <RulesBytes id={`${base}-bytes`} text={text} />
          </>
        )}
      </div>
      <RulesDate section={section} />
      <Disclosure title={s.preview}>
        <pre className={PRE}>{`${s.commonRules}\n\n…`}</pre>
      </Disclosure>
      <p className={HINT}>
        <Inline text={s.ownRules} />
      </p>
    </>
  );
}

/** 409: what changed elsewhere among the user's entries, then «Reload» or «Save anyway». */
function Changed({ id, section, outcome }: EntryProps) {
  const s = t.settings;
  const title = useAttention(outcome.attempt);
  const now = outcome.conflict;
  if (!now) return null;
  const keys = conflicts(section, now);
  return (
    <Alert role="group" aria-labelledby={`settings-${id}-changed`} className="border-warn/50">
      <TriangleAlertIcon aria-hidden className="text-warn" />
      <AlertTitle id={`settings-${id}-changed`} ref={title} tabIndex={-1} className="outline-none">
        {s.changed}
      </AlertTitle>
      <AlertDescription className="flex min-w-0 flex-col gap-3">
        <span>{s.changedText}</span>
        {id === "rules" ? (
          <Disclosure title={s.showRules}>
            <pre className={PRE}>{valueText("rules", "rules", now.values?.rules ?? null)}</pre>
          </Disclosure>
        ) : (
          keys.length > 0 && (
            <dl className="flex flex-col gap-2 text-foreground">
              {keys.map((key) => (
                <div key={key}>
                  <dt className="font-medium">{labelOf(id, key)}</dt>
                  <dd className="wrap-anywhere">
                    {s.inFile} {valueText(id, key, now.values?.[key] ?? null)} · {s.yours} {valueText(id, key, shown(section, key))}
                  </dd>
                </div>
              ))}
            </dl>
          )
        )}
        <span className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => (focusSave(id), discard(id))}>
            {s.reload}
          </Button>
          <Button size="sm" onClick={() => (focusSave(id), void saveSection(id, true))}>
            {s.anyway}
          </Button>
        </span>
      </AlertDescription>
    </Alert>
  );
}

/** 422 of a section with fields: how many, with a way to each. */
function FieldErrors({ id, outcome }: Omit<EntryProps, "section">) {
  const title = useAttention(outcome.attempt);
  // In the order of the page, not in the server's.
  const keys = SECTION_KEYS[id].filter((key) => key in outcome.errors);
  if (keys.length === 0) return null;
  return (
    <Alert role="group" aria-labelledby={`settings-${id}-errors`} variant="destructive">
      <TriangleAlertIcon aria-hidden />
      <AlertTitle id={`settings-${id}-errors`} ref={title} tabIndex={-1} className="outline-none">
        {t.settings.notSaved(keys.length)}
      </AlertTitle>
      <AlertDescription>
        <ul className="flex flex-col items-start">
          {keys.map((key) => (
            <li key={key}>
              <Button variant="link" size="sm" className="h-6 px-0" onClick={() => document.getElementById(fieldId(id, key))?.focus()}>
                {labelOf(id, key)}
              </Button>
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

function savedText(id: SectionId, { at, keys }: NonNullable<Outcome["saved"]>): string {
  const s = t.settings;
  const when = id === "config" ? [...new Set(keys.map((key) => s.when[WHEN[key as ConfigKey]]))] : [s.projectsText];
  return [s.saved(time(at)), ...when].join(" ");
}

function Footer({ id, section, outcome }: EntryProps) {
  const s = t.settings;
  const changed = dirty(section);
  return (
    <div className="flex flex-col gap-3 border-t pt-4">
      {id !== "rules" && <FieldErrors id={id} outcome={outcome} />}
      <Changed id={id} section={section} outcome={outcome} />
      {outcome.problem && (
        <Alert variant="destructive">
          <TriangleAlertIcon aria-hidden />
          <AlertDescription className="flex flex-col items-start gap-2">
            <span>
              <Inline text={outcome.problem} />
            </span>
            <Button variant="outline" size="sm" onClick={() => (focusSave(id), void saveSection(id))}>
              {s.retry}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button id={`settings-${id}-save`} type="submit" focusableWhenDisabled disabled={!changed || outcome.busy} className={OFF}>
          {outcome.busy && <Spinner aria-hidden />}
          {outcome.busy ? s.saving : s.save[id]}
        </Button>
        {changed && !outcome.busy && (
          <Button variant="outline" onClick={() => (focusSave(id), discard(id))}>
            {s.discard}
          </Button>
        )}
        <p role="status" className="min-w-0 text-body-sm text-ok">
          {outcome.saved && savedText(id, outcome.saved)}
        </p>
      </div>
    </div>
  );
}

function SectionCard({ id, section, outcome, restart, subagentsOn }: EntryProps & { restart: boolean; subagentsOn: boolean }) {
  const s = t.settings;
  const { state, values } = section.file;
  const text = id === "projects" ? s.projectsText : id === "rules" ? s.rulesText : "";
  const problem = fileProblem(id, state);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (dirty(section)) void saveSection(id);
  };
  return (
    <Card role="region" aria-labelledby={`settings-${id}`}>
      <CardHeader>
        <h2 id={`settings-${id}`} tabIndex={-1} className="text-headline-md font-semibold outline-none">
          {s.sections[id]}
        </h2>
        {text && <p className={HINT}>{text}</p>}
        {state === "missing" && id !== "rules" && <p className={HINT}>{s.missing}</p>}
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={submit} className="flex flex-col gap-6">
          {problem && (
            <Alert role="note" variant={state === "locked" ? "default" : "destructive"}>
              <TriangleAlertIcon aria-hidden />
              <AlertDescription className="flex flex-col items-start gap-2 wrap-anywhere text-foreground!">
                <span>
                  <Inline text={problem} />
                </span>
                {state !== "locked" && (
                  <Button variant="outline" size="sm" onClick={() => void loadSettings()}>
                    {s.readAgain}
                  </Button>
                )}
              </AlertDescription>
            </Alert>
          )}
          {values && (id === "config" ? <ConfigEntries section={section} outcome={outcome} restart={restart} /> : id === "projects" ? <ProjectEntries section={section} outcome={outcome} subagentsOn={subagentsOn} /> : <RulesEntries section={section} outcome={outcome} />)}
          {values && state !== "locked" && <Footer id={id} section={section} outcome={outcome} />}
        </form>
      </CardContent>
    </Card>
  );
}

/** The skeleton of the three sections, only when the reading takes longer than 300 ms. */
function Loading() {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), 300);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div role="status" className="flex flex-col gap-5">
      {late && (
        <>
          <span className="sr-only">{t.loading}</span>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-56 w-full rounded-xl" />
          ))}
        </>
      )}
    </div>
  );
}

const TARGETS: readonly SettingsTarget[] = [...SETTINGS_SECTIONS, "news"];

export function Settings() {
  const { sections, outcome, restart, failed } = useSettings();
  const { route } = usePanelContext();
  const [news, setNews] = useState(false);
  useEffect(() => void loadSettings(), []);

  // A link to a section (the sidebar's notices, the search, an old address of System): followed once, then out of the
  // address, so a change of language or a reload does not move the page again and the same link works twice.
  const asked = TARGETS.find((id) => id === route.params.get("section"));
  if (asked === "news" && !news) setNews(true);
  // The last three sections are there once their files are read, and those above them have their place.
  const ready = sections !== null || failed;
  useEffect(() => {
    if (!asked || !ready) return;
    // After the page's own title, which takes the focus when the page opens (App.tsx).
    const frame = requestAnimationFrame(() => {
      goToSection(asked);
      location.replace(href("workspace", "settings"));
    });
    return () => cancelAnimationFrame(frame);
  }, [asked, ready]);

  const config = sections?.config.file;
  return (
    <div className="grid items-start gap-x-8 gap-y-5 lg:grid-cols-[12.5rem_minmax(0,1fr)]">
      <SectionNav />
      <div className="flex max-w-3xl min-w-0 flex-col gap-5 *:scroll-mt-20">
        <BrowserCard />
        <NodeCard />
        <UpdateCard news={news} onNews={setNews} fixed={config?.noAutoUpdate ? "--no-auto-update" : null} config={config?.fingerprint ?? ""} onSwitch={() => void loadSettings()} />
        {/* F150-08: only while a registered project has per-project installations of versions before F150. */}
        <MigrationCard />
        <PanelCard />
        {failed && <Failed text={t.stateError} onRetry={() => void loadSettings()} />}
        {sections ? (["config", "projects", "rules"] as const).map((id) => <SectionCard key={id} id={id} section={sections[id]} outcome={outcome[id]} restart={restart} subagentsOn={sections.config.file.values?.subagents === true} />) : !failed && <Loading />}
      </div>
    </div>
  );
}
