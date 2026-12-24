// The Dev Room's left column (F154-04, f154-design.md §1, §2): «Environment», where the project's app runs, how it answers,
// the device and what the canvas shows, and under it «Projects», the studio's Layers. Both open and close.
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AppWindowIcon, Columns2Icon, LayoutTemplateIcon, RefreshCwIcon } from "lucide-react";
import { appUrl, parseAppAddress, type AppAddressProblem } from "../../../../mcp/src/app-frame.ts";
import { AppBadge, OpenApp, stateHelp, stateText } from "@/components/studio/app";
import { Devices } from "@/components/studio/bar";
import { deviceName } from "@/components/studio/common";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { App } from "@/hooks/use-app";
import { CANVASES, type CanvasChoice, type CanvasMode } from "@/lib/app";
import { t } from "@/lib/i18n";
import { PANEL_PORT, setPrefs, usePrefs } from "@/lib/prefs";
import type { Device } from "@/lib/studio";
import { cn } from "@/lib/utils";
import type { RouteGroup } from "../../../../mcp/src/design.ts";

/**
 * Port or address: writing changes nothing, only «Connect» does (A11Y-154-10). The panel takes port and path from it and
 * builds the address itself (SEC-154-01).
 */
function Address({ app, onConnect }: { app: App; onConnect: () => void }) {
  const { apps } = usePrefs();
  const saved = apps[app.project];
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<AppAddressProblem | null>(null);
  const [swapped, setSwapped] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const edit = useRef<HTMLButtonElement>(null);
  const form = !saved || editing;
  // A11Y-154-11: field and text take each other's place, so the focus goes to what replaced the control just used.
  const [moved, setMoved] = useState(0);
  useEffect(() => {
    if (moved > 0) (field.current ?? edit.current)?.focus();
  }, [moved]);
  const connect = (event: FormEvent) => {
    event.preventDefault();
    const read = parseAppAddress(draft, PANEL_PORT);
    if ("problem" in read) {
      setProblem(read.problem);
      field.current?.focus();
      return;
    }
    setPrefs({ apps: { ...apps, [app.project]: read.address } });
    setSwapped(read.swapped);
    setEditing(false);
    setMoved(moved + 1);
    app.recheck();
    onConnect();
  };
  // UX-154-02: «Edit» can be left with the saved address as it was.
  const cancel = () => {
    setProblem(null);
    setEditing(false);
    setMoved(moved + 1);
  };
  const help = saved ? stateHelp(app) : t.app.help.none();
  if (form)
    return (
      <form noValidate onSubmit={connect} className="flex flex-col gap-1.5">
        <div className="flex min-h-6 items-center justify-between gap-2">
          <Label htmlFor={`${id}-field`}>{t.app.field}</Label>
          <AppBadge app={app} />
        </div>
        {/* The whole width, so the example in the placeholder is not cut. */}
        <Input
          ref={field}
          id={`${id}-field`}
          value={draft}
          placeholder={t.app.example}
          maxLength={2100}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-invalid={problem ? true : undefined}
          aria-describedby={`${id}-help ${id}-example`}
          className="h-8 font-mono text-body-sm placeholder:font-sans placeholder:text-label-sm placeholder:tracking-normal"
          onChange={(e) => {
            setDraft(e.target.value);
            setProblem(null);
          }}
          onKeyDown={(e) => saved && e.key === "Escape" && cancel()}
        />
        {/* A placeholder goes at the first letter: the example stays in the field's description (A11Y-154-01). */}
        <span id={`${id}-example`} className="sr-only">
          {t.app.example}
        </span>
        <p id={`${id}-help`} role={problem ? "alert" : undefined} className={`text-body-sm empty:hidden ${problem ? "text-destructive" : "text-muted-foreground"}`}>
          {problem ? t.app.problem[problem] : help}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm">
            {t.app.connect}
          </Button>
          {saved && (
            <Button type="button" variant="ghost" size="sm" onClick={cancel}>
              {t.cancel}
            </Button>
          )}
        </div>
      </form>
    );
  return (
    <div role="group" aria-labelledby={`${id}-name`} className="flex flex-col gap-1.5">
      <div className="flex min-h-6 items-center justify-between gap-2">
        <span id={`${id}-name`} className="text-sm font-medium">
          {t.app.field}
        </span>
        <AppBadge app={app} />
      </div>
      <span className="font-mono text-body-sm [overflow-wrap:anywhere]">{appUrl(saved)}</span>
      {swapped && <p className="text-body-sm text-muted-foreground">{t.app.swapped}</p>}
      {help && <p className="text-body-sm text-muted-foreground">{help}</p>}
      <div className="flex flex-wrap gap-2">
        <Button
          ref={edit}
          variant="outline"
          size="sm"
          onClick={() => {
            setDraft(`${saved.https ? "https://" : ""}localhost:${saved.port}${saved.path === "/" ? "" : saved.path}`);
            setEditing(true);
            setMoved(moved + 1);
          }}
        >
          {t.app.edit}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setPrefs({ apps: Object.fromEntries(Object.entries(apps).filter(([project]) => project !== app.project)) });
            setDraft("");
            setEditing(false);
            setMoved(moved + 1);
          }}
        >
          {t.app.disconnect}
        </Button>
        <Button variant="ghost" size="sm" onClick={app.recheck}>
          {t.app.recheck}
        </Button>
      </div>
    </div>
  );
}

