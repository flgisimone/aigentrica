// The bar of the Design Studio (48 px) and the tools of its canvas. Since F177 (RQ8, f177-design.md §4) the bar has the device
// and the view, prototype, app or both, and the zoom is on the canvas.
import { AppWindowIcon, ArrowLeftIcon, CloudIcon, Columns2Icon, KeyboardIcon, LayoutTemplateIcon, MessageCircleQuestionIcon, MinusIcon, MousePointerClickIcon, PlusIcon, RefreshCwIcon, ScanIcon, StampIcon, type LucideIcon } from "lucide-react";
import { Fragment, useId } from "react";
import type { DesignView, RouteGroup } from "../../../../mcp/src/design.ts";
import { useDesignRequests } from "@/components/design-request";
import { usePanelContext } from "@/components/panel-context";
import { ProjectSelector } from "@/components/project-selector";
import { AppAddress } from "@/components/studio/app-address";
import type { Canvas } from "@/components/studio/canvas";
import { deviceName, ICON, missingText, S } from "@/components/studio/common";
import { RequestCount } from "@/components/studio/request-count";
import type { StudioRequests } from "@/components/studio/requests";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { App } from "@/hooks/use-app";
import type { Resource } from "@/hooks/use-panel";
import { CANVASES, type CanvasChoice, type CanvasMode } from "@/lib/app";
import { t } from "@/lib/i18n";
import { navigate, requestHref, studioHref } from "@/lib/route";
import { DEVICES, levelAbove, levelBelow, versionFor, type DesignProject, type Device, type Version } from "@/lib/studio";
import { cn } from "@/lib/utils";

/** In the studio's pink, when something waits for an answer. */
const LIT = "border-studio! bg-[color-mix(in_srgb,var(--studio)_18%,var(--sidebar))]! text-studio! hover:bg-[color-mix(in_srgb,var(--studio)_26%,var(--sidebar))]!";

function IconButton({ label, icon: Icon, onClick, disabled = false }: { label: string; icon: LucideIcon; onClick: () => void; disabled?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant="ghost" size="icon-sm" aria-label={label} onClick={onClick} disabled={disabled} />}>
        <Icon aria-hidden />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/**
 * «Design Studio», in the Dev Room's header (F177, RQ7), with a cloud since F118-07 because the studio can use Stitch (1.4.1:
 * said in words too). Lit, with their number, when there are design requests to answer (F169, R51): it then leads to the oldest.
 */
export function StudioButton() {
  const { route } = usePanelContext();
  const requests = useDesignRequests();
  const oldest = requests[0];
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            id="studio-open"
            variant="outline"
            size="sm"
            className={cn(oldest && LIT)}
            onClick={() => navigate(oldest ? requestHref(oldest) : studioHref(Object.fromEntries(route.params)))}
          />
        }
      >
        <LayoutTemplateIcon aria-hidden data-icon="inline-start" />
        <span className="max-sm:sr-only">{t.devroom.studio}</span>
        <span className="sr-only">
          , {oldest && `${t.devroom.toApprove(requests.length)}, `}
          {t.studio.external}
        </span>
        {oldest ? <RequestCount hidden n={requests.length} /> : <CloudIcon aria-hidden className="size-3! text-studio" />}
      </TooltipTrigger>
      <TooltipContent>{t.studio.external}</TooltipContent>
    </Tooltip>
  );
}

