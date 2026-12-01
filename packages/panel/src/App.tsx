// The panel page (F66): shell, one view at a time from the address, the two Sheets and the short notices.
import { CSPProvider } from "@base-ui/react/csp-provider";
import { useEffect, useRef } from "react";
import { PanelProvider, usePanelContext } from "@/components/panel-context";
import { AgentSheet, AttentionSheet } from "@/components/sheets";
import { AppSidebar, MobileHeader, SessionBanner } from "@/components/shell";
import { Toaster } from "@/components/toaster";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { t } from "@/lib/i18n";
import type { View } from "@/lib/route";
import { Agents } from "@/views/agents";
import { Findings } from "@/views/findings";
import { Overview } from "@/views/overview";
import { Plan } from "@/views/plan";
import { Quality } from "@/views/quality";
import { Usage } from "@/views/usage";

const VIEW: Record<View, () => React.JSX.Element> = { overview: Overview, agents: Agents, plan: Plan, findings: Findings, quality: Quality, usage: Usage };

function Main() {
  const { route, state } = usePanelContext();
  const Current = VIEW[route.view];
  const first = useRef(true);

  // F46: the h1 of the new view takes the focus, except at the first load.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    document.getElementById("view-title")?.focus();
  }, [route.view]);

  // The open questions in the window title, also when the tab is in the background.
  const waiting = state?.questions.length ?? 0;
  useEffect(() => {
    document.title = waiting ? `(${waiting}) ${t.title}` : `${t.views[route.view]} · ${t.title}`;
  }, [waiting, route.view]);

  return (
    <SidebarInset>
      <MobileHeader />
      <main id="content" className="mx-auto w-full max-w-6xl px-4 py-6 md:px-8 md:py-8">
        <SessionBanner />
        <Current />
      </main>
    </SidebarInset>
  );
}

export function App() {
  return (
    // The CSP 'self' blocks the <style> that ScrollArea injects: its two rules are in index.css.
    <CSPProvider disableStyleElements>
      <PanelProvider>
        <TooltipProvider>
          <SidebarProvider>
            <a href="#content" data-slot="skip" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:p-2">
              {t.skip}
            </a>
            <AppSidebar />
            <Main />
            <AttentionSheet />
            <AgentSheet />
            <Toaster />
          </SidebarProvider>
        </TooltipProvider>
      </PanelProvider>
    </CSPProvider>
  );
}
