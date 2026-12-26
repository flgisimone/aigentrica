// Prototypes (F108-02, F131-05): the Design Studio of design/, read only. Since F153-09 it opens over the Dev Room, in a
// panel that covers the window (components/devroom.tsx), at «#/devroom?studio=1&…». A bar (back to
// the panel, project, device, zoom), three columns: Layers (projects, then the routes with their device versions, mobile
// first), the canvas (the screen in a frame of its device's real size, zoom and pan) and the Inspector (revisions,
// comparison, brief). Spec in aigentrica-state plan/131-studio-prototipi.md, «Specifica dello studio (F131-01)». The
// preview is an iframe on the server's own route, sandboxed without allow-same-origin and with its own CSP (F108-UX-01):
// it cannot read the page or its API. Approving happens in the client (design tool); the page shows the outcome. The
// selection is in the address (?project=&screen=&rev=&tab=&compare=&device=&zoom=); the pan stays in memory.
// The parts are in components/studio, the choices behind them in lib/studio.ts (F145).
// `ponytail:` «generating» and «failed» are not shown: no observed event ties a Stitch call to a screen yet (F108-UX-03
// forbids guessing them); add them when one does.
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { DesignView } from "../../../mcp/src/design.ts";
import { usePanelContext } from "@/components/panel-context";
import { AppNote } from "@/components/studio/app";
import { StudioBar } from "@/components/studio/bar";
import { StudioCanvas, useCanvas } from "@/components/studio/canvas";
import { StudioColumns, useWide } from "@/components/studio/columns";
import { missingText, S } from "@/components/studio/common";
import { EnvironmentColumn } from "@/components/studio/environment";
import { Inspector } from "@/components/studio/inspector";
import { Layers } from "@/components/studio/layers";
import { Shortcuts } from "@/components/studio/shortcuts";
import { toast } from "@/components/toaster";
import { Button } from "@/components/ui/button";
import { useApp } from "@/hooks/use-app";
import { useResource } from "@/hooks/use-panel";
import { chooseCanvas, type CanvasMode } from "@/lib/app";
import { t } from "@/lib/i18n";
import { usePrefs } from "@/lib/prefs";
import { navigate, studioHref, studioLink } from "@/lib/route";
import { hold, select, versionFor, type Column, type CompareMode, type Device, type Held, type Selection, type Version } from "@/lib/studio";
import { XIcon } from "lucide-react";

/**
 * The design projects. F131-06: when design/ changes (the state is read at every server change and every 10 s in view)
 * they are read again; selection, zoom and pan live in the address and in memory, so they stay.
 */
export function useDesigns() {
  const { state, project } = usePanelContext();
  // Without a project (F161-07, «New project») there are no designs to ask for.
  const designs = useResource<DesignView[]>("/api/design", project !== "");
  const { reload } = designs;
  const designAt = state?.designAt;
  const seenAt = useRef(designAt);
  useEffect(() => {
    if (designAt === undefined || designAt === seenAt.current) return;
    if (seenAt.current !== undefined) reload();
    seenAt.current = designAt;
  }, [designAt, reload]);
  return designs;
}

/**
 * What the address selects. A new revision of the screen in view does not replace it by itself (F131-01 flows): the one
 * shown stays held until «Show» or another choice, and `notice` says it arrived.
 */
