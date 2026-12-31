// F153-07: the terminals of the page (f153-design.md §2, §4, §5, §6; f153-architettura.md §3). The sessions live in this
// module, not in a view: changing view keeps them running and their screen as it was; closing or reloading the page closes
// them (the shared connection ends those of a page that is gone, F158-09; the server all of them, 5 s after the last page).
// The page carries keys and text and nothing else:
// it never writes in a terminal by itself (requirements of plan/153).
import type { FitAddon } from "@xterm/addon-fit";
import type { Terminal } from "@xterm/xterm";
import { ChevronDownIcon, ChevronUpIcon, Maximize2Icon, Minimize2Icon, MonitorCheckIcon, PlusIcon, SquareTerminalIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from "react";
import { flushSync } from "react-dom";
import { CopyButton } from "@/components/common";
import { DevRoomAnnouncer, DevRoomStrip, StudioSheet } from "@/components/devroom";
import { ConversationBar, DevConversation, focusConversation, Notice, SHOW_FILES } from "@/components/dev-conversation";
import type { GoTo } from "@/components/message-box";
import { WithFile } from "@/components/dev-file";
import { DevFiles, FILE_SEARCH } from "@/components/dev-files";
import { DevRoomTabs } from "@/components/devroom-tabs";
import { FilesProvider, ShowFiles } from "@/components/files-context";
import { LastViewSheet } from "@/components/studio/last-view";
import { usePanelContext } from "@/components/panel-context";
import { ResizeHandle } from "@/components/resize-handle";
import { ResumeNewProject } from "@/components/resume-new-project";
import { useWide } from "@/components/studio/columns";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { columnRange, CONVERSATION, filesRange, sizeIn, termRange, type Range } from "@/lib/devroom";
import { onHub, openTerm } from "@/lib/hub-client";
import { t } from "@/lib/i18n";
import { begunTab, inGuide, useDraft } from "@/lib/add-draft";
import { currentPrefs, setPrefs, usePrefs } from "@/lib/prefs";
import { href } from "@/lib/route";
import { cleanPaste, hasWebgl, inputQueue, isMac, MAX_TERMINALS, pairOutcome, pasteLines, saveTermKey, termKey, termPost, termShells, termStatus, type TermShell, type TermStatus } from "@/lib/terminal";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------------------------------------------------
// The store: sessions, stream, pairing and paste, outside React so a view can come and go.

type Phase = "starting" | "open" | "closed";
interface Target {
  /** null: «New project» (F161-07), in the user's home, which the server chooses. */
  project: string | null;
  projectName: string;
  shell?: string;
  /** Opened by the page after «Continue», not by a click on the terminals: the focus stays on the steps (A11Y-161-05). */
  quiet?: boolean;
}
interface PairState {
  target: Target | (() => void);
  error: string;
  blocked: boolean;
  busy: boolean;
  since: number;
}
interface PasteAsk {
  session: Session;
  text: string;
  lines: number;
}

const listeners = new Set<() => void>();
let version = 0;
const changed = () => {
  version++;
  for (const l of listeners) l();
};

const sessions: Session[] = [];
// F168 (R62): a terminal is seen and counted only in its project, "" for «New project»; the others go on working. The tab
// in view is remembered for each, so going back to a project finds it.
const active = new Map<string, number>();
const placeOf = (s: Session) => s.target.project ?? "";
const inPlace = (place: string) => sessions.filter((s) => placeOf(s) === place);
let nextKey = 1;
/** undefined while it is read; null if the panel did not answer. */
let status: TermStatus | null | undefined;
let shells: TermShell[] | null = null;
let pairing: PairState | null = null;
/** What the pairing is for; it stays while the dialog closes. «devroom» has no dialog: its form is in the view (F177-10). */
let pairFor: "terminal" | "update" | "project" | "clone" | "devroom" = "terminal";
/** F176-09: the update of a pairing just confirmed, which starts when the dialog has closed (pairingClosed). */
let afterPairing: (() => void) | null = null;
let pasteAsk: PasteAsk | null = null;
/** F153-09: the terminal asked for before the notice of the first terminal was read (f153-design.md §4). */
let warning: Target | null = null;
/** The terminal to open once the notice has closed. */
let agreed: Target | null = null;
const webgl = hasWebgl();

type Xterm = typeof import("@/lib/xterm");
let xterm: Xterm | null = null;

const byId = (id: string) => sessions.find((s) => s.id === id);
/** Open in the page, in every project: the limit is the panel's. */
const opened = () => sessions.filter((s) => s.phase !== "closed").length;
const openIn = (place: string) => inPlace(place).filter((s) => s.phase !== "closed").length;
/** The first number no terminal of that shell has in that project: closing «zsh» does not rename «zsh 2». */
function freeNumber(place: string, shell: string): number {
  const taken = new Set(inPlace(place).filter((s) => s.shell.id === shell).map((s) => s.n));
  let n = 1;
  while (taken.has(n)) n++;
  return n;
}

// ponytail: a fixed dark theme in both panel themes, as terminals usually are; follow the panel's theme if users ask.
const THEME = { background: "#0b0d14", foreground: "#e5e7eb", cursor: "#e5e7eb", selectionBackground: "#3b4261" };
const FONT = '"JetBrains Mono Variable", ui-monospace, "SF Mono", Menlo, Consolas, monospace';

class Session {
  readonly key = nextKey++;
  readonly term: Terminal;
  readonly fit: FitAddon;
  id: string | null = null;
  phase: Phase = "starting";
  code: number | null = null;
  note = "";
  private started = false;
  private frame = 0;
  private readonly send = inputQueue((data) => (this.id ? termPost("input", { id: this.id, data }) : Promise.resolve()));
  private sizing = false;
  private size: { cols: number; rows: number } | null = null;

  readonly target: Target;
  readonly shell: TermShell;
  n: number;

  constructor(target: Target, shell: TermShell, n = freeNumber(target.project ?? "", shell.id)) {
    this.target = target;
    this.shell = shell;
    this.n = n;
    this.quiet = target.quiet === true;
    const { Terminal, FitAddon } = xterm!;
    this.fit = new FitAddon();
    this.term = new Terminal({ fontFamily: FONT, fontSize: 13, scrollback: 5000, cursorBlink: true, macOptionIsMeta: true, theme: THEME, screenReaderMode: currentPrefs().screenReader });
    this.term.loadAddon(this.fit);
    this.term.onData((data) => this.phase === "open" && this.send(data));
    // xterm 6 adds colsChanged and rowsChanged, which the server's strict schema refuses: only the two numbers.
    this.term.onResize(({ cols, rows }) => this.resize({ cols, rows }));
    this.term.attachCustomKeyEventHandler((e) => this.onKey(e));
  }

  get label(): string {
    return this.n === 1 ? this.shell.name : `${this.shell.name} ${this.n}`;
  }

  private quiet: boolean;
  /** The view shows it: the keys go to it, but the first time after «Continue» (UX-161-05), or when only the width changed. */
  shown(byUser: boolean): void {
    this.fitSoon();
    if (byUser && this.phase !== "closed" && !this.quiet) this.term.focus();
    this.quiet = false;
  }
  /** The next time it is shown, the focus stays where it is. */
  hush(): void {
    this.quiet = true;
  }

  /**
   * SEC-177-23: the text of the box, for the user to read again and send: never with Enter. Only into a program that takes a
   * paste as one block, as Claude Code does: in a shell without it every line would run. False when nothing was written.
   */
  pasteBlock(text: string): boolean {
    if (this.phase !== "open" || !this.term.modes.bracketedPasteMode) return false;
    this.term.paste(cleanPaste(text));
    return true;
  }

  /** Puts the terminal in `host`: the first time it opens there and starts the shell, then it only moves. */
  attach(host: HTMLElement): void {
    if (this.term.element) {
      host.appendChild(this.term.element);
      this.fitSoon();
      return;
    }
    this.term.open(host);
    // Requirement 4: WebGL only. If the context is lost (a driver reset) a new one takes over; the DOM renderer never does.
    const load = () => {
      const addon = new xterm!.WebglAddon();
      addon.onContextLoss(() => {
        addon.dispose();
        load();
      });
      this.term.loadAddon(addon);
    };
    load();
    // SEC-153-14: a paste of several lines into a program without bracketed paste asks first; before xterm sees it.
    this.term.element!.addEventListener(
      "paste",
      (e) => {
        const pasted = e.clipboardData?.getData("text/plain") ?? "";
        // Without text (an image) the event goes on as it is.
        if (!pasted || this.phase !== "open") return;
        e.preventDefault();
        e.stopImmediatePropagation();
        const text = cleanPaste(pasted);
        const lines = pasteLines(text, this.term.modes.bracketedPasteMode);
        if (!lines) return this.term.paste(text);
        pasteAsk = { session: this, text, lines };
        changed();
      },
      true,
    );
    this.fit.fit();
    void this.start();
  }

  fitSoon(): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      const el = this.term.element?.parentElement;
      if (el && el.clientWidth > 0 && el.clientHeight > 0) this.fit.fit();
    });
  }

  private async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    listen();
    const { project } = this.target;
    const reply = await openTerm(termKey(), { ...(project === null ? { newProject: true } : { project }), shell: this.shell.id, cols: this.term.cols, rows: this.term.rows });
    const { id } = reply;
    if (!id) {
      if (reply.status === 403) void refreshStatus();
      return this.fail(reply.text || t.term.noAnswer);
    }
    if (!sessions.includes(this)) {
      // closed by the user while it was starting
      void termPost("close", { id });
      return;
    }
    this.id = id;
    this.phase = "open";
    if (this.size && (this.size.cols !== this.term.cols || this.size.rows !== this.term.rows)) this.resize(this.size);
    changed();
  }

  /** The newest size, one request at a time, so the last one wins. */
  private resize(size: { cols: number; rows: number }): void {
    this.size = size;
    if (!this.id || this.sizing || this.phase !== "open") return;
    this.sizing = true;
    const sent = { cols: size.cols, rows: size.rows };
    void termPost("resize", { id: this.id, ...sent }).finally(() => {
      this.sizing = false;
      if (this.size && (this.size.cols !== sent.cols || this.size.rows !== sent.rows)) this.resize(this.size);
    });
  }

  /** Keys the page takes before xterm: the way out (F153-A11Y-01) and, outside macOS, copy and paste as in VS Code. */
  private onKey(e: KeyboardEvent): boolean {
    const ctrlOnly = e.ctrlKey && !e.altKey && !e.metaKey;
    if (ctrlOnly && e.shiftKey && e.code === "KeyE") {
      if (e.type === "keydown") {
        e.preventDefault();
        document.querySelector<HTMLElement>(`[data-term-tab="${this.key}"]`)?.focus();
      }
      return false;
    }
    if (!isMac() && ctrlOnly && e.type === "keydown") {
      if (e.code === "KeyC" && (e.shiftKey || this.term.hasSelection())) {
        e.preventDefault();
        if (this.term.hasSelection()) void navigator.clipboard.writeText(this.term.getSelection()).catch(() => {});
        this.term.clearSelection();
        return false;
      }
      // Not to xterm (which would send ^V): the browser pastes, and the paste listener above sees it.
      if (e.code === "KeyV") return false;
    }
    return true;
  }

  ended(code: number): void {
    if (!sessions.includes(this)) return;
    this.phase = "closed";
    this.code = code;
    this.term.options.disableStdin = true;
    changed();
  }

  fail(note: string): void {
    // A tab closed while its terminal was starting: its xterm is already disposed.
    if (!sessions.includes(this)) return;
    this.phase = "closed";
    this.note = note;
    this.term.options.disableStdin = true;
    changed();
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.term.dispose();
  }
}

