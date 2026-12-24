// The bar of the Design Studio (48 px): project, devices, zoom and the rest. Since F153-09 the studio is a panel over the
// Dev Room: «Back to the panel» became the × at the end of the bar, top right (f153-design.md §3).
import type { DesignView, RouteGroup } from "../../../../mcp/src/design.ts";
import { usePanelContext } from "@/components/panel-context";
import type { Canvas } from "@/components/studio/canvas";
import { deviceName, ICON, missingText, ProjectBadge, S } from "@/components/studio/common";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Resource } from "@/hooks/use-panel";
import { t } from "@/lib/i18n";
import { navigate, studioHref } from "@/lib/route";
import { DEVICES, levelAbove, levelBelow, versionFor, type Column, type DesignProject, type Device, type Version } from "@/lib/studio";
import { CloudIcon, KeyboardIcon, LayoutTemplateIcon, MessageCircleQuestionIcon, MinusIcon, MousePointerClickIcon, PanelLeftIcon, PanelRightIcon, PlusIcon, RefreshCwIcon, ScanIcon, XIcon, type LucideIcon } from "lucide-react";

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
 * «Design Studio»: opens the studio at full window with the selection in the address. Secondary, with the cloud of
 * F118-07 because the studio can use Stitch (1.4.1: said in words too). F153-14: in the bar of the studio inside the Dev
 * Room, and above the terminals below 1024 px.
 */
export function StudioButton({ size = "default" }: { size?: "default" | "sm" }) {
  const { route } = usePanelContext();
  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant="outline" size={size} onClick={() => navigate(studioHref(Object.fromEntries(route.params)))} />}>
        <LayoutTemplateIcon aria-hidden data-icon="inline-start" />
        {t.devroom.studio}
        <span className="sr-only">, {t.studio.external}</span>
        <CloudIcon aria-hidden className="size-3! text-studio" />
      </TooltipTrigger>
      <TooltipContent>{t.studio.external}</TooltipContent>
    </Tooltip>
  );
}

/** A device of the selected route; a missing one says why (F131-UX-01). */
function DeviceItem({ device, group }: { device: Device; group: RouteGroup | undefined }) {
  const Icon = ICON[device];
  const missing = versionFor(group, device) ? undefined : missingText(group, device);
  const item = (
    <ToggleGroupItem value={device} aria-label={missing ? `${deviceName(device)}, ${missing}` : deviceName(device)} aria-disabled={missing ? true : undefined} className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50">
      <Icon aria-hidden />
      <span className="max-sm:hidden">{deviceName(device)}</span>
    </ToggleGroupItem>
  );
  if (!missing) return item;
  return (
    <Tooltip>
      <TooltipTrigger render={item} />
      <TooltipContent>{missing}</TooltipContent>
    </Tooltip>
  );
}

export function StudioBar({
  onClose,
  embedded,
  view,
  version,
  canvas,
  designs,
  isWide,
  onDevice,
  onHelp,
  onSheet,
}: {
  onClose: () => void;
  /** F153-14: inside the Dev Room the bar ends with «Design Studio» instead of ×; the questions are in the side column. */
  embedded: boolean;
  view: DesignProject | undefined;
  version: Version | undefined;
  canvas: Canvas;
  designs: Resource<DesignView[]>;
  isWide: boolean;
  onDevice: (d: Device) => void;
  onHelp: () => void;
  onSheet: (column: Column) => void;
}) {
  const { panel, setAttentionOpen } = usePanelContext();
  // Every project's questions (F140-IA-01), like the attention button of the shell.
  const waiting = panel?.questions.length ?? 0;
  const { percent } = canvas;
  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b bg-sidebar px-2 md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
      <div className="flex min-w-0 shrink-0 items-center gap-2 md:shrink">
        {view && (
          <span className="flex min-w-0 items-center gap-2 max-md:hidden">
            <span className="truncate font-medium">{view.design.name}</span>
            <ProjectBadge view={view} />
          </span>
        )}
      </div>
      <ToggleGroup aria-label={t.design.deviceLabel} variant="outline" size="sm" spacing={0} value={version ? [version.device] : []} onValueChange={(v) => v[0] && onDevice(v[0] as Device)}>
        {DEVICES.map((d) => (
          <DeviceItem key={d} device={d} group={version?.group} />
        ))}
      </ToggleGroup>
      <div className="flex shrink-0 items-center justify-end gap-1 md:min-w-0 md:shrink">
        {/* Below 640 px the canvas starts fitted and only «Fit» stays; the levels are in the wider bar. */}
        <span className="contents max-sm:hidden">
          <IconButton label={S.zoomOut} icon={MinusIcon} onClick={canvas.zoomOut} disabled={levelBelow(percent) === undefined} />
        </span>
        <output aria-label={S.zoomLevel(percent)} className="w-12 text-center font-mono text-body-sm tabular-nums max-sm:hidden">
          {percent} %
        </output>
        <span className="contents max-sm:hidden">
          <IconButton label={S.zoomIn} icon={PlusIcon} onClick={canvas.zoomIn} disabled={levelAbove(percent) === undefined} />
        </span>
        <IconButton label={S.zoomFit} icon={ScanIcon} onClick={canvas.fit} />
        {/* F155-08 (#70): the clicks go to the prototype; the canvas's outline says the mode too (UX-155-01, A11Y-155-03). */}
        <Tooltip>
          <TooltipTrigger render={<Toggle size="sm" variant="outline" pressed={canvas.interact} onPressedChange={canvas.setInteract} />}>
            <MousePointerClickIcon aria-hidden />
            <span className="max-md:sr-only">{S.interact}</span>
          </TooltipTrigger>
          <TooltipContent>{S.interactHint}</TooltipContent>
        </Tooltip>
        <Separator orientation="vertical" className="mx-1 h-5 max-sm:hidden" />
        <IconButton label={t.design.refresh} icon={RefreshCwIcon} onClick={designs.reload} disabled={designs.loading} />
        <span className="contents max-lg:hidden">
          <IconButton label={S.shortcuts} icon={KeyboardIcon} onClick={onHelp} />
        </span>
        {waiting > 0 && !embedded && (
          <Button variant="outline" size="sm" onClick={() => setAttentionOpen(true)} aria-label={S.questions(waiting)}>
            <MessageCircleQuestionIcon aria-hidden data-icon="inline-start" className="text-warn" />
            <span className="tabular-nums">{waiting}</span>
          </Button>
        )}
        {!isWide && (
          <>
            <IconButton label={S.openLayers} icon={PanelLeftIcon} onClick={() => onSheet("layers")} />
            <IconButton label={S.openInspector} icon={PanelRightIcon} onClick={() => onSheet("inspector")} />
          </>
        )}
        <Separator orientation="vertical" className="mx-1 h-5" />
        {embedded ? <StudioButton size="sm" /> : <IconButton label={t.devroom.closeStudio} icon={XIcon} onClick={onClose} />}
      </div>
    </header>
  );
}
