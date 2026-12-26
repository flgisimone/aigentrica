// F158-05: a session asked for the panel while this page was open. The notice stays until it is used or closed and the
// project changes only with its button (UX-158-01, UX-158-02). Specification: aigentrica-state docs/f158-design.md.
import { XIcon } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { usePanelContext } from "@/components/panel-context";
import { toast } from "@/components/toaster";
import { Button } from "@/components/ui/button";
import { noticeSeen, noticeTaken, onHub } from "@/lib/hub-client";
import { t } from "@/lib/i18n";
import { added, leaving, type OpenRequest } from "@/lib/requests";
import { href, navigate } from "@/lib/route";

const focusTitle = () => document.getElementById("view-title")?.focus();

export function OpenRequests() {
  const { panel, project, route, refresh } = usePanelContext();
  const [asked, setAsked] = useState<OpenRequest[]>([]);
  // Where «Go to…» leads: that view takes the focus once it is there, also when only the project changes.
  const going = useRef("");
  const at = route.view === "workspace" ? "workspace" : project;

  const registered = (id: string) => panel?.projects.some((p) => p.id === id) ?? false;
  const nameOf = (id: string) => panel?.projects.find((p) => p.id === id)?.name ?? panel?.unregistered.find((u) => u.project === id)?.name ?? t.openRequest.unnamed;
  const textOf = (id: string) => (registered(id) ? t.openRequest.asks : t.openRequest.asksNew)(nameOf(id));

  const done = (id: string) => {
    setAsked((list) => leaving(list, (p) => p === id));
    noticeTaken(id);
  };
  const go = (id: string) => {
    done(id);
    const to = registered(id) ? id : "workspace";
    if (to === at) return focusTitle();
    going.current = to;
    navigate(to === id ? href("overview", "", { project: id }) : href("workspace"));
  };

  // SEC-158-03: the message has the project's id only; the name comes from the page's state and is shown as text.
  const onNotice = useEffectEvent((id: string, wanted: string) => {
    noticeSeen(id);
    if (wanted === project) return toast(t.openRequest.here(nameOf(wanted)), true);
    // A session started just now may not be in the state yet.
    void refresh();
    setAsked((list) => added(list, wanted));
    if (document.visibilityState === "visible" || !("Notification" in window) || Notification.permission !== "granted") return;
    // The tag leaves one notification for each project, whatever the pages open (UX-158-03).
    const notification = new Notification(t.title, { body: textOf(wanted), tag: `aigentrica-open-${wanted}` });
    notification.onclick = () => {
      window.focus();
      notification.close();
      go(wanted);
    };
  });
  useEffect(() => {
    const stop = [onHub("notice", ({ id, project: wanted }) => onNotice(id, wanted)), onHub("taken", ({ project: taken }) => setAsked((list) => leaving(list, (p) => p === taken)))];
    return () => stop.forEach((off) => off());
  }, []);

  useEffect(() => {
    // Without a project (a new one being prepared) `at` is empty too: only a «Go to…» moves the focus.
    if (!going.current || going.current !== at) return;
    going.current = "";
    focusTitle();
  }, [at]);

  // The project reached another way (the selector, Back): nothing left to ask.
  const shown = leaving(asked, (p) => p === project);
  if (shown !== asked) setAsked(shown);
  const newest = shown.find((r) => !r.leaving);

  return (
    <>
      {/* The announcement is only the text; the buttons are outside the live region (WCAG 2.2, 4.1.3). */}
      <div role="status" aria-live="polite" className="sr-only">
        {newest && <p key={newest.key}>{textOf(newest.project)}</p>}
      </div>
      {shown.length > 0 && (
        // At the top: at the bottom it would cover the last lines of a terminal and the phone's Project bar.
        <section aria-label={t.openRequest.region} className="fixed top-16 right-4 z-40 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2">
          {shown.map((r) => (
            <div
              key={r.key}
              data-slot="open-request"
              data-leaving={r.leaving}
              inert={r.leaving}
              onAnimationEnd={() => r.leaving && setAsked((list) => list.filter((x) => x.key !== r.key))}
              className="rounded-lg border border-input bg-popover p-3 text-sm text-popover-foreground shadow-lg"
            >
              <div className="flex items-start gap-2">
                <p className="min-w-0 flex-1 pt-1.5 [overflow-wrap:anywhere]">{textOf(r.project)}</p>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t.openRequest.close(nameOf(r.project))}
                  onClick={() => {
                    done(r.project);
                    focusTitle();
                  }}
                >
                  <XIcon />
                </Button>
              </div>
              <Button className="mt-2" onClick={() => go(r.project)}>
                {registered(r.project) ? t.openRequest.go : t.openRequest.goWorkspace}
              </Button>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
