// F176-07: «Update now» in «Common settings» › Update (docs/f176-design.md §4). The panel starts the launcher's
// update; here its steps, how it went and the restart. The page restarts by itself only when nothing is lost: never with
// open terminals, changes not saved, a half-written answer or while the user writes (SEC-176-10, UX-176-03, UX-176-05).
import { CircleCheckIcon, CircleIcon, CircleXIcon, DownloadIcon, ExternalLinkIcon, LoaderIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { OFF } from "@/components/form-parts";
import { usePanelContext } from "@/components/panel-context";
import { restartPanel, RestartButton, useRestartStep } from "@/components/restart";
import { pairFirst } from "@/components/terminals";
import { toast } from "@/components/toaster";
import { Button } from "@/components/ui/button";
import { loadUpdate, updateStarted, useAutoUpdate } from "@/hooks/use-auto-update";
import { postExact } from "@/lib/api";
import { t } from "@/lib/i18n";
import { releaseUrl } from "@/lib/news";
import { pageOf, settingsHref } from "@/lib/route";
import { unsaved, useSettings } from "@/lib/settings-store";
import { termHeaders, termStatus } from "@/lib/terminal";
import { updateBox, updating, type AutoUpdate, type UpdateBox } from "@/lib/update";
import { cn } from "@/lib/utils";
import type { UpdateRun } from "../../../mcp/src/update-now.ts";

/** This page started the update, so this page restarts the panel: the other windows only show it. */
let mine = false;

async function start(): Promise<void> {
  const status = await termStatus();
  if (status && !status.off && status.supported && !status.paired) return pairFirst(() => void start(), "update");
  const reply = await postExact("/api/update/now", {}, termHeaders());
  if (reply.status === 202) {
    mine = true;
    return updateStarted(reply.json as UpdateRun);
  }
  toast(t.auto.run.refused(reply.text || t.noResponse));
  await loadUpdate();
}

/** The user is writing or answering something that a reload would close. */
const writing = () => document.querySelector("[role=dialog], [role=alertdialog]") !== null || document.activeElement?.matches("input, textarea, select, [contenteditable=true]") === true;

/** At the root of the page: the end of an update this page started, in whatever view the user is. */
export function UpdateHost() {
  const update = useAutoUpdate();
  const { panel, route, halfWritten, refresh } = usePanelContext();
  // An installation is not among the panel's events: the sidebar's «Restart» comes with the state read again.
  const inSettings = pageOf(route) === "workspace/settings";
  const waiting = update?.restart ?? null;
  const known = panel?.restart ?? null;
  useEffect(() => {
    if (waiting && waiting !== known) void refresh();
  }, [waiting, known, refresh]);
  useEffect(() => {
    if (!mine || !update || updating(update)) return;
    mine = false;
    const { restart } = update;
    if (!restart) return;
    if (!inSettings) return toast(t.auto.run.elsewhere(restart), true, false, { text: t.auto.run.openSettings, label: t.auto.run.openSettings, href: settingsHref("update") });
    // With terminals open the panel says so and nothing closes: the box then offers «Restart now».
    if (unsaved().length === 0 && !halfWritten && !writing()) void restartPanel(panel?.version).then(() => loadUpdate());
  }, [update, panel, inSettings, halfWritten]);
  return null;
}

const STEPS = ["download", "verify", "start", "restart"] as const;

function Steps({ current }: { current: (typeof STEPS)[number] }) {
  const at = STEPS.indexOf(current);
  return (
    <ol className="mt-1 flex flex-col gap-2 text-body-md">
      {STEPS.map((step, i) => (
        <li key={step} aria-current={i === at ? "step" : undefined} className={cn("flex items-center gap-2.5 transition-colors duration-(--duration-state)", i > at && "text-muted-foreground", i === at && "font-semibold")}>
          {i < at ? <CircleCheckIcon aria-hidden className="size-4 shrink-0 text-ok" /> : i === at ? <LoaderIcon aria-hidden className="size-4 shrink-0 animate-spin text-brand" /> : <CircleIcon aria-hidden className="size-4 shrink-0" />}
          <span>
            {t.auto.run.steps[step]}
            {i < at && <span className="sr-only">{t.auto.run.done}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

const TONE = { info: "border-primary bg-primary/10", ok: "border-ok bg-ok/5", bad: "border-destructive bg-destructive/5", plain: "" };
type Look = { tone: keyof typeof TONE; title: string; text?: ReactNode; action?: ReactNode; icon?: ReactNode };

const OK = <CircleCheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-ok" />;
const BAD = <CircleXIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />;
const BUSY = <LoaderIcon aria-hidden className="mt-0.5 size-4 shrink-0 animate-spin text-brand" />;
const MUTED = "text-body-sm text-muted-foreground";

function look(box: UpdateBox, update: AutoUpdate, unsent: boolean, button: (label: string, primary?: boolean) => ReactNode): Look {
  const r = t.auto.run;
  const { version, terminals } = update;
  switch (box.kind) {
    case "running":
      return {
        tone: "info",
        title: box.version ? r.title(box.version) : r.titleUnknown,
        text: (
          <>
            {box.step ? (
              <Steps current={box.step} />
            ) : (
              <p className="flex gap-2 text-body-md">
                {BUSY}
                {r.waiting}
              </p>
            )}
            <p className={MUTED}>{r.goOn}</p>
          </>
        ),
      };
    case "installed":
      return {
        tone: "ok",
        icon: OK,
        title: r.installed(box.version),
        text: (
          <>
            <p className="text-body-md">{unsent ? r.unsaved : terminals > 0 ? r.terminals(terminals) : r.restart}</p>
            <p className={MUTED}>{r.until(version)}</p>
          </>
        ),
        action: <RestartButton version={box.version}>{r.restartNow}</RestartButton>,
      };
    case "out":
      return {
        tone: "info",
        title: r.out(box.version),
        text: (
          <>
            <p className="text-body-md">
              {r.using(version)} ·{" "}
              <a href={releaseUrl(box.version)} target="_blank" rel="noreferrer" className="underline">
                {r.changes}
                <ExternalLinkIcon aria-hidden className="ml-1 inline size-3.5" />
                <span className="sr-only"> {t.app.newTab}</span>
              </a>
            </p>
            {box.waits && <p className={MUTED}>{box.hours === null ? r.skips(update.launcher!.waitHours) : r.skipsSince(box.hours, update.launcher!.waitHours)}</p>}
          </>
        ),
        action: button(r.now, true),
      };
    case "none":
      return { tone: "plain", title: r.none, text: <p className={MUTED}>{r.noneHint}</p>, action: button(r.check) };
    case "current":
      return { tone: "plain", icon: OK, title: r.current, action: button(r.check) };
    case "busy":
      return { tone: "plain", icon: BUSY, title: r.busy };
    case "refused":
      return { tone: "bad", icon: BAD, title: r.failedChecks(box.version, version) };
    case "offline":
      return { tone: "bad", icon: BAD, title: r.offline, action: button(r.again) };
    case "failed":
      return { tone: "bad", icon: BAD, title: r.failed(version), action: button(r.again) };
  }
}

export function UpdateNow({ update }: { update: AutoUpdate }) {
  const { halfWritten } = usePanelContext();
  useSettings(); // unsaved() below follows it
  const [asked, setAsked] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  const restarting = useRestartStep() === "restarting";
  const box = updateBox(update);
  const r = t.auto.run;

  const button = (label: string, primary = false) => (
    <Button
      size="sm"
      variant={primary ? "default" : "outline"}
      // A disabled button loses the focus: a refusal or a pairing closed with Esc would leave it on the page (A11Y-176-02).
      focusableWhenDisabled
      disabled={asked}
      className={OFF}
      onClick={() => {
        setAsked(true);
        void start().finally(() => setAsked(false));
      }}
    >
      {asked ? <LoaderIcon aria-hidden className="animate-spin" /> : primary ? <DownloadIcon aria-hidden /> : <RefreshCwIcon aria-hidden />}
      {label}
    </Button>
  );
  const steps = restarting && box.kind === "installed";
  const shown: Look = steps
    ? { tone: "info", title: r.title(box.version), text: <Steps current="restart" /> }
    : look(box, update, unsaved().length > 0 || halfWritten, button);

  // A6: the button goes away with the click, so the focus goes to what follows; not when the update ends (UX-176-03).
  const running = box.kind === "running";
  useEffect(() => {
    if (running && mine) group.current?.focus();
  }, [running]);

  const said = steps ? r.steps.restart : box.kind === "running" ? (box.step ? r.steps[box.step] : r.waiting) : update.run || box.kind === "installed" ? shown.title : "";
  const heading = box.kind === "running" || box.kind === "installed" || box.kind === "out";
  const Title = heading ? "h3" : "p";
  return (
    <div className="flex flex-col gap-2">
      <div
        ref={group}
        tabIndex={-1}
        role="group"
        aria-labelledby="update-now-title"
        className={cn("flex flex-wrap items-center gap-x-5 gap-y-3 rounded-lg border p-4 outline-none transition-colors duration-(--duration-state) focus-visible:ring-3 focus-visible:ring-ring/50", TONE[shown.tone])}
      >
        <div key={box.kind} className="flex min-w-0 flex-[1_1_17.5rem] flex-col gap-1 motion-safe:animate-in motion-safe:fade-in-0">
          <div className="flex gap-2">
            {shown.icon}
            <Title id="update-now-title" className={heading ? "text-title-md font-semibold" : "text-body-md"}>
              {shown.title}
            </Title>
          </div>
          {shown.text}
        </div>
        {shown.action}
      </div>
      {box.kind === "out" && <p className={MUTED}>{r.does}</p>}
      <p role="status" className="sr-only">
        {said}
      </p>
    </div>
  );
}
