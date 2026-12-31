// F177-13: one file open read only over the questions (RQ13). A region, not a dialog: the rest of the Dev Room stays in reach.
import { BanIcon, CheckIcon, CopyIcon, FileQuestionIcon, MessageCircleQuestionIcon, XIcon } from "lucide-react";
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { FileView, Refusal } from "../../../mcp/src/project-tree.ts";
import { copyText, Failed, LoadingRows } from "@/components/common";
import { useDesignRequests } from "@/components/design-request";
import { QUESTIONS_TAB } from "@/components/devroom";
import { useFiles } from "@/components/files-context";
import { Masked } from "@/components/markdown";
import { usePanelContext } from "@/components/panel-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { usePolling } from "@/hooks/use-polling";
import { shownName } from "@/lib/files";
import { colour, plainLines, type Piece } from "@/lib/highlight";
import { t } from "@/lib/i18n";
import { devGet } from "@/lib/terminal";

const FILE_MS = 5_000;
/** Lines drawn together: the browser skips the blocks out of view. */
const BLOCK = 200;

const Lines = memo(function Lines({ lines, from, width }: { lines: Piece[][]; from: number; width: number }) {
  return (
    <div className="[content-visibility:auto]" style={{ containIntrinsicBlockSize: `auto ${lines.length * 20}px` }}>
      {lines.map((pieces, i) => (
        <div key={i} className="flex min-h-5 gap-3 pr-3">
          <span aria-hidden className="shrink-0 pl-3 text-right text-muted-foreground tabular-nums select-none" style={{ width: `calc(${width}ch + 0.75rem)` }}>
            {from + i + 1}
          </span>
          <span className="min-w-0 flex-1 whitespace-pre-wrap [overflow-wrap:anywhere]">
            {pieces.map((piece, at) =>
              piece.kind ? (
                <span key={at} className={piece.kind}>
                  <Masked text={piece.text} />
                </span>
              ) : (
                <Masked key={at} text={piece.text} />
              ),
            )}
          </span>
        </div>
      ))}
    </div>
  );
});

