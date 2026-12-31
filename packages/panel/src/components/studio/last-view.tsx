// «See the last view» (F177, RQ9; f177-design.md §4): what the Design Studio last showed in this project, with its device and
// its view, on the studio's own canvas. It rises from the bottom over the Dev Room, whose header stays in sight; the terminals
// go on below. It opens with «preview=1» in the address, so Back closes it; what it shows comes from this browser's
// preferences, and choosing another device or view here is remembered too.
import { FileXIcon, LayoutTemplateIcon, XIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { usePanelContext } from "@/components/panel-context";
import { useOpener } from "@/components/sheet-edge";
import { AppNote, stateText } from "@/components/studio/app";
import { CanvasTools, Devices, Views } from "@/components/studio/bar";
import { StudioCanvas, useCanvas } from "@/components/studio/canvas";
import { useWide } from "@/components/studio/columns";
import { deviceName } from "@/components/studio/common";
import { Shortcuts } from "@/components/studio/shortcuts";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useDesigns } from "@/hooks/use-designs";
import { lastView, viewGone, type LastView } from "@/lib/app";
import { t } from "@/lib/i18n";
import { currentPrefs } from "@/lib/prefs";
import { navigate, previewOpen, studioHref, withoutPreview } from "@/lib/route";
import { CanvasHint, NewRevision, useCanvasChoice, useCanvasCommands, useRemember, useSelection } from "@/views/prototypes";

const TITLE = "last-view-title";

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant="ghost" size="icon-sm" aria-label={t.close} onClick={onClose} />}>
        <XIcon aria-hidden />
      </TooltipTrigger>
      <TooltipContent>{t.close}</TooltipContent>
    </Tooltip>
  );
}

/** Nothing to show: no screen looked at yet, or the last one is no longer in the project. The way on is the studio. */
function Nothing({ gone, onClose }: { gone: boolean; onClose: () => void }) {
  const [title, text] = gone ? t.app.last.gone : t.app.last.never;
  const Icon = gone ? FileXIcon : LayoutTemplateIcon;
  // «Gone» is known once the prototypes are read, and takes the place of the header that had the focus (2.4.3).
  useEffect(() => {
    if (gone) document.getElementById(TITLE)?.focus({ preventScroll: true });
  }, [gone]);
  return (
    <>
      <header className="flex h-13 shrink-0 items-center justify-between gap-2 border-b bg-sidebar px-2 sm:pl-4">
        <h1 id={TITLE} tabIndex={-1} className="font-heading font-semibold outline-none">
          {t.app.last.title}
        </h1>
        <CloseButton onClose={onClose} />
      </header>
      <Empty>
        <EmptyHeader>
          <EmptyMedia className="text-muted-foreground">
            <Icon aria-hidden className="size-7" />
          </EmptyMedia>
          <EmptyTitle>{title}</EmptyTitle>
          <EmptyDescription>{text}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button onClick={() => navigate(studioHref())}>
            <LayoutTemplateIcon aria-hidden data-icon="inline-start" />
            {t.app.last.open}
          </Button>
        </EmptyContent>
      </Empty>
    </>
  );
}