function useSelection(list: DesignView[], params: Record<string, string>) {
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
function NewRevision({ notice, onShow, onClose }: { notice: { name: string; n: number } | null; onShow: (n: number) => void; onClose: () => void }) {
  return (
    <div role="status" className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center px-3">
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

/**
 * F154-04: in the Dev Room the canvas shows the prototype, the project's app or both, on one device. The app alone takes
 * any device; beside the prototype it goes to the screen's route. At full window only the prototypes.
 */
function useDevRoomCanvas(embedded: boolean, params: Record<string, string>, selection: Selection, projects: number | null) {
  const { project } = usePanelContext();
  const hasApp = usePrefs().apps[project] !== undefined;
  const { version, versions, comparing } = selection;
  const choice = chooseCanvas(params, selection, projects, hasApp);
  const shows = embedded ? choice.shows : "prototype";
  const app = useApp(embedded ? project : "", shows === "compare" ? version?.group.route : undefined);
  return {
    choice,
    shows,
    device: embedded ? choice.device : (version?.device ?? "mobile"),
    app,
    /** The two frames of the canvas, if there are two: prototype and app are always side by side. */
    comparison: (mode: CompareMode): CompareMode | null => (shows === "compare" ? "side" : shows === "prototype" && comparing ? mode : null),
    /** A version chosen in Projects shows as a prototype, or on its side of the comparison. */
    picked: (id: string): Record<string, string> => (embedded ? { canvas: shows === "compare" && versions.some((v) => v.id === id && !v.toDo) ? "compare" : "prototype" } : {}),
  };
}

/** The window's title at full window, with the questions waiting. */
function useStudioTitle(on: boolean) {
  const { panel } = usePanelContext();
  const waiting = panel?.questions.length ?? 0;
  const projectName = panel?.current?.name ?? "";
  useEffect(() => {
    if (!on) return;
    const where = [t.views.prototypes, projectName].filter(Boolean).join(" · ");
    document.title = waiting ? `(${waiting}) ${where} · ${t.title}` : `${where} · ${t.title}`;
  }, [waiting, projectName, on]);
}

/**
 * `embedded` (F153-14): the studio inside the Dev Room, above the terminals; its links keep it there (studioLink), it
 * leaves the window title to the Dev Room, the bar ends with «Design Studio» instead of ×, there is no Inspector (F154: the agents'
 * questions have their own full-height column in the Dev Room), the left column is «Environment» over «Projects» with the
 * project's app on the canvas (F154-04) and a revision waiting in Layers has a button to the full-window studio on it.
 */
export function Prototypes({ onClose, embedded = false, barSlot = null }: { onClose: () => void; embedded?: boolean; barSlot?: HTMLElement | null }) {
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
  const [hint, setHint] = useState<Device | null>(null);
  const setZoom = useCallback((percent: number | null) => replace({ zoom: percent === null ? "" : String(Math.round(percent)) }), [replace]);

  const { choice, shows, device, app, comparison, picked } = useDevRoomCanvas(embedded, params, selection, designs.data && list.length);
  const canvas = useCanvas({ device, comparison: comparison(mode), zoom: params.zoom, setZoom, onHelp: () => setHelp(true) });

  // A selection no longer valid (after a refresh) moves to the project's first, with a notice (F131-01 flows).
  useEffect(() => {
    if (!gone) return;
    toast(S.screenGone);
    replace({ screen: "", rev: "", compare: "", device: "" });
  }, [gone, replace]);

  useStudioTitle(!embedded);

  const choose = (v: Pick<Version, "id" | "device">) => {
    setSheet(null);
    setHint(null);
    if (v.device !== version?.device) canvas.centre();
    go({ screen: v.id, device: v.device, rev: "", compare: "", ...picked(v.id) });
  };
  const chooseDevice = (d: Device) => {
    if (shows === "app") {
      canvas.centre();
      return go({ device: d });
    }
    const target = versionFor(version?.group, d);
    if (target) choose(target);
    else setHint(d);
  };

  const chooseMode = (next: CanvasMode) => {
    canvas.centre();
    // The device chosen for the app stays if the route has it; only «Compare» may need the screen of another route.
    const target = { app: undefined, prototype: versionFor(version?.group, choice.wanted) ?? version, compare: choice.beside }[next];
    // The revision in view stays, unless the screen changes with the device.
    go({ canvas: next, device: target?.device ?? device, ...(target && target.id !== version?.id ? { screen: target.id, rev: "", compare: "" } : {}) });
  };

  const layers = (
    <Layers
      list={list}
      project={project}
      selected={version}
      onPick={choose}
      onReview={embedded && project ? (v, n) => navigate(studioHref({ design: project.id, screen: v.id, device: v.device, rev: String(n), compare: "" })) : undefined}
      section={embedded}
    />
  );
  const bar = <StudioBar onClose={onClose} embedded={embedded} view={view} version={version} canvas={canvas} designs={designs} isWide={isWide} onDevice={chooseDevice} onHelp={() => setHelp(true)} onSheet={setSheet} />;
  return (
    <div data-studio className="flex h-full w-full flex-col overflow-hidden bg-background">
      {embedded ? (
        <h2 className="sr-only">{view ? `${t.views.prototypes}: ${view.design.name}` : t.views.prototypes}</h2>
      ) : (
        <h1 id="studio-title" tabIndex={-1} className="sr-only">
          {view ? `${t.views.prototypes}: ${view.design.name}` : t.views.prototypes}
        </h1>
      )}
      {/* F154: in the Dev Room the bar runs across the whole view, over the questions' column too (the user's choice, 2026-12-24). */}
      {embedded ? barSlot && createPortal(bar, barSlot) : bar}
      {/* On touch there is no hover: below 1024 px the reason of a missing device is text under the bar. */}
      {!isWide && hint && (
        <p role="status" className="border-b bg-sidebar px-3 py-1.5 text-body-sm text-muted-foreground">
          {missingText(version?.group, hint)}
        </p>
      )}
      <StudioColumns
        isWide={isWide}
        sheet={sheet}
        onCloseSheet={() => setSheet(null)}
        layers={
          embedded ? (
            <EnvironmentColumn app={app} mode={shows} choice={choice} onMode={chooseMode} group={version?.group} onDevice={chooseDevice}>
              {layers}
            </EnvironmentColumn>
          ) : (
            layers
          )
        }
        inspector={embedded ? undefined : <Inspector selection={selection} mode={mode} setMode={setMode} accepted={accepted} go={go} />}
        view={embedded ? "devroom" : "studio"}
        {...(embedded && { label: t.app.title, resizeLabel: t.app.resize })}
      >
        <StudioCanvas canvas={canvas} designs={designs} selection={selection} mode={mode} isWide={isWide} live={shows === "prototype" ? undefined : { app, beside: shows === "compare", device }}>
          {shows !== "prototype" && <AppNote app={app} />}
          <NewRevision
            notice={shows === "app" ? null : notice}
            onShow={(n) => {
              dismiss();
              go({ rev: String(n), compare: "" });
            }}
            onClose={dismiss}
          />
        </StudioCanvas>
      </StudioColumns>
      <Shortcuts open={help} setOpen={setHelp} />
    </div>
  );
}
