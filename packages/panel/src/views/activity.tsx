// Activity (F76-06, F76-IA-02): the whole stream of the session, with the kind filter and the search (F86-04) in the
// address, and the pause.
import { EventStream } from "@/components/activity";
import { PastSessions } from "@/components/history";
import { LoadingRows } from "@/components/common";
import { SearchField, useAddressSearch } from "@/components/search";
import { usePanelContext } from "@/components/panel-context";
import { ViewHeader } from "@/components/shell";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { t } from "@/lib/i18n";
import { EVENT_KINDS, href, navigate, pick } from "@/lib/route";

export function Activity() {
  const { state, route } = usePanelContext();
  const kind = pick(route.params.get("kind"), EVENT_KINDS);
  const q = route.params.get("q") ?? "";
  const [query, setQuery] = useAddressSearch(q, (v) => href("activity", "", { kind, q: v }));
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
            onValueChange={(v) => navigate(href("activity", "", { kind: String(v[0] ?? ""), q }))}
            className="flex-wrap"
          >
            {EVENT_KINDS.map((k) => (
              <ToggleGroupItem key={k || "all"} value={k}>
                {t.eventFilters[k]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <SearchField id="event-search" label={t.searchEvents} placeholder={t.searchTextOrAgent} value={query} onChange={setQuery} />
        {!state ? <LoadingRows rows={6} /> : <EventStream state={state} kind={kind} q={q} />}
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