let listening = false;
/**
 * The output of this page's terminals, from the connection shared by every page (F158-09), which gives it only after the
 * answer to «open»: the session has its id by then.
 */
function listen(): void {
  if (listening) return;
  listening = true;
  onHub("term", ({ id, data }) => byId(id)?.term.write(data));
  onHub("exit", ({ id, code }) => byId(id)?.ended(code));
  // Another stream after a drop or a restart of the panel: the server has closed the terminals of the old one.
  onHub("dropped", () => sessions.forEach((s) => s.phase !== "closed" && s.fail(t.term.restarted)));
}

/** How long before asking again a status that did not come: the panel restarting, or its connections all taken. */
const STATUS_RETRY_MS = 2_000;
let retry: ReturnType<typeof setTimeout> | undefined;

/** Asked again until the panel answers: a page loaded at a bad moment had no terminals until it was reloaded (F154-05). */
async function refreshStatus(): Promise<void> {
  clearTimeout(retry);
  status = await termStatus();
  changed();
  if (!status) retry = setTimeout(() => void refreshStatus(), STATUS_RETRY_MS);
  // Not waited for: openTerminal asks for the shells itself if they are not here yet.
  else if (!status.off && status.paired && !shells) {
    shells = await termShells();
    changed();
  }
}

/** Opens a terminal in a registered project or for «New project»: the pairing first if this browser is not paired yet (§4). */
export async function openTerminal(target: Target): Promise<void> {
  if (!status || status.off || !status.supported || status.blocked || !webgl || opened() >= MAX_TERMINALS) return;
  if (!currentPrefs().termWarned) {
    warning = target;
    changed();
    return;
  }
  if (!status.paired) return startPairing(target);
  shells ??= await termShells();
  const shell = shells?.find((s) => s.id === target.shell) ?? shells?.[0];
  if (!shell) {
    status = await termStatus();
    if (status && !status.off && !status.paired) return startPairing(target);
    changed();
    return;
  }
  xterm ??= await import("@/lib/xterm").catch(() => null);
  if (!xterm) {
    status = null;
    changed();
    retry = setTimeout(() => void refreshStatus(), STATUS_RETRY_MS);
    return;
  }
  const session = new Session(target, shell);
  sessions.push(session);
  select(session);
}

