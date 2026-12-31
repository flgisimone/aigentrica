// The project selector (F140-06, spec §1.2) in the sidebar header: «All projects» (the Workspace) first, then the projects
// of the registry in alphabetical order, so a row never moves under the pointer, then the folders of live sessions not
// registered. A Popover with the palette's inline Autocomplete (combobox with a listbox): arrows, Enter, typing filters,
// Esc closes and gives the focus back to the button. The button carries the number of the questions waiting in the other
// projects, the only sign of them (F168, R63), so it is where the sidebar is not: `compact`, its initial and the number,
// in the top bar below 768 px and in the bar of the full-window studio.
import { Autocomplete } from "@base-ui/react/autocomplete";
import { ChevronsUpDownIcon, LayoutGridIcon, MessageCircleQuestionIcon, RadioIcon, SearchIcon } from "lucide-react";
import { useState } from "react";
import { AddProjectLink } from "@/components/add-project-link";
import { usePanelContext } from "@/components/panel-context";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useSidebar } from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { t } from "@/lib/i18n";
import { waitingElsewhere } from "@/lib/model";
import { href, navigate, PROJECT_VIEWS, type View } from "@/lib/route";
import { cn } from "@/lib/utils";

interface Row {
  value: string;
  name: string;
  label: string;
  questions: number;
  sessions: number;
  note: string;
  to: string;
}

/**
 * F168 (A5, A8): what the selector's number and name say to who does not see them: the project just opened, then the
 * number of the other projects when it grows, never the text of their questions. Nothing at the first read.
 */
export function ProjectStatus() {
  const { panel, scope, own, route } = usePanelContext();
  const n = waitingElsewhere(panel, own);
  const [before, setBefore] = useState<{ scope: string | null; n: number; text: string }>({ scope: null, n: 0, text: "" });
  if (scope !== null && (scope !== before.scope || n !== before.n)) {
    // The Workspace says itself: its title takes the focus.
    const opened = panel?.current ? t.ws.changed(panel.current.name, t.views[route.view]) : "";
    const text = before.scope === null ? "" : scope !== before.scope ? opened : n > before.n ? t.ws.others(n, own !== "") : "";
    setBefore({ scope, n, text });
  }
  return (
    // aria-live written out: a modal, such as the full-window studio, leaves readable only the regions that have it.
    <p role="status" aria-live="polite" className="sr-only">
      {before.text}
    </p>
  );
}