function Code({ path, text }: { path: string; text: string }) {
  // Until the first colours the text is plain; after a change the old lines stay until the new ones are ready, without a flash.
  const [shown, setShown] = useState<{ text: string; lines: Piece[][] } | null>(null);
  useEffect(() => {
    let live = true;
    void colour(path, text).then((lines) => live && setShown({ text, lines: lines ?? plainLines(text) }));
    return () => {
      live = false;
    };
  }, [path, text]);
  const blocks = useMemo(() => {
    const { text: whole, lines } = shown ?? { text, lines: plainLines(text) };
    // The last line break ends a line, it does not start one.
    const count = whole.endsWith("\n") ? lines.length - 1 : lines.length;
    return { width: String(count).length, list: Array.from({ length: Math.ceil(count / BLOCK) }, (_, i) => lines.slice(i * BLOCK, Math.min(count, (i + 1) * BLOCK))) };
  }, [shown, text]);
  return (
    <div translate="no" className="py-2 font-mono text-mono-sm">
      {blocks.list.map((lines, i) => (
        <Lines key={i} lines={lines} from={i * BLOCK} width={blocks.width} />
      ))}
    </div>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant="ghost" size="icon-sm" className="shrink-0" aria-label={label} onClick={onClick} />}>{children}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function CopyPath({ path }: { path: string }) {
  const [result, setResult] = useState<boolean | null>(null);
  useEffect(() => {
    if (result === null) return;
    const timer = setTimeout(() => setResult(null), 2000);
    return () => clearTimeout(timer);
  }, [result]);
  return (
    <>
      <IconButton label={t.devroom.files.copyPath} onClick={() => void copyText(shownName(path)).then(setResult)}>
        {result ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
      </IconButton>
      <span role="status" className="sr-only">
        {result === null ? "" : result ? t.copied : t.copyFailed}
      </span>
    </>
  );
}

/** A question or a revision waits under the open file: the way to it. */
function Waiting() {
  const c = t.devroom.files;
  const { panel } = usePanelContext();
  const { close } = useFiles();
  const requests = useDesignRequests();
  const count = (panel?.questions ?? []).filter((q) => q.kind !== "design").length + requests.length;
  if (count === 0) return null;
  const answer = () => {
    flushSync(close);
    const tab = document.getElementById(QUESTIONS_TAB);
    tab?.click();
    tab?.focus();
  };
  return (
    <div className="flex shrink-0 items-center gap-2 border-b bg-warn/10 px-3 py-1.5 text-body-sm text-warn">
      <MessageCircleQuestionIcon aria-hidden className="size-3.5 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="tabular-nums">{count}</span> · {c.openQuestion}
      </span>
      <Button variant="outline" size="sm" onClick={answer}>
        {c.answer}
      </Button>
    </div>
  );
}

function OpenFile({ path }: { path: string }) {
  const c = t.devroom.files;
  const { project, lost, close, takeFocus, watch } = useFiles();
  const [text, setText] = useState<string | null>(null);
  const [refused, setRefused] = useState<Refusal | null>(null);
  const [failed, setFailed] = useState(false);
  const print = useRef("");
  const read = useCallback(
    async (live: () => boolean) => {
      const { status, json } = await devGet<FileView>("file", { project, path, ...(print.current ? { known: print.current } : {}) });
      // Mounted again for another file: a late answer for this one is dropped.
      if (!live()) return;
      if (status === 403 || status === 409) lost();
      setFailed(json === null && status !== 404);
      const no = status === 404 ? "gone" : json && "refused" in json ? json.refused : null;
      if (no) {
        print.current = "";
        setText(null);
      }
      if (no || json) setRefused(no);
      if (json && "print" in json) {
        print.current = json.print;
        if (json.text !== undefined) setText(json.text);
      }
    },
    [project, path, lost],
  );
  const again = usePolling(read, FILE_MS);
  useEffect(() => watch(again), [watch, again]);

  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (takeFocus()) title.current?.focus();
  }, [takeFocus]);
  const id = useId();
  const name = shownName(path.slice(path.lastIndexOf("/") + 1));
  const Icon = refused === "secret" ? BanIcon : FileQuestionIcon;
  return (
    <section
      data-open-file={path}
      aria-labelledby={id}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.defaultPrevented) return;
        e.preventDefault();
        close();
      }}
      className="absolute inset-0 z-10 flex animate-in flex-col bg-card duration-(--duration-enter) fade-in-0 slide-in-from-right-2"
    >
      <div className="shrink-0 border-b py-1.5 pr-1.5 pl-3">
        <div className="flex items-center gap-2">
          <h2 ref={title} id={id} tabIndex={-1} className="min-w-0 truncate text-title-md font-medium">
            {name}
          </h2>
          <Badge variant="outline" className="shrink-0">
            {c.readOnly}
          </Badge>
          <span className="ml-auto flex shrink-0">
            <CopyPath path={path} />
            <IconButton label={c.close} onClick={close}>
              <XIcon aria-hidden />
            </IconButton>
          </span>
        </div>
        <p title={shownName(path)} className="truncate font-mono text-mono-sm text-muted-foreground">
          {shownName(path)}
        </p>
      </div>
      <Waiting />
      {/* Reachable and scrollable from the keyboard. */}
      <div tabIndex={0} role="region" aria-label={shownName(path)} className="min-h-0 flex-1 overflow-y-auto focus-visible:-outline-offset-2">
        {/* Here before the answer: a status that arrives with its text is not announced (F177-R3). */}
        <div role="status">
          {refused && (
            <div className="m-auto flex max-w-md flex-col gap-2 p-6 text-body-md">
              <Icon aria-hidden className="size-5 text-muted-foreground" />
              <h3 className="text-headline-sm font-semibold">{c.refused}</h3>
              <p className="text-muted-foreground">{c.why[refused]}</p>
            </div>
          )}
        </div>
        {refused ? null : text !== null ? (
          <Code path={path} text={text} />
        ) : (
          <div className="p-3">{failed ? <Failed text={c.unreadable} onRetry={again} /> : <LoadingRows rows={4} />}</div>
        )}
      </div>
    </section>
  );
}

/** What the file covers stays mounted and out of reach while it is open. */
export function WithFile({ children }: { children: ReactNode }) {
  const { project, path } = useFiles();
  return (
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      <div inert={path !== null} className="flex min-h-0 flex-1 flex-col">
        {children}
      </div>
      {path !== null && <OpenFile key={`${project}/${path}`} path={path} />}
    </div>
  );
}
