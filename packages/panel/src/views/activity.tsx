// Activity (F76-06, F76-IA-02): the whole stream of the session, with the kind filter in the address and the pause.
import { EventStream } from "@/components/activity";
import { PastSessions } from "@/components/history";
import { LoadingRows } from "@/components/common";
import { usePanelContext } from "@/components/panel-context";
import { ViewHeader } from "@/components/shell";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { t } from "@/lib/i18n";
import { EVENT_KINDS, href, navigate, pick } from "@/lib/route";

export function Activity() {
  const { state, route } = usePanelContext();
  const kind = pick(route.params.get("kind"), EVENT_KINDS);
  return (
    <>
      <ViewHeader view="activity" />
      <section aria-labelledby="act-stream" className="flex flex-col gap-4">
        <h2 id="act-stream" className="text-headline-md font-semibold">
          {t.sessionActivity}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-body-md text-muted-foreground" aria-hidden>
            {t.eventFilterLabel}
          </span>
          <ToggleGroup
            aria-label={t.eventFilterLabel}
            variant="outline"
            size="sm"
            value={[kind]}
            onValueChange={(v) => navigate(href("activity", "", { kind: String(v[0] ?? "") }))}
            className="flex-wrap"
          >
            {EVENT_KINDS.map((k) => (
              <ToggleGroupItem key={k || "all"} value={k}>
                {t.eventFilters[k]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        {!state ? <LoadingRows rows={6} /> : <EventStream state={state} kind={kind} />}
      </section>
      <section aria-labelledby="act-past" className="mt-10 flex flex-col gap-4">
        <h2 id="act-past" className="text-headline-md font-semibold">
          {t.pastSessions}
        </h2>
        {!state ? <LoadingRows rows={3} /> : <PastSessions history={state.history} />}
      </section>
    </>
  );
}