const newProjectSession = () => sessions.findLast((s) => s.target.project === null && s.phase !== "closed");
/** The «New project» terminal (F161-07): the one already open, or a new one. Nothing is ever written in it. */
export function openNewProject(quiet = false): void {
  const open = newProjectSession();
  if (open) select(open);
  else void openTerminal({ project: null, projectName: t.steps.title, quiet });
}

/**
 * «New project» became a project, or its folder was added: its terminals go with it, or they would stay in a Dev Room
 * that is no longer there (F168).
 */
export function adoptTerminals(project: string, projectName: string): void {
  for (const s of inPlace("")) {
    const n = freeNumber(project, s.shell.id);
    Object.assign(s.target, { project, projectName });
    s.n = n;
  }
  const shown = active.get("");
  if (shown !== undefined) active.set(project, shown);
  active.delete("");
  changed();
}

function select(session: Session): void {
  active.set(placeOf(session), session.key);
  changed();
}

function closeSession(session: Session): void {
  if (!sessions.includes(session)) return;
  const place = placeOf(session);
  const mine = inPlace(place);
  const at = mine.indexOf(session);
  if (session.id && session.phase === "open") void termPost("close", { id: session.id });
  session.phase = "closed";
  sessions.splice(sessions.indexOf(session), 1);
  session.dispose();
  if (active.get(place) === session.key) {
    const next = mine[at + 1] ?? mine[at - 1];
    if (next) active.set(place, next.key);
    else active.delete(place);
  }
  changed();
}

function reopen(session: Session): void {
  const at = sessions.indexOf(session);
  if (at < 0 || opened() >= MAX_TERMINALS) return;
  const fresh = new Session({ ...session.target, quiet: false }, session.shell, session.n);
  sessions.splice(at, 1, fresh);
  session.dispose();
  select(fresh);
}

/** F176-07, F177-07, F177-R6: the same pairing before an update, the creation or the download of a project, which then goes on (SEC-176-06). */
export const pairFirst = (then: () => void, what: "update" | "project" | "clone"): Promise<void> => startPairing(then, what);

async function startPairing(target: Target | (() => void), what: typeof pairFor = "terminal"): Promise<void> {
  pairFor = what;
  pairing = { target, error: "", blocked: false, busy: true, since: Date.now() };
  changed();
  await askCode();
}

/** Asks the server for a code (shown in the system's window), also for «Show the window again». */
async function askCode(): Promise<void> {
  if (!pairing) return;
  pairing = { ...pairing, busy: true };
  changed();
  const outcome = pairOutcome(await termPost("pair"));
  if (!pairing) return;
  pairing = { ...pairing, busy: false, since: Date.now(), error: outcome.ok ? "" : outcome.kind === "wrong" ? "" : outcome.kind === "blocked" ? t.term.pair.blocked : outcome.text || t.term.noAnswer, blocked: !outcome.ok && outcome.kind === "blocked" };
  changed();
}

async function confirmCode(code: string): Promise<void> {
  if (!pairing) return;
  pairing = { ...pairing, busy: true };
  changed();
  const reply = await termPost("pair/confirm", { code });
  const outcome = pairOutcome(reply);
  const key = (reply.json as { key?: unknown } | null)?.key;
  if (outcome.ok && typeof key === "string") saveTermKey(key);
  if (!pairing) return;
  if (outcome.ok) {
    const { target } = pairing;
    pairing = null;
    if (typeof target !== "function") {
      await refreshStatus();
      return openTerminal(target);
    }
    if (pairFor !== "devroom") afterPairing = target;
    await refreshStatus();
    if (pairFor === "devroom") target();
    return;
  }
  const error = outcome.kind === "wrong" ? t.term.pair.wrong(outcome.left) : outcome.kind === "expired" ? t.term.pair.expired : outcome.kind === "blocked" ? t.term.pair.blocked : outcome.text || t.term.noAnswer;
  pairing = { ...pairing, busy: false, error, blocked: outcome.kind === "blocked" };
  if (outcome.kind === "blocked") void refreshStatus();
  changed();
}

function answerWarning(go: boolean): void {
  if (!warning) return; // a second click while it closes
  agreed = go ? warning : null;
  warning = null;
  if (go) setPrefs({ termWarned: true });
  changed();
}

/** UX-161-14: only now, or the pairing would open under the notice and lose the focus to the page as that closes. */
function warningClosed(): void {
  const target = agreed;
  agreed = null;
  if (target) void openTerminal(target);
}

function cancelPairing(): void {
  pairing = null;
  changed();
}

/** Only now, as for the notice (warningClosed): the dialog, as it closes, would take the focus from the steps (A11Y-176-02). */
function pairingClosed(): void {
  const then = afterPairing;
  afterPairing = null;
  then?.();
}

function answerPaste(paste: boolean): void {
  const ask = pasteAsk;
  pasteAsk = null;
  changed();
  if (!ask) return;
  // xterm.paste turns line breaks into carriage returns, as typing them would.
  if (paste && ask.session.phase === "open") ask.session.term.paste(ask.text);
  ask.session.term.focus();
}

/** F153-08: after a forced «Restart» the panel has closed every terminal; marked closed here, so the reload asks nothing. */
export function panelRestarted(): void {
  for (const s of sessions) if (s.phase !== "closed") s.fail(t.term.restarted);
}

