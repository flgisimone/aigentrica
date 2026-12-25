// The Workspace (F140-06, spec §1.4, §1.6, §1.7): the selector's «All projects». Overview: one card per registered project
// (questions, live sessions, phase in progress, open findings by priority, check errors, missing folder) leading to its
// Operations, the folders of live sessions not registered with «Add to the registry» confirmed in a Dialog that shows the
// path (§2.6), the empty registry with the command to copy. Activity and Usage read each project's own
// routes; the common settings (F161-23) are in settings.tsx.
import { FolderXIcon, TriangleAlertIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { CopyButton, Empty, Failed, LoadingRows, PriorityBadge } from "@/components/common";
import { AddProjectButton } from "@/components/add-project";
import { usePanelContext } from "@/components/panel-context";
import { ResumeNewProject } from "@/components/resume-new-project";
import { toast } from "@/components/toaster";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getJson, post } from "@/lib/api";
import { date, num, t, time, tokens } from "@/lib/i18n";
import { PRIORITIES, type PanelGlobal, type SessionSummary, type UsageReport } from "@/lib/model";
import { href, navigate, pick, WORKSPACE_TABS } from "@/lib/route";
import { Settings } from "@/views/settings";

interface Card {
  id: string;
  name: string;
  questions: number;
  sessions: number;
  missing: boolean;
  /** plan/README.md lists at least one phase. */
  planned: boolean;
  phase: { id: string; title: string } | null;
  findings: Record<string, number>;
  problems: number;
}

function Header({ title, intro, action }: { title: string; intro: string; action?: React.ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="flex flex-col gap-1">
        <h1 id="view-title" tabIndex={-1} className="text-headline-lg font-semibold outline-none">
          {title}
        </h1>
        <p className="text-body-md text-muted-foreground">{intro}</p>
      </div>
      {action}
    </header>
  );
}