export interface EnvironmentProps {
  app: App;
  mode: CanvasMode;
  choice: CanvasChoice;
  onMode: (mode: CanvasMode) => void;
  /** The route whose versions the devices are; they do not limit the app alone. */
  group: RouteGroup | undefined;
  onDevice: (device: Device) => void;
}

function Environment({ app, mode, choice, onMode, group, onDevice }: EnvironmentProps) {
  const id = useId();
  const { blocked, device, wanted } = choice;
  const why = blocked.prototype ?? blocked.compare;
  return (
    <div className="flex flex-col gap-4">
      <Address app={app} onConnect={() => mode === "prototype" && onMode("app")} />
      {/* Two columns of icons, the words in the tooltips (the user's choice, 2026-12-24). */}
      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
        <span className="text-sm font-medium">{t.design.deviceLabel}</span>
        <span id={`${id}-view`} className="text-sm font-medium">
          {t.app.view}
        </span>
        <Devices device={device} group={group} free={mode === "app"} onDevice={onDevice} column />
        <ToggleGroup aria-labelledby={`${id}-view`} variant="outline" size="sm" spacing={0} className="w-full" value={[mode]} onValueChange={([next]) => next && !blocked[next as CanvasMode] && onMode(next as CanvasMode)}>
          {CANVASES.map((c) => {
            const Icon = VIEW_ICON[c];
            return (
              <Tooltip key={c}>
                <TooltipTrigger
                  render={
                    <ToggleGroupItem
                      value={c}
                      aria-label={t.app.views[c]}
                      // A11Y-154-05: not available, but reachable, and the reason is in view under the group.
                      aria-disabled={blocked[c] ? true : undefined}
                      aria-describedby={blocked[c] ? `${id}-reason` : undefined}
                      className="min-w-0 flex-1 px-1! aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
                    />
                  }
                >
                  <Icon aria-hidden />
                </TooltipTrigger>
                <TooltipContent>{t.app.views[c]}</TooltipContent>
              </Tooltip>
            );
          })}
        </ToggleGroup>
        {why && (
          <p id={`${id}-reason`} className="col-span-2 text-body-sm text-muted-foreground">
            {why === "noScreen" ? t.app.noScreen(deviceName(wanted)) : t.app.noPrototypes}
          </p>
        )}
      </div>
      {app.address && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={app.reload}>
            <RefreshCwIcon aria-hidden data-icon="inline-start" />
            {t.app.reload}
          </Button>
          <OpenApp url={app.url} primary={app.state === "forbidden"} />
        </div>
      )}
    </div>
  );
}

// The heading stays in view while its section scrolls: it is the <h3>, whose box the trigger cannot leave.
const SECTION = "[&>h3]:sticky [&>h3]:top-0 [&>h3]:z-10";
const VIEW_ICON = { prototype: LayoutTemplateIcon, app: AppWindowIcon, compare: Columns2Icon } as const;
const SECTIONS = ["environment", "projects"];
const TRIGGER = "items-center rounded-none bg-sidebar px-3 py-2 hover:no-underline";

/** `children` is Layers: it scrolls in the room left under Environment; in a low window the whole column scrolls too. */
export function EnvironmentColumn({ children, ...environment }: EnvironmentProps & { children: ReactNode }) {
  const { closedSections } = usePrefs();
  const { app } = environment;
  const open = SECTIONS.filter((s) => !closedSections.includes(s));
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {/* A11Y-154-03: said only when the state changes, not at every check. */}
      <p role="status" className="sr-only">
        {app.address && app.state ? t.app.announce(stateText(app)) : ""}
      </p>
      <Accordion multiple value={open} onValueChange={(value) => setPrefs({ closedSections: SECTIONS.filter((s) => !value.includes(s)) })} className="h-full">
        <AccordionItem value="environment" className={cn(SECTION, "shrink-0")}>
          <AccordionTrigger className={TRIGGER}><span className="eyebrow">{t.app.title}</span></AccordionTrigger>
          <AccordionContent className="px-3 pt-1 pb-4 [&_a]:no-underline [&_p:not(:last-child)]:mb-0">
            {/* Another project starts from its own address, not from a half-written one. */}
            <Environment key={app.project} {...environment} />
          </AccordionContent>
        </AccordionItem>
        <AccordionItem value="projects" className={cn(SECTION, open.includes("projects") && "min-h-48 flex-1 overflow-y-auto")}>
          <AccordionTrigger className={TRIGGER}><span className="eyebrow">{t.app.projects}</span></AccordionTrigger>
          <AccordionContent className="pb-0 [&_a]:no-underline [&_p:not(:last-child)]:mb-0">{children}</AccordionContent>
        </AccordionItem>
      </Accordion>
    </div>
  );
}