function setScreenReader(on: boolean): void {
  setPrefs({ screenReader: on });
  for (const s of sessions) s.term.options.screenReaderMode = on;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const useTerms = () => useSyncExternalStore(subscribe, () => version);
/** F153-09: the terminals open in the project (F168), for the sidebar's Dev Room item. */
export const useOpenTerminals = (project: string): number => useSyncExternalStore(subscribe, () => openIn(project));
/** The ones open in other projects, which a restart of the panel closes too (F168-UXW-02). */
export const terminalsElsewhere = (project: string): number => opened() - openIn(project);

/** F161-07: what the steps of «New project» need to know: there can be no terminals here, and the shell of its own one. */
export function useNewProjectTerminal(): { none: boolean; shell: TermShell | null } {
  useTerms();
  return { none: !webgl || (!!status && (status.off || !status.supported)), shell: newProjectSession()?.shell ?? null };
}

// ---------------------------------------------------------------------------------------------------------------------
// The components.

/** At the root of the page: the dialogs, the status and the browser's question before a page with terminals closes. */
export function TerminalsHost() {
  useTerms();
  useEffect(() => {
    void refreshStatus();
    const leave = (e: BeforeUnloadEvent) => {
      if (opened() === 0) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, []);
  return (
    <>
      <WarnDialog />
      <PairDialog />
      <PasteDialog />
    </>
  );
}

/** F153-09: once per browser, before the first terminal: what it is, its risks, how to remove it (§4, §10). */
function WarnDialog() {
  const cancel = useRef<HTMLButtonElement>(null);
  const w = t.term.warn;
  return (
    <Dialog open={!!warning} onOpenChange={(open) => !open && answerWarning(false)} onOpenChangeComplete={(open) => !open && warningClosed()}>
      <DialogContent className="sm:max-w-lg" initialFocus={cancel}>
        <DialogHeader>
          <DialogTitle>{w.title}</DialogTitle>
          <DialogDescription>{w.intro}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2 text-body-sm">
          <p>{w.before}</p>
          <ul className="flex list-disc flex-col gap-1.5 pl-5">
            {w.risks.map(([head, text]) => (
              <li key={head}>
                <strong className="font-medium">{head}</strong> {text}
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground">{w.remove}</p>
        </div>
        <DialogFooter>
          <Button ref={cancel} variant="outline" onClick={() => answerWarning(false)}>
            {w.cancel}
          </Button>
          <Button onClick={() => answerWarning(true)}>{w.confirm}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PairDialog() {
  const input = useRef<HTMLInputElement>(null);
  const since = pairing?.since;
  const before = useRef<number>(undefined);
  // UX-161-14: a new code makes a new form, and the field or the button that had the focus is gone. Only then: at the
  // opening it would come before the dialog notes where the focus goes back (A11Y-176-02).
  useEffect(() => {
    if (since && before.current) input.current?.focus();
    before.current = since;
  }, [since]);
  return (
    <Dialog open={!!pairing && pairFor !== "devroom"} onOpenChange={(open) => !open && cancelPairing()} onOpenChangeComplete={(open) => !open && pairingClosed()}>
      <DialogContent className="sm:max-w-md" initialFocus={input}>
        <DialogHeader>
          <DialogTitle>{t.term.pair.title}</DialogTitle>
          <DialogDescription>{t.term.pair[pairFor === "update" ? "updateText" : pairFor === "project" ? "projectText" : pairFor === "clone" ? "cloneText" : "text"]}</DialogDescription>
        </DialogHeader>
        {/* A new code (since) starts the form again: empty field, no «can't see the window». */}
        <PairForm key={pairing?.since ?? 0} input={input} />
      </DialogContent>
    </Dialog>
  );
}

/** `inline`: in the Dev Room, where there is no dialog to leave. */
function PairForm({ input, inline = false }: { input: RefObject<HTMLInputElement | null>; inline?: boolean }) {
  const [code, setCode] = useState("");
  const [late, setLate] = useState(false);
  const state = pairing;
  const since = state?.since;
  useEffect(() => {
    if (!since) return;
    const timer = setTimeout(() => setLate(true), 60_000);
    return () => clearTimeout(timer);
  }, [since]);
  const errorId = "term-pair-error";
  const buttons = (
    <>
      <Button variant="ghost" disabled={state?.busy || state?.blocked} onClick={() => void askCode()}>
        {t.term.pair.again}
      </Button>
      {!inline && (
        <Button variant="outline" onClick={cancelPairing}>
          {t.term.pair.cancel}
        </Button>
      )}
      <Button type="submit" form="term-pair" disabled={!state || state.busy || state.blocked || code.length !== 6}>
        {state?.busy && <Spinner aria-hidden />}
        {t.term.pair.confirm}
      </Button>
    </>
  );
  return (
    <>
      <form
        id="term-pair"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (state && !state.busy && /^[0-9]{6}$/.test(code)) void confirmCode(code);
        }}
      >
        <Field>
          <FieldLabel htmlFor="term-pair-code">{t.term.pair.field}</FieldLabel>
          <Input
            ref={input}
            id="term-pair-code"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            // One more than the code: pasted as «123 456» it is whole (3.3.8).
            maxLength={7}
            disabled={state?.blocked}
            aria-invalid={state?.error ? true : undefined}
            aria-describedby={state?.error ? errorId : undefined}
            className="font-mono tracking-widest"
          />
          {/* F153-A11Y-05: the error under the field, read through aria-describedby and announced by the status below. */}
          {state?.error && (
            <p id={errorId} className="text-body-sm text-destructive">
              {state.error}
            </p>
          )}
          {late && !state?.blocked && <p className="text-body-sm text-muted-foreground">{t.term.pair.late}</p>}
        </Field>
      </form>
      <p role="status" className="sr-only">
        {state?.busy ? t.term.pair.checking : (state?.error ?? "")}
      </p>
      {inline ? <div className="flex flex-wrap-reverse items-center gap-2">{buttons}</div> : <DialogFooter>{buttons}</DialogFooter>}
    </>
  );
}

function PasteDialog() {
  const cancel = useRef<HTMLButtonElement>(null);
  const ask = pasteAsk;
  return (
    <Dialog open={!!ask} onOpenChange={(open) => !open && answerPaste(false)}>
      <DialogContent className="sm:max-w-xl" initialFocus={cancel} finalFocus={false}>
        <DialogHeader>
          <DialogTitle>{ask ? t.term.paste.title(ask.lines) : ""}</DialogTitle>
          <DialogDescription>{t.term.paste.text}</DialogDescription>
        </DialogHeader>
        {/* F153-A11Y-08: the text whole, reachable and scrollable from the keyboard. */}
        <pre tabIndex={0} className="max-h-64 overflow-auto rounded-md border bg-muted p-3 font-mono text-body-sm whitespace-pre-wrap break-all">
          {ask?.text}
        </pre>
        <DialogFooter>
          <Button ref={cancel} variant="outline" onClick={() => answerPaste(false)}>
            {t.term.paste.cancel}
          </Button>
          <Button onClick={() => answerPaste(true)}>{t.term.paste.paste}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** One terminal's surface: its xterm element moves here when the view shows it. */
function Surface({ session, visible, isWide }: { session: Session; visible: boolean; isWide: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const wasWide = useRef(isWide);
  useEffect(() => {
    const el = host.current!;
    session.attach(el);
    const observer = new ResizeObserver(() => session.fitSoon());
    observer.observe(el);
    return () => observer.disconnect();
  }, [session]);
  useEffect(() => {
    // F177-R7: past 1024 px the terminals unfold by themselves; with the focus, what is being written to Claude would go to the shell.
    if (visible) session.shown(wasWide.current === isWide);
    wasWide.current = isWide;
  }, [visible, session, isWide]);
  // SEC-154-08: once clicked, the code of a framed app or prototype can take the focus by itself and read what is typed
  // here, so the terminal takes it back. With the pointer in a frame the page has nothing hovered, or still what it crossed
  // last, the studio or the handle: then it may be the user's click, and the focus stays there. ponytail: a key pressed before the focus is back still goes to the frame, and
  // so do all with the pointer left there or out of the window; only loading the frame again would close that, and lose its state.
  const keepFocus = () =>
    setTimeout(() => {
      if (!(document.activeElement instanceof HTMLIFrameElement) || !document.querySelector("html:hover") || document.querySelector("[data-studio]:hover, [role=separator]:hover")) return;
      window.focus();
      session.term.focus();
    });
  // The padding stays outside the host: FitAddon measures the host's height, which with border-box would include it.
  return (
    <div hidden={!visible} onBlur={keepFocus} className="terminal-surface absolute inset-0 p-2">
      <div ref={host} className="h-full w-full" />
    </div>
  );
}

/**
 * At the limit (F168, A10): where the terminals are, with the way to each project. Not a disabled button with a tooltip,
 * which a touch does not open (F168-A11Y-01). Those of a «New project» given up have no Dev Room: they are closed here.
 */
function TerminalLimit({ project, children }: { project: string; children: ReactNode }) {
  const { panel } = usePanelContext();
  const draft = useDraft();
  const preparing = inGuide(draft);
  const places = [...new Set(sessions.filter((s) => s.phase !== "closed").map(placeOf))].map((id) => ({
    id,
    n: openIn(id),
    name: id === "" ? t.steps.title : (panel?.projects.find((p) => p.id === id)?.name ?? inPlace(id)[0]!.target.projectName),
  }));
  const row = "flex min-h-9 items-center justify-between gap-3 rounded-md px-2 text-body-md";
  return (
    <Popover>
      <PopoverTrigger render={<Button size="sm" />}>{children}</PopoverTrigger>
      <PopoverContent align="end" className="w-72 gap-2" aria-labelledby="term-limit" aria-describedby="term-limit-help">
        <p id="term-limit" className="font-medium">
          {t.term.limit(MAX_TERMINALS)}
        </p>
        <p id="term-limit-help" className="text-body-sm text-muted-foreground">
          {t.term.limitHelp}
        </p>
        <ul className="flex flex-col">
          {places.map(({ id, name, n }) => {
            const count = (
              <span className="shrink-0 font-mono text-body-sm text-muted-foreground">
                <span aria-hidden>{n}</span>
                <span className="sr-only">, {t.term.count(n)}</span>
              </span>
            );
            const label = <span className="truncate">{name}</span>;
            return (
              <li key={id}>
                {id === project ? (
                  <span className={row}>
                    {label}
                    {count}
                  </span>
                ) : id === "" && !preparing ? (
                  <span className={row}>
                    {label}
                    <Button size="sm" variant="outline" onClick={() => inPlace("").forEach(closeSession)}>
                      {t.term.closeCount(n)}
                    </Button>
                  </span>
                ) : (
                  <a href={id === "" ? href("workspace", "add", { tab: begunTab(draft) }) : href("devroom", "", { project: id })} className={cn(row, "no-underline outline-none hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring")}>
                    {label}
                    {count}
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/** «+ New terminal», in the project shown (F168): a click opens the default shell; the arrow, with two shells or more, chooses it. */
function NewTerminal({ disabled }: { disabled: boolean }) {
  const { panel, project, adding } = usePanelContext();
  const current = adding ? { id: null, name: t.steps.title } : panel?.projects.find((p) => p.id === project && !p.missing);
  const [open, setOpen] = useState(false);
  const [shell, setShell] = useState("");
  const off = disabled || !current;
  const go = (id?: string) => {
    if (current) void openTerminal({ project: current.id, projectName: current.name, ...(id ? { shell: id } : {}) });
  };
  const label = (
    <>
      <PlusIcon aria-hidden />
      <span className="max-sm:sr-only">{t.term.newTerminal}</span>
    </>
  );
  if (!off && opened() >= MAX_TERMINALS) return <TerminalLimit project={project}>{label}</TerminalLimit>;
  const choice = shells && shells.length > 1 ? shells : null;
  return (
    <div className="flex shrink-0">
      <Button size="sm" disabled={off} onClick={() => go()} className={cn(choice && "rounded-r-none")}>
        {label}
      </Button>
      {choice && (
        <Popover
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (next) setShell(choice[0]!.id);
          }}
        >
          <PopoverTrigger render={<Button size="sm" disabled={off} aria-label={t.term.choose} className="rounded-l-none border-l border-primary-foreground/20 px-2" />}>
            <ChevronDownIcon aria-hidden />
          </PopoverTrigger>
          <PopoverContent align="end" className="w-60 gap-4">
            <fieldset className="flex flex-col gap-2">
              <legend className="eyebrow mb-2">{t.term.shell}</legend>
              <RadioGroup value={shell} onValueChange={(v) => setShell(String(v))}>
                {choice.map((s, i) => (
                  <Label key={s.id} className="flex items-center gap-2 font-normal">
                    <RadioGroupItem value={s.id} />
                    <span>
                      {s.name}
                      {i === 0 && <span className="text-muted-foreground"> {t.term.defaultShell}</span>}
                    </span>
                  </Label>
                ))}
              </RadioGroup>
            </fieldset>
            <Button
              onClick={() => {
                setOpen(false);
                go(shell);
              }}
            >
              {t.term.open}
            </Button>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}

/** The tabs (F153-A11Y-06): arrows move between them, × closes, the state written in the name. */
function Tabs({ mine, active }: { mine: readonly Session[]; active: number | undefined }) {
  const move = (e: ReactKeyboardEvent, at: number) => {
    const to = e.key === "ArrowRight" ? at + 1 : e.key === "ArrowLeft" ? at - 1 : e.key === "Home" ? 0 : e.key === "End" ? mine.length - 1 : null;
    if (to === null || !mine.length) return;
    e.preventDefault();
    const s = mine[(to + mine.length) % mine.length]!;
    select(s);
    document.querySelector<HTMLElement>(`[data-term-tab="${s.key}"]`)?.focus();
  };
  return (
    <div className="relative flex min-w-0 flex-1 gap-1 overflow-x-auto">
      {/* A tablist holds only tabs: it owns them from here, the × buttons stay out of it. */}
      <div role="tablist" aria-label={t.term.tabs} aria-owns={mine.map((s) => `term-tab-${s.key}`).join(" ") || undefined} className="absolute" />
      {mine.map((s, i) => {
        const selected = s.key === active;
        return (
          <div key={s.key} className={cn("flex shrink-0 items-center rounded-md border", selected ? "border-border bg-secondary" : "border-transparent")}>
            <button
              type="button"
              role="tab"
              id={`term-tab-${s.key}`}
              data-term-tab={s.key}
              aria-selected={selected}
              aria-controls={`term-panel-${s.key}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => select(s)}
              onKeyDown={(e) => move(e, i)}
              className="flex h-8 items-center gap-1.5 rounded-l-md px-2 text-body-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <SquareTerminalIcon aria-hidden className="size-3.5 text-muted-foreground" />
              <span className={cn(s.phase === "closed" && "text-muted-foreground line-through")}>{s.label}</span>
              {s.phase === "closed" && <span className="sr-only">{s.code !== null ? `, ${t.term.closed(s.code)}` : `, ${s.note}`}</span>}
            </button>
            <button
              type="button"
              aria-label={t.term.close(s.label)}
              onClick={() => closeSession(s)}
              className="grid size-8 place-items-center rounded-r-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <XIcon aria-hidden className="size-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** A state of the view without terminals (§6): what it is and what to do. */
function State({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <Alert>
      <SquareTerminalIcon aria-hidden />
      <AlertTitle>{title}</AlertTitle>
      {children && <AlertDescription className="flex flex-col items-start gap-3">{children}</AlertDescription>}
    </Alert>
  );
}

const CONFIGURE = "/mcp__aigentrica__configure";

/**
 * The terminals themselves: tabs, the one in view, the way out; `empty`, what the empty area says and offers; `tools`, at the
 * end of the tabs' bar. `folded`: the bar alone, for the Dev Room below 1024 px; what is under it stays mounted.
 */
function TerminalPane({ blocked, empty, tools, isWide = true, folded = false, className = "min-h-0" }: { blocked: boolean; isWide?: boolean; empty?: ReactNode; tools?: ReactNode; folded?: boolean; className?: string }) {
  const prefs = usePrefs();
  const { panel, project } = usePanelContext();
  const mine = inPlace(project);
  const shown = active.get(project);
  const current = mine.find((s) => s.key === shown);
  return (
    <>
      <div className="flex items-center gap-2 border-b p-1.5">
        <Tabs mine={mine} active={shown} />
        <NewTerminal disabled={blocked} />
        {tools}
      </div>
      <div hidden={folded} className={cn("relative flex-1 bg-[#0b0d14]", className)}>
        {mine.length === 0 && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center">
            <div className="flex flex-col items-center gap-1">
              <p className="text-body-md text-neutral-200">{t.term.emptyTitle}</p>
              {empty ?? <p className="text-body-sm text-neutral-400">{t.term.emptyText(panel?.current?.name ?? "")}</p>}
            </div>
          </div>
        )}
        {mine.map((s) => (
          <div key={s.key} id={`term-panel-${s.key}`} role="tabpanel" aria-labelledby={`term-tab-${s.key}`} hidden={s.key !== shown} className="absolute inset-0">
            <Surface session={s} visible={s.key === shown && !folded} isWide={isWide} />
            {s.phase === "starting" && (
              <p role="status" className="absolute top-2 right-3 z-10 flex items-center gap-2 text-body-sm text-neutral-400">
                <Spinner aria-hidden />
                {t.term.starting}
              </p>
            )}
          </div>
        ))}
        {current?.phase === "closed" && (
          <div className="absolute inset-x-0 bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-black/70 px-3 py-2 text-body-sm text-neutral-200">
            <span role="status">{current.code !== null ? t.term.closed(current.code) : current.note}</span>
            <Button size="sm" variant="secondary" disabled={opened() >= MAX_TERMINALS} onClick={() => reopen(current)}>
              {t.term.reopen}
            </Button>
          </div>
        )}
      </div>
      {!folded && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t px-3 py-1.5 text-body-sm text-muted-foreground">
          <span>{t.term.leave}</span>
          <Label className="flex items-center gap-2 font-normal">
            <Switch checked={prefs.screenReader} onCheckedChange={(on) => setScreenReader(on)} />
            {t.term.screenReader}
          </Label>
        </div>
      )}
    </>
  );
}

/** Why the panel gives no terminals, or null; `extra`, a line under it. What the conversation needs too (SEC-177-01). */
function panelState(extra?: ReactNode): ReactNode {
  if (status === undefined)
    return (
      <p role="status" className="flex items-center gap-2 text-body-sm text-muted-foreground">
        <Spinner aria-hidden />
        {t.term.checking}
      </p>
    );
  if (status === null) return <State title={t.term.noAnswer}>{t.term.retrying}</State>;
  if (status.off)
    return (
      <State title={t.term.off}>
        <p>{t.term.offHow}</p>
        <CopyButton text={CONFIGURE} label={t.term.copyCommand} />
        {extra}
      </State>
    );
  return status.supported ? null : <State title={t.term.linux}>{extra}</State>;
}
/** The same, or that this browser cannot draw them. Shared by the Dev Room and «New project». */
const terminalState = (extra?: ReactNode): ReactNode => panelState(extra) ?? (webgl ? null : <State title={t.term.noWebgl}>{extra}</State>);

/** The terminals beside the steps of «New project» (F161-07), or why there are none and what to do with the commands. */
export function NewProjectTerminals() {
  useTerms();
  const none = terminalState(<p>{t.steps.noTerminal}</p>);
  if (none || !status || status.off) return <div className="p-4">{none}</div>;
  return (
    <div className="flex flex-1 flex-col">
      {status.blocked && (
        <div className="p-3">
          <State title={t.term.pair.blocked} />
        </div>
      )}
      <TerminalPane
        blocked={status.blocked}
        // A11Y-161-10: with a long strip above, or at 400%, the view scrolls and the terminal keeps its height.
        className="min-h-44"
        empty={
          <>
            <p className="text-body-sm text-neutral-400">{t.steps.home}</p>
            <Button size="sm" variant="secondary" className="mt-2" disabled={status.blocked} onClick={() => openNewProject()}>
              {t.steps.openTerminal}
            </Button>
          </>
        }
      />
    </div>
  );
}

/** The pairing in the conversation's place, before anything can be read. Its window opens when asked: three unused codes block it. */
function PairHere() {
  const input = useRef<HTMLInputElement>(null);
  const here = pairing && pairFor === "devroom" ? pairing : null;
  const since = here?.since;
  useEffect(() => {
    if (since) input.current?.focus();
  }, [since]);
  // Left half way, it does not come back as a dialog.
  useEffect(() => () => void (pairing && pairFor === "devroom" && cancelPairing()), []);
  return (
    <Notice icon={MonitorCheckIcon} title={t.term.pair.title}>
      <p className="text-muted-foreground">{t.devroom.conv.pairText}</p>
      {here ? (
        <PairForm key={here.since} input={input} inline />
      ) : (
        <Button className="self-start" onClick={() => void startPairing(focusConversation, "devroom")}>
          {t.devroom.conv.pairStart}
        </Button>
      )}
    </Notice>
  );
}

const lostPairing = () => void refreshStatus();

/** The open terminal of the project with this id. */
function openHere(project: string, id: string): Session | undefined {
  const session = byId(id);
  return session?.phase === "open" && placeOf(session) === project ? session : undefined;
}

/** The session chosen in the conversation brings its terminal in view; the focus stays where it is (F177-R12). */
function showTerminal(project: string, id: string): void {
  const session = openHere(project, id);
  if (!session || active.get(project) === session.key) return;
  session.hush();
  select(session);
}

/** F177-15: gives the focus to a terminal of the project, by its id, after pasting `text` if there is one; whether it was pasted. */
function goToTerminal(project: string, id: string, unfold?: () => void): GoTo | undefined {
  const session = openHere(project, id);
  if (!session) return undefined;
  return (text) => {
    // Ended while the text was being copied: the focus stays in the page.
    if (session.phase !== "open") return false;
    const pasted = text !== undefined && session.pasteBlock(text);
    // Not pasted, the box copies first and then comes back here.
    if (text !== undefined && !pasted) return false;
    flushSync(() => {
      select(session);
      unfold?.();
    });
    session.term.focus();
    return pasted;
  };
}

/** The area above the terminals (F177-10): the conversation, or why it is not there. `unfold`: opens the terminals, below 1024 px. */
function ConversationArea({ unfold }: { unfold?: () => void }) {
  const { panel, project } = usePanelContext();
  const none = panelState(<p>{t.devroom.conv.unavailable}</p>);
  const name = panel?.current?.name ?? "";
  if (!none && status && !status.off && status.paired)
    return <DevConversation project={project} name={name} lost={lostPairing} openTerminal={webgl && !status.blocked ? () => void openTerminal({ project, projectName: name }) : undefined} goTo={(id) => goToTerminal(project, id, unfold)} show={(id) => showTerminal(project, id)} />;
  return (
    <>
      <ConversationBar />
      {none ? <div className="p-4">{none}</div> : <PairHere />}
    </>
  );
}

/** The size of an element, followed. */
function useSize(ref: RefObject<HTMLElement | null>): { width: number; height: number } {
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight });
  useEffect(() => {
    const el = ref.current!;
    const observer = new ResizeObserver(() => setSize({ width: el.clientWidth, height: el.clientHeight }));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

function PaneButton({ label, icon: Icon, expanded, wide = false, onClick }: { label: string; icon: typeof XIcon; expanded?: boolean | undefined; wide?: boolean; onClick: () => void }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant={wide ? "outline" : "ghost"} size="sm" className="shrink-0 px-2" aria-label={label} aria-expanded={expanded} onClick={onClick} />}>
        <Icon aria-hidden />
        {/* The words where they fit: at 320 px the icon alone (A9). */}
        {wide && <span className="max-sm:hidden">{label}</span>}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/** A size of the Dev Room's areas: what is being dragged, else the saved one, within `range`. */
function useAreaSize(pref: "termHeight" | "devroomColumn" | "devroomFiles", range: Range) {
  const saved = usePrefs()[pref];
  const [drag, setDrag] = useState<number>();
  return {
    value: sizeIn(drag ?? saved, range),
    range,
    onChange: setDrag,
    onCommit: (v: number | null) => {
      setDrag(undefined);
      setPrefs({ [pref]: v });
    },
  };
}

/** The questions and the decisions at full height, beside the rest, with the handle that sizes them; `room`, the Dev Room's width. */
function SideColumn({ room, files, conversation }: { room: number; files: number; conversation: number }) {
  const size = useAreaSize("devroomColumn", columnRange(room, files, conversation));
  return (
    <>
      <ResizeHandle axis="x" label={t.devroom.columnResize} dir={-1} {...size} />
      <aside aria-label={[t.devroom.questions, t.devroom.decisions].join(", ")} className="flex min-h-0 shrink-0 flex-col bg-sidebar" style={{ width: size.value }}>
        <WithFile>
          <DevRoomTabs />
        </WithFile>
      </aside>
    </>
  );
}

const roomy = () => window.matchMedia("(min-width: 1280px)");
const subscribeRoomy = (listener: () => void) => {
  const query = roomy();
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};

/** The files column from 1024 px: from 1280 open unless the user closed it, below closed until asked, and not remembered. */
function useFilesColumn(room: number) {
  const isRoomy = useSyncExternalStore(subscribeRoomy, () => roomy().matches);
  const { devroomFilesClosed } = usePrefs();
  const [asked, setAsked] = useState(false);
  const open = isRoomy ? !devroomFilesClosed : asked;
  const conversation = isRoomy ? CONVERSATION.width : CONVERSATION.narrow;
  const size = useAreaSize("devroomFiles", filesRange(room, conversation));
  const set = (on: boolean) => {
    flushSync(() => (isRoomy ? setPrefs({ devroomFilesClosed: !on }) : setAsked(on)));
    document.getElementById(on ? FILE_SEARCH : SHOW_FILES)?.focus();
  };
  return { open, size, set, width: open ? size.value : 0, conversation: open ? conversation : CONVERSATION.width };
}

/** The conversation above the terminals, with the files beside it from 1024 px. */
function TopArea({ files }: { files: ReturnType<typeof useFilesColumn> }) {
  return (
    <ShowFiles.Provider value={files.open ? null : () => files.set(true)}>
      {files.open && (
        <>
          <div className="flex min-h-0 shrink-0 flex-col bg-sidebar" style={{ width: files.size.value }}>
            <DevFiles onClose={() => files.set(false)} />
          </div>
          <ResizeHandle axis="x" label={t.devroom.files.resize} dir={1} {...files.size} />
        </>
      )}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <ConversationArea />
      </div>
    </ShowFiles.Provider>
  );
}

/** The terminals under the conversation, or in its place when `full`; below 1024 px, not `full`, their bar alone. */
function TerminalArea({ isWide, room, blocked, full, setFull }: { isWide: boolean; room: number; blocked: boolean; full: boolean; setFull: (on: boolean) => void }) {
  const size = useAreaSize("termHeight", termRange(room));
  const split = isWide && !full;
  const [label, icon] = full ? [t.devroom.termRestore, Minimize2Icon] : isWide ? [t.devroom.termMax, Maximize2Icon] : [t.devroom.termOpen, ChevronUpIcon];
  return (
    <>
      {split && <ResizeHandle axis="y" label={t.devroom.termResize} dir={-1} {...size} />}
      <div key="terminals" className={cn("flex flex-col", full ? "flex-1" : "shrink-0", isWide ? "min-h-0" : "shrink-0", !isWide && !full && "border-t")} style={split ? { height: size.value } : undefined}>
        <TerminalPane blocked={blocked} isWide={isWide} folded={!isWide && !full} className={isWide ? "min-h-0" : "min-h-44"} tools={<PaneButton label={label} icon={icon} expanded={isWide ? undefined : full} wide={full} onClick={() => setFull(!full)} />} />
      </div>
    </>
  );
}

/** Whether the terminals are maximised: from 1024 px a preference; below, until the view changes, and by itself for a new terminal. */
function useFull(isWide: boolean, mine: number): [boolean, (on: boolean) => void] {
  const { termMax } = usePrefs();
  const [fold, setFold] = useState({ open: false, mine });
  if (fold.mine !== mine) setFold({ open: mine > fold.mine || (fold.open && mine > 0), mine });
  return isWide ? [termMax, (on) => setPrefs({ termMax: on })] : [fold.open, (on) => setFold({ open: on, mine })];
}

/**
 * The Dev Room (F153-07, F177-10): from 1024 px the conversation with Claude above the terminals, and the questions at full
 * height beside them (F154), with handles between them; maximised, the terminals take the conversation's place. Below, one
 * area at a time in tabs, and the terminals are a row at the bottom that opens over them, under the strip of questions and
 * revisions. The studio and the last view open over it; its header is in the page's top bar (F177, devroom-header.tsx). It
 * fills the height the page leaves (App.tsx), so a banner above shrinks the areas instead of pushing the terminals' bar out.
 */
export function DevRoom() {
  useTerms();
  const isWide = useWide();
  const { project } = usePanelContext();
  const room = useRef<HTMLDivElement>(null);
  const { width, height } = useSize(room);
  const mine = inPlace(project).length;
  const [asked, setFull] = useFull(isWide, mine);
  const ready = status && !status.off && status.supported ? status : null;
  // Before the pairing there is nothing to open, unless there are terminals from before it was lost.
  const pane = !!ready && webgl && (ready.paired || mine > 0);
  const full = pane && asked;
  const files = useFilesColumn(width);
  return (
    <>
      <h1 id="view-title" tabIndex={-1} className="sr-only">
        {t.views.devroom}
      </h1>
      <DevRoomAnnouncer />
      <ResumeNewProject className="border-b px-3 py-1.5" />
      {ready?.blocked && (
        <div className="p-3">
          <State title={t.term.pair.blocked} />
        </div>
      )}
      {/* #125: below 1024 px, on a low window (200% zoom) with a question open, the view scrolls and the terminal keeps its height. */}
      <FilesProvider project={project} paired={!!ready?.paired} lost={lostPairing} fallback={focusConversation}>
      <div ref={room} className={cn("flex min-w-0 flex-1", isWide ? "min-h-80 overflow-hidden" : "min-h-0 flex-col overflow-y-auto")}>
        <section aria-label={t.views.devroom} className={cn("flex min-w-0 flex-1 flex-col bg-card", isWide ? "overflow-hidden" : full ? "shrink-0" : "min-h-56")}>
          {/* Hidden, not taken away: the conversation keeps its place while the terminals are maximised. */}
          <div className={cn("flex flex-1", isWide ? "min-h-0" : "min-h-44 flex-col", full && "hidden")}>
            {isWide ? (
              <TopArea files={files} />
            ) : (
              <WithFile>
                <DevRoomTabs files={<DevFiles />} conversation={<ConversationArea unfold={() => setFull(true)} />} />
              </WithFile>
            )}
          </div>
          {!isWide && full && <DevRoomStrip />}
          {pane && <TerminalArea isWide={isWide} room={height} blocked={ready.blocked} full={full} setFull={setFull} />}
          {ready && !pane && (webgl ? <p className="shrink-0 border-t px-3 py-2 text-body-sm text-muted-foreground">{t.devroom.conv.afterPairing}</p> : <div className="shrink-0 border-t p-3">{terminalState()}</div>)}
        </section>
        {isWide && <SideColumn room={width} files={files.width} conversation={files.conversation} />}
      </div>
      </FilesProvider>
      <StudioSheet />
      <LastViewSheet />
    </>
  );
}
