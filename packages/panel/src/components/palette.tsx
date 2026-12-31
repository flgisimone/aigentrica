// The palette (F76-04, F76-A11Y-03), loaded the first time it opens (palette-button.tsx has the button and the keys). A Dialog with
// Base UI's Autocomplete (combobox pattern with a listbox, the highlighted item announced by Base UI): views, agents used,
// phases, findings and only the actions that work in this session. Choosing an item goes to its address or opens its
// Dialog; the inspector opens from the address (F76-IA-03).
import { Autocomplete } from "@base-ui/react/autocomplete";
import { SearchIcon } from "lucide-react";
import { useState } from "react";
import { usePanelContext } from "@/components/panel-context";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { t } from "@/lib/i18n";
import { chain, findingKey, latestByAgent, openFindings, usedDepartments, type PanelState } from "@/lib/model";
import { href, navigate, searchViews, settingsHref, WORKSPACE_TABS, type Inspect } from "@/lib/route";

interface Entry {
  value: string;
  label: string;
  hint: string;
  run: () => void;
}
interface Group {
  value: string;
  items: Entry[];
}

function groups(state: PanelState | null, ctx: ReturnType<typeof usePanelContext>): Group[] {
  const go = (hash: string) => () => navigate(hash);
  const inspect = (target: Inspect) => go(ctx.inspectHref(target));
  const pages: Entry[] = WORKSPACE_TABS.filter((tab) => tab !== "").map((tab) => ({ value: `page:${tab}`, label: t.ws.tabs[tab], hint: t.views.workspace, run: go(href("workspace", tab)) }));
  const views: Entry[] = [...searchViews(ctx.route.view).map((v) => ({ value: `view:${v}`, label: t.views[v], hint: t.intro[v], run: go(href(v)) })), ...pages];
  // F140-06 (§1.2): the projects lead where the selector does.
  const projects: Entry[] = [
    { value: "project:", label: t.ws.allProjects, hint: t.views.workspace, run: go(href("workspace")) },
    ...(ctx.panel?.projects ?? []).map((p) => ({ value: `project:${p.id}`, label: p.name, hint: p.missing ? t.ws.folderNotFound : "", run: go(href("overview", "", { project: p.id })) })),
  ];
  const projectGroup = { value: t.searchGroups.project!, items: projects };
  if (!state) return [projectGroup, { value: t.searchGroups.view!, items: views }];
  const agents = latestByAgent(chain(state.activity, state.questions)).map((a) => ({
    value: `agent:${a.id}`,
    label: a.codeName,
    hint: `${a.role} · ${t.status[a.status]}`,
    run: inspect({ kind: "agent", id: a.id }),
  }));
  // F81-04: the channels of the conversation, «Session» and one per department used.
  const channels = ["", ...usedDepartments(state.activity)].map((c) => ({
    value: `channel:${c || "session"}`,
    label: `# ${c || t.channelSession}`,
    hint: t.views.conversation,
    run: go(href("conversation", c)),
  }));
  const phases = state.project.phases.map((p) => ({ value: `phase:${p.id}`, label: p.id, hint: p.summary.replace(/[`*]/g, ""), run: inspect({ kind: "phase", id: p.id }) }));
  // F78: the key carries the source, so the same id in two audits opens the right one, and phase findings open too.
  const all = state.project.findings;
  const findings = openFindings(all).map((f) => {
    const key = findingKey(f, all);
    return { value: `finding:${key}`, label: `${f.id} ${f.title}`.trim(), hint: f.priority, run: inspect({ kind: "finding", id: key }) };
  });
  const actions: Entry[] = [{ value: "action:attention", label: t.actions.attention, hint: "", run: () => ctx.setAttentionOpen(true) }];
  actions.push({ value: "action:preferences", label: t.actions.system, hint: t.ws.tabs.settings, run: go(settingsHref("browser")) });
  return [
    { value: t.searchGroups.action!, items: actions },
    projectGroup,
    { value: t.searchGroups.view!, items: views },
    { value: t.searchGroups.channel!, items: channels },
    { value: t.searchGroups.agent!, items: agents },
    { value: t.searchGroups.phase!, items: phases },
    { value: t.searchGroups.finding!, items: findings },
  ].filter((g) => g.items.length > 0);
}

export default function Palette() {
  const ctx = usePanelContext();
  const { paletteOpen, setPaletteOpen } = ctx;
  const [query, setQuery] = useState("");

  const choose = (entry: Entry) => {
    setPaletteOpen(false);
    entry.run();
  };

  return (
    <Dialog open={paletteOpen} onOpenChange={setPaletteOpen} onOpenChangeComplete={(opened) => !opened && setQuery("")}>
      <DialogContent showCloseButton={false} className="top-[12dvh] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogTitle className="sr-only">{t.searchTitle}</DialogTitle>
        {paletteOpen && (
          <Autocomplete.Root open inline items={groups(ctx.state, ctx)} autoHighlight="always" keepHighlight onValueChange={setQuery} itemToStringValue={(e: Entry) => `${e.label} ${e.hint}`}>
            <div className="flex items-center gap-2 border-b px-3">
              <SearchIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <Autocomplete.Input aria-label={t.searchTitle} placeholder={t.searchPlaceholder} className="h-11 w-full bg-transparent text-body-md outline-none placeholder:text-muted-foreground" />
              <Kbd aria-hidden>Esc</Kbd>
            </div>
            <div className="max-h-[min(60dvh,26rem)] overflow-y-auto overscroll-contain">
              <Autocomplete.Empty>
                <p className="p-4 text-body-md text-muted-foreground">{t.noResults(query)}</p>
              </Autocomplete.Empty>
              <Autocomplete.List className="py-1">
                {(group: Group) => (
                  <Autocomplete.Group key={group.value} items={group.items} className="pb-1">
                    <Autocomplete.GroupLabel className="eyebrow px-3 pt-2 pb-1">{group.value}</Autocomplete.GroupLabel>
                    <Autocomplete.Collection>
                      {(entry: Entry) => (
                        <Autocomplete.Item
                          key={entry.value}
                          value={entry}
                          onClick={() => choose(entry)}
                          className="mx-1 flex min-h-9 cursor-default flex-col justify-center rounded-md px-2 py-1.5 outline-none select-none data-highlighted:bg-secondary"
                        >
                          <span className="truncate text-body-md text-foreground">{entry.label}</span>
                          {entry.hint && <span className="truncate text-body-sm text-muted-foreground">{entry.hint}</span>}
                        </Autocomplete.Item>
                      )}
                    </Autocomplete.Collection>
                  </Autocomplete.Group>
                )}
              </Autocomplete.List>
            </div>
          </Autocomplete.Root>
        )}
      </DialogContent>
    </Dialog>
  );
}
