// Prototypes (F108-02, F131-05): the Design Studio of design/, read only. Since F153-09 it opens over the Dev Room, in a
// panel that covers the window (components/devroom.tsx), at «#/devroom?studio=1&…». A bar (the way out, the device, the view:
// prototype, app or both since F177), three columns: Layers (projects, then the routes with their device versions, mobile
// first), the canvas (the screen in a frame of its device's real size, zoom and pan) and the Inspector (revisions,
// comparison, brief; since F169-03 first what waits for the user's answer). Spec in aigentrica-state plan/131-studio-prototipi.md, «Specifica dello studio (F131-01)». The
// preview is an iframe on the server's own route, sandboxed without allow-same-origin and with its own CSP (F108-UX-01):
// it cannot read the page or its API. A review is answered in «To approve» (components/studio/requests.tsx) and recorded by the design tool. The
// selection is in the address (?project=&screen=&rev=&tab=&compare=&device=&canvas=&zoom=); the pan stays in memory.
// The parts are in components/studio, the choices behind them in lib/studio.ts (F145).
// `ponytail:` «generating» and «failed» are not shown: no observed event ties a Stitch call to a screen yet (F108-UX-03
// forbids guessing them); add them when one does.
import { useCallback, useEffect, useState } from "react";
import type { DesignView } from "../../../mcp/src/design.ts";
import { usePanelContext } from "@/components/panel-context";
import { AppNote } from "@/components/studio/app";
import { blockedText, CanvasTools, StudioBar } from "@/components/studio/bar";
import { StudioCanvas, useCanvas, type Canvas } from "@/components/studio/canvas";
import { StudioColumns, useWide } from "@/components/studio/columns";
import { missingText, S } from "@/components/studio/common";
import { Inspector } from "@/components/studio/inspector";
import { Layers } from "@/components/studio/layers";
import { RequestDock, RequestStatus, useStudioRequests } from "@/components/studio/requests";
import { Shortcuts } from "@/components/studio/shortcuts";
import { toast } from "@/components/toaster";
import { Button } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";
import { useDesigns } from "@/hooks/use-designs";
import { chooseCanvas, deviceChange, lastView, modeChange, viewGone, type CanvasChoice, type CanvasMode, type LastView } from "@/lib/app";
import { t } from "@/lib/i18n";
import { currentPrefs, setPrefs } from "@/lib/prefs";
import { navigate, studioLink } from "@/lib/route";
import { hold, select, type Column, type CompareMode, type Device, type Held, type Selection, type Version } from "@/lib/studio";
import { cn } from "@/lib/utils";
import { InfoIcon, LayersIcon, XIcon } from "lucide-react";

/**
 * What the address selects. A new revision of the screen in view does not replace it by itself (F131-01 flows): the one
 * shown stays held until «Show» or another choice, and `notice` says it arrived.
 */
export function useSelection(list: DesignView[], params: Record<string, string>) {
  const [held, setHeld] = useState<Held | null>(null);
  const [arrived, setArrived] = useState<{ id: string; name: string; n: number } | null>(null);
  const selection = select(list, params, held);
  const next = hold(held, selection);
  if (next) {
    setHeld(next.held);
    if (next.arrived) setArrived(next.arrived);
  }
  const notice = arrived && arrived.id === selection.version?.id && arrived.n !== selection.rev ? arrived : null;
  return { selection, notice, dismiss: () => setArrived(null) };
}

/** A polite status: the new revision is announced, the one in view stays until «Show». */
export function NewRevision({ notice, below, onShow, onClose }: { notice: { name: string; n: number } | null; below: boolean; onShow: (n: number) => void; onClose: () => void }) {
  return (
    <div role="status" className={cn("pointer-events-none absolute inset-x-0 z-20 flex justify-center px-3", below ? "top-13" : "top-3")}>
      {notice && (
        <div className="pointer-events-auto flex items-center gap-2 rounded-lg border bg-popover py-1 pr-1 pl-3 text-body-sm text-popover-foreground shadow-lg animate-in fade-in-0 slide-in-from-top-2">
          <span>{S.newRevision(notice.name, notice.n)}</span>
          <Button size="sm" onClick={() => onShow(notice.n)}>
            {S.showRevision}
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label={t.close} onClick={onClose}>
            <XIcon aria-hidden />
          </Button>
        </div>
      )}
    </div>
  );
}

