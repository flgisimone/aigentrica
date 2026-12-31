// The panel page (F66, F76): shell, one view at a time from the address, the inspector, the attention Sheet, the palette
// and the short notices. Language and theme are preferences of this browser (F76-13).
import { CSPProvider } from "@base-ui/react/csp-provider";
import { useEffect, useRef, type ReactNode } from "react";
import { InspectorSheet } from "@/components/inspector";
import { OpenRequests } from "@/components/open-requests";
import { PaletteHost } from "@/components/palette-button";
import { PanelProvider, usePanelContext } from "@/components/panel-context";
import { ProjectStatus } from "@/components/project-selector";
import { AttentionSheet } from "@/components/sheets";
import { DevRoom, TerminalsHost } from "@/components/terminals";
import { AppSidebar, ProjectBar, SessionBanner, TopBar, VersionBanner } from "@/components/shell";
import { Toaster } from "@/components/toaster";
import { UnsavedHost } from "@/components/unsaved";
import { UpdateHost } from "@/components/update-now";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { focusViewTitle } from "@/lib/focus";
import { t } from "@/lib/i18n";
import { setPrefs, usePrefs } from "@/lib/prefs";
import { pageOf, workspaceTab, type View } from "@/lib/route";
import { cn } from "@/lib/utils";
import { Activity } from "@/views/activity";
import { Agents } from "@/views/agents";
import { Backlog } from "@/views/backlog";
import { Conversation } from "@/views/conversation";
import { Decisions } from "@/views/decisions";
import { Findings } from "@/views/findings";
import { Kanban } from "@/views/kanban";
import { Overview } from "@/views/overview";
import { Plan } from "@/views/plan";
import { Quality } from "@/views/quality";
import { Roadmap } from "@/views/roadmap";
import { System } from "@/views/system";
import { Usage } from "@/views/usage";
import { FolderMissing, Workspace } from "@/views/workspace";

const VIEW: Record<Exclude<View, "prototypes">, () => React.JSX.Element> = {
  workspace: () => <Workspace />,
  overview: Overview,
  activity: Activity,
  agents: Agents,
  conversation: Conversation,
  decisions: Decisions,
  plan: Plan,
  roadmap: Roadmap,
  backlog: Backlog,
  kanban: Kanban,
  findings: Findings,
  devroom: DevRoom,
  usage: Usage,
  quality: Quality,
  system: System,
};

/** Views of a project that read only the history and Claude Code's files, still open when its folder is gone (§1.7). */
const WITHOUT_FOLDER: readonly View[] = ["activity", "usage", "quality", "system"];

function Main({ view }: { view: Exclude<View, "prototypes"> }) {
  const { route, panel, project } = usePanelContext();
  const Current = VIEW[view];
  const current = panel?.current;
  const first = useRef(true);
  const fill = view === "devroom" && !(current?.missing && !WITHOUT_FOLDER.includes(view));

  // F46: the h1 of the new page takes the focus, except at the first load.
  const page = pageOf(route);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    focusViewTitle();
  }, [page]);

  // The open questions of the project (F168) in the window title, also when the tab is in the background; the project's
  // name tells two tabs apart (§1.2).
  const waiting = panel?.questions.length ?? 0;
  const name = current?.name ?? "";
  // F153-09: the studio over the Dev Room writes its own title; closing it gives the view's back.
  const studio = route.params.get("studio");
  const title = route.view === "workspace" ? t.ws.tabs[workspaceTab(route.sub)] : t.views[route.view];
  useEffect(() => {
    const where = [title, name].filter(Boolean).join(" · ");
    document.title = waiting ? `(${waiting}) ${where} · ${t.title}` : `${where} · ${t.title}`;
  }, [waiting, title, name, studio]);

  // A missing folder says so (§1.7); an id not in the registry has already led to the Workspace (panel-context).
  const body = current?.missing && !WITHOUT_FOLDER.includes(view) ? (
    <FolderMissing name={current.name} denied={current.denied} />
  ) : (
    // A new project mounts the view again, so what a view read for the other project does not stay.
    <Current key={project} />
  );

  return (
    // min-w-0: a wide table scrolls inside its own box instead of widening the page (F66-UI-06). F153-09: the Dev Room
    // fills the window's height, so the terminal takes what the banners leave.
    <SidebarInset className={cn("min-w-0", fill && "h-svh overflow-y-auto")}>
      <TopBar />
      {/* With the bottom Project bar (F118-05) the page ends above it. */}
      <main id="content" className={cn("mx-auto w-full max-w-7xl px-4 py-6 min-[360px]:max-md:pb-[calc(5rem+env(safe-area-inset-bottom))] md:px-8 md:py-8", fill && "flex max-w-none min-h-0 flex-1 flex-col p-0 md:p-0")}>
        <SessionBanner />
        <VersionBanner />
        {current?.missing && WITHOUT_FOLDER.includes(view) && <FolderMissing name={current.name} denied={current.denied} />}
        {body}
      </main>
      <ProjectBar />
    </SidebarInset>
  );
}

function Page() {
  const { route } = usePanelContext();
  // F153-09: «#/prototypes» is replaced by the studio over the Dev Room before it becomes the route (panel-context).
  if (route.view === "prototypes") return null;
  return (
    <>
      <a href="#content" data-slot="skip" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:p-2">
        {t.skip}
      </a>
      <AppSidebar />
      <Main view={route.view} />
    </>
  );
}

/** F154: the Dev Room keeps its own sidebar state, collapsed by default (the user's choice, 2026-12-24); the other views theirs. */
function Sidebar({ children }: { children: ReactNode }) {
  const prefs = usePrefs();
  const { route } = usePanelContext();
  const devroom = route.view === "devroom";
  return (
    <SidebarProvider open={devroom ? prefs.devroomSidebar : !prefs.collapsed} onOpenChange={(open) => setPrefs(devroom ? { devroomSidebar: open } : { collapsed: !open })}>
      {children}
    </SidebarProvider>
  );
}

export function App() {
  const prefs = usePrefs();
  return (
    // The CSP 'self' blocks the <style> that ScrollArea injects: its two rules are in index.css.
    <CSPProvider disableStyleElements>
      <PanelProvider>
        <TooltipProvider>
          {/* F158-05: before the page, so its buttons come first with Tab; outside the key, so a change of language keeps it. */}
          <OpenRequests />
          {/* The key re-renders the page in the new language; the drafts of the forms live in PanelProvider and stay. */}
          <Sidebar key={prefs.lang}>
            <Page />
            <AttentionSheet />
            <InspectorSheet />
            <PaletteHost />
            <TerminalsHost />
            <UnsavedHost />
            <UpdateHost />
            <ProjectStatus />
            <Toaster />
          </Sidebar>
        </TooltipProvider>
      </PanelProvider>
    </CSPProvider>
  );
}
