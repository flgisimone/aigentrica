// The project's app on the canvas of the Dev Room (F154-04, f154-design.md §3, §4): its frame, the state it is in, and the
// links that open it in the browser. Everything the panel says of the app is drawn outside its frame (SEC-154-06).
import { useEffect, useRef, useState } from "react";
import { BanIcon, CircleCheckIcon, CircleIcon, CircleXIcon, CornerUpRightIcon, ExternalLinkIcon, LockIcon, type LucideIcon } from "lucide-react";
import { usePanelContext } from "@/components/panel-context";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { useApp, type App } from "@/hooks/use-app";
import type { AppState } from "@/lib/app";
import { t } from "@/lib/i18n";
import { FRAME, type Device } from "@/lib/studio";
import { cn } from "@/lib/utils";

const OK = "border-ok/40 bg-[color-mix(in_oklab,var(--ok)_10%,var(--background))] text-ok";
const WARN = "border-warn/40 bg-[color-mix(in_oklab,var(--warn)_10%,var(--background))] text-warn";
const BAD = "border-destructive/40 bg-[color-mix(in_oklab,var(--destructive)_10%,var(--background))] text-destructive";
const LOOK: Record<AppState, { icon: LucideIcon; tone: string }> = {
  none: { icon: CircleIcon, tone: "text-muted-foreground" },
  unreachable: { icon: CircleXIcon, tone: BAD },
  forbidden: { icon: BanIcon, tone: BAD },
  redirect: { icon: CornerUpRightIcon, tone: WARN },
  signin: { icon: LockIcon, tone: WARN },
  ready: { icon: CircleCheckIcon, tone: OK },
};

/** The state in words, with the HTTP status where there is one. */
export function stateText({ state, status }: Pick<App, "state" | "status">): string {
  if (!state) return "";
  if (status !== undefined && (state === "ready" || state === "redirect" || state === "signin")) return t.app.withStatus[state](status);
  return t.app.state[state];
}

/** What to do in a state; nothing for «ready». */
export const stateHelp = ({ state, address }: App): string => (state && state !== "ready" ? t.app.help[state](address?.port ?? 0) : "");

/** Icon and text, never the colour alone (A11Y-154-04). Before the first answer, only a slow check shows something. */
export function AppBadge({ app }: { app: App }) {
  if (app.checking)
    return (
      <Badge variant="outline" className="text-muted-foreground animate-in fade-in-0">
        <Spinner aria-hidden />
        {t.app.checking}
      </Badge>
    );
  if (!app.state) return null;
  const { icon: Icon, tone } = LOOK[app.state];
  return (
    <Badge key={app.state} variant="outline" className={cn(tone, "animate-in fade-in-0")}>
      <Icon aria-hidden />
      {stateText(app)}
    </Badge>
  );
}

/** The app in a tab of its own, where sign-ins, windows and pages that refuse a frame work (SEC-154-03, SEC-154-07). */
export function OpenApp({ url, label = t.app.openBrowser, primary = false, className }: { url: string; label?: string; primary?: boolean; className?: string }) {
  return (
    // A plain <a> with the button's style: Button with render would give it role="button".
    <a href={url} target="_blank" rel="noopener noreferrer" title={`${label} ${t.app.newTab}`} className={cn(buttonVariants({ variant: primary ? "default" : "outline", size: "sm" }), "no-underline", className)}>
      <ExternalLinkIcon aria-hidden data-icon="inline-start" />
      {label}
      <span className="sr-only"> {t.app.newTab}</span>
    </a>
  );
}

/** Below 1024 px or with the terminals maximised there is no canvas: the app opens in the browser, with its state beside. */
export function AppBrief() {
  const { project } = usePanelContext();
  const app = useApp(project);
  if (!app.address) return null;
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="truncate text-body-sm text-muted-foreground">
        <span className="font-mono">{app.label}</span>
        <span role="status">{app.state && ` · ${stateText(app)}`}</span>
      </span>
      <OpenApp url={app.url} label={t.app.openApp} />
    </div>
  );
}

/**
 * Whether the focus is inside the frame (A11Y-154-07). Not :focus-within: Chrome does not match it on the page while the
 * focus is in a frame. The page loses the focus to the frame («blur») and takes it back («focus»).
 * ponytail: from one frame straight to another (the prototype beside the app) no event reaches the page, so it reads again
 * every 200 ms, only while the focus is in a frame.
 */
