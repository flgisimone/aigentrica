// F177-13: the files of the Dev Room's project (RQ12, RQ13), one reading for the column, the open file and the conversation.
// Names, open folders and the open file stay in memory alone and go when the project changes (PRIV-177-09).
import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { FilesView } from "../../../mcp/src/project-tree.ts";
import { usePolling } from "@/hooks/use-polling";
import { foldersOf } from "@/lib/files";
import { devGet } from "@/lib/terminal";

const FILES_MS = 5_000;

export type FilesList = Extract<FilesView, { paths: string[] }>;

interface Links {
  has: (path: string) => boolean;
  open: (path: string) => void;
  refresh: () => void;
}
/** What the conversation needs; null outside the Dev Room. The same until the list changes: every row reads it. */
export const FileLinks = createContext<Links | null>(null);
/** Set while the files column is closed: the button in the conversation's bar. */
export const ShowFiles = createContext<(() => void) | null>(null);

interface State {
  project: string;
  list: FilesList | null;
  failed: boolean;
  /** The open file. */
  path: string | null;
  folders: ReadonlySet<string>;
}
const empty = (project: string): State => ({ project, list: null, failed: false, path: null, folders: new Set() });

interface Files extends State {
  paired: boolean;
  lost: () => void;
  open: (path: string) => void;
  close: () => void;
  /** Once after `open`: not when the window crosses 1024 px and the file is drawn elsewhere. */
  takeFocus: () => boolean;
  toggle: (folder: string) => void;
  retry: () => void;
  /** The open file says here how to read it again; gives back how to take it away. */
  watch: (again: () => void) => () => void;
}
const Context = createContext<Files | null>(null);
export const useFiles = (): Files => useContext(Context)!;

/** `fallback`: where the focus goes when what opened the file is no longer there. */
export function FilesProvider({ project, paired, lost, fallback, children }: { project: string; paired: boolean; lost: () => void; fallback: () => void; children: ReactNode }) {
  const [state, setState] = useState(() => empty(project));
  if (state.project !== project || (!paired && (state.list || state.path))) setState(empty(project));
  /** The print of the list on the page, to get it back only when it changes; it goes with the list. */
  const known = useRef("");
  const has = state.project === project && state.list !== null;
  useLayoutEffect(() => {
    if (!has) known.current = "";
  }, [has, project]);

  const read = useCallback(
    async (live: () => boolean) => {
      if (!paired) return;
      const print = known.current;
      const { status, json } = await devGet<FilesView>("files", { project, ...(print ? { known: print } : {}) });
      if (!live()) return;
      if (status === 403 || status === 409) lost();
      const list = json && "paths" in json ? json : null;
      if (list) known.current = list.print;
      // The same object when nothing changed: nothing is drawn again.
      setState((s) => (s.project !== project || (!list && s.failed === (json === null)) ? s : { ...s, list: list ?? s.list, failed: json === null }));
    },
    [project, paired, lost],
  );
  const again = usePolling(read, FILES_MS);

  const reread = useRef(() => {});
  /** Where the focus was when the file opened. */
  const from = useRef<HTMLElement | null>(null);
  const asked = useRef(false);
  const open = useCallback((path: string) => {
    const at = document.activeElement;
    // Safari gives no focus to a clicked button: nothing to go back to.
    if (at instanceof HTMLElement && !at.closest("[data-open-file]")) from.current = at === document.body ? null : at;
    // Already open: it is not mounted again, and its title takes the focus here; otherwise as it mounts.
    const shown = document.querySelector<HTMLElement>("[data-open-file]");
    asked.current = shown?.dataset.openFile !== path;
    if (!asked.current) shown?.querySelector("h2")?.focus();
    setState((s) => ({ ...s, path, folders: new Set([...s.folders, ...foldersOf(path)]) }));
  }, []);
  const takeFocus = useCallback(() => {
    const yes = asked.current;
    asked.current = false;
    return yes;
  }, []);
  const close = useCallback(() => {
    flushSync(() => setState((s) => ({ ...s, path: null })));
    const at = from.current;
    if (at?.isConnected && at.checkVisibility()) at.focus();
    else fallback();
  }, [fallback]);
  const watch = useCallback((again: () => void) => {
    reread.current = again;
    return () => {
      reread.current = () => {};
    };
  }, []);
  const toggle = useCallback((folder: string) => {
    setState((s) => {
      const folders = new Set(s.folders);
      if (!folders.delete(folder)) folders.add(folder);
      return { ...s, folders };
    });
  }, []);
  const refresh = useCallback(() => {
    again();
    reread.current();
  }, [again]);

  const paths = state.list?.paths;
  const links = useMemo<Links>(() => {
    const set = new Set(paths);
    return { has: (path) => set.has(path), open, refresh };
  }, [paths, open, refresh]);

  return (
    <Context.Provider value={{ ...state, paired, lost, open, close, takeFocus, toggle, retry: again, watch }}>
      <FileLinks.Provider value={links}>{children}</FileLinks.Provider>
    </Context.Provider>
  );
}