/** F154-04, F177 (RQ8): the canvas shows the prototype, the project's app or both, on one device. The app alone takes any device; beside the prototype it goes to the screen's route. */
export function useCanvasChoice(params: Record<string, string>, selection: Selection, projects: number | null) {
  const { project } = usePanelContext();
  const { version, comparing } = selection;
  const choice = chooseCanvas(params, selection, projects);
  const { shows, device } = choice;
  const app = useApp(project, shows === "compare" ? version?.group.route : undefined);
  return {
    choice,
    shows,
    device,
    app,
    /** The two frames of the canvas, if there are two: prototype and app are always side by side. */
    comparison: (mode: CompareMode): CompareMode | null => (shows === "compare" ? "side" : shows === "prototype" && comparing ? mode : null),
  };
}

/**
 * The device and the view, chosen from a bar: what the canvas takes for them, or why they cannot be shown (`hint`). The same in
 * the studio, where `go` writes the address, and in the last view (F177, RQ9).
 */
export function useCanvasCommands({ choice, selection, canvas, go }: { choice: CanvasChoice; selection: Selection; canvas: Canvas; go: (changes: Record<string, string>) => void }) {
  const [hint, setHint] = useState("");
  const apply = (changes: Record<string, string> | null, why: string) => {
    setHint(changes ? "" : why);
    if (!changes) return;
    canvas.centre();
    go(changes);
  };
  const { version } = selection;
  return {
    hint,
    clearHint: () => setHint(""),
    chooseDevice: (d: Device) => apply(deviceChange(choice.shows, selection, d), missingText(version?.group, d)),
    chooseMode: (next: CanvasMode) => apply(choice.blocked[next] ? null : modeChange(next, choice, version), blockedText(choice)),
  };
}

/** On touch there is no hover: below 1024 px the reason of a missing device or view is text under the bar. */
export function CanvasHint({ text }: { text: string }) {
  return (
    <p role="status" className="border-b bg-sidebar px-3 py-1.5 text-body-sm text-muted-foreground empty:hidden">
      {text}
    </p>
  );
}

/** F177 (RQ9): what the canvas shows is this project's last view, in this browser. */
export function useRemember(view: LastView | null) {
  const { project } = usePanelContext();
  const seen = view && JSON.stringify(view);
  useEffect(() => {
    const { lastViews } = currentPrefs();
    if (seen && seen !== JSON.stringify(lastViews[project])) setPrefs({ lastViews: { ...lastViews, [project]: JSON.parse(seen) as LastView } });
  }, [project, seen]);
}

/** The window's title at full window, with the questions waiting. */
function useStudioTitle() {
  const { panel } = usePanelContext();
  const waiting = panel?.questions.length ?? 0;
  const projectName = panel?.current?.name ?? "";
  useEffect(() => {
    const where = [t.views.prototypes, projectName].filter(Boolean).join(" · ");
    document.title = waiting ? `(${waiting}) ${where} · ${t.title}` : `${where} · ${t.title}`;
  }, [waiting, projectName]);
}

/** Below 1024 px the columns open from two buttons on the canvas, which take this many px above the screen. */
const SIDE_BUTTONS = 44;

