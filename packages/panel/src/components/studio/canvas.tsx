// The canvas of the Prototypes studio: the preview of a revision in a frame of its device's real size.
import { useEffect, useState, type ReactNode } from "react";
import { deviceName, S } from "@/components/studio/common";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { withProject } from "@/lib/api";
import { t } from "@/lib/i18n";
import { FRAME, type Device } from "@/lib/studio";

/** One frame: the preview of a revision at the device's real size, or why it cannot be shown (F131-UX-02). */
export function Frame({ project, screen, name, n, device, scale }: { project: string; screen: string; name: string; n: number; device: Device; scale: number }) {
  // F140-06: the design project goes in «design=», the panel's project in «project=» (withProject).
  const src = withProject(`/design/preview?${new URLSearchParams({ design: project, screen, n: String(n) })}`);
  const [check, setCheck] = useState<"loading" | "ok" | "missing">("loading");
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // ponytail: the sandboxed iframe cannot say that the file is missing (a 404 loads too), so the page asks once first;
  // the revision is read twice. Revisit if large screens make it slow.
  useEffect(() => {
    let live = true;
    void fetch(src)
      .then((r) => live && setCheck(r.ok ? "ok" : "missing"))
      .catch(() => live && setCheck("missing"));
    return () => {
      live = false;
    };
  }, [src, attempt]);
  const frame = FRAME[device];
  const title = t.design.previewTitle(name, n, deviceName(device));
  return (
    <figure className="relative" style={{ width: frame.w }}>
      {/* Above the frame, out of the stage's size, and the same size on screen at any zoom. */}
      <figcaption className="absolute bottom-full left-0 w-full truncate text-muted-foreground" style={{ fontSize: 13 / scale, lineHeight: 1.4, paddingBottom: 6 / scale }}>
        {name} · {t.design.revision(n)} · {deviceName(device)}
      </figcaption>
      <div className="relative overflow-hidden border border-border bg-white shadow-xl" style={{ width: frame.w, height: frame.h, borderRadius: frame.r }}>
        {check === "missing" ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 bg-card p-8 text-center" style={{ fontSize: 14 / scale }}>
            <p className="max-w-[40ch] text-foreground">{S.revisionUnreadable(n)}</p>
            <Button
              variant="outline"
              style={{ transform: `scale(${1 / scale})` }}
              onClick={() => {
                setCheck("loading");
                setLoaded(false);
                setAttempt(attempt + 1);
              }}
            >
              {t.retry}
            </Button>
          </div>
        ) : (
          <>
            {check === "ok" && (
              <iframe
                key={`${src}#${attempt}`}
                src={src}
                title={title}
                // A scaled iframe ignored the rounded corners of overflow-hidden in Chromium (F131-08).
                sandbox="allow-scripts"
                referrerPolicy="no-referrer"
                onLoad={() => setLoaded(true)}
                style={{ clipPath: `inset(0 round ${Math.max(0, frame.r - 1)}px)` }}
                className="block size-full border-0"
              />
            )}
            {!loaded && <Skeleton aria-hidden className="absolute inset-0 rounded-none" />}
          </>
        )}
      </div>
    </figure>
  );
}

export function CanvasMessage({ children }: { children: ReactNode }) {
  return <div className="absolute inset-0 flex items-center justify-center p-6 [&>*]:max-w-md [&>*]:bg-background">{children}</div>;
}
