// F177-13: the files of the project, a tree with a search (RQ12). Only the rows in view are drawn, so a folder of thousands
// of files stays quick.
import { FileIcon, FolderIcon, FolderOpenIcon, PanelLeftCloseIcon } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Failed, LoadingRows } from "@/components/common";
import { useFiles, type FilesList } from "@/components/files-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { drawn, linesOf, search, shownName, treeOf, type Line } from "@/lib/files";
import { t } from "@/lib/i18n";

export const FILE_SEARCH = "devroom-file-search";
const ROW = 26;
const MARK = { A: "text-ok", M: "text-warn", D: "text-destructive" };
const Note = ({ children }: { children: string }) => <p className="px-3 py-2 text-body-sm text-muted-foreground">{children}</p>;

function Tree({ list, query, search: field }: { list: FilesList; query: string; search: () => void }) {
  const c = t.devroom.files;
  const { path: shown, folders, open, toggle } = useFiles();
  const tree = useMemo(() => treeOf(list.paths), [list.paths]);
  const found = useMemo(() => (query ? search(list.paths, query) : null), [list.paths, query]);
  const lines = useMemo<Line[]>(
    () => (found ? found.found.map((path, i) => ({ name: path.slice(path.lastIndexOf("/") + 1), path, folder: false, open: false, depth: 0, pos: i + 1, size: found.found.length })) : linesOf(tree, folders)),
    [found, tree, folders],
  );

  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: 600 });
  const [current, setCurrent] = useState(shown);
  const active = Math.max(0, lines.findIndex((l) => l.path === current));
  const focus = useRef(false);
  const measure = useCallback(() => {
    const el = box.current;
    if (el && el.clientHeight > 0) setView({ top: el.scrollTop, height: el.clientHeight });
  }, []);
  useEffect(() => {
    const observer = new ResizeObserver(measure);
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, [measure]);
  // A file opened from the conversation comes into view.
  const [seen, setSeen] = useState(shown);
  if (seen !== shown) {
    setSeen(shown);
    if (shown) setCurrent(shown);
  }
  const reveal = useRef<string | null>(null);
  useLayoutEffect(() => {
    reveal.current = shown;
  }, [shown]);
  useLayoutEffect(() => {
    const el = box.current!;
    const at = lines.findIndex((l) => l.path === reveal.current);
    if (at >= 0 && el.clientHeight > 0) {
      reveal.current = null;
      if (at * ROW < el.scrollTop || (at + 1) * ROW > el.scrollTop + el.clientHeight) el.scrollTop = at * ROW - el.clientHeight / 2;
    }
    if (!focus.current) return;
    focus.current = false;
    el.querySelector<HTMLElement>(`[data-row="${active}"]`)?.focus();
  });

  const go = (to: number) => {
    const line = lines[Math.max(0, Math.min(lines.length - 1, to))];
    // At either end the row stays the same: nothing is drawn, and a pending focus would come later, out of place.
    if (!line || line.path === lines[active]?.path) return;
    focus.current = true;
    setCurrent(line.path);
  };
  const act = (line: Line) => {
    setCurrent(line.path);
    if (line.folder) toggle(line.path);
    else open(line.path);
  };
  const onKeyDown = (e: KeyboardEvent, line: Line, i: number) => {
    if (e.key === "ArrowDown") go(i + 1);
    else if (e.key === "ArrowUp") {
      if (i === 0 && found) field();
      else go(i - 1);
    } else if (e.key === "Home") go(0);
    else if (e.key === "End") go(lines.length - 1);
    else if (e.key === "Enter" || e.key === " ") act(line);
    else if (e.key === "ArrowRight") {
      if (line.folder && !line.open) toggle(line.path);
      else if (line.folder) go(i + 1);
    } else if (e.key === "ArrowLeft") {
      if (line.open) toggle(line.path);
      else if (line.depth > 0) go(lines.findLastIndex((l, at) => at < i && l.depth < line.depth));
    } else return;
    e.preventDefault();
  };

  return (
    <>
      {found && found.found.length === 0 && <Note>{c.noMatch}</Note>}
      <div ref={box} onScroll={measure} className="min-h-0 flex-1 overflow-y-auto">
        <div role="tree" aria-label={c.title} className="relative" style={{ height: lines.length * ROW }}>
          {drawn(view.top, view.height, ROW, lines.length, active).map((i) => {
            const line = lines[i]!;
            // hasOwn: a file may be called «constructor».
            const mark = !line.folder && Object.hasOwn(list.changed, line.path) ? list.changed[line.path] : undefined;
            const Icon = !line.folder ? FileIcon : line.open ? FolderOpenIcon : FolderIcon;
            const above = found ? line.path.slice(0, Math.max(0, line.path.lastIndexOf("/"))) : "";
            return (
              <div
                key={line.path}
                data-row={i}
                role="treeitem"
                aria-level={line.depth + 1}
                aria-setsize={line.size}
                aria-posinset={line.pos}
                aria-expanded={line.folder ? line.open : undefined}
                aria-selected={line.path === shown}
                tabIndex={i === active ? 0 : -1}
                title={shownName(line.path)}
                onClick={() => act(line)}
                onKeyDown={(e) => onKeyDown(e, line, i)}
                // Not with cn: it takes text-body-sm for a colour and drops it.
                className={`absolute inset-x-0 flex cursor-pointer items-center gap-1.5 pr-2 text-body-sm focus-visible:-outline-offset-2 ${line.path === shown ? "bg-secondary text-brand" : "hover:bg-muted/50"}`}
                style={{ top: i * ROW, height: ROW, paddingLeft: 8 + line.depth * 14 }}
              >
                <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 truncate">{shownName(line.name)}</span>
                {above && <span className="min-w-0 flex-1 truncate text-muted-foreground">{shownName(above)}</span>}
                {mark && (
                  <span title={c.mark[mark]} className={`ml-auto shrink-0 pl-1 font-mono text-mono-sm ${MARK[mark]}`}>
                    <span aria-hidden>{mark}</span>
                    <span className="sr-only">, {c.mark[mark]}</span>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {found && found.more > 0 && <Note>{c.moreFound(found.more)}</Note>}
      {list.more && <Note>{c.first}</Note>}
    </>
  );
}

/** `onClose`: only where the column can close, from 1024 px. */
export function DevFiles({ onClose }: { onClose?: () => void }) {
  const c = t.devroom.files;
  const { project, paired, list, failed, retry } = useFiles();
  const [query, setQuery] = useState({ project, text: "" });
  if (query.project !== project) setQuery({ project, text: "" });
  const input = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const changed = list ? Object.keys(list.changed).length : 0;
  return (
    <div ref={root} className="flex min-h-0 flex-1 animate-in flex-col duration-(--duration-enter) fade-in-0">
      <div className="flex h-11 shrink-0 items-center gap-2 border-b pr-1.5 pl-3">
        <h2 className="text-title-md font-medium">{c.title}</h2>
        {changed > 0 && <span className="min-w-0 truncate text-body-sm text-muted-foreground">{c.changed(changed)}</span>}
        {onClose && (
          <Tooltip>
            <TooltipTrigger render={<Button variant="ghost" size="icon-sm" className="ml-auto" aria-label={c.closeColumn} onClick={onClose} />}>
              <PanelLeftCloseIcon aria-hidden />
            </TooltipTrigger>
            <TooltipContent>{c.closeColumn}</TooltipContent>
          </Tooltip>
        )}
      </div>
      {!paired ? (
        <Note>{c.afterPairing}</Note>
      ) : (
        <>
          <div className="border-b p-1.5">
            <Input
              ref={input}
              id={FILE_SEARCH}
              type="search"
              autoComplete="off"
              spellCheck={false}
              aria-label={c.find}
              placeholder={c.find}
              value={query.text}
              onChange={(e) => setQuery({ project, text: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Escape" && query.text) setQuery({ project, text: "" });
                else if (e.key === "ArrowDown") root.current?.querySelector<HTMLElement>('[role="treeitem"][tabindex="0"]')?.focus();
                else return;
                e.preventDefault();
              }}
            />
          </div>
          {!list ? (
            <div className="p-3">{failed ? <Failed text={c.unreadable} onRetry={retry} /> : <LoadingRows rows={4} />}</div>
          ) : list.paths.length === 0 ? (
            <Note>{c.noFiles}</Note>
          ) : (
            <Tree key={project} list={list} query={query.text.trim()} search={() => input.current?.focus()} />
          )}
        </>
      )}
    </div>
  );
}
