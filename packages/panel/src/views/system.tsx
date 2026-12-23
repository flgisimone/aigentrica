// System (F76-09, F76-IA-06) on the settings_preferences mockup adapted: the preferences of this browser (language, theme,
// collapsed sidebar, reduced motion) and the read-only status of the panel. No switch that changes nothing, and no
// execution controls: the panel observes, the client's model runs the agents. Since F142-08 the GitHub card: «Save token»;
// since F150-08 «Migration», with a preview and a confirmation; since F150-09 «Automatic update» (state and switch) and
// the language of the open project (the registry, as `projects lang`), the only settings that change the server.
import { CopyButton } from "@/components/common";
import { GitHubTokens } from "@/components/github-token";
import { MigrationCard } from "@/components/migrate";
import { usePanelContext } from "@/components/panel-context";
import { ViewHeader } from "@/components/shell";
import { toast } from "@/components/toaster";
import { AutoUpdateCard } from "@/components/upgrade";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { post } from "@/lib/api";
import { LANGS, serverLang, t, type Lang } from "@/lib/i18n";
import { setPrefs, THEMES, usePrefs, type Theme } from "@/lib/prefs";

function Choice<T extends string>({ id, label, note, value, options, names, onChange }: { id: string; label: string; note?: string; value: T; options: readonly T[]; names: Record<T, string>; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <span id={id} className="text-title-md font-medium">
        {label}
      </span>
      <ToggleGroup aria-labelledby={id} variant="outline" size="sm" value={[value]} onValueChange={(v) => v[0] && onChange(v[0] as T)} className="flex-wrap">
        {options.map((o) => (
          <ToggleGroupItem key={o} value={o} lang={id === "pref-lang" ? o : undefined}>
            {names[o]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {note && <p className="text-body-sm text-muted-foreground">{note}</p>}
    </div>
  );
}

function Toggle({ id, label, hint, checked, onChange }: { id: string; label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <Field orientation="horizontal" className="items-start justify-between gap-4">
      <FieldContent>
        <FieldLabel id={`${id}-label`} htmlFor={id}>
          {label}
        </FieldLabel>
        <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>
      </FieldContent>
      <Switch id={id} aria-labelledby={`${id}-label`} aria-describedby={`${id}-hint`} checked={checked} onCheckedChange={onChange} />
    </Field>
  );
}

/** Text with `code` spans, as prose (F122-05: words are not broken like the paths of the other rows). */
const prose = (text: string) => text.split("`").map((part, i) => (i % 2 ? <code key={i} className="font-mono">{part}</code> : part));

const ICON_COMMAND = "aigentrica-mcp panel --icon";
/** The browser runs on the panel's computer (127.0.0.1), so its system is the panel's. */
const SYSTEM = /Mac OS X|Macintosh/.test(navigator.userAgent) ? "mac" : /Windows/.test(navigator.userAgent) ? "windows" : "other";

/**
 * F151-08: «Opening the panel», in place of Status' «Reopen the panel» row: the command that makes the icon (Windows and
 * macOS only; no button, because a page would write files outside ~/.aigentrica), the permission macOS asks for, and
 * when the panel closes (F151-05).
 */
function OpenPanelCard() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="text-headline-md font-semibold">{t.openHead}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="divide-y">
          {SYSTEM !== "other" && (
            <Row label={t.iconLabel}>
              <span className="flex flex-col gap-2 break-normal">
                <span>{t.iconText}</span>
                <span className="flex flex-wrap items-center gap-2">
                  <code className="rounded bg-muted px-2 py-1 font-mono text-body-sm">{ICON_COMMAND}</code>
                  <CopyButton text={ICON_COMMAND} />
                </span>
                {SYSTEM === "mac" && <span>{t.iconMac}</span>}
                <span>{prose(t.iconRemove)}</span>
              </span>
            </Row>
          )}
          <Row label={t.closesLabel}>
            <span className="block break-normal">{prose(t.closesText)}</span>
          </Row>
        </dl>
      </CardContent>
    </Card>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-2 sm:grid-cols-[12rem_1fr]">
      <dt className="text-body-md text-muted-foreground">{label}</dt>
      <dd className="text-body-md break-all">{children}</dd>
    </div>
  );
}

type ProjectLangValue = Lang | "server";
const PROJECT_LANGS: readonly ProjectLangValue[] = ["server", ...LANGS];

/** F150-09: the language of the open project in the registry, for the next session of Claude Code in that folder. */
function ProjectLang() {
  const { panel, project, refresh } = usePanelContext();
  const entry = panel?.projects.find((p) => p.id === project);
  if (!entry) return null;
  const value: ProjectLangValue = entry.lang ?? "server";
  const names = { server: t.projectLang.server(t.langNames[serverLang]), ...t.langNames } as Record<ProjectLangValue, string>;
  const change = async (next: ProjectLangValue) => {
    const reply = await post("/api/projects/lang", { project: entry.id, lang: next === "server" ? null : next });
    if (reply.status !== 200) return toast(t.projectLang.failed(reply.text || t.noResponse));
    toast(t.projectLang.saved(entry.name, names[next]));
    await refresh();
  };
  return <Choice<ProjectLangValue> id="project-lang" label={t.projectLang.label} note={t.projectLang.hint} value={value} options={PROJECT_LANGS} names={names} onChange={(next) => void change(next)} />;
}

export function System() {
  const { state } = usePanelContext();
  const prefs = usePrefs();
  return (
    <>
      <ViewHeader view="system" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              <h2 className="text-headline-md font-semibold">{t.prefsHead}</h2>
            </CardTitle>
            <CardDescription>{t.prefsHint}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <Choice<Lang> id="pref-lang" label={t.language} note={t.langNote} value={prefs.lang} options={LANGS} names={t.langNames} onChange={(lang) => setPrefs({ lang })} />
            <Choice<Theme> id="pref-theme" label={t.theme} value={prefs.theme} options={THEMES} names={t.themes} onChange={(theme) => setPrefs({ theme })} />
            <Toggle id="pref-collapsed" label={t.collapsed} hint={t.collapsedHint} checked={prefs.collapsed} onChange={(collapsed) => setPrefs({ collapsed })} />
            <Toggle id="pref-motion" label={t.reduceMotion} hint={t.reduceMotionHint} checked={prefs.reduceMotion} onChange={(reduceMotion) => setPrefs({ reduceMotion })} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>
              <h2 className="text-headline-md font-semibold">{t.statusHead}</h2>
            </CardTitle>
            <CardDescription>{t.observe}</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="divide-y">
              <Row label={t.address}>
                <span className="font-mono">{location.origin}</span>
              </Row>
              <Row label={t.versionLabel}>
                <span className="font-mono">{state ? `v${state.version}` : "—"}</span>
                {state?.update && <span className="block text-warn">{state.update}</span>}
              </Row>
              <Row label={t.serverLang}>{t.langNames[serverLang]}</Row>
              <Row label={t.historyLabel}>
                {state ? (state.history.on ? `${t.historyOnShort(state.history.days, state.history.sessions)} · ` : t.historyOffShort) : "—"}
                {state?.history.on && <span className="font-mono">{state.history.path}</span>}
              </Row>
              {state && (
                <Row label={state.project.code ? t.planFolder : t.thisFolder}>
                  <span className="font-mono">{state.project.name}</span>
                </Row>
              )}
              {state?.project.code && (
                <Row label={t.codeFolder}>
                  <span className="font-mono">{state.project.code.path}</span>
                </Row>
              )}
            </dl>
            <div className="mt-4">
              <ProjectLang />
            </div>
          </CardContent>
        </Card>
        <OpenPanelCard />
        {/* F150-09: in place of F118's «Update to»: the launcher's state, the switch and «Update now». */}
        <AutoUpdateCard />
        <GitHubTokens />
        {/* F150-08: only while a registered project has per-project installations of versions before F150. */}
        <MigrationCard />
        {/* F96-06 (GOV-09): what blocks and what only advises, as in the package README. */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>
              <h2 className="text-headline-md font-semibold">{t.controlsHead}</h2>
            </CardTitle>
            <CardDescription>{t.controlsHint}</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  {t.controlsCols.map((h) => (
                    <TableHead key={h}>{h}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {t.controls.map(([control, who, kind]) => (
                  <TableRow key={control}>
                    <TableHead scope="row" className="font-normal whitespace-normal">
                      {control}
                    </TableHead>
                    <TableCell className="whitespace-normal">{who}</TableCell>
                    <TableCell className="whitespace-normal">{kind}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