function Last({ view, onClose }: { view: LastView; onClose: () => void }) {
  const designs = useDesigns();
  const isWide = useWide();
  // What the studio has in its address (design, screen, device, canvas, rev, zoom) is here for as long as the sheet is open.
  const [params, setParams] = useState<Record<string, string>>({ ...view });
  const go = useCallback((changes: Record<string, string>) => setParams((now) => ({ ...now, ...changes })), []);
  const setZoom = useCallback((percent: number | null) => go({ zoom: percent === null ? "" : String(Math.round(percent)) }), [go]);
  const [help, setHelp] = useState(false);

  const list = designs.data ?? [];
  const { selection, notice, dismiss } = useSelection(list, params);
  const { choice, shows, device, app, comparison } = useCanvasChoice(params, selection, designs.data && list.length);
  const canvas = useCanvas({ device, comparison: comparison("side"), zoom: params.zoom, setZoom, onHelp: () => setHelp(true), top: 0 });
  const { hint, chooseDevice, chooseMode } = useCanvasCommands({ choice, selection, canvas, go });
  const missing = designs.data !== null && viewGone(selection, params.design);
  const seen = designs.data && !missing ? lastView(selection, choice, app.address !== undefined) : null;
  useRemember(seen);

  // The app needs no screen: only the prototype and the comparison are gone with theirs.
  if (missing && params.canvas !== "app") return <Nothing gone onClose={onClose} />;
  const { version, screen, rev } = selection;
  const onlyApp = shows === "app";
  const name = onlyApp ? app.label || t.app.views.app : (screen?.name ?? t.app.last.title);
  const { design, screen: id, canvas: mode } = seen ?? view;
  return (
    <div data-studio className="flex min-h-0 flex-1 flex-col">
      <header className="@container shrink-0 border-b bg-sidebar px-2 sm:pl-4">
        <div className="flex min-h-13 items-center gap-2 @max-[48rem]:flex-wrap @max-[48rem]:gap-y-1.5 @max-[48rem]:py-1.5">
          <div className="flex min-w-0 flex-1 items-baseline gap-2">
            <h1 id={TITLE} tabIndex={-1} className="truncate font-heading font-semibold outline-none">
              {name !== t.app.last.title && <span className="sr-only">{t.app.last.title}: </span>}
              {name}
            </h1>
            <span className="truncate text-body-sm text-muted-foreground @max-[48rem]:sr-only">
              {[deviceName(device), t.app.views[shows], ...(!onlyApp && rev !== undefined ? [t.design.revision(rev)] : [])].join(" · ")}
            </span>
          </div>
          <Devices device={device} group={version?.group} free={onlyApp} onDevice={chooseDevice} />
          <div className="@max-[48rem]:order-last @max-[48rem]:basis-full">
            <Views words mode={shows} choice={choice} onMode={chooseMode} />
          </div>
          <Button variant="outline" size="sm" onClick={() => navigate(studioHref({ design, screen: id, device, canvas: mode }))}>
            <LayoutTemplateIcon aria-hidden data-icon="inline-start" />
            <span className="@max-[48rem]:sr-only">{t.app.last.openIn}</span>
          </Button>
          <CloseButton onClose={onClose} />
        </div>
      </header>
      {!isWide && <CanvasHint text={hint} />}
      <p role="status" className="sr-only">
        {shows !== "prototype" && app.address && app.state ? t.app.announce(stateText(app)) : ""}
      </p>
      <div className="flex min-h-0 flex-1">
        <StudioCanvas canvas={canvas} designs={designs} selection={selection} mode="side" isWide={isWide} live={shows === "prototype" ? undefined : { app, beside: shows === "compare", device }}>
          {shows !== "prototype" && <AppNote app={app} />}
          <NewRevision
            below={false}
            notice={onlyApp ? null : notice}
            onShow={(n) => {
              dismiss();
              go({ rev: String(n) });
            }}
            onClose={dismiss}
          />
          <CanvasTools canvas={canvas} onHelp={() => setHelp(true)} />
        </StudioCanvas>
      </div>
      <Shortcuts open={help} setOpen={setHelp} />
    </div>
  );
}

export function LastViewSheet() {
  const { route, project } = usePanelContext();
  const open = previewOpen(route);
  const back = useOpener(open);
  const close = () => navigate(withoutPreview(route));
  const view = open ? currentPrefs().lastViews[project] : undefined;
  return (
    <Sheet open={open} onOpenChange={(next) => !next && close()}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        initialFocus={() => document.getElementById(TITLE)}
        finalFocus={back}
        aria-labelledby={TITLE}
        className="h-[calc(100dvh-3.5rem)]! gap-0 overflow-hidden rounded-t-2xl p-0 data-[side=bottom]:data-ending-style:translate-y-full data-[side=bottom]:data-starting-style:translate-y-full"
      >
        {open && (view ? <Last view={view} onClose={close} /> : <Nothing gone={false} onClose={close} />)}
      </SheetContent>
    </Sheet>
  );
}
