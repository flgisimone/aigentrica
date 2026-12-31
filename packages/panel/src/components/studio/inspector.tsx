// The right column of the Prototypes studio: what waits for the user's answer (F169-03), the revisions of the screen, the comparison and the brief.
import type { Design } from "../../../../mcp/src/design.ts";
import { Empty } from "@/components/common";
import { usePanelContext } from "@/components/panel-context";
import { StitchStatus } from "@/components/stitch";
import { deviceName, S, StateBadge } from "@/components/studio/common";
import { RequestCount } from "@/components/studio/request-count";
import { APPROVE_TAB, Requests, type StudioRequests } from "@/components/studio/requests";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { date, t } from "@/lib/i18n";
import { studioLink } from "@/lib/route";
import { TABS, type CompareMode, type Selection } from "@/lib/studio";
import { cn } from "@/lib/utils";

function noticeText(design: Design) {
  return design.notice ? t.design.notice.accepted(date(design.notice.acceptedAt)) : design.stitch === false ? t.design.notice.declined : t.design.notice.missing;
}

/** `seen`: the selection as the canvas shows it, for «To approve». */
export function Inspector({ selection, seen, requests, mode, setMode, accepted, go }: { selection: Selection; seen: Selection; requests: StudioRequests; mode: CompareMode; setMode: (m: CompareMode) => void; accepted: number; go: (changes: Record<string, string>) => void }) {
  const { view, version, screen, rev, compare, others, tab } = selection;
  const params = usePanelContext().route.params;
  return (
    <Tabs value={tab} onValueChange={(value) => go({ tab: String(value) })} className="@container flex h-full min-h-0 flex-col gap-0">
      <TabsList className="m-3 mb-0 w-[calc(100%-1.5rem)]">
        {TABS.map((k) => (
          <TabsTrigger key={k} value={k} id={k === "approve" ? APPROVE_TAB : undefined} className="gap-1 px-0.5 text-body-sm @max-[18.75rem]:gap-0.5 @max-[18.75rem]:px-0 @max-[18.75rem]:text-xs">
            {k === "approve" ? (
              <>
                <span className="@max-[18.75rem]:hidden">{S.approve}</span>
                <span className="@min-[18.75rem]:hidden">{S.approveShort}</span>
                <RequestCount n={requests.list.length} />
              </>
            ) : k === "revisions" ? S.revisions : k === "compare" ? t.design.tabs.compare : t.design.brief}
          </TabsTrigger>
        ))}
      </TabsList>
      <ScrollArea className="min-h-0 flex-1">
        <TabsContent value="approve">
          <Requests requests={requests} selection={seen} />
        </TabsContent>
        <TabsContent value="revisions" className="flex flex-col gap-3 p-3">
          {version && (
            <header className="flex flex-col gap-1">
              {/* A screen still to do has no name yet: the plan's description says what it is (F131-08). */}
              <h2 className="text-title-md font-semibold">{screen?.name ?? view?.design.planned?.find((p) => p.id === version.id)?.description ?? version.id}</h2>
              <p className="font-mono text-body-sm text-muted-foreground">
                {version.group.route ?? version.id} · {deviceName(version.device)}
              </p>
              {/* The reason is visible text, not a tooltip; the colour only adds to the words (WCAG 1.4.1, 1.3.1). */}
              {!version.group.planned && view?.design.planned && (
                <Badge variant="outline" className="h-auto self-start whitespace-normal rounded-md border-warn/40 bg-warn/10 text-left text-warn">
                  {t.design.offPlan(screen?.extra)}
                </Badge>
              )}
            </header>
          )}
          {screen?.revisions.length ? (
            <ItemGroup className="gap-1">
              {/* The list's items are links: each in a listitem (WCAG 1.3.1, F131-07). */}
              {[...screen.revisions].reverse().map((r) => (
                <div key={r.n} role="listitem">
                <Item
                  size="xs"
                  variant={r.n === rev ? "muted" : "default"}
                  render={<a href={studioLink({ ...Object.fromEntries(params), rev: String(r.n), compare: "", ...(params.get("canvas") === "app" && { canvas: "" }) })} aria-current={r.n === rev ? "true" : undefined} />}
                  className={cn(r.n === rev && "bg-accent")}
                >
                  <ItemContent>
                    <ItemTitle className="flex w-full items-center justify-between gap-2">
                      {t.design.revision(r.n)} <StateBadge state={r.state} />
                    </ItemTitle>
                    <ItemDescription>
                      {date(r.createdAt)} · {t.design.sources[r.source]}
                    </ItemDescription>
                    {r.reason && <p className="text-body-sm text-foreground">{r.reason}</p>}
                  </ItemContent>
                </Item>
                </div>
              ))}
            </ItemGroup>
          ) : version ? (
            <Empty>{t.design.screenToDo}</Empty>
          ) : null}
        </TabsContent>
        <TabsContent value="compare" className="flex flex-col gap-4 p-3">
          {compare === undefined ? (
            <Empty>{t.design.noCompare}</Empty>
          ) : (
            <>
              <div className="flex flex-col gap-2">
                <span id="studio-compare" className="text-body-sm font-medium">
                  {t.design.compareWith}
                </span>
                <ToggleGroup aria-labelledby="studio-compare" variant="outline" size="sm" value={[String(compare)]} onValueChange={(v) => v[0] && go({ compare: String(v[0]), canvas: "" })} className="flex-wrap">
                  {others.map((n) => (
                    <ToggleGroupItem key={n} value={String(n)}>
                      {t.design.revision(n)}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>
              <div className="flex flex-col gap-2">
                <span id="studio-mode" className="text-body-sm font-medium">
                  {S.compareMode}
                </span>
                <ToggleGroup aria-labelledby="studio-mode" variant="outline" size="sm" value={[mode]} onValueChange={(v) => v[0] && setMode(v[0] as CompareMode)}>
                  <ToggleGroupItem value="side">{S.compareSide}</ToggleGroupItem>
                  <ToggleGroupItem value="stack">{S.compareStack}</ToggleGroupItem>
                </ToggleGroup>
              </div>
              {mode === "side" && <p className="text-body-sm text-muted-foreground">{t.design.compareHint}</p>}
            </>
          )}
        </TabsContent>
        <TabsContent value="brief" className="flex flex-col gap-4 p-3">
          {/* After the list is read, so the count of the notices accepted is never a wrong 0 (F118-07). */}
          {/* In a column of 260–480 px the action goes under the text instead of over it (F131-08). */}
          <div className="[&_[data-slot=alert-action]]:static! [&_[data-slot=alert-action]]:col-start-2 [&_[data-slot=alert-action]]:mt-2 [&_[data-slot=alert]]:pr-2.5!">
            <StitchStatus accepted={accepted} />
          </div>
          {view && (
            <p className="text-body-sm text-muted-foreground">
              {noticeText(view.design)}
              {view.design.implementation ? ` · ${t.design.authorised(date(view.design.implementation.authorisedAt))}` : ""}
            </p>
          )}
          <p className="text-body-sm text-muted-foreground">{t.design.hosts}</p>
          {view && !view.design.planned && (
            <Alert>
              <AlertDescription>{t.design.noPlan}</AlertDescription>
            </Alert>
          )}
          {view?.brief != null && <pre className="whitespace-pre-wrap font-sans text-body-md">{view.brief}</pre>}
        </TabsContent>
      </ScrollArea>
    </Tabs>
  );
}
