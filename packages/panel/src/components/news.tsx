// What changed in each version (F167-12, docs/f167-design.md §5): the list in «Common settings» › Update (F177) and the
// sidebar's notice after an update. The text is the installed package's changelog, so it reads offline; the network is only behind the links.
import { ExternalLinkIcon, SparklesIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { LoadingRows } from "@/components/common";
import { Markdown } from "@/components/markdown";
import { usePanelContext } from "@/components/panel-context";
import { Reveal } from "@/components/reveal";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { useSidebar } from "@/components/ui/sidebar";
import { useAutoUpdate } from "@/hooks/use-auto-update";
import { useResource } from "@/hooks/use-panel";
import { currentLang, day, t } from "@/lib/i18n";
import { noticeOf, notInstalled, releaseUrl } from "@/lib/news";
import { settingsHref } from "@/lib/route";
import { cn } from "@/lib/utils";

/** /api/changelog (packages/mcp/src/panel-texts.ts). */
interface Version {
  version: string;
  date: string;
  text: string;
}

/** The version in use and the five before it; the others with «Show all». */
const FIRST = 6;

function Release({ url, children }: { url: string; children: string }) {
  return (
    <a href={url} target="_blank" rel="noreferrer" className="underline">
      {children}
      <ExternalLinkIcon aria-hidden className="ml-1 inline size-3.5" />
      <span className="sr-only"> {t.app.newTab}</span>
    </a>
  );
}

export function WhatsNew({ id }: { id: string }) {
  const { panel } = usePanelContext();
  const update = useAutoUpdate();
  const { data, loading } = useResource<Version[]>(`/api/changelog?lang=${currentLang()}`, true);
  const [all, setAll] = useState(false);
  const next = useRef<HTMLButtonElement>(null);
  const n = t.news;

  // The button goes away with the click: the focus moves to the first version it made appear (A9).
  useEffect(() => {
    if (all) next.current?.focus();
  }, [all]);

  // Already installed and waiting for a restart is not «not installed yet»: the sidebar offers the restart.
  const out = update && notInstalled([update.latest, update.launcher?.latestSeen], [update.version, update.launcher?.current, update.restart]);
  return (
    <Reveal>
      <div id={id} className="flex flex-col gap-3 rounded-lg border p-4">
        <p className="text-body-sm text-muted-foreground">{n.hint}</p>
        {out && (
          <p className="text-body-md">
            {n.out(out)} <Release url={releaseUrl(out)}>{n.outLink(out)}</Release>
          </p>
        )}
        {data && data.length > 0 ? (
          <>
            <Accordion multiple defaultValue={[data[0]!.version]}>
              {data.slice(0, all ? undefined : FIRST).map((r, i) => (
                <AccordionItem key={r.version} value={r.version}>
                  <AccordionTrigger ref={i === FIRST ? next : undefined}>
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-mono">v{r.version}</span>{" "}
                      <time dateTime={r.date} className="font-normal text-muted-foreground">
                        {day(r.date)}
                      </time>{" "}
                      {r.version === panel?.version && <Badge variant="outline">{n.inUse}</Badge>}
                    </span>
                  </AccordionTrigger>
                  <AccordionContent>
                    <Markdown text={r.text} />
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
            {!all && data.length > FIRST && (
              <Button variant="outline" size="sm" className="self-start" onClick={() => setAll(true)}>
                {n.all(data.length)}
              </Button>
            )}
          </>
        ) : loading ? (
          <LoadingRows rows={3} />
        ) : (
          <p className="text-body-md">
            {n.unreadable} <Release url={releaseUrl()}>{n.allLink}</Release>
          </p>
        )}
      </div>
    </Reveal>
  );
}

const SEEN_KEY = "aigentrica.panel.versionSeen";
const save = (version: string) => {
  try {
    localStorage.setItem(SEEN_KEY, version);
  } catch {
    // Without storage every visit is the first one: no notice.
  }
};

/** The sidebar after an update: «AIgentrica is now at vX.Y.Z», until it is closed or read. With the sidebar collapsed, an icon. */
export function NewsNotice({ version }: { version: string }) {
  const { setOpenMobile } = useSidebar();
  const [{ show, save: first }, setNotice] = useState(() => {
    try {
      return noticeOf(localStorage.getItem(SEEN_KEY), version);
    } catch {
      return { show: false, save: false };
    }
  });
  useEffect(() => {
    if (first) save(version);
  }, [first, version]);
  if (!show) return null;
  const n = t.news;
  const seen = () => {
    save(version);
    setNotice({ show: false, save: false });
  };
  const read = () => {
    seen();
    setOpenMobile(false);
  };
  const to = settingsHref("news");
  return (
    <>
      <div className="flex items-start gap-1 rounded-md border p-2 text-body-sm text-muted-foreground group-data-[collapsible=icon]:hidden">
        <p className="min-w-0 flex-1">
          {n.updated(version)}{" "}
          <a href={to} onClick={read} className="underline">
            {n.read}
          </a>
        </p>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={n.close(version)}
          onClick={(event) => {
            // The button goes away: the focus stays in the sidebar's header.
            event.currentTarget.closest("[data-slot=sidebar-header]")?.querySelector<HTMLElement>("[data-slot=brand]")?.focus();
            seen();
          }}
        >
          <XIcon aria-hidden />
        </Button>
      </div>
      {/* A plain <a> with the button style, as in the inspector (#109). */}
      <a
        href={to}
        onClick={read}
        title={`${n.updated(version)} ${n.read}`}
        className={cn(buttonVariants({ variant: "outline", size: "icon-sm" }), "hidden size-8 group-data-[collapsible=icon]:inline-flex")}
      >
        <SparklesIcon aria-hidden />
        <span className="sr-only">
          {n.updated(version)} {n.read}
        </span>
      </a>
    </>
  );
}
