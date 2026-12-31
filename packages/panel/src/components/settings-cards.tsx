// The parts of «Common settings» that save at once or only show (F177, RQ6), moved here from System: this browser's
// preferences (F76-09), the panel's state and how it is opened (F151-08), and the list of the page's sections. The panel
// observes, the client's model runs the agents: no switch that changes nothing, and no controls that run them.
import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { CopyButton, prose } from "@/components/common";
import { usePanelContext } from "@/components/panel-context";
import { RestartButton } from "@/components/restart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { date, LANGS, serverLang, t, time, type Lang } from "@/lib/i18n";
import { setPrefs, THEMES, usePrefs, type Theme } from "@/lib/prefs";
import { SETTINGS_SECTIONS, settingsHref, type SettingsSection, type SettingsTarget } from "@/lib/route";
import { cn } from "@/lib/utils";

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

function Section({ id, hint, children }: { id: SettingsSection; hint: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 id={`settings-${id}`} tabIndex={-1} className="text-headline-md font-semibold outline-none">
            {t.settings.sections[id]}
          </h2>
        </CardTitle>
        <CardDescription>{hint}</CardDescription>
      </CardHeader>
      {children}
    </Card>
  );
}

export function BrowserCard() {
  const prefs = usePrefs();
  return (
    <Section id="browser" hint={t.prefsHint}>
      <CardContent className="flex flex-col gap-6">
        <Choice<Lang> id="pref-lang" label={t.language} note={t.langNote} value={prefs.lang} options={LANGS} names={t.langNames} onChange={(lang) => setPrefs({ lang })} />
        <Choice<Theme> id="pref-theme" label={t.theme} value={prefs.theme} options={THEMES} names={t.themes} onChange={(theme) => setPrefs({ theme })} />
        <Toggle id="pref-collapsed" label={t.collapsed} hint={t.collapsedHint} checked={prefs.collapsed} onChange={(collapsed) => setPrefs({ collapsed })} />
        <Toggle id="pref-motion" label={t.reduceMotion} hint={t.reduceMotionHint} checked={prefs.reduceMotion} onChange={(reduceMotion) => setPrefs({ reduceMotion })} />
      </CardContent>
    </Section>
  );
}

const ICON_COMMAND = "aigentrica-mcp panel --icon";
/** The browser runs on the panel's computer (127.0.0.1), so its system is the panel's. */
const SYSTEM = /Mac OS X|Macintosh/.test(navigator.userAgent) ? "mac" : /Windows/.test(navigator.userAgent) ? "windows" : "other";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[12rem_minmax(0,1fr)]">
      <dt className="text-body-md text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-body-md wrap-anywhere">{children}</dd>
    </div>
  );
}

/**
 * The panel's state, the restart and, since F151-08, the command that makes the icon (Windows and macOS only; no button,
 * because a page would write files outside ~/.aigentrica), the permission macOS asks for and when the panel closes (F151-05).
 */
export function PanelCard() {
  const { panel } = usePanelContext();
  const today = panel && date(panel.startedAt) === date(new Date().toISOString());
  return (
    <Section id="panel" hint={t.observe}>
      <CardContent>
        <dl className="divide-y">
          <Row label={t.statusHead}>
            <span className="flex flex-wrap items-center justify-between gap-3">
              <span>{panel && t.panelOn(time(panel.startedAt), today ? "" : date(panel.startedAt), location.host)}</span>
              <RestartButton />
            </span>
          </Row>
          {SYSTEM !== "other" && (
            <Row label={t.iconLabel}>
              <span className="flex flex-col gap-2">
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
          <Row label={t.closesLabel}>{prose(t.closesText)}</Row>
          <Row label={t.serverLang}>{t.langNames[serverLang]}</Row>
          <Row label={t.historyLabel}>
            {panel && (panel.history.on ? `${t.historyOnShort(panel.history.days, panel.history.sessions)} · ` : t.historyOffShort)}
            {panel?.history.on && <span className="font-mono">{panel.history.path}</span>}
          </Row>
        </dl>
      </CardContent>
    </Section>
  );
}

/** Brings a section to the top of the page, below the bar, with the focus on its title; for the news, on their button. */
export function goToSection(target: SettingsTarget): void {
  const title = document.getElementById(`settings-${target}`);
  if (!title) return;
  title.focus({ preventScroll: true });
  (title.closest("[data-slot=card]") ?? title).scrollIntoView({ block: "start" });
}

/** The section being read: the last one that has reached the upper part of the window, or the last of the page at its end. */
function reading(): SettingsSection {
  const { scrollY, innerHeight } = window;
  if (scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 2) return SETTINGS_SECTIONS.at(-1)!;
  return SETTINGS_SECTIONS.findLast((id) => (document.getElementById(`settings-${id}`)?.getBoundingClientRect().top ?? Infinity) < innerHeight / 3) ?? SETTINGS_SECTIONS[0];
}

/** The sections, as links that can be copied; a click stays in the page and adds nothing to Back. */
export function SectionNav() {
  const [current, setCurrent] = useState<SettingsSection>(SETTINGS_SECTIONS[0]);
  useEffect(() => {
    const follow = () => setCurrent(reading());
    window.addEventListener("scroll", follow, { passive: true });
    return () => window.removeEventListener("scroll", follow);
  }, []);
  const open = (event: MouseEvent, id: SettingsSection) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    goToSection(id);
  };
  return (
    <nav aria-label={t.settings.sectionNav} className="flex flex-wrap gap-0.5 lg:sticky lg:top-20 lg:flex-col">
      {SETTINGS_SECTIONS.map((id) => (
        <a
          key={id}
          data-slot="section-link"
          href={settingsHref(id)}
          aria-current={current === id ? "true" : undefined}
          onClick={(event) => open(event, id)}
          className={cn(
            "flex min-h-8 items-center rounded-lg px-2 py-1.5 text-body-md transition-colors duration-(--duration-state) outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50",
            "aria-[current]:bg-secondary aria-[current]:font-medium aria-[current]:text-brand",
          )}
        >
          {t.settings.sections[id]}
        </a>
      ))}
    </nav>
  );
}
