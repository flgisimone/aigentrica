// The shell (F66-04): sidebar with the wordmark, the six views and their badges only where attention is needed, the
// project context and the connection; on the phone a one-line header with the menu in a Sheet. A banner when the session
// is closed (F66-UX-05).
import { BarChart3Icon, ClipboardListIcon, LayoutDashboardIcon, ListChecksIcon, StarIcon, UsersIcon, WifiOffIcon, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { BrandMark, Wordmark } from "@/components/common";
import { usePanelContext } from "@/components/panel-context";
import { AttentionButton } from "@/components/sheets";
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
import { t, time } from "@/lib/i18n";
import { countByPriority, toRate, type PanelState } from "@/lib/model";
import type { GitState } from "../../../mcp/src/project.ts";
import { href, VIEWS, type View } from "@/lib/route";

const ICONS: Record<View, LucideIcon> = {
  overview: LayoutDashboardIcon,
  agents: UsersIcon,
  plan: ClipboardListIcon,
  findings: ListChecksIcon,
  quality: StarIcon,
  usage: BarChart3Icon,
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

/** F66-IA-07: which folders the panel reads, with the git of each. */
function Context({ state }: { state: PanelState }) {
  const { project } = state;
  const rows: [string, string, string][] = project.code
    ? [
        [t.planFolder, project.name, gitLine(project.git)],
        [t.codeFolder, project.code.path, gitLine(project.code.git)],
      ]
    : [[t.thisFolder, project.name, gitLine(project.git)]];
  return (
    <dl className="flex flex-col gap-2 px-2 text-xs">
      {rows.map(([label, path, git]) => (
        <div key={label} className="flex flex-col gap-0.5">
          <dt className="eyebrow text-[0.65rem]">{label}</dt>
          <dd className="truncate font-mono text-foreground" title={path}>
            {path}
          </dd>
          <dd className="text-muted-foreground">{git}</dd>
        </div>
      ))}
    </dl>
  );
}

function Connection() {
  const { link, updatedAt } = usePanelContext();
  const [permission, setPermission] = useState(() => ("Notification" in window ? Notification.permission : "denied"));
  const label = link === "live" ? t.live : link === "lost" ? t.lost : t.connecting;
  return (
    <div className="flex flex-col gap-2 px-2 text-xs">
      <p className="flex items-center gap-2">
        <span aria-hidden className={`size-2 rounded-full ${link === "live" ? "bg-ok" : link === "lost" ? "bg-destructive" : "bg-muted-foreground"}`} />
        {/* Only the state is live: the time changes at every update and would be read again (F46-08). */}
        <span role="status">{label}</span>
        {updatedAt && <span className="text-muted-foreground">· {t.updatedAt(time(updatedAt))}</span>}
      </p>
      {permission === "default" && (
        <Button variant="outline" size="sm" onClick={() => void Notification.requestPermission().then(setPermission)}>
          {t.notify}
        </Button>
      )}
    </div>
  );
}

function Nav() {
  const { route, state } = usePanelContext();
  const { setOpenMobile } = useSidebar();
  return (
    <SidebarMenu>
      {VIEWS.map((view) => {
        const Icon = ICONS[view];
        const n = badge(view, state);
        return (
          <SidebarMenuItem key={view}>
            <SidebarMenuButton
              isActive={route.view === view}
              render={<a href={href(view)} aria-current={route.view === view ? "page" : undefined} aria-label={n > 0 ? t.badgeLabel(t.views[view], n) : undefined} />}
              onClick={() => setOpenMobile(false)}
            >
              <Icon aria-hidden />
              <span>{t.views[view]}</span>
            </SidebarMenuButton>
            {n > 0 && (
              <SidebarMenuBadge aria-hidden className="rounded-full bg-warn/15 text-warn">
                {n}
              </SidebarMenuBadge>
            )}
          </SidebarMenuItem>
        );
      })}
    </SidebarMenu>
  );
}

export function AppSidebar() {
  const { state } = usePanelContext();
  return (
    <Sidebar>
      <SidebarHeader className="gap-3 p-3">
        <a href={href("overview")} className="flex items-center gap-2 text-lg font-semibold no-underline" data-slot="brand">
          <BrandMark className="size-7" />
          <Wordmark />
          <span className="text-sm font-normal text-muted-foreground">{t.panel}</span>
        </a>
        {state && <span className="font-mono text-xs text-muted-foreground">v{state.version}</span>}
        <div className="hidden md:block">
          <AttentionButton />
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <nav aria-label={t.nav}>
              <Nav />
            </nav>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="gap-4 border-t p-3">
        {state && <Context state={state} />}
        <Connection />
      </SidebarFooter>
    </Sidebar>
  );
}

/** Below 768 px: brand, attention and the menu that opens the sidebar in a Sheet (F66-UI-05). */
export function MobileHeader() {
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-background/95 px-3 backdrop-blur md:hidden">
      <SidebarTrigger className="size-11" />
      <a href={href("overview")} className="flex flex-1 items-center gap-2 font-semibold no-underline" data-slot="brand">
        <BrandMark className="size-6" />
        <Wordmark />
      </a>
      <AttentionButton compact />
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

/** The heading of a view: a visible h1 (F66-UI-02) that takes the focus when the view changes (F46). */
export function ViewHeader({ view, actions, children }: { view: View; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="flex flex-col gap-1">
        <h1 id="view-title" tabIndex={-1} className="text-2xl font-semibold outline-none">
          {t.views[view]}
        </h1>
        <p className="text-sm text-muted-foreground">{t.intro[view]}</p>
        {children}
      </div>
      {actions}
    </header>
  );
}

