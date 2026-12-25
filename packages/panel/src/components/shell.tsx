// The shell (F66-04, F76-02): sidebar in groups (Session, Cowork since F81, Project), collapsible to icons with
// the name in a tooltip, with project, phase in progress, folders and connection at the bottom; a top bar with where you
// are, search (palette), language, theme, Usage and Measurements (F145), System (F118), «Share the token totals» and attention.
// On the phone Usage and Measurements stay in the menu, where the sidebar opens in a Sheet and, from 360 px, the Project
// views are also in a bar at the bottom (F118-05).
// A banner when the session is closed (F66-UX-05).
import { ActivityIcon, ArrowLeftIcon, BarChart3Icon, ClipboardListIcon, CloudIcon, FileTextIcon, PlayIcon, RefreshCwIcon, GaugeIcon, KanbanIcon, LayoutDashboardIcon, LayoutGridIcon, LayoutTemplateIcon, ListChecksIcon, ListTodoIcon, LoaderIcon, MessagesSquareIcon, MilestoneIcon, MoonIcon, ScaleIcon, Settings2Icon, SlidersHorizontalIcon, SquareTerminalIcon, SunIcon, TriangleAlertIcon, UsersIcon, WifiIcon, WifiOffIcon, type LucideIcon } from "lucide-react";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { BrandMark, Inline, Wordmark } from "@/components/common";
import { PaletteButton } from "@/components/palette-button";
import { ProjectSelector } from "@/components/project-selector";
import { lastProject, usePanelContext } from "@/components/panel-context";
import { AttentionButton } from "@/components/sheets";
import { useOpenTerminals } from "@/components/terminals";
import { RestartButton, UpdateSignal } from "@/components/upgrade";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { NoKeychain } from "@/components/no-keychain";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { currentLang, date, t, time } from "@/lib/i18n";
import { countByPriority, type PanelState } from "@/lib/model";
import { resolvedTheme, setPrefs, usePrefs } from "@/lib/prefs";
import type { GitState } from "../../../mcp/src/project.ts";
import { backProject, GROUPS, groupOf, href, PROJECT_VIEWS, studioHref, TOP_VIEWS, WORKSPACE_TABS, type View } from "@/lib/route";

const ICONS: Record<View, LucideIcon> = {
  workspace: LayoutGridIcon,
  overview: LayoutDashboardIcon,
  activity: ActivityIcon,
  agents: UsersIcon,
  conversation: MessagesSquareIcon,
  decisions: ScaleIcon,
  plan: ClipboardListIcon,
  roadmap: MilestoneIcon,
  backlog: ListTodoIcon,
  kanban: KanbanIcon,
  findings: ListChecksIcon,
  prototypes: LayoutTemplateIcon,
  devroom: SquareTerminalIcon,
  usage: BarChart3Icon,
  quality: GaugeIcon,
  system: Settings2Icon,
};

/** F66-IA-08: a badge only where something asks for attention. */
function badge(view: View, state: PanelState | null): number {
  if (!state) return 0;
  if (view === "overview") return state.questions.length;
  if (view === "findings") {
    const c = countByPriority(state.project.findings);
    return c.P0! + c.P1!;
  }
  return 0;
}

function gitLine(git: GitState | null): string {
  if (!git) return t.noGit;
  const files = [git.changed > 0 && t.changed(git.changed), git.untracked > 0 && t.untracked(git.untracked)].filter(Boolean);
  return [t.branch(git.branch), ...(files.length ? files : [t.clean])].join(" · ");
}

