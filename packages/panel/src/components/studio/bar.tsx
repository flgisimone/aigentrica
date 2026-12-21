// The bar of the Prototypes studio (48 px): back first in the focus order (F131-A11Y-02), project, devices, zoom and the rest.
import type { DesignView, RouteGroup } from "../../../../mcp/src/design.ts";
import { usePanelContext } from "@/components/panel-context";
import type { Canvas } from "@/components/studio/canvas";
import { deviceName, ICON, missingText, ProjectBadge, S } from "@/components/studio/common";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Resource } from "@/hooks/use-panel";
import { t } from "@/lib/i18n";
import { DEVICES, levelAbove, levelBelow, versionFor, type Column, type DesignProject, type Device, type Version } from "@/lib/studio";
import { ArrowLeftIcon, KeyboardIcon, MessageCircleQuestionIcon, MinusIcon, PanelLeftIcon, PanelRightIcon, PlusIcon, RefreshCwIcon, ScanIcon, type LucideIcon } from "lucide-react";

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
  back,
  view,
  version,
  canvas,
  designs,
  isWide,
  onDevice,
  onHelp,
  onSheet,
}: {
  back: string;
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
        <Button variant="ghost" size="sm" render={<a href={back} aria-label={S.back} />}>
          <ArrowLeftIcon aria-hidden data-icon="inline-start" />
          <span className="max-md:hidden">{S.back}</span>
        </Button>
        <Separator orientation="vertical" className="h-5 max-md:hidden" />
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
        <Separator orientation="vertical" className="mx-1 h-5 max-sm:hidden" />
        <IconButton label={t.design.refresh} icon={RefreshCwIcon} onClick={designs.reload} disabled={designs.loading} />
        <span className="contents max-lg:hidden">
          <IconButton label={S.shortcuts} icon={KeyboardIcon} onClick={onHelp} />
        </span>
        {waiting > 0 && (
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
      </div>
    </header>
  );
}
