// The shell (F66-04, F76-02): sidebar in groups (Session, Cowork since F81, Project, Insights, System), collapsible to
// icons with the name in a tooltip, with project, phase in progress, folders and connection at the bottom; a top bar with
// where you are, search (palette), language, theme, «Share the token totals» and attention, the same on the phone, where
// the sidebar opens in a Sheet. A banner when the session is closed (F66-UX-05).
import {
  ActivityIcon,
  BarChart3Icon,
  ClipboardListIcon,
  KanbanIcon,
  LayoutTemplateIcon,
  LayoutDashboardIcon,
  ListChecksIcon,
  ListTodoIcon,
  LoaderIcon,
  MessagesSquareIcon,
  MilestoneIcon,
  MoonIcon,
  ScaleIcon,
  Settings2Icon,
  StarIcon,
  SunIcon,
  UsersIcon,
  WifiIcon,
  WifiOffIcon,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { BrandMark, Inline, Wordmark } from "@/components/common";
import { PaletteButton } from "@/components/palette-button";
import { usePanelContext } from "@/components/panel-context";
import { ShareDialog } from "@/components/share-dialog";
import { AttentionButton } from "@/components/sheets";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
import { currentLang, t, time } from "@/lib/i18n";
import { countByPriority, toRate, type PanelState } from "@/lib/model";
import { resolvedTheme, setPrefs, usePrefs } from "@/lib/prefs";
import type { GitState } from "../../../mcp/src/project.ts";
import { GROUPS, groupOf, href, type View } from "@/lib/route";

const ICONS: Record<View, LucideIcon> = {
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
  usage: BarChart3Icon,
  quality: StarIcon,
  system: Settings2Icon,
};

/** F66-IA-08: a badge only where something asks for attention. */
function badge(view: View, state: PanelState | null): number {
  if (!state) return 0;
  if (view === "overview") return state.questions.length;
  if (view === "quality") return toRate(state).length;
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

function NavItems({ views }: { views: readonly View[] }) {
  const { route, state } = usePanelContext();
  const { setOpenMobile } = useSidebar();
  return (
    <SidebarMenu>
      {views.map((view) => {
                const Icon = ICONS[view];
                const n = badge(view, state);
                const name = n > 0 ? t.badgeLabel(t.views[view], n) : t.views[view];
                return (
                  <SidebarMenuItem key={view}>
                    <SidebarMenuButton
                      isActive={route.view === view}
                      className="data-active:text-brand"
                      tooltip={name}
                      render={<a href={href(view)} aria-current={route.view === view ? "page" : undefined} aria-label={n > 0 ? name : undefined} />}
                      onClick={() => setOpenMobile(false)}
                    >
                      <Icon aria-hidden />
                      <span>{t.views[view]}</span>
                    </SidebarMenuButton>
                    {n > 0 && (
                      <SidebarMenuBadge aria-hidden className="rounded-full bg-warn/15 font-mono text-warn">
                        {n}
                      </SidebarMenuBadge>
                    )}
                  </SidebarMenuItem>
        );
      })}
    </SidebarMenu>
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
    if (closedGroups.includes(current)) setPrefs({ closedGroups: closedGroups.filter((g) => g !== current) });
  }, [current, closedGroups]);
  if (sidebar === "collapsed" && !isMobile) {
    return GROUPS.map((group) => (
      <SidebarGroup key={group.id} role="group" aria-label={t.navGroups[group.id]}>
        <SidebarGroupContent>
          <NavItems views={group.views} />
        </SidebarGroupContent>
      </SidebarGroup>
    ));
  }
  return (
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
  );
}

export function AppSidebar() {
  const { state } = usePanelContext();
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
        {state && <span className="font-mono text-mono-sm text-muted-foreground group-data-[collapsible=icon]:hidden">v{state.version}</span>}
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label={t.nav}>
          <Nav />
        </nav>
      </SidebarContent>
      <SidebarFooter className="gap-4 border-t p-3 group-data-[collapsible=icon]:p-2">
        {state && <Context state={state} />}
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

/** The top bar (F76-02): menu, where you are, then search, language, theme, sending and attention. */
export function TopBar() {
  const { route, state, shareOpen, setShareOpen } = usePanelContext();
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-1 border-b bg-background/95 px-3 backdrop-blur sm:gap-2 md:px-6">
      <SidebarTrigger className="size-9 shrink-0" />
      <a href={href("overview")} className="flex items-center gap-2 font-semibold no-underline md:hidden" data-slot="brand" aria-label="AIgentrica">
        <BrandMark className="size-6" />
      </a>
      <nav aria-label={t.breadcrumb} className="hidden min-w-0 flex-1 md:block">
        <ol className="flex items-center gap-2 text-body-md text-muted-foreground">
          <li>{t.navGroups[groupOf(route.view)]}</li>
          <li aria-hidden>/</li>
          <li aria-current="page" className="truncate font-medium text-foreground">
            {t.views[route.view]}
          </li>
        </ol>
      </nav>
      <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
        <Connection compact />
        <PaletteButton />
        <LanguageButton />
        <ThemeButton />
        {state?.rating && <ShareDialog what="totals" compact open={shareOpen} onOpenChange={setShareOpen} />}
        <AttentionButton compact />
      </div>
    </header>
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