function useFocusInside() {
  const ref = useRef<HTMLIFrameElement>(null);
  const [inside, setInside] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = () => {
      clearTimeout(timer);
      setInside(ref.current !== null && document.activeElement === ref.current);
      if (document.activeElement instanceof HTMLIFrameElement) timer = setTimeout(read, 200);
    };
    window.addEventListener("blur", read);
    window.addEventListener("focus", read);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("blur", read);
      window.removeEventListener("focus", read);
    };
  }, []);
  return { ref, inside };
}

/** The app in the frame of the device, as the prototypes are; `scale` keeps the label's size on screen. */
export function AppFrame({ app, device, scale, interact }: { app: App; device: Device; scale: number; interact: boolean }) {
  const { panel } = usePanelContext();
  const frame = FRAME[device];
  const key = `${app.url}#${app.loads}`;
  const [loaded, setLoaded] = useState("");
  const { ref, inside } = useFocusInside();
  return (
    <figure className="relative" style={{ width: frame.w }}>
      {/* UI-154-01: on one line past a narrow frame, or the state is cut; nothing is on its right. */}
      <figcaption className="absolute bottom-full left-0 w-max whitespace-nowrap text-muted-foreground" style={{ fontSize: 13 / scale, lineHeight: 1.4, paddingBottom: 6 / scale }}>
        {t.app.label(app.label)}
        {app.state && ` · ${stateText(app)}`}
      </figcaption>
      {/* A11Y-154-07: the focus inside the app shows on the panel's own border. */}
      <div
        className={cn("relative overflow-hidden border border-border bg-white shadow-xl outline-solid", inside ? "outline-ring" : "outline-transparent")}
        style={{ width: frame.w, height: frame.h, borderRadius: frame.r, outlineWidth: 3 / scale, outlineOffset: 2 / scale }}
      >
        {app.shown ? (
          <>
            {/* SEC-154-03: its own origin (never the panel's, app-frame.ts) with scripts and forms; no windows, no downloads,
                no way to the page above, no referrer and no device permission. */}
            <iframe
              ref={ref}
              key={key}
              src={app.url}
              title={t.app.frameTitle(panel?.current?.name ?? "", app.address!.port)}
              sandbox="allow-scripts allow-same-origin allow-forms"
              referrerPolicy="no-referrer"
              allow=""
              tabIndex={interact ? undefined : -1}
              onLoad={() => setLoaded(key)}
              style={{ clipPath: `inset(0 round ${Math.max(0, frame.r - 1)}px)` }}
              className="block size-full border-0"
            />
            {loaded !== key && <Skeleton aria-hidden className="absolute inset-0 rounded-none" />}
          </>
        ) : (
          // Beside the prototype in «Compare»: the reason and the actions are in the column.
          <div className="flex h-full items-center justify-center bg-card p-8 text-center text-foreground" style={{ fontSize: 14 / scale }}>
            {app.checking ? t.app.checking : stateText(app)}
          </div>
        )}
      </div>
    </figure>
  );
}

/** Why the canvas has no app to show, and what to do (§3). */
export function AppMessage({ app }: { app: App }) {
  if (!app.state) return null;
  return (
    <Empty className="flex-none border border-dashed bg-background animate-in fade-in-0">
      <EmptyHeader>
        <EmptyTitle>{stateText(app)}</EmptyTitle>
        <EmptyDescription>{stateHelp(app)}</EmptyDescription>
      </EmptyHeader>
      {app.state !== "none" && (
        <EmptyContent>
          {app.state === "forbidden" ? (
            <OpenApp url={app.url} primary />
          ) : (
            <Button variant="outline" size="sm" onClick={app.recheck}>
              {t.app.recheck}
            </Button>
          )}
        </EmptyContent>
      )}
    </Empty>
  );
}

/** Over the canvas, outside the frame: a redirect or a refused access may be a sign-in that does not work here (SEC-154-07). */
export function AppNote({ app }: { app: App }) {
  if (app.state !== "redirect" && app.state !== "signin") return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center px-3">
      <div className="pointer-events-auto flex items-center gap-3 rounded-lg border bg-popover py-1 pr-1 pl-3 text-body-sm text-popover-foreground shadow-lg animate-in fade-in-0 slide-in-from-bottom-2">
        <span>{stateHelp(app)}</span>
        <OpenApp url={app.url} />
      </div>
    </div>
  );
}
