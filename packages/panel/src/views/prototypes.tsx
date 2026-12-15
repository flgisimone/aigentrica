// Prototypes (F108-02): the Design Studio of design/, read only, a view of its own in Project. Projects → screens →
// revisions, with the preview and the comparison of two revisions. The preview is an iframe on the server's own route,
// sandboxed without allow-same-origin and with its own CSP (F108-UX-01): it cannot read the page or its API. Approving
// happens in the client, when the server asks (design tool); the page shows the outcome. The selection is in the
// address (?project=&screen=&rev=&tab=&compare=&device=). Since F121-10 the screens table follows the plan: its screens,
// those still to do included, then those stored off plan with the reason, and the count of the Stitch screens discarded
// at an import. `ponytail:` «generating» and «failed» are not shown: no observed event ties a Stitch call to a screen
// yet (F108-UX-03 forbids guessing them); add them when one does.
import type { Design, DesignView, RevisionState } from "../../../mcp/src/design.ts";
import { Empty, Failed, LoadingRows } from "@/components/common";
import { StitchStatus } from "@/components/stitch";
import { usePanelContext } from "@/components/panel-context";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useResource } from "@/hooks/use-panel";
import { date, t } from "@/lib/i18n";
import { href, navigate, pick } from "@/lib/route";
import { cn } from "@/lib/utils";
import { RefreshCwIcon } from "lucide-react";

type Screen = Design["screens"][string];
type Device = Screen["device"];
const DEVICES: readonly Device[] = ["desktop", "tablet", "mobile"];
const TABS = ["preview", "compare"] as const;
// The width of the preview: the device's, never wider than the column.
const WIDTH: Record<Device, string> = { desktop: "w-full", tablet: "w-[820px] max-w-full", mobile: "w-[390px] max-w-full" };

const TONE: Record<RevisionState, string> = {
  generated: "",
  in_review: "border-warn/40 bg-warn/10 text-warn",
  approved: "border-ok/40 bg-ok/10 text-ok",
  rejected: "border-destructive/40 bg-destructive/10 text-destructive",
  superseded: "text-muted-foreground",
};

function StateBadge({ state }: { state: RevisionState }) {
  return (
    <Badge variant="outline" className={TONE[state]}>
      {t.design.states[state]}
    </Badge>
  );
}

/** A project's state has its own words (a project is «approved» when all its screens are). */
function ProjectBadge({ design }: { design: Design }) {
  const state = projectState(design);
  return (
    <Badge variant="outline" className={state === "draft" ? "" : TONE[state]}>
      {t.design.projectStates[state === "generated" ? "working" : state]}
    </Badge>
  );
}

/**
 * One row of the screens table (F121-10): the plan's screens in its order, stored or still to do, then the stored
 * screens outside the plan. Off plan: stored with a reason (extra), or no longer in a plan that has Screens tables.
 */
type Row = { id: string; name: string; route?: string; device: Device; screen?: Screen | undefined; offPlan?: { reason?: string | undefined } | undefined };

function rows(design: Design): Row[] {
  const planned = design.planned ?? [];
  const inPlan = new Set(planned.map((p) => p.id));
  return [
    ...planned.map((p) => {
      const screen = design.screens[p.id];
      return { id: p.id, name: screen?.name ?? p.id, route: p.route, device: screen?.device ?? p.device, screen };
    }),
    ...Object.entries(design.screens)
      .filter(([id]) => !inPlan.has(id))
      .map(([id, screen]) => ({
        id,
        name: screen.name,
        device: screen.device,
        screen,
        offPlan: screen.extra || design.planned ? { reason: screen.extra } : undefined,
      })),
  ];
}

/** The project's state from its screens: draft without any stored, approved when every screen, plan's included, has an approved revision. */
function projectState(design: Design): "draft" | "generated" | "in_review" | "approved" {
  const list = rows(design);
  const stored = Object.values(design.screens);
  if (stored.length === 0) return "draft";
  if (stored.some((s) => s.revisions.some((r) => r.state === "in_review"))) return "in_review";
  if (list.every((row) => row.screen?.revisions.some((r) => r.state === "approved"))) return "approved";
  return "generated";
}

/** The revision a screen shows first: the approved one, else the last. */
const currentRevision = (screen: Screen) => (screen.revisions.find((r) => r.state === "approved") ?? screen.revisions.at(-1))!;

function noticeText(design: Design) {
  return design.notice ? t.design.notice.accepted(date(design.notice.acceptedAt)) : design.stitch === false ? t.design.notice.declined : t.design.notice.missing;
}

function Preview({ project, screen, n, device, label }: { project: string; screen: string; n: number; device: Device; label: string }) {
  const src = `/design/preview?${new URLSearchParams({ project, screen, n: String(n) })}`;
  return (
    <figure className="flex min-w-0 flex-1 flex-col items-center gap-2">
      <iframe
        key={src}
        src={src}
        title={label}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        loading="lazy"
        className={cn("h-[640px] rounded-md border bg-white", WIDTH[device])}
      />
      <figcaption className="text-body-sm text-muted-foreground">{label}</figcaption>
    </figure>
  );
}

