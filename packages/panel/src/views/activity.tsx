// Activity (F76-06, F76-IA-02): the whole stream of the project's live sessions, with the kind filter, the session filter
// when more than one is live (F140-06, §1.4) and the search (F86-04) in the address, and the pause.
import { EventStream } from "@/components/activity";
import { PastSessions } from "@/components/history";
import { LoadingRows } from "@/components/common";
import { SearchField, useAddressSearch } from "@/components/search";
import { usePanelContext } from "@/components/panel-context";
import { ViewHeader } from "@/components/shell";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { t, time } from "@/lib/i18n";
import { EVENT_KINDS, href, navigate, pick } from "@/lib/route";

export function Activity() {
  const { state, panel, route } = usePanelContext();
  // §1.7: a project whose folder is gone has no live stream, its earlier sessions stay readable.
  const missing = panel?.current?.missing === true;
  const kind = pick(route.params.get("kind"), EVENT_KINDS);
  const q = route.params.get("q") ?? "";
  const live = panel?.current?.sessions ?? [];
  const session = live.some((s) => s.session === route.params.get("session")) ? route.params.get("session")! : "";
  const [query, setQuery] = useAddressSearch(q, (v) => href("activity", "", { kind, session, q: v }));
  const shown = state && session ? { ...state, activity: state.activity.filter((a) => a.session === session), questions: state.questions.filter((x) => x.session === session) } : state;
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
            onValueChange={(v) => navigate(href("activity", "", { kind: String(v[0] ?? ""), session, q }))}
            className="flex-wrap"
          >
            {EVENT_KINDS.map((k) => (
              <ToggleGroupItem key={k || "all"} value={k}>
                {t.eventFilters[k]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        {live.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-body-md text-muted-foreground" aria-hidden>
              {t.ws.sessionFilter}
            </span>
            <ToggleGroup
              aria-label={t.ws.sessionFilter}
              variant="outline"
              size="sm"
              value={[session]}
              onValueChange={(v) => navigate(href("activity", "", { kind, session: String(v[0] ?? ""), q }))}
              className="flex-wrap"
            >
              <ToggleGroupItem value="">{t.ws.allSessions}</ToggleGroupItem>
              {live.map((s) => (
                <ToggleGroupItem key={s.session} value={s.session}>
                  {t.ws.session(time(s.startedAt))}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        )}
        <SearchField id="event-search" label={t.searchEvents} placeholder={t.searchTextOrAgent} value={query} onChange={setQuery} />
        {missing ? null : !state ? <LoadingRows rows={6} /> : <EventStream state={shown!} kind={kind} q={q} />}
      </section>
      <section aria-labelledby="act-past" className="mt-10 flex flex-col gap-4">
        <h2 id="act-past" className="text-headline-md font-semibold">
          {t.pastSessions}
        </h2>
        {!panel ? <LoadingRows rows={3} /> : <PastSessions history={panel.history} />}
      </section>
    </>
  );
}
