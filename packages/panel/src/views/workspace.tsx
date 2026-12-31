// The Workspace (F140-06, spec §1.4, §1.6, §1.7; since F168 a list of projects, each with its own data): the selector's
// «All projects». First the folders of live sessions not registered, each with its questions, which have no other page to
// be answered in, and «Add to the registry» confirmed in a Dialog that shows the path (§2.6); then one card per registered
// project (questions, live sessions, phase in progress, open findings by priority, check errors, missing folder) leading to
// its Operations, or the empty registry with «Add project» as the one thing to do. The other pages of the Workspace are
// add-project.tsx (F177) and settings.tsx, the common settings (F161-23).
import { FolderPlusIcon, FolderXIcon, TriangleAlertIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { CopyButton, Failed, Inline, LoadingRows, PriorityBadge } from "@/components/common";
import { AddProjectLink } from "@/components/add-project-link";
import { PageQuestions } from "@/components/design-request";
import { ClosedQuestions } from "@/components/forms";
import { usePanelContext } from "@/components/panel-context";
import { ResumeNewProject } from "@/components/resume-new-project";
import { toast } from "@/components/toaster";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Item, ItemContent, ItemDescription, ItemTitle } from "@/components/ui/item";
import { getJson, post } from "@/lib/api";
import { t } from "@/lib/i18n";
import { PRIORITIES, type PanelGlobal } from "@/lib/model";
import { href, navigate, workspaceTab, type WorkspaceTab } from "@/lib/route";
import { AddProject } from "@/views/add-project";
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
  /** F170 (R46): its code is registered too, as another project: the two folders and the id of the code's. */
  double: { plan: string; code: string; id: string } | null;
}

function Header({ title, intro }: { title: string; intro: string }) {
  return (
    <header className="mb-6 flex flex-col gap-1">
      <h1 id="view-title" tabIndex={-1} className="text-headline-lg font-semibold outline-none">
        {title}
      </h1>
      <p className="text-body-md text-muted-foreground">{intro}</p>
    </header>
  );
}

/** The registry cannot be read: why, in place of what would need it. */
function RegistryProblem() {
  const { panel } = usePanelContext();
  if (!panel || panel.registry === "ok") return null;
  return (
    <Alert variant="destructive">
      <TriangleAlertIcon aria-hidden />
      <AlertDescription>{t.ws.registryError[panel.registry as keyof typeof t.ws.registryError] ?? t.ws.registryError.invalid}</AlertDescription>
    </Alert>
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

function LiveSessions({ n }: { n: number }) {
  if (n === 0) return null;
  return (
    <span className="flex items-center gap-1.5 text-body-sm text-muted-foreground">
      <span aria-hidden className="size-1.5 rounded-full bg-ok" />
      {t.ws.sessions(n)}
    </span>
  );
}

/** The folders of live sessions not registered (F168, R64): not a link, since it holds the forms of its questions (A11). */
function Folders() {
  const { panel, closed } = usePanelContext();
  if (!panel || (panel.unregistered.length === 0 && closed.length === 0)) return null;
  return (
    <section aria-labelledby="ws-new" className="flex flex-col gap-3">
      <h2 id="ws-new" className="text-headline-md font-semibold">
        {t.ws.unregisteredHead}
      </h2>
      <ClosedQuestions />
      {panel.unregistered.map((u) => {
        const questions = panel.questions.filter((q) => q.project === u.project);
        return (
          <article key={u.project} aria-labelledby={`ws-${u.project}`} className="flex flex-col gap-3 rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 id={`ws-${u.project}`} className="text-headline-sm font-semibold wrap-anywhere">
                    {u.name}
                  </h3>
                  <Badge variant="outline">{t.ws.notRegistered}</Badge>
                </div>
                {u.root && <p className="font-mono text-body-sm break-all text-muted-foreground">{u.root}</p>}
              </div>
              {u.root && <AddFolder folder={u} />}
            </div>
            <LiveSessions n={u.sessions} />
            {questions.length > 0 && <PageQuestions questions={questions} title="h4" />}
          </article>
        );
      })}
    </section>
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
            <LiveSessions n={card.sessions} />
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

/** A project registered twice (R46): a note with the command that keeps the plan; the panel removes nothing by itself. */
function Twice({ name, plan, code, id }: { name: string; plan: string; code: string; id: string }) {
  const command = `aigentrica-mcp projects remove ${id}`;
  return (
    <Alert role="note" className="border-warn/50">
      <TriangleAlertIcon aria-hidden className="text-warn" />
      <AlertTitle className="wrap-anywhere">{t.ws.twice(name)}</AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-2 wrap-anywhere">
        <span>
          <Inline text={t.ws.twiceText(plan, code)} />
        </span>
        <span className="flex flex-wrap items-center gap-2">
          <code className="rounded bg-muted px-2 py-1 font-mono text-body-sm break-all">{command}</code>
          <CopyButton text={command} name={t.ws.copyRemove} />
        </span>
      </AlertDescription>
    </Alert>
  );
}

function Overview({ unknown }: { unknown: boolean }) {
  const { updatedAt } = usePanelContext();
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
      <RegistryProblem />
      <Folders />
      <section aria-labelledby="ws-projects" className="flex flex-col gap-3">
        <h2 id="ws-projects" className="text-headline-md font-semibold">
          {t.ws.projectsHead}
        </h2>
        {cards?.map((c) => c.double && <Twice key={c.double.id} name={c.name} {...c.double} />)}
        {cards === undefined ? (
          <LoadingRows rows={3} />
        ) : cards === null ? (
          <Failed text={t.stateError} onRetry={() => setAttempt((n) => n + 1)} />
        ) : cards.length === 0 ? (
          <Empty className="border bg-card py-14">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FolderPlusIcon aria-hidden />
              </EmptyMedia>
              <EmptyTitle>{t.ws.empty}</EmptyTitle>
              <EmptyDescription>{t.ws.emptyHelp}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <AddProjectLink variant="default" />
            </EmptyContent>
          </Empty>
        ) : (
          <div role="list" className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {cards.map((c) => (
              <ProjectCard key={c.id} card={c} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/** «Add project» needs the registry: until it is read nothing, and the reason if it cannot be. */
function Add() {
  const { panel } = usePanelContext();
  if (!panel) return <LoadingRows rows={3} />;
  return panel.registry === "ok" ? <AddProject /> : <RegistryProblem />;
}

/** «?unknown=1»: the address named a project not in the registry (F140-IA-05): the Overview with the notice. */
export function Workspace() {
  const { route } = usePanelContext();
  const tab = workspaceTab(route.sub);
  const pages: Record<WorkspaceTab, [intro: string, page: React.JSX.Element]> = {
    "": [t.intro.workspace, <Overview unknown={route.params.get("unknown") === "1"} />],
    add: [t.addProject.intro, <Add />],
    settings: [t.settings.intro, <Settings />],
  };
  const [intro, page] = pages[tab];
  return (
    <>
      <Header title={t.ws.tabs[tab]} intro={intro} />
      <ResumeNewProject className="mb-6 rounded-lg border px-3 py-2" />
      {page}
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
          <AddProjectLink />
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