export function Prototypes({ onClose }: { onClose: () => void }) {
  const { route } = usePanelContext();
  const designs = useDesigns();
  const isWide = useWide();
  const params = Object.fromEntries(route.params);
  const address = useCallback((changes: Record<string, string>) => studioLink({ ...Object.fromEntries(route.params), ...changes }), [route.params]);
  const go = (changes: Record<string, string>) => navigate(address(changes));
  const replace = useCallback((changes: Record<string, string>) => location.replace(address(changes)), [address]);

  const list = designs.data ?? [];
  const { selection, notice, dismiss } = useSelection(list, params);
  const { project, view, version, gone } = selection;
  const accepted = list.filter((v) => "design" in v && v.design.notice).length;

  const [mode, setMode] = useState<CompareMode>("side");
  const [sheet, setSheet] = useState<Column | null>(null);
  const [help, setHelp] = useState(false);
  const setZoom = useCallback((percent: number | null) => replace({ zoom: percent === null ? "" : String(Math.round(percent)) }), [replace]);

  const { choice, shows, device, app, comparison } = useCanvasChoice(params, selection, designs.data && list.length);
  const canvas = useCanvas({ device, comparison: comparison(mode), zoom: params.zoom, setZoom, onHelp: () => setHelp(true), top: isWide ? 0 : SIDE_BUTTONS });
  const { hint, clearHint, chooseDevice, chooseMode } = useCanvasCommands({ choice, selection, canvas, go });
  useRemember(designs.data && !viewGone(selection, params.design) ? lastView(selection, choice, app.address !== undefined) : null);

  // A selection no longer valid (after a refresh) moves to the project's first, with a notice (F131-01 flows).
  useEffect(() => {
    if (!gone) return;
    toast(S.screenGone);
    replace({ screen: "", rev: "", compare: "", device: "" });
  }, [gone, replace]);

  useStudioTitle();
  const requests = useStudioRequests(list, params.ask, go);
  // With the app alone on the canvas no revision is in view: «To approve» says so.
  const seen = shows === "app" ? { ...selection, screen: undefined, rev: undefined } : selection;

  /** A screen of Layers: beside the app if that is the view, else on its own. */
  const choose = (v: Pick<Version, "id" | "device">) => {
    setSheet(null);
    clearHint();
    if (v.device !== device) canvas.centre();
    go({ screen: v.id, device: v.device, rev: "", compare: "", canvas: shows === "compare" ? "compare" : "" });
  };

  return (
    <div data-studio className="flex h-full w-full flex-col overflow-hidden bg-background">
      <StudioBar onClose={onClose} view={view} version={version} designs={designs} isWide={isWide} app={app} mode={shows} choice={choice} onDevice={chooseDevice} onMode={chooseMode} requests={requests} />
      {!isWide && <CanvasHint text={hint} />}
      <StudioColumns
        isWide={isWide}
        sheet={sheet}
        onCloseSheet={() => setSheet(null)}
        layers={<Layers list={list} project={project} selected={version} onPick={choose} />}
        inspector={<Inspector selection={selection} seen={seen} requests={requests} mode={mode} setMode={setMode} accepted={accepted} go={go} />}
      >
        <StudioCanvas canvas={canvas} designs={designs} selection={selection} mode={mode} isWide={isWide} live={shows === "prototype" ? undefined : { app, beside: shows === "compare", device }}>
          {!isWide && (
            <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex justify-between [&>*]:pointer-events-auto">
              <Button variant="outline" size="sm" className="bg-popover!" onClick={() => setSheet("layers")}>
                <LayersIcon aria-hidden data-icon="inline-start" />
                {S.layers}
              </Button>
              <Button variant="outline" size="sm" className="bg-popover!" onClick={() => setSheet("inspector")}>
                <InfoIcon aria-hidden data-icon="inline-start" />
                {S.inspector}
              </Button>
            </div>
          )}
          {shows !== "prototype" && <AppNote app={app} />}
          <NewRevision
            below={!isWide}
            notice={shows === "app" ? null : notice}
            onShow={(n) => {
              dismiss();
              go({ rev: String(n), compare: "" });
            }}
            onClose={dismiss}
          />
          <CanvasTools canvas={canvas} onHelp={() => setHelp(true)} />
        </StudioCanvas>
      </StudioColumns>
      <RequestStatus requests={requests} selection={seen} />
      {!isWide && <RequestDock requests={requests} selection={seen} answer={params.answer} />}
      <Shortcuts open={help} setOpen={setHelp} />
    </div>
  );
}