/** F66-IA-07: which folders the panel reads, with the git of each; above them the phase in progress (Stitch). */
function Context({ state }: { state: PanelState }) {
  const { project } = state;
  const open = project.openPhase;
  const rows: [string, string, string][] = project.code
    ? [
        [t.planFolder, project.name, gitLine(project.git)],
        [t.codeFolder, project.code.path, gitLine(project.code.git)],
      ]
    : [[t.thisFolder, project.name, gitLine(project.git)]];
  return (
    <dl className="flex flex-col gap-2 px-2 text-body-sm group-data-[collapsible=icon]:hidden">
      {open && (
        <div className="flex flex-col gap-0.5">
          <dt className="eyebrow">{t.openPhase}</dt>
          <dd className="line-clamp-2 text-foreground">
            <a href={href("plan")} className="no-underline hover:underline">
              <Inline text={open.title} />
            </a>
          </dd>
        </div>
      )}
      {rows.map(([label, path, git]) => (
        <div key={label} className="flex flex-col gap-0.5">
          <dt className="eyebrow">{label}</dt>
          <dd className="truncate font-mono text-foreground" title={path}>
            {path}
          </dd>
          <dd className="text-muted-foreground">{git}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The connection. The compact one of the top bar, always on screen, is the only live region of the page (F46-08,
 *  F76-A11Y-01); the time stays outside it. */
function Connection({ compact = false }: { compact?: boolean }) {
  const { link, updatedAt } = usePanelContext();
  const [permission, setPermission] = useState(() => ("Notification" in window ? Notification.permission : "denied"));
  const label = link === "live" ? t.live : link === "lost" ? t.lost : t.connecting;
  const Icon = link === "live" ? WifiIcon : link === "lost" ? WifiOffIcon : LoaderIcon;
  return (
    <div className="flex flex-col gap-2 px-2 text-body-sm group-data-[collapsible=icon]:px-0">
      <p className="flex items-center gap-2 group-data-[collapsible=icon]:justify-center">
        {/* A shape for each state, not only a colour (CONVENTIONS §11): the text is hidden when space is short. */}
        <Icon aria-hidden className={`size-4 shrink-0 ${link === "live" ? "text-ok" : link === "lost" ? "text-destructive" : "text-muted-foreground"}`} />
        <span role={compact ? "status" : undefined} className={compact ? "sr-only" : "group-data-[collapsible=icon]:sr-only"}>
          {label}
        </span>
        {updatedAt && !compact && <span className="text-muted-foreground group-data-[collapsible=icon]:hidden">· {t.updatedAt(time(updatedAt))}</span>}
      </p>
      {permission === "default" && !compact && (
        <Button variant="outline" size="sm" className="group-data-[collapsible=icon]:hidden" onClick={() => void Notification.requestPermission().then(setPermission)}>
          {t.notify}
        </Button>
      )}
    </div>
  );
}

/** The name of a view's item with its badge: «Findings, 2 to look at»; «Dev Room, 2 terminals open» (F153-A11Y-06). */
const itemName = (view: View, n: number) => (n === 0 ? t.views[view] : view === "devroom" ? t.devroom.navOpen(n) : t.badgeLabel(t.views[view], n));

function NavItems({ views }: { views: readonly View[] }) {
  const { route, state } = usePanelContext();
  const { setOpenMobile } = useSidebar();
  const terminals = useOpenTerminals();
  const studio = route.view === "devroom" && route.params.get("studio") === "1";
  return (
    <SidebarMenu>
      {views.map((view) => {
        const Icon = ICONS[view];
        // F153-09: the Dev Room counts its open terminals, in a neutral badge: they ask for no attention.
        const n = view === "devroom" ? terminals : badge(view, state);
        const name = itemName(view, n);
        const active = route.view === view && !studio;
        return (
          <Fragment key={view}>
            <SidebarMenuItem>
              <SidebarMenuButton
                isActive={active}
                className={view === "devroom" ? "text-devroom hover:text-devroom! data-active:text-devroom" : "data-active:text-brand"}
                tooltip={name}
                render={<a href={href(view)} aria-current={active ? "page" : undefined} aria-label={n > 0 ? name : undefined} />}
                onClick={() => setOpenMobile(false)}
              >
                <Icon aria-hidden />
                <span>{t.views[view]}</span>
              </SidebarMenuButton>
              {n > 0 && (
                <SidebarMenuBadge aria-hidden className={`rounded-full font-mono ${view === "devroom" ? "bg-muted text-muted-foreground" : "bg-warn/15 text-warn"}`}>
                  {n}
                </SidebarMenuBadge>
              )}
            </SidebarMenuItem>
            {/* The Design Studio at full window, under the Dev Room it lives in (the user's choice, 2026-12-24, F153-15); the Dev Room in orange, the studio in its pink. */}
            {view === "devroom" && (
              <SidebarMenuItem>
                {/* F118-07: its own colour and a cloud for «external service» (1.4.1: never the colour alone), said in the name. */}
                <SidebarMenuButton
                  isActive={studio}
                  className="text-studio hover:text-studio! data-active:text-studio"
                  tooltip={t.studio.external}
                  render={<a href={studioHref()} aria-current={studio ? "page" : undefined} />}
                  onClick={() => setOpenMobile(false)}
                >
                  <LayoutTemplateIcon aria-hidden />
                  <span>
                    {t.views.prototypes}
                    <span className="sr-only">, {t.studio.external}</span>
                  </span>
                  <CloudIcon aria-hidden className="size-3!" />
                </SidebarMenuButton>
              </SidebarMenuItem>
            )}
          </Fragment>
        );
      })}
    </SidebarMenu>
  );
}

const WORKSPACE_ICONS: Record<(typeof WORKSPACE_TABS)[number], LucideIcon> = { "": LayoutGridIcon, activity: ActivityIcon, usage: BarChart3Icon, settings: SlidersHorizontalIcon };

/** F140-06: with «All projects» the sidebar shows the Workspace's group alone (§1.4). */
function WorkspaceNav() {
  const { route } = usePanelContext();
  const { setOpenMobile } = useSidebar();
  const sub = (WORKSPACE_TABS as readonly string[]).includes(route.sub) ? route.sub : "";
  return (
    <SidebarGroup role="group" aria-labelledby="nav-workspace">
      <h2 id="nav-workspace" className="eyebrow flex h-8 items-center px-2 text-sidebar-foreground/80 group-data-[collapsible=icon]:sr-only">
        {t.navGroups.workspace}
      </h2>
      <SidebarGroupContent>
        <SidebarMenu>
          {WORKSPACE_TABS.map((tab) => {
            const Icon = WORKSPACE_ICONS[tab];
            const active = sub === tab;
            return (
              <SidebarMenuItem key={tab || "overview"}>
                <SidebarMenuButton
                  isActive={active}
                  className="data-active:text-brand"
                  tooltip={t.ws.tabs[tab]}
                  render={<a href={href("workspace", tab)} aria-current={active ? "page" : undefined} />}
                  onClick={() => setOpenMobile(false)}
                >
                  <Icon aria-hidden />
                  <span>{t.ws.tabs[tab]}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

/**
 * F148-02 (#147): a fixed item above the groups, so the Workspace is found without opening the selector. Inside the
 * Workspace the same place leads back to the last project, or opens the selector when there is none to go back to.
 */
function HomeItem() {
  const { route, panel } = usePanelContext();
  const { setOpenMobile } = useSidebar();
  const inside = route.view === "workspace";
  const back = inside && panel ? backProject(panel.projects, lastProject()) : null;
  const label = !inside ? t.views.workspace : back ? t.ws.backTo(back.name) : t.ws.chooseProject;
  const Icon = inside ? ArrowLeftIcon : LayoutGridIcon;
  return (
    <SidebarGroup className="pb-0">
      <SidebarGroupContent>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              className="data-active:text-brand"
              tooltip={inside ? label : t.ws.allProjects}
              render={
                inside && !back ? (
                  // ponytail: the selector keeps its own open state; a click on its button opens it, with the focus inside.
                  <button type="button" onClick={() => document.querySelector<HTMLElement>("[data-project-selector]")?.click()} />
                ) : (
                  <a href={back ? href("overview", "", { project: back.id }) : href("workspace")} onClick={() => setOpenMobile(false)} />
                )
              }
            >
              <Icon aria-hidden />
              <span>{label}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

/**
 * The groups open and close as an accordion (F80), remembered in this browser; arriving at a view opens its group. With
 * the sidebar collapsed to icons every group stays open, since there is no label to open it with.
 */
function Nav() {
  const { route } = usePanelContext();
  const { state: sidebar, isMobile } = useSidebar();
  const { closedGroups } = usePrefs();
  const current = groupOf(route.view);
  useEffect(() => {
    if (current && closedGroups.includes(current)) setPrefs({ closedGroups: closedGroups.filter((g) => g !== current) });
  }, [current, closedGroups]);
  if (route.view === "workspace")
    return (
      <>
        <HomeItem />
        <WorkspaceNav />
      </>
    );
  if (sidebar === "collapsed" && !isMobile) {
    return (
      <>
        <HomeItem />
        {GROUPS.map((group) => (
          <SidebarGroup key={group.id} role="group" aria-label={t.navGroups[group.id]}>
            <SidebarGroupContent>
              <NavItems views={group.views} />
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </>
    );
  }
  return (
    <>
      <HomeItem />
      <Accordion
        multiple
        value={GROUPS.map((g) => g.id).filter((id) => !closedGroups.includes(id))}
        onValueChange={(open) => setPrefs({ closedGroups: GROUPS.map((g) => g.id).filter((id) => !open.includes(id)) })}
      >
        {GROUPS.map((group) => (
          <AccordionItem key={group.id} value={group.id} className="border-none">
            <SidebarGroup role="group" aria-labelledby={`nav-${group.id}`} className="py-1">
              <AccordionTrigger
                id={`nav-${group.id}`}
                className="eyebrow h-8 items-center rounded-md px-2 py-0 text-sidebar-foreground/80 hover:text-sidebar-foreground hover:no-underline"
              >
                {t.navGroups[group.id]}
              </AccordionTrigger>
              <AccordionContent className="pb-0 [&_a]:no-underline">
                <SidebarGroupContent>
                  <NavItems views={group.views} />
                </SidebarGroupContent>
              </AccordionContent>
            </SidebarGroup>
          </AccordionItem>
        ))}
      </Accordion>
      {isMobile && (
        <SidebarGroup role="group" aria-labelledby="nav-insights" className="py-1">
          <h2 id="nav-insights" className="eyebrow text-sm! flex h-8 items-center px-2 text-sidebar-foreground/80">
            {t.navGroups.insights}
          </h2>
          <SidebarGroupContent className="[&_a]:no-underline">
            <NavItems views={TOP_VIEWS} />
          </SidebarGroupContent>
        </SidebarGroup>
      )}
    </>
  );
}

/** F140-06: in the Workspace the footer counts the projects and the live sessions (§1.7). */
function WorkspaceContext() {
  const { panel } = usePanelContext();
  if (!panel) return null;
  const sessions = panel.projects.reduce((n, p) => n + p.sessions, 0) + panel.unregistered.length;
  return <p className="px-2 text-body-sm text-muted-foreground group-data-[collapsible=icon]:hidden">{t.ws.footer(panel.projects.length, sessions)}</p>;
}

export function AppSidebar() {
  const { state, panel, route } = usePanelContext();
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="gap-1 p-3 group-data-[collapsible=icon]:p-2">
        <a href={href("overview")} className="flex items-center gap-2 text-headline-md font-semibold no-underline" data-slot="brand">
          <BrandMark className="size-7 shrink-0" />
          <span className="flex items-baseline gap-2 group-data-[collapsible=icon]:sr-only">
            <Wordmark />
            <span className="text-body-sm font-normal text-muted-foreground">{t.panel}</span>
          </span>
        </a>
        {panel && <span className="font-mono text-mono-sm text-muted-foreground group-data-[collapsible=icon]:hidden">v{panel.version}</span>}
        {/* F147-05: restarting comes first. F150-09: then, with the launcher, only a problem of the automatic update. */}
        {panel?.restart ? <RestartButton version={panel.restart} /> : state && <UpdateSignal />}
        <div className="mt-2 group-data-[collapsible=icon]:mt-1">
          <ProjectSelector />
        </div>
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label={t.nav}>
          <Nav />
        </nav>
      </SidebarContent>
      <SidebarFooter className="gap-4 border-t p-3 group-data-[collapsible=icon]:p-2">
        {route.view === "workspace" ? <WorkspaceContext /> : state && <Context state={state} />}
        <Connection />
      </SidebarFooter>
    </Sidebar>
  );
}

/** IT ⇄ EN (F76-13): the button shows the current language and switches to the other; the visible code starts its name (2.5.3). */
export function LanguageButton() {
  const prefs = usePrefs();
  const next = currentLang() === "it" ? "en" : "it";
  return (
    <Button variant="ghost" size="sm" className="font-mono" onClick={() => setPrefs({ lang: next })} aria-label={`${prefs.lang.toUpperCase()} · ${t.langSwitch(t.langNames[prefs.lang], t.langNames[next])}`}>
      {prefs.lang.toUpperCase()}
    </Button>
  );
}

/** Dark ⇄ light (F76-13); «Match system» is in System. */
export function ThemeButton() {
  const prefs = usePrefs();
  const now = resolvedTheme(prefs.theme);
  return (
    <Button variant="ghost" size="icon-sm" onClick={() => setPrefs({ theme: now === "dark" ? "light" : "dark" })} aria-label={t.themeButton(t.themes[prefs.theme])}>
      {now === "dark" ? <MoonIcon aria-hidden /> : <SunIcon aria-hidden />}
    </Button>
  );
}

/** A view with a button of the top bar, active while it is open: System (F118-05), Usage and Measurements (F145-17). */
function ViewButton({ view, className = "" }: { view: View; className?: string }) {
  const { route } = usePanelContext();
  const active = route.view === view;
  const Icon = ICONS[view];
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className={`${className} ${active ? "bg-accent text-brand" : ""}`}
            render={<a href={href(view)} aria-current={active ? "page" : undefined} aria-label={t.views[view]} />}
          />
        }
      >
        <Icon aria-hidden />
      </TooltipTrigger>
      <TooltipContent>{t.views[view]}</TooltipContent>
    </Tooltip>
  );
}

/**
 * The Project views at the bottom (F118-05), only where the sidebar is in the menu (below md) and from 360 px: six items
 * of at least 56×48 px (2.5.8 asks for 24×24). Below 360 px no bar, the views stay in the menu. CSS only, no script.
 * Same badge and names as the sidebar.
 */
export function ProjectBar() {
  const { route, state } = usePanelContext();
  const terminals = useOpenTerminals();
  if (route.view === "workspace") return null;
  return (
    <nav
      aria-label={t.navGroups.project}
      className="fixed inset-x-0 bottom-0 z-20 hidden border-t bg-sidebar pb-[env(safe-area-inset-bottom)] min-[360px]:flex md:hidden"
    >
      {PROJECT_VIEWS.map((view) => {
        const Icon = ICONS[view];
        const n = view === "devroom" ? terminals : badge(view, state);
        const active = route.view === view;
        const label = t.views[view];
        const name = itemName(view, n);
        return (
          <a
            key={view}
            href={href(view)}
            aria-current={active ? "page" : undefined}
            aria-label={name !== label ? name : undefined}
            className={`relative flex h-14 min-w-14 flex-1 flex-col items-center justify-center gap-0.5 text-label-sm no-underline transition-colors duration-[var(--duration-state)] ${
              active ? "text-brand before:absolute before:top-0 before:h-0.5 before:w-8 before:rounded-full before:bg-brand" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <span className="relative">
              <Icon aria-hidden className="size-5" />
              {n > 0 && (
                <span aria-hidden className="absolute -top-1.5 -right-2.5 min-w-4 rounded-full bg-warn/15 px-1 text-center font-mono text-[10px] leading-4 text-warn">
                  {n}
                </span>
              )}
            </span>
            <span>{label}</span>
          </a>
        );
      })}
    </nav>
  );
}

/** The top bar (F76-02): menu, where you are, then search, language, theme, Usage, Measurements, System and attention.
 * Below 360 px (F118-R1) the brand hides (it is in the menu) and the spacing shrinks, so the header fits 320 px (WCAG 1.4.10).
 * From 768 to 1023 px, beside the open sidebar, the path is the page's name alone (F145-17). */
export function TopBar() {
  const { route, panel, project } = usePanelContext();
  const group = route.view === "workspace" ? "workspace" : groupOf(route.view);
  const name = panel?.projects.find((p) => p.id === project)?.name;
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-1 border-b bg-background/95 px-3 backdrop-blur max-[359px]:px-2 sm:gap-2 md:px-6">
      <SidebarTrigger className="size-9 shrink-0" />
      <a href={href("overview")} className="flex items-center gap-2 font-semibold no-underline max-[359px]:hidden md:hidden" data-slot="brand" aria-label="AIgentrica">
        <BrandMark className="size-6" />
      </a>
      <nav aria-label={t.breadcrumb} className="hidden min-w-0 flex-1 md:block">
        <ol className="flex items-center gap-2 text-body-md text-muted-foreground">
          {name && (
            <>
              <li className="hidden truncate lg:block">{name}</li>
              <li aria-hidden className="hidden lg:block">/</li>
            </>
          )}
          {group && (
            <>
              <li className="hidden lg:block">{t.navGroups[group]}</li>
              <li aria-hidden className="hidden lg:block">/</li>
            </>
          )}
          <li aria-current="page" className="truncate font-medium text-foreground">
            {route.view === "workspace" ? t.ws.tabs[(WORKSPACE_TABS as readonly string[]).includes(route.sub) ? (route.sub as (typeof WORKSPACE_TABS)[number]) : ""] : t.views[route.view]}
          </li>
        </ol>
      </nav>
      <div className="ml-auto flex shrink-0 items-center gap-1 max-[359px]:gap-0.5 sm:gap-2">
        <Connection compact />
        <PaletteButton />
        <LanguageButton />
        <ThemeButton />
        {/* The Workspace has its own Usage in the sidebar. */}
        {route.view !== "workspace" && TOP_VIEWS.map((view) => <ViewButton key={view} view={view} className="hidden md:inline-flex" />)}
        <ViewButton view="system" />
        <AttentionButton compact />
      </div>
    </header>
  );
}

const OUTCOMES = ["success", "failure", "cancelled"] as const;

/**
 * F141-06: where the state of the Project views comes from (plan/ files or the GitHub state repository), the reason when a
 * configured GitHub was not read, and the latest Actions run, which opens on GitHub. «Refresh from GitHub» reads it again.
 */
export function StateSource() {
  const { state, refresh } = usePanelContext();
  const [busy, setBusy] = useState(false);
  const source = state?.source;
  if (!source) return null;
  const { run } = source;
  const outcome = !run ? "" : run.status !== "completed" ? t.stateSource.outcome.running : t.stateSource.outcome[OUTCOMES.find((o) => o === run.conclusion) ?? "other"];
  const runText = run ? t.stateSource.run(run.name, outcome, run.branch, `${date(run.createdAt)} ${time(run.createdAt)}`) : "";
  const github = source.kind === "github" && source.repo;
  return (
    <div className="mt-2 flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">
          {github ? <CloudIcon aria-hidden /> : <FileTextIcon aria-hidden />}
          {github ? t.stateSource.github(source.repo!) : t.stateSource.plan}
        </Badge>
        {github && <span className="text-body-sm text-muted-foreground">{t.stateSource.readAt(time(new Date(source.readAt)))}</span>}
        {run &&
          (run.url ? (
            <a href={run.url} target="_blank" rel="noreferrer" className={badgeVariants({ variant: "outline" })}>
              <PlayIcon aria-hidden />
              {runText}
            </a>
          ) : (
            <Badge variant="outline">
              <PlayIcon aria-hidden />
              {runText}
            </Badge>
          ))}
        {/* F155-09: without a keychain GitHub cannot be read here; «Update plan/» in the notice is the one way to refresh. */}
        {source.repo && !source.noKeychain && (
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void refresh(true).finally(() => setBusy(false));
            }}
          >
            <RefreshCwIcon aria-hidden className={busy ? "motion-safe:animate-spin" : undefined} />
            {t.stateSource.refresh}
          </Button>
        )}
      </div>
      {/* F155-06 (#69): without a keychain no warning that asks for a token, but the notice with «Update plan/». */}
      <NoKeychain />
      {source.notice && !source.noKeychain && (
        <Alert className="border-warn/50 motion-safe:animate-in motion-safe:fade-in-0">
          <TriangleAlertIcon aria-hidden className="text-warn" />
          <AlertTitle>{t.stateSource.fallback}</AlertTitle>
          <AlertDescription>{source.notice}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}

export function SessionBanner() {
  const { link, updatedAt, state, refresh } = usePanelContext();
  if (link !== "lost") return null;
  return (
    <Alert variant="destructive" className="mb-6">
      <WifiOffIcon aria-hidden />
      <AlertTitle>{state && updatedAt ? t.sessionClosed(time(updatedAt)) : t.stateError}</AlertTitle>
      <AlertDescription className="flex flex-wrap items-center gap-3">
        {t.sessionClosedHelp}
        <Button variant="outline" size="sm" onClick={() => void refresh()}>
          {t.retry}
        </Button>
      </AlertDescription>
    </Alert>
  );
}

/** F140-07: live sessions whose files this panel cannot read: they are not in the page, so the page says so, for every project. */
export function VersionBanner() {
  const { panel } = usePanelContext();
  const others = panel?.otherSessions ?? [];
  if (!panel || others.length === 0) return null;
  return (
    <Alert className="mb-6 border-warn/50">
      <TriangleAlertIcon aria-hidden className="text-warn" />
      <AlertTitle>{t.ws.otherSessions(others, panel.version)}</AlertTitle>
      <AlertDescription>{t.ws.otherSessionsHelp}</AlertDescription>
    </Alert>
  );
}

/** The heading of a view: a visible h1 (F66-UI-02, F76-A11Y-04: 24 px) that takes the focus when the view changes (F46). */
export function ViewHeader({ view, actions, children }: { view: View; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="flex flex-col gap-1">
        <h1 id="view-title" tabIndex={-1} className="text-headline-lg font-semibold outline-none">
          {t.views[view]}
        </h1>
        <p className="text-body-md text-muted-foreground">{t.intro[view]}</p>
        {children}
      </div>
      {actions}
    </header>
  );
}
