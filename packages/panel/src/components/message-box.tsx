// F177-15 (RQ15): the box under the conversation, which only copies. What the user writes goes to the clipboard with their
// click; they paste it in the session and press Enter themselves.
// - It starts empty and holds only what is written or pasted here: no prop, address or answer of the server fills it (SEC-177-22).
// - It writes nothing in a terminal: it can only give the focus to the one the session runs in (SEC-177-23).
// - The page says «copied», never that Claude has the message: it cannot know (SEC-177-25).
// - The draft lives in the page's memory alone, never in a request or in the browser's storage (PRIV-177-12).
import { CopyIcon } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { copyText } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { t } from "@/lib/i18n";
import { isMac, toCopy } from "@/lib/terminal";

/** What is being written, by project: it stays while the view changes, and goes with the page. */
const drafts = new Map<string, string>();
/** F177-R8: past 1024 px, also with the zoom, the box is drawn anew: where the cursor was, if it was here. */
let left: { project: string; start: number; end: number } | null = null;
/** As useWide (studio/columns.tsx), not imported: that file reaches the browser's storage, and the box must not (PRIV-177-12). */
const isWideNow = () => window.matchMedia("(min-width: 1024px)").matches;

/** `text`: what was copied, or could not be. */
interface Outcome {
  ok: boolean;
  session: string;
  text: string;
  cleaned: boolean;
}

/**
 * `goTo`: gives the focus to the panel's terminal the session runs in; undefined when it is not in one. `onWrite`, without the
 * text: replacing it all, the box empties and grows again at once; the area above scrolls, and its size has not changed.
 */
export function MessageBox({ project, session, open, goTo, onWrite }: { project: string; session: string; open: boolean; goTo: (() => void) | undefined; onWrite: () => void }) {
  const b = t.devroom.conv.box;
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(() => drafts.get(project) ?? "");
  const [last, setLast] = useState<Outcome | null>(null);
  const outcome = last?.session === session ? last : null;
  // A session closed after the copy: where to paste has changed (F177-R1).
  const hint = !outcome || !open;
  const ready = toCopy(text);

  useLayoutEffect(() => {
    const el = field.current!;
    const wide = isWideNow();
    // Only if nothing else took the focus in the meantime.
    if (left?.project === project && document.activeElement === document.body) {
      el.focus({ preventScroll: true });
      el.setSelectionRange(left.start, left.end);
    }
    left = null;
    return () => {
      if (document.activeElement === el && isWideNow() !== wide) left = { project, start: el.selectionStart, end: el.selectionEnd };
    };
  }, [project]);

  const write = (next: string) => {
    drafts.set(project, next);
    setText(next);
  };
  const copy = async () => {
    if (!ready.text) return field.current?.focus();
    const ok = await copyText(ready.text);
    // Not copied, it stays here, selected and already clean for the keys (SEC-177-24).
    flushSync(() => {
      write(ok ? "" : ready.text);
      setLast({ ok, session, ...ready });
    });
    if (ok) return goTo?.();
    field.current?.focus();
    field.current?.select();
  };
  const takeBack = () => {
    flushSync(() => {
      write(outcome!.text);
      setLast(null);
    });
    field.current?.focus();
  };

  return (
    <div className="shrink-0 border-t p-2">
      <div className="mx-auto flex max-w-3xl flex-col rounded-lg border border-input transition-colors has-[textarea:focus-visible]:border-ring has-[textarea:focus-visible]:ring-3 has-[textarea:focus-visible]:ring-ring/50 dark:bg-input/30">
        <Textarea
          ref={field}
          rows={1}
          value={text}
          aria-label={b.label}
          aria-describedby={hint ? id : undefined}
          placeholder={b.label}
          // Off, or the browser could keep the text with the tab to restore it.
          autoComplete="off"
          onChange={(e) => {
            write(e.target.value);
            setLast(null);
          }}
          onInput={onWrite}
          className="max-h-32 min-h-9 resize-none border-0 focus-visible:ring-0 dark:bg-transparent"
        />
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 px-2 pb-2 text-body-sm">
          <div className="min-w-48 flex-1">
            <p role="status">
              {outcome && (
                <span className="animate-in fade-in">
                  {outcome.ok ? b.copied : b.failed(isMac() ? "Cmd+C" : "Ctrl+C")}
                  {outcome.cleaned && ` ${b.cleaned}`}
                </span>
              )}
            </p>
            {hint && (
              <p id={id} className="text-muted-foreground">
                {!open ? b.closed : goTo ? b.terminal : b.elsewhere}
              </p>
            )}
          </div>
          {outcome?.ok && (
            <Button variant="ghost" size="sm" onClick={takeBack}>
              {b.takeBack}
            </Button>
          )}
          {/* Not `disabled`: after the copy the focus stays on it. */}
          <Button size="sm" aria-disabled={!ready.text} onClick={() => void copy()} className="aria-disabled:opacity-50">
            <CopyIcon aria-hidden />
            {goTo ? b.go : t.copy}
          </Button>
        </div>
      </div>
    </div>
  );
}