function ScreenDetail({ id, screenId, screen }: { id: string; screenId: string; screen: Screen }) {
  const { route } = usePanelContext();
  const params = Object.fromEntries(route.params);
  const go = (changes: Record<string, string>) => navigate(href("prototypes", "", { ...params, ...changes }));
  const numbers = screen.revisions.map((r) => r.n);
  const rev = numbers.includes(Number(params.rev)) ? Number(params.rev) : currentRevision(screen).n;
  const others = numbers.filter((n) => n !== rev);
  const compare = others.includes(Number(params.compare)) ? Number(params.compare) : (others.filter((n) => n < rev).at(-1) ?? others[0]);
  const device = pick(params.device ?? screen.device, DEVICES);
  const tab = pick(params.tab ?? "", TABS);
  return (
    <section aria-labelledby="design-screen" className="flex flex-col gap-4">
      <h3 id="design-screen" className="text-title-lg font-semibold">
        {screen.name} <span className="font-mono text-body-sm text-muted-foreground">{screenId}</span>
      </h3>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t.design.columns.revision}</TableHead>
            <TableHead>{t.design.columns.date}</TableHead>
            <TableHead>{t.design.columns.source}</TableHead>
            <TableHead>{t.design.columns.state}</TableHead>
            <TableHead>{t.design.columns.reason}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {[...screen.revisions].reverse().map((r) => (
            <TableRow key={r.n} data-state={r.n === rev ? "selected" : undefined}>
              <TableCell>
                <a href={href("prototypes", "", { ...params, rev: String(r.n), compare: "" })} aria-current={r.n === rev ? "true" : undefined} className="font-medium underline-offset-4 hover:underline">
                  {t.design.revision(r.n)}
                </a>
              </TableCell>
              <TableCell>{date(r.createdAt)}</TableCell>
              <TableCell>{t.design.sources[r.source]}</TableCell>
              <TableCell>
                <StateBadge state={r.state} />
              </TableCell>
              <TableCell className="max-w-md whitespace-normal text-body-sm">{r.reason ?? ""}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-body-sm text-muted-foreground">{t.design.hosts}</p>
        <ToggleGroup aria-label={t.design.deviceLabel} variant="outline" size="sm" value={[device]} onValueChange={(v) => v[0] && go({ device: String(v[0]) })}>
          {DEVICES.map((d) => (
            <ToggleGroupItem key={d} value={d}>
              {t.design.devices[d]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <Tabs value={tab} onValueChange={(value) => go({ tab: String(value) })}>
        <TabsList>
          {TABS.map((k) => (
            <TabsTrigger key={k} value={k}>
              {t.design.tabs[k]}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="preview" className="pt-4">
          <Preview project={id} screen={screenId} n={rev} device={device} label={t.design.previewTitle(screen.name, rev)} />
        </TabsContent>
        <TabsContent value="compare" className="flex flex-col gap-4 pt-4">
          {compare === undefined ? (
            <Empty>{t.design.noCompare}</Empty>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <span id="design-compare" className="text-body-sm font-medium">
                  {t.design.compareWith}
                </span>
                <ToggleGroup aria-labelledby="design-compare" variant="outline" size="sm" value={[String(compare)]} onValueChange={(v) => v[0] && go({ compare: String(v[0]) })} className="flex-wrap">
                  {others.map((n) => (
                    <ToggleGroupItem key={n} value={String(n)}>
                      {t.design.revision(n)}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
              <p className="text-body-sm text-muted-foreground">{t.design.compareHint}</p>
              {/* Side by side from 1024 px, one above the other below. */}
              <div className="flex flex-col gap-4 lg:flex-row">
                <Preview project={id} screen={screenId} n={compare} device={device} label={t.design.previewTitle(screen.name, compare)} />
                <Preview project={id} screen={screenId} n={rev} device={device} label={t.design.previewTitle(screen.name, rev)} />
              </div>
            </>
          )}
        </TabsContent>
      </Tabs>
    </section>
  );
}

function ProjectDetail({ view }: { view: Extract<DesignView, { design: Design }> }) {
  const { route } = usePanelContext();
  const params = Object.fromEntries(route.params);
  const { design } = view;
  const entries = rows(design);
  const selected = entries.find((row) => row.id === params.screen) ?? entries[0];
  return (
    <section aria-labelledby="design-project" className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h2 id="design-project" className="flex flex-wrap items-center gap-3 text-headline-md font-semibold">
          {design.name} <ProjectBadge design={design} />
        </h2>
        <p className="text-body-sm text-muted-foreground">
          {noticeText(design)}
          {design.implementation ? ` · ${t.design.authorised(date(design.implementation.authorisedAt))}` : ""}
        </p>
      </header>
      {view.brief !== null && (
        <Accordion>
          <AccordionItem value="brief">
            <AccordionTrigger>{t.design.brief}</AccordionTrigger>
            <AccordionContent>
              <pre className="whitespace-pre-wrap font-sans text-body-md">{view.brief}</pre>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      )}
      {!design.planned && (
        <Alert>
          <AlertDescription>{t.design.noPlan}</AlertDescription>
        </Alert>
      )}
      {entries.length === 0 ? (
        <Empty>{t.design.onlyBrief}</Empty>
      ) : (
        <>
          <Table aria-label={t.design.screens}>
            <TableHeader>
              <TableRow>
                <TableHead>{t.design.columns.name}</TableHead>
                <TableHead>{t.design.columns.route}</TableHead>
                <TableHead>{t.design.columns.device}</TableHead>
                <TableHead>{t.design.columns.revision}</TableHead>
                <TableHead>{t.design.columns.state}</TableHead>
                <TableHead>{t.design.columns.notes}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((row) => {
                const current = row.screen && currentRevision(row.screen);
                const isSelected = row === selected;
                return (
                  <TableRow key={row.id} data-state={isSelected ? "selected" : undefined}>
                    <TableCell>
                      <a href={href("prototypes", "", { project: view.id, screen: row.id })} aria-current={isSelected ? "true" : undefined} className="font-medium underline-offset-4 hover:underline">
                        {row.name}
                      </a>
                    </TableCell>
                    <TableCell className="font-mono text-body-sm">{row.route ?? ""}</TableCell>
                    <TableCell>{t.design.devices[row.device]}</TableCell>
                    <TableCell>{current ? t.design.revision(current.n) : ""}</TableCell>
                    <TableCell>{current ? <StateBadge state={current.state} /> : <Badge variant="outline">{t.design.toDo}</Badge>}</TableCell>
                    {/* The reason is visible text, not a tooltip; the colour only adds to the words (WCAG 1.4.1, 1.3.1). */}
                    <TableCell className="max-w-md whitespace-normal">
                      {row.offPlan && (
                        <Badge variant="outline" className="h-auto whitespace-normal rounded-md border-warn/40 bg-warn/10 text-left text-warn">
                          {t.design.offPlan(row.offPlan.reason)}
                        </Badge>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {design.ignored?.length ? <p className="text-body-sm text-muted-foreground">{t.design.ignored(design.ignored.length)}</p> : null}
          {selected?.screen ? (
            <ScreenDetail key={`${view.id}/${selected.id}`} id={view.id} screenId={selected.id} screen={selected.screen} />
          ) : selected ? (
            <section aria-labelledby="design-screen" className="flex flex-col gap-4">
              <h3 id="design-screen" className="text-title-lg font-semibold">
                <span className="font-mono">{selected.id}</span>
              </h3>
              <Empty>{t.design.screenToDo}</Empty>
            </section>
          ) : null}
        </>
      )}
    </section>
  );
}

export function Prototypes() {
  const { route } = usePanelContext();
  const designs = useResource<DesignView[]>("/api/design", true);
  const list = designs.data ?? [];
  const wanted = route.params.get("project");
  const selected = list.find((v) => v.id === wanted) ?? list[0];
  const accepted = list.filter((v) => "design" in v && v.design.notice).length;
  return (
    <div className="flex flex-col gap-8">
      {/* After the list is read, so the count of the notices accepted is never a wrong 0 (F118-07). */}
      {designs.data && <StitchStatus accepted={accepted} />}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-prose text-body-md text-muted-foreground">{t.design.hint}</p>
        <Button variant="outline" size="sm" onClick={designs.reload} disabled={designs.loading}>
          <RefreshCwIcon aria-hidden data-icon="inline-start" />
          {t.design.refresh}
        </Button>
      </div>
      {designs.loading && !designs.data ? (
        <LoadingRows rows={4} />
      ) : designs.failed && !designs.data ? (
        <Failed text={t.design.failed} onRetry={designs.reload} />
      ) : list.length === 0 ? (
        <Empty>{t.design.empty}</Empty>
      ) : (
        <>
          <section aria-labelledby="design-projects" className="flex flex-col gap-4">
            <h2 id="design-projects" className="text-headline-md font-semibold">
              {t.design.projects}
            </h2>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {list.map((v) => (
                <Card key={v.id} className={cn("relative transition-colors hover:bg-muted/50", v === selected && "ring-2 ring-primary")}>
                  <CardHeader>
                    <CardTitle className="flex flex-wrap items-center gap-2">
                      {/* The whole card is the link (after: covers it); the focus ring is the link's own. */}
                      <a href={href("prototypes", "", { project: v.id })} aria-current={v === selected ? "true" : undefined} className="after:absolute after:inset-0">
                        {"design" in v ? v.design.name : v.id}
                      </a>
                      {"design" in v && <ProjectBadge design={v.design} />}
                    </CardTitle>
                    <CardDescription>
                      {"design" in v ? `${t.design.screensCount(rows(v.design).length)} · ${t.design.updated(date(v.design.updatedAt))}` : t.design.invalidShort}
                    </CardDescription>
                  </CardHeader>
                </Card>
              ))}
            </div>
          </section>
          {selected && "error" in selected ? (
            <Alert variant="destructive">
              <AlertDescription>{t.design.invalid(selected.error)}</AlertDescription>
            </Alert>
          ) : selected ? (
            <ProjectDetail key={selected.id} view={selected} />
          ) : null}
        </>
      )}
    </div>
  );
}