export function ProjectSelector({ compact = false }: { compact?: boolean }) {
  const { panel, project, own, route } = usePanelContext();
  const [open, setOpen] = useState(false);
  const { state: sidebar, isMobile } = useSidebar();
  const projects = panel?.projects ?? [];
  const current = projects.find((p) => p.id === project);
  const name = current?.name ?? t.ws.allProjects;
  const others = waitingElsewhere(panel, own);
  const waiting = t.ws.others(others, own !== "");
  // Choosing a project keeps the view when it is one of a project; the Workspace and System lead to Operations.
  const keep: View = ([...PROJECT_VIEWS, "overview", "activity", "agents", "conversation", "decisions", "usage", "quality"] as View[]).includes(route.view) ? route.view : "overview";
  const rows: Row[] = [
    { value: "", name: t.ws.allProjects, label: t.ws.allProjects, questions: 0, sessions: 0, note: "", to: href("workspace") },
    ...projects.map((p) => ({
      value: p.id,
      name: p.name,
      label: t.ws.row(p.name, p.questions, p.sessions, p.missing),
      questions: p.questions,
      sessions: p.sessions,
      note: p.missing ? t.ws.folderNotFound : "",
      to: href(keep, "", { project: p.id }),
    })),
    ...(panel?.unregistered ?? []).map((u) => ({ value: `new:${u.project}`, name: u.name, label: `${t.ws.row(u.name, u.questions, u.sessions, false)}, ${t.ws.notRegistered}`, questions: u.questions, sessions: u.sessions, note: t.ws.notRegistered, to: href("workspace") })),
  ];
  const choose = (row: Row) => {
    setOpen(false);
    navigate(row.to);
  };
  const buttonLabel = others > 0 ? `${t.ws.chooseProject}: ${name}, ${waiting}` : `${t.ws.chooseProject}: ${name}`;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              aria-haspopup="listbox"
              data-project-selector={compact ? undefined : ""}
              className={cn(
                "relative flex items-center rounded-md border bg-background text-left text-body-md outline-none hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring",
                compact ? "h-8 shrink-0 gap-1 px-1.5" : "h-9 w-full min-w-0 gap-2 px-2 group-data-[collapsible=icon]:size-8 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0",
              )}
            />
          }
        >
          {current ? (
            <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded bg-brand/15 font-mono text-[11px] font-semibold text-brand uppercase">
              {current.name.slice(0, 1)}
            </span>
          ) : (
            <LayoutGridIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          )}
          <span className="sr-only">{buttonLabel}</span>
          {!compact && <span aria-hidden className="min-w-0 flex-1 truncate group-data-[collapsible=icon]:hidden">{name}</span>}
          <ChevronsUpDownIcon aria-hidden className={cn("size-4 shrink-0 text-muted-foreground", compact ? "size-3.5 max-[359px]:hidden" : "group-data-[collapsible=icon]:hidden")} />
          {others > 0 && (
            <span aria-hidden className="absolute -top-1.5 -right-1.5 min-w-4 rounded-full bg-warn px-1 text-center font-mono text-[10px] leading-4 text-background">
              {others > 99 ? "99+" : others}
            </span>
          )}
        </TooltipTrigger>
        {/* The name in a tooltip only when the sidebar is collapsed to icons and the name is hidden. */}
        <TooltipContent side={compact ? "bottom" : "right"} hidden={!compact && (sidebar !== "collapsed" || isMobile)}>{others > 0 ? `${name} · ${waiting}` : name}</TooltipContent>
      </Tooltip>
      <PopoverContent align="start" className="w-72 gap-0 p-0">
        {open && (
          <Autocomplete.Root open inline items={rows} autoHighlight="always" keepHighlight itemToStringValue={(r: Row) => r.name}>
            <div className="flex items-center gap-2 border-b px-3">
              <SearchIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <Autocomplete.Input aria-label={t.ws.filter} placeholder={t.ws.filter} className="h-10 w-full bg-transparent text-body-md outline-none placeholder:text-muted-foreground" />
            </div>
            <div className="max-h-[min(60dvh,22rem)] overflow-y-auto overscroll-contain">
              <Autocomplete.Empty>
                <p className="p-3 text-body-md text-muted-foreground">{t.ws.noMatch}</p>
              </Autocomplete.Empty>
              <Autocomplete.List className="py-1">
                {(row: Row) => (
                  <Autocomplete.Item
                    key={row.value || "all"}
                    value={row}
                    aria-label={row.label}
                    aria-current={row.value === project || (row.value === "" && route.view === "workspace") ? "true" : undefined}
                    onClick={() => choose(row)}
                    className="mx-1 flex min-h-9 cursor-default items-center gap-2 rounded-md px-2 py-1.5 outline-none select-none data-highlighted:bg-secondary aria-[current=true]:font-medium aria-[current=true]:text-brand"
                  >
                    <span className={cn("min-w-0 flex-1 truncate text-body-md", row.note ? "text-muted-foreground" : "text-foreground")}>{row.name}</span>
                    {row.note && <span className="shrink-0 text-body-sm text-muted-foreground">{row.note}</span>}
                    {/* F140-A11Y-01: an icon for each count, not only its colour; the row's aria-label says both in words. */}
                    {row.questions > 0 && (
                      <span title={t.ws.questions(row.questions)} className="flex shrink-0 items-center gap-1 rounded-full bg-warn/15 px-1.5 font-mono text-[11px] text-warn">
                        <MessageCircleQuestionIcon aria-hidden className="size-3" />
                        {row.questions}
                      </span>
                    )}
                    {row.sessions > 0 && !row.note && (
                      <span title={t.ws.sessions(row.sessions)} className="flex shrink-0 items-center gap-1 font-mono text-[11px] text-muted-foreground">
                        <RadioIcon aria-hidden className="size-3 text-ok" />
                        {row.sessions}
                      </span>
                    )}
                  </Autocomplete.Item>
                )}
              </Autocomplete.List>
            </div>
            {/* F151-06 (A151-07): outside the listbox, reached with Tab from the filter; the filter never hides it. */}
            <div className="border-t p-1">
              <AddProjectLink variant="ghost" className="h-9 w-full justify-start gap-2 px-2 text-body-md font-normal" onOpen={() => setOpen(false)} />
            </div>
          </Autocomplete.Root>
        )}
      </PopoverContent>
    </Popover>
  );
}
