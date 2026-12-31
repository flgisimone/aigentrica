// F177-15 and -16 (RQ15): the box under the conversation. With the user's click the text is pasted in the panel's terminal the
// session runs in, or copied when it runs elsewhere. Enter is always the user's: the panel never sends a message.
// - It starts empty and holds only what is written or pasted here: no prop, address or answer of the server fills it (SEC-177-22).
// - Before pasting, the server says again that Claude has that terminal's keys: a shell must not get the text (SEC-177-23).
// - The page says «pasted» or «copied», never that Claude has the message: it cannot know (SEC-177-25).
// - The draft lives in the page's memory alone, never in a request or in the browser's storage (PRIV-177-12).
import { ClipboardPasteIcon, CopyIcon } from "lucide-react";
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

/** Gives the focus to the session's terminal, after pasting `text` if there is one; false when it was not pasted. */
export type GoTo = (text?: string) => boolean;

/** `text`: what was pasted or copied, or could not be. */
interface Outcome {
  done: "inserted" | "copied" | null;
  session: string;
  text: string;
  cleaned: boolean;
}

/**
 * `asking`: Claude waits for an answer in the terminal, where an Enter would give it: the text is only copied (SEC-177-27).
 * `goTo`: undefined when the session is not in a terminal of the panel, or is asking; `still`: asks the server whether it is there now. `onWrite`, without the
 * text: replacing it all, the box empties and grows again at once; the area above scrolls, and its size has not changed.
 */
export function MessageBox({ project, session, open, asking, goTo, still, onWrite }: { project: string; session: string; open: boolean; asking: boolean; goTo: GoTo | undefined; still: () => Promise<boolean>; onWrite: () => void }) {
  const b = t.devroom.conv.box;
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(() => drafts.get(project) ?? "");
  const [last, setLast] = useState<Outcome | null>(null);
  const busy = useRef(false);
  const outcome = last?.session === session ? last : null;
  // A session closed after the copy: where to paste has changed (F177-R1).
  const hint = !outcome || !open || asking;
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
  const give = async () => {
    if (!ready.text) return field.current?.focus();
    // A second click while the server answers would paste twice.
    if (busy.current) return;
    busy.current = true;
    try {
      const there = goTo && (await still()) ? goTo : undefined;
      // Still being written while the server answered: nothing goes, and nothing is lost.
      if (drafts.get(project) !== text) return;
      const done = there?.(ready.text) ? "inserted" : (await copyText(ready.text)) ? "copied" : null;
      // Not copied, it stays here, selected and already clean for the keys (SEC-177-24).
      flushSync(() => {
        write(done ? "" : ready.text);
        setLast({ done, session, ...ready });
      });
      if (done === "copied") there?.();
      if (done) return;
      field.current?.focus();
      field.current?.select();
    } finally {
      busy.current = false;
    }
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
                  {/* «Press Enter» never shows while an Enter would answer Claude (SEC-177-27). */}
                  {outcome.done ? b[outcome.done](asking) : b.failed(isMac() ? "Cmd+C" : "Ctrl+C")}
                  {outcome.cleaned && ` ${b.cleaned}`}
                </span>
              )}
            </p>
            {hint && (
              <p id={id} className="text-muted-foreground">
                {!open ? b.closed : asking ? b.asking : goTo ? b.terminal : b.elsewhere}
              </p>
            )}
          </div>
          {outcome?.done && (
            <Button variant="ghost" size="sm" onClick={takeBack}>
              {b.takeBack}
            </Button>
          )}
          {/* Not `disabled`: after a copy the focus stays on it. */}
          <Button size="sm" aria-disabled={!ready.text} onClick={() => void give()} className="aria-disabled:opacity-50">
            {goTo ? <ClipboardPasteIcon aria-hidden /> : <CopyIcon aria-hidden />}
            {goTo ? b.insert : t.copy}
          </Button>
        </div>
      </div>
    </div>
  );
}