/** «Add to the registry» (§1.7): the full path in the Dialog, the write only after «Add». */
function AddFolder({ folder }: { folder: PanelGlobal["unregistered"][number] }) {
  const { refresh, offline } = usePanelContext();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    const reply = await post("/api/projects/add", { project: folder.project, session: folder.session });
    setBusy(false);
    if (reply.status !== 200) return setError(reply.text || t.noResponse);
    setOpen(false);
    toast(t.ws.added(folder.name));
    const id = (reply.json as { id?: string } | null)?.id;
    void refresh();
    if (id) navigate(href("overview", "", { project: id }));
  };
  return (
    <Dialog open={open} onOpenChange={(o) => (setOpen(o), setError(""))}>
      <Button variant="outline" size="sm" disabled={offline} onClick={() => setOpen(true)}>
        {t.ws.add}
      </Button>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.ws.addTitle}</DialogTitle>
          <DialogDescription>{t.ws.addText}</DialogDescription>
        </DialogHeader>
        <p className="rounded-md bg-muted px-3 py-2 font-mono text-body-sm break-all">{folder.root}</p>
        {error && (
          <p role="alert" className="text-body-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>{t.ws.cancel}</DialogClose>
          <Button disabled={busy || offline} onClick={() => void add()}>
            {t.ws.confirmAdd}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ProjectCard({ card }: { card: Card }) {
  const open = PRIORITIES.filter((p) => (card.findings[p] ?? 0) > 0);
  return (
    <div role="listitem">
      <Item variant="outline" render={<a href={href("overview", "", { project: card.id })} />} className="h-full items-start bg-card hover:bg-secondary">
        <ItemContent className="min-w-0 gap-2">
          <ItemTitle className="flex-wrap text-body-lg">
            {card.name}
            {card.missing && (
              <Badge variant="outline" className="text-muted-foreground">
                <FolderXIcon aria-hidden />
                {t.ws.folderNotFound}
              </Badge>
            )}
          </ItemTitle>
          {!card.missing && (
            <ItemDescription className="line-clamp-2 text-body-sm">{card.phase ? card.phase.title : card.planned ? t.ws.noPhase : t.ws.noPlan}</ItemDescription>
          )}
          <div className="flex flex-wrap items-center gap-2 text-body-sm">
            {card.questions > 0 && <Badge className="bg-warn/15 text-warn">{t.ws.questions(card.questions)}</Badge>}
            {card.sessions > 0 && (
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <span aria-hidden className="size-1.5 rounded-full bg-ok" />
                {t.ws.sessions(card.sessions)}
              </span>
            )}
            {open.map((p) => (
              <span key={p} className="flex items-center gap-1">
                <PriorityBadge priority={p} />
                <span className="font-mono">{card.findings[p]}</span>
              </span>
            ))}
            {card.problems > 0 && (
              <span className="flex items-center gap-1 text-destructive">
                <TriangleAlertIcon aria-hidden className="size-3.5" />
                {t.ws.problems(card.problems)}
              </span>
            )}
          </div>
        </ItemContent>
      </Item>
    </div>
  );
}

function Overview({ unknown }: { unknown: boolean }) {
  const { panel, updatedAt } = usePanelContext();
  const [cards, setCards] = useState<Card[] | null | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  // Read again at every state read: the panel's events say when sessions, questions or the registry change.
  useEffect(() => {
    let live = true;
    void getJson<Card[]>("/api/workspace").then((list) => live && setCards((before) => list ?? (before ? before : null)));
    return () => {
      live = false;
    };
  }, [updatedAt, attempt]);
  return (
    <div className="flex flex-col gap-8">
      {unknown && (
        <Alert>
          <TriangleAlertIcon aria-hidden />
          <AlertTitle>{t.ws.unknown}</AlertTitle>
          <AlertDescription>{t.ws.unknownHelp}</AlertDescription>
        </Alert>
      )}
      {panel && panel.registry !== "ok" && (
        <Alert variant="destructive">
          <TriangleAlertIcon aria-hidden />
          <AlertDescription>{t.ws.registryError[panel.registry as keyof typeof t.ws.registryError] ?? t.ws.registryError.invalid}</AlertDescription>
        </Alert>
      )}
      {cards === undefined ? (
        <LoadingRows rows={3} />
      ) : cards === null ? (
        <Failed text={t.stateError} onRetry={() => setAttempt((n) => n + 1)} />
      ) : cards.length === 0 ? (
        <Empty>
          <span className="flex flex-col items-start gap-2">
            <span className="font-medium text-foreground">{t.ws.empty}</span>
            {/* F151-06: the button is the main action, the command the second way. */}
            <AddProjectButton variant="default" />
            <span className="flex flex-wrap items-center gap-2">
              <code className="rounded bg-muted px-2 py-1 font-mono text-body-sm">{t.ws.addCommand}</code>
              <CopyButton text={t.ws.addCommand} />
            </span>
            <span>{t.ws.emptyHelp}</span>
          </span>
        </Empty>
      ) : (
        <div role="list" className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {cards.map((c) => (
            <ProjectCard key={c.id} card={c} />
          ))}
        </div>
      )}
      {panel && panel.unregistered.length > 0 && (
        <section aria-labelledby="ws-new" className="flex flex-col gap-3">
          <h2 id="ws-new" className="text-headline-md font-semibold">
            {t.ws.unregisteredHead}
          </h2>
          <ItemGroup className="gap-2">
            {panel.unregistered.map((u) => (
              <div role="listitem" key={u.project}>
                <Item variant="outline" className="bg-card">
                  <ItemContent className="min-w-0">
                    <ItemTitle className="flex-wrap">
                      {u.name}
                      <Badge variant="outline">{t.ws.notRegistered}</Badge>
                    </ItemTitle>
                    <ItemDescription className="truncate font-mono text-body-sm" title={u.root}>
                      {u.root}
                    </ItemDescription>
                  </ItemContent>
                  <ItemActions>
                    <AddFolder folder={u} />
                  </ItemActions>
                </Item>
              </div>
            ))}
          </ItemGroup>
        </section>
      )}
    </div>
  );
}

/** Each project's own route, read once per project when the view opens; null for a project that does not answer. */
function usePerProject<T>(route: string) {
  const { panel } = usePanelContext();
  const ids = (panel?.projects ?? []).map((p) => p.id).join(" ");
  const [result, setResult] = useState<{ ids: string; data: Record<string, T | null> } | null>(null);
  useEffect(() => {
    if (!ids) return;
    let live = true;
    void Promise.all(ids.split(" ").map(async (id) => [id, await getJson<T>(`${route}?${new URLSearchParams({ project: id })}`)] as const)).then(
      (pairs) => live && setResult({ ids, data: Object.fromEntries(pairs) }),
    );
    return () => {
      live = false;
    };
  }, [ids, route]);
  return panel && !ids ? {} : result?.ids === ids ? result.data : null;
}

function WorkspaceActivity() {
  const { panel } = usePanelContext();
  const data = usePerProject<SessionSummary[]>("/api/history");
  if (!data) return <LoadingRows rows={6} />;
  const names = new Map((panel?.projects ?? []).map((p) => [p.id, p.name]));
  const rows = Object.entries(data)
    .flatMap(([id, list]) => (list ?? []).map((s) => ({ ...s, project: id })))
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
  return (
    <section aria-labelledby="ws-act" className="flex flex-col gap-4">
      <h2 id="ws-act" className="text-headline-md font-semibold">
        {t.ws.activityHead}
      </h2>
      {rows.length === 0 ? (
        <Empty>{panel?.history.on === false ? t.historyOffEmpty : t.ws.noSessions}</Empty>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t.ws.project}</TableHead>
              <TableHead>{t.ws.sessionFilter}</TableHead>
              <TableHead className="text-right">{t.views.activity}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((s) => (
              <TableRow key={`${s.project} ${s.id}`}>
                <TableCell className="font-medium">{names.get(s.project) ?? s.project}</TableCell>
                <TableCell>
                  <a href={href("conversation", "", { project: s.project, session: s.id })}>
                    {date(s.startedAt)} · {time(s.startedAt)}–{time(s.endedAt)}
                  </a>
                </TableCell>
                <TableCell className="text-right text-muted-foreground">{t.sessionCounts(s.calls, s.questions)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}

function WorkspaceUsage() {
  const { panel } = usePanelContext();
  const data = usePerProject<UsageReport>("/api/usage");
  if (!data) return <LoadingRows rows={4} />;
  const rows = (panel?.projects ?? []).map((p) => ({ ...p, usage: data[p.id] ?? null }));
  return (
    <section aria-labelledby="ws-use" className="flex flex-col gap-4">
      <h2 id="ws-use" className="text-headline-md font-semibold">
        {t.ws.usageHead}
      </h2>
      {rows.length === 0 ? (
        <Empty>{t.ws.empty}</Empty>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t.ws.project}</TableHead>
              <TableHead className="text-right">{t.metricTokens}</TableHead>
              <TableHead className="text-right">{t.ws.responses}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-medium">
                  <a href={href("usage", "", { project: r.id })}>{r.name}</a>
                </TableCell>
                <TableCell className="text-right font-mono">{r.usage ? tokens(r.usage.total.totalInput + r.usage.total.output) : "—"}</TableCell>
                <TableCell className="text-right font-mono">{r.usage ? num(r.usage.total.requests) : "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}

/** «?unknown=1»: the address named a project not in the registry (F140-IA-05): the Overview with the notice. */
export function Workspace() {
  const { route, panel } = usePanelContext();
  const unknown = route.params.get("unknown") === "1";
  const tab = pick(route.sub, WORKSPACE_TABS);
  // F151-06: next to the title only in the Overview, and not with the empty registry, which has it as its main action.
  const action = tab === "" && (panel?.projects.length ?? 0) > 0 ? <AddProjectButton /> : undefined;
  return (
    <>
      <Header title={tab === "" ? t.views.workspace : t.ws.tabs[tab]} intro={tab === "settings" ? t.settings.intro : t.intro.workspace} action={action} />
      <ResumeNewProject className="mb-6 rounded-lg border px-3 py-2" />
      {tab === "" ? <Overview unknown={unknown} /> : tab === "activity" ? <WorkspaceActivity /> : tab === "usage" ? <WorkspaceUsage /> : <Settings />}
    </>
  );
}

/** §1.7: a project whose folder is gone; Activity and Usage still read the history and Claude Code's files. */
export function FolderMissing({ name, denied = false }: { name: string; denied?: boolean }) {
  const command = `aigentrica-mcp projects remove ${/^[\w.-]+$/.test(name) ? name : JSON.stringify(name)}`;
  // S151-08: macOS refused the permission for protected folders; the folder is there, so no removal and no new address.
  if (denied)
    return (
      <Alert className="my-6">
        <FolderXIcon aria-hidden />
        <AlertTitle>{t.ws.folderDenied(name)}</AlertTitle>
        <AlertDescription>{t.ws.folderDeniedHelp}</AlertDescription>
      </Alert>
    );
  return (
    <Alert className="my-6">
      <FolderXIcon aria-hidden />
      <AlertTitle>{t.ws.folderMissing(name)}</AlertTitle>
      <AlertDescription className="flex flex-col gap-2">
        <span>{t.ws.folderMissingHelp}</span>
        <span className="flex flex-wrap items-center gap-2">
          <code className="rounded bg-muted px-2 py-1 font-mono text-body-sm">{command}</code>
          <CopyButton text={command} />
        </span>
        <span>
          <AddProjectButton />
        </span>
        <span className="flex flex-wrap gap-3">
          <a href={href("activity")} className={buttonVariants({ variant: "link", size: "sm" })}>
            {t.views.activity}
          </a>
          <a href={href("usage")} className={buttonVariants({ variant: "link", size: "sm" })}>
            {t.views.usage}
          </a>
        </span>
      </AlertDescription>
    </Alert>
  );
}