/** A device of the selected route; a missing one says why (F131-UX-01). `free`: the app alone, which every device can show. */
function DeviceItem({ device, group, free }: { device: Device; group: RouteGroup | undefined; free: boolean }) {
  const Icon = ICON[device];
  const missing = free || versionFor(group, device) ? undefined : missingText(group, device);
  return (
    <Tooltip>
      <TooltipTrigger
        render={<ToggleGroupItem value={device} aria-label={missing ? `${deviceName(device)}, ${missing}` : deviceName(device)} aria-disabled={missing ? true : undefined} className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50" />}
      >
        <Icon aria-hidden />
      </TooltipTrigger>
      <TooltipContent>{missing ?? deviceName(device)}</TooltipContent>
    </Tooltip>
  );
}

/** The devices, as icons with their name in a tooltip: in the bar of the studio and in the last view's. */
export function Devices({ device, group, onDevice, free = false }: { device: Device | undefined; group: RouteGroup | undefined; onDevice: (d: Device) => void; free?: boolean }) {
  return (
    <ToggleGroup aria-label={t.design.deviceLabel} variant="outline" size="sm" spacing={0} value={device ? [device] : []} onValueChange={(v) => v[0] && onDevice(v[0] as Device)}>
      {DEVICES.map((d) => (
        <DeviceItem key={d} device={d} group={group} free={free} />
      ))}
    </ToggleGroup>
  );
}

/** Why a view cannot be chosen, "" when all can. */
export function blockedText({ blocked, wanted }: CanvasChoice): string {
  const why = blocked.prototype ?? blocked.compare;
  return why ? (why === "noScreen" ? t.app.noScreen(deviceName(wanted)) : t.app.noPrototypes) : "";
}

const VIEW_ICON = { prototype: LayoutTemplateIcon, app: AppWindowIcon, compare: Columns2Icon } as const;

/** Prototype, app or both. One that cannot be used is reachable and says why (A11Y-154-05); `words`: the names instead of the icons. */
export function Views({ mode, choice, onMode, words = false }: { mode: CanvasMode; choice: CanvasChoice; onMode: (mode: CanvasMode) => void; words?: boolean }) {
  const { blocked } = choice;
  const reason = useId();
  return (
    <>
      <ToggleGroup aria-label={t.app.view} variant="outline" size="sm" spacing={0} className={cn(words && "@max-[48rem]:w-full")} value={[mode]} onValueChange={([next]) => next && onMode(next as CanvasMode)}>
        {CANVASES.map((c) => {
          const Icon = VIEW_ICON[c];
          const item = (
            <ToggleGroupItem
              value={c}
              aria-label={words ? undefined : t.app.views[c]}
              aria-disabled={blocked[c] ? true : undefined}
              aria-describedby={blocked[c] ? reason : undefined}
              className={cn("aria-disabled:cursor-not-allowed aria-disabled:opacity-50", words && "px-2.5 @max-[48rem]:flex-1")}
            >
              {words ? t.app.views[c] : <Icon aria-hidden />}
            </ToggleGroupItem>
          );
          if (words && !blocked[c]) return <Fragment key={c}>{item}</Fragment>;
          return (
            <Tooltip key={c}>
              <TooltipTrigger render={item} />
              <TooltipContent>{blocked[c] ? blockedText(choice) : t.app.views[c]}</TooltipContent>
            </Tooltip>
          );
        })}
      </ToggleGroup>
      <span id={reason} className="sr-only">
        {blockedText(choice)}
      </span>
    </>
  );
}

/** Zoom, «Fit» and «Interact», on the canvas (F177, RQ8): under it nothing else needs them. */
export function CanvasTools({ canvas, onHelp }: { canvas: Canvas; onHelp: () => void }) {
  const { percent } = canvas;
  return (
    <div className="@container pointer-events-none absolute inset-x-3 bottom-3 z-20 flex justify-center">
      <div
        role="group"
        aria-label={S.tools}
        // Between the buttons the pointer does not drag the canvas.
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-auto flex cursor-default items-center gap-1 rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg"
      >
        <IconButton label={S.zoomOut} icon={MinusIcon} onClick={canvas.zoomOut} disabled={levelBelow(percent) === undefined} />
        <output aria-label={S.zoomLevel(percent)} className="w-12 text-center font-mono text-body-sm tabular-nums">
          {percent} %
        </output>
        <IconButton label={S.zoomIn} icon={PlusIcon} onClick={canvas.zoomIn} disabled={levelAbove(percent) === undefined} />
        <Tooltip>
          <TooltipTrigger render={<Button variant="ghost" size="sm" onClick={canvas.fit} />}>
            <ScanIcon aria-hidden />
            <span className="@max-[26rem]:sr-only">{S.keys.fit}</span>
          </TooltipTrigger>
          <TooltipContent>{S.zoomFit}</TooltipContent>
        </Tooltip>
        {/* F155-08 (#70): the clicks go to the prototype; the canvas's outline says the mode too (UX-155-01, A11Y-155-03). */}
        <Tooltip>
          <TooltipTrigger render={<Toggle size="sm" pressed={canvas.interact} onPressedChange={canvas.setInteract} />}>
            <MousePointerClickIcon aria-hidden />
            <span className="@max-[26rem]:sr-only">{S.interact}</span>
          </TooltipTrigger>
          <TooltipContent>{S.interactHint}</TooltipContent>
        </Tooltip>
        <IconButton label={S.shortcuts} icon={KeyboardIcon} onClick={onHelp} />
      </div>
    </div>
  );
}

/** The bar: the way out, the device and the view, the app's address and what waits for an answer. Below 768 px the view has a row of its own. */
export function StudioBar({
  onClose,
  view,
  version,
  designs,
  isWide,
  app,
  mode,
  choice,
  onDevice,
  onMode,
  requests,
}: {
  onClose: () => void;
  view: DesignProject | undefined;
  version: Version | undefined;
  designs: Resource<DesignView[]>;
  isWide: boolean;
  app: App;
  mode: CanvasMode;
  choice: CanvasChoice;
  onDevice: (d: Device) => void;
  onMode: (mode: CanvasMode) => void;
  requests: StudioRequests;
}) {
  const { panel, setAttentionOpen } = usePanelContext();
  // The project's questions (F168) that are not answered here: the design requests are in «To approve» (F169-03).
  const waiting = panel?.questions.filter((q) => q.kind !== "design").length ?? 0;
  const oldest = requests.open ?? requests.list[0];
  return (
    <header className="@container shrink-0 border-b bg-sidebar px-2">
      <div className="flex min-h-12 w-full min-w-0 items-center justify-between gap-2 @max-[48rem]:flex-wrap @max-[48rem]:gap-y-1.5 @max-[48rem]:py-1.5 @min-[80rem]:grid @min-[80rem]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <div className="flex min-w-0 shrink-0 items-center gap-2">
          <IconButton label={t.devroom.closeStudio} icon={ArrowLeftIcon} onClick={onClose} />
          <h1 id="studio-title" tabIndex={-1} className="truncate font-heading font-semibold outline-none @max-[48rem]:sr-only">
            {t.views.prototypes}
            {view && <span className="sr-only">: {view.design.name}</span>}
          </h1>
          {/* F168-UX-02: at full window the studio covers the sidebar, and the other projects' number with it. */}
          <ProjectSelector compact />
        </div>
        <div className="flex shrink-0 items-center gap-2 @max-[48rem]:contents">
          <Devices device={choice.device} group={version?.group} free={mode === "app"} onDevice={onDevice} />
          <div className="@max-[48rem]:order-last @max-[48rem]:basis-full">
            <Views words mode={mode} choice={choice} onMode={onMode} />
          </div>
        </div>
        <div className="flex min-w-0 items-center justify-end gap-1">
          <AppAddress key={app.project} app={app} compact={!isWide} short />
          <span className="contents @max-[48rem]:hidden">
            <IconButton label={t.design.refresh} icon={RefreshCwIcon} onClick={designs.reload} disabled={designs.loading} />
          </span>
          {waiting > 0 && (
            <Button variant="outline" size="sm" className="@max-[48rem]:px-1.5" onClick={() => setAttentionOpen(true)} aria-label={S.questions(waiting)}>
              <MessageCircleQuestionIcon aria-hidden data-icon="inline-start" className="text-warn" />
              <span className="tabular-nums">{waiting}</span>
            </Button>
          )}
          {oldest && (
            // Below 1024 px the form comes from the bottom, with the screen in view above.
            <Button variant="outline" size="sm" className={cn(LIT, "@max-[48rem]:px-1.5")} onClick={() => requests.choose(oldest, !isWide)}>
              <StampIcon aria-hidden data-icon="inline-start" />
              <span className="@max-[48rem]:sr-only">{S.approve}</span>
              <RequestCount n={requests.list.length} />
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
