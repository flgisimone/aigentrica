// F153-07: the terminals of the page (f153-design.md §2, §4, §5, §6; f153-architettura.md §3). The sessions live in this
// module, not in a view: changing view keeps them running and their screen as it was; closing or reloading the page closes
// them (the shared connection ends those of a page that is gone, F158-09; the server all of them, 5 s after the last page).
// The page carries keys and text and nothing else:
// it never writes in a terminal by itself (requirements of plan/153).
import type { FitAddon } from "@xterm/addon-fit";
import type { Terminal } from "@xterm/xterm";
import { ChevronDownIcon, Maximize2Icon, Minimize2Icon, PlusIcon, SquareTerminalIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from "react";
import { CopyButton } from "@/components/common";
import { DevRoomAnnouncer, DevRoomStrip, EmbeddedStudio, QuestionsColumn, StudioSheet } from "@/components/devroom";
import { usePanelContext } from "@/components/panel-context";
import { ResumeNewProject } from "@/components/resume-new-project";
import { AppBrief } from "@/components/studio/app";
import { StudioButton } from "@/components/studio/bar";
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
import { onHub, openTerm } from "@/lib/hub-client";
import { t } from "@/lib/i18n";
import { currentPrefs, setPrefs, usePrefs } from "@/lib/prefs";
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
  target: Target;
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
let active: number | null = null;
let nextKey = 1;
/** undefined while it is read; null if the panel did not answer. */
let status: TermStatus | null | undefined;
let shells: TermShell[] | null = null;
let pairing: PairState | null = null;
let pasteAsk: PasteAsk | null = null;
/** F153-09: the terminal asked for before the notice of the first terminal was read (f153-design.md §4). */
let warning: Target | null = null;
/** The terminal to open once the notice has closed. */
let agreed: Target | null = null;
const webgl = hasWebgl();

type Xterm = typeof import("@/lib/xterm");
let xterm: Xterm | null = null;

const byId = (id: string) => sessions.find((s) => s.id === id);
const opened = () => sessions.filter((s) => s.phase !== "closed").length;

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

  constructor(target: Target, shell: TermShell) {
    this.target = target;
    this.shell = shell;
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
    return `${this.shell.name} · ${this.target.projectName}`;
  }

  private quiet: boolean;
  /** The view shows it: the keys go to it, but the first time after «Continue» (UX-161-05). */
  shown(): void {
    this.fitSoon();
    if (this.phase !== "closed" && !this.quiet) this.term.focus();
    this.quiet = false;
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
  active = session.key;
  changed();
}

const newProjectSession = () => sessions.findLast((s) => s.target.project === null && s.phase !== "closed");
/** The «New project» terminal (F161-07): the one already open, or a new one. Nothing is ever written in it. */
export function openNewProject(quiet = false): void {
  const open = newProjectSession();
  if (open) select(open.key);
  else void openTerminal({ project: null, projectName: t.steps.title, quiet });
}

function select(key: number): void {
  active = key;
  changed();
}

function closeSession(session: Session): void {
  const at = sessions.indexOf(session);
  if (at < 0) return;
  if (session.id && session.phase === "open") void termPost("close", { id: session.id });
  session.phase = "closed";
  sessions.splice(at, 1);
  session.dispose();
  if (active === session.key) active = (sessions[at] ?? sessions[at - 1])?.key ?? null;
  changed();
}

function reopen(session: Session): void {
  const at = sessions.indexOf(session);
  if (at < 0 || opened() >= MAX_TERMINALS) return;
  const fresh = new Session({ ...session.target, quiet: false }, session.shell);
  sessions.splice(at, 1, fresh);
  session.dispose();
  active = fresh.key;
  changed();
}

async function startPairing(target: Target): Promise<void> {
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
    await refreshStatus();
    return openTerminal(target);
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
/** F153-09: the terminals open in the page, for the sidebar's Dev Room item. */
export const useOpenTerminals = (): number => useSyncExternalStore(subscribe, opened);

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
  return (
    <Dialog open={!!pairing} onOpenChange={(open) => !open && cancelPairing()}>
      <DialogContent className="sm:max-w-md" initialFocus={input}>
        <DialogHeader>
          <DialogTitle>{t.term.pair.title}</DialogTitle>
          <DialogDescription>{t.term.pair.text}</DialogDescription>
        </DialogHeader>
        {/* A new code (since) starts the form again: empty field, no «can't see the window». */}
        <PairForm key={pairing?.since ?? 0} input={input} />
      </DialogContent>
    </Dialog>
  );
}

function PairForm({ input }: { input: RefObject<HTMLInputElement | null> }) {
  const [code, setCode] = useState("");
  const [late, setLate] = useState(false);
  const state = pairing;
  const since = state?.since;
  // UX-161-14: a new code makes a new form, and the field or the button that had the focus is gone.
  useEffect(() => input.current?.focus(), [input]);
  useEffect(() => {
    if (!since) return;
    const timer = setTimeout(() => setLate(true), 60_000);
    return () => clearTimeout(timer);
  }, [since]);
  const errorId = "term-pair-error";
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
            maxLength={6}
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
      <DialogFooter>
        <Button variant="ghost" disabled={state?.busy || state?.blocked} onClick={() => void askCode()}>
          {t.term.pair.again}
        </Button>
        <Button variant="outline" onClick={cancelPairing}>
          {t.term.pair.cancel}
        </Button>
        <Button type="submit" form="term-pair" disabled={!state || state.busy || state.blocked || code.length !== 6}>
          {state?.busy && <Spinner aria-hidden />}
          {t.term.pair.confirm}
        </Button>
      </DialogFooter>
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
function Surface({ session, visible }: { session: Session; visible: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current!;
    session.attach(el);
    const observer = new ResizeObserver(() => session.fitSoon());
    observer.observe(el);
    return () => observer.disconnect();
  }, [session]);
  useEffect(() => {
    if (visible) session.shown();
  }, [visible, session]);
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

/** «+ New terminal»: a click opens the default shell in the project in use; the arrow chooses project and shell. */
function NewTerminal({ disabled }: { disabled: boolean }) {
  const { panel, project, creating } = usePanelContext();
  // UX-161-03: during «New project» its terminal comes first, also with no project registered.
  const projects = [...(creating ? [{ id: "", name: t.steps.title }] : []), ...(panel?.projects ?? []).filter((p) => !p.missing)];
  const current = projects.find((p) => p.id === project) ?? projects[0];
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState({ project: "", shell: "" });
  const full = opened() >= MAX_TERMINALS;
  const off = disabled || full || !current;
  const go = (projectId: string, shellId?: string) => {
    const p = projects.find((x) => x.id === projectId);
    if (p) void openTerminal({ project: p.id || null, projectName: p.name, ...(shellId ? { shell: shellId } : {}) });
  };
  const button = (
    <Button size="sm" disabled={off} onClick={() => current && go(current.id)} className="rounded-r-none">
      <PlusIcon aria-hidden />
      {t.term.newTerminal}
    </Button>
  );
  return (
    <div className="flex shrink-0">
      {full ? (
        <Tooltip>
          <TooltipTrigger render={<span tabIndex={0} />}>{button}</TooltipTrigger>
          <TooltipContent>{t.term.limit}</TooltipContent>
        </Tooltip>
      ) : (
        button
      )}
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) setChoice({ project: current?.id ?? "", shell: shells?.[0]?.id ?? "" });
        }}
      >
        <PopoverTrigger render={<Button size="sm" disabled={off} aria-label={t.term.choose} className="rounded-l-none border-l border-primary-foreground/20 px-2" />}>
          <ChevronDownIcon aria-hidden />
        </PopoverTrigger>
        <PopoverContent align="end" className="w-72 gap-4">
          <fieldset className="flex flex-col gap-2">
            <legend className="eyebrow mb-2">{t.term.project}</legend>
            <RadioGroup value={choice.project} onValueChange={(v) => setChoice((c) => ({ ...c, project: String(v) }))} className="max-h-48 overflow-y-auto">
              {projects.map((p) => (
                <Label key={p.id} className="flex items-center gap-2 font-normal">
                  <RadioGroupItem value={p.id} />
                  <span className="truncate">{p.name}</span>
                </Label>
              ))}
            </RadioGroup>
          </fieldset>
          {shells && shells.length > 1 && (
            <fieldset className="flex flex-col gap-2">
              <legend className="eyebrow mb-2">{t.term.shell}</legend>
              <RadioGroup value={choice.shell} onValueChange={(v) => setChoice((c) => ({ ...c, shell: String(v) }))}>
                {shells.map((s, i) => (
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
          )}
          <Button
            onClick={() => {
              setOpen(false);
              go(choice.project, choice.shell || undefined);
            }}
          >
            {t.term.open}
          </Button>
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** The tabs (F153-A11Y-06): arrows move between them, × closes, the state written in the name. */
function Tabs() {
  const move = (e: ReactKeyboardEvent, at: number) => {
    const to = e.key === "ArrowRight" ? at + 1 : e.key === "ArrowLeft" ? at - 1 : e.key === "Home" ? 0 : e.key === "End" ? sessions.length - 1 : null;
    if (to === null || !sessions.length) return;
    e.preventDefault();
    const s = sessions[(to + sessions.length) % sessions.length]!;
    select(s.key);
    document.querySelector<HTMLElement>(`[data-term-tab="${s.key}"]`)?.focus();
  };
  return (
    <div className="relative flex min-w-0 flex-1 gap-1 overflow-x-auto">
      {/* A tablist holds only tabs: it owns them from here, the × buttons stay out of it. */}
      <div role="tablist" aria-label={t.term.tabs} aria-owns={sessions.map((s) => `term-tab-${s.key}`).join(" ") || undefined} className="absolute" />
      {sessions.map((s, i) => {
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
              onClick={() => select(s.key)}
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

/** F153-14: the terminals' height under the studio, in px; the studio keeps at least STUDIO_MIN. */
const TERM_DEFAULT = 320;
const TERM_MIN = 160;
const STUDIO_MIN = 200;
const HANDLE = 12;

/**
 * The handle between the studio and the terminals (WCAG 2.5.7, like the studio's columns): drag, arrows ±16, Shift ±64,
 * double click for the default. The height is remembered in this browser.
 */
function SplitHandle({ height, setHeight, box }: { height: number; setHeight: (h: number) => void; box: RefObject<HTMLElement | null> }) {
  const [start, setStart] = useState<{ y: number; height: number } | null>(null);
  // The view's height, followed: a lower window shrinks a saved height (the style in DevRoom), the value said here too.
  const [room, setRoom] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setRoom(el.clientHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [box]);
  const max = room ? Math.max(TERM_MIN, room - STUDIO_MIN - HANDLE) : Infinity;
  const clampTo = (h: number) => Math.round(Math.min(Math.max(h, TERM_MIN), max));
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={t.devroom.termResize}
      aria-valuenow={clampTo(height)}
      aria-valuemin={TERM_MIN}
      aria-valuemax={max === Infinity ? undefined : max}
      tabIndex={0}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        setStart({ y: e.clientY, height: clampTo(height) });
      }}
      onPointerMove={(e) => start && setHeight(clampTo(start.height + start.y - e.clientY))}
      onPointerUp={() => {
        setStart(null);
        setPrefs({ termHeight: height });
      }}
      onDoubleClick={() => {
        setHeight(TERM_DEFAULT);
        setPrefs({ termHeight: null });
      }}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 64 : 16;
        const delta = e.key === "ArrowUp" ? step : e.key === "ArrowDown" ? -step : 0;
        if (!delta) return;
        e.preventDefault();
        const next = clampTo(height + delta);
        setHeight(next);
        setPrefs({ termHeight: next });
      }}
      className="group relative z-10 flex h-3 shrink-0 cursor-row-resize touch-none items-center justify-center border-t bg-sidebar outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <span className="h-1 w-12 rounded-full bg-muted-foreground/40 transition-colors group-hover:bg-primary group-focus-visible:bg-ring" />
    </div>
  );
}

/** The terminals themselves: tabs, the one in view, the way out; `empty`, what the empty area says and offers. */
function TerminalPane({ blocked, tools, empty, className = "min-h-0" }: { blocked: boolean; tools?: ReactNode; empty?: ReactNode; className?: string }) {
  const prefs = usePrefs();
  const current = sessions.find((s) => s.key === active);
  return (
    <>
      <div className="flex items-center gap-2 border-b p-1.5">
        <Tabs />
        <NewTerminal disabled={blocked} />
        {tools}
      </div>
      <div className={cn("relative flex-1 bg-[#0b0d14]", className)}>
        {sessions.length === 0 && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center">
            <div className="flex flex-col items-center gap-1">
              <p className="text-body-md text-neutral-200">{t.term.emptyTitle}</p>
              {empty ?? <p className="text-body-sm text-neutral-400">{t.term.emptyText}</p>}
            </div>
          </div>
        )}
        {sessions.map((s) => (
          <div key={s.key} id={`term-panel-${s.key}`} role="tabpanel" aria-labelledby={`term-tab-${s.key}`} hidden={s.key !== active} className="absolute inset-0">
            <Surface session={s} visible={s.key === active} />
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
      <div className="flex flex-wrap items-center justify-between gap-3 border-t px-3 py-1.5 text-body-sm text-muted-foreground">
        <span>{t.term.leave}</span>
        <Label className="flex items-center gap-2 font-normal">
          <Switch checked={prefs.screenReader} onCheckedChange={(on) => setScreenReader(on)} />
          {t.term.screenReader}
        </Label>
      </div>
    </>
  );
}

/** Why there are no terminals here, or null; `extra`, a line under it. Shared by the Dev Room and «New project». */
function terminalState(extra?: ReactNode): ReactNode {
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
  return !status.supported || !webgl ? <State title={status.supported ? t.term.noWebgl : t.term.linux}>{extra}</State> : null;
}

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

/**
 * The Dev Room (F153-07, F153-09): header with «Design Studio», the strip of questions and revisions, the terminals and
 * their states; the studio opens over it. It fills the height the page leaves (App.tsx), so a banner above shrinks the
 * terminal instead of pushing its bottom bar out of the window.
 */
export function DevRoom() {
  useTerms();
  const prefs = usePrefs();
  const isWide = useWide();
  const box = useRef<HTMLElement>(null);
  const [height, setHeight] = useState(() => prefs.termHeight ?? TERM_DEFAULT);
  // F154: the row of the studio's bar, across both columns; the studio draws its bar there.
  const [barSlot, setBarSlot] = useState<HTMLDivElement | null>(null);
  // F153-14: the Dev Room fills the content area, without the view's header (the title stays for screen readers).
  const header = (
    <>
      <h1 id="view-title" tabIndex={-1} className="sr-only">
        {t.views.devroom}
      </h1>
      <DevRoomAnnouncer />
      <ResumeNewProject className="border-b px-3 py-1.5" />
    </>
  );
  const studio = <StudioSheet />;
  // From 1024 px two columns (F154, the user's choice 2026-12-24): on the left, 2/3, the studio above the terminals (with
  // «Design Studio» in its bar; not while the terminals are maximised), on the right, 1/3, the questions at full height.
  // Below 1024 px a bar with «Design Studio» and the strip (§7).
  const above = isWide && !prefs.termMax;
  const top = (
    <>
      {/* F154-04: without the canvas the app opens in the browser. */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5">
        <StudioButton size="sm" />
        <AppBrief />
      </div>
      <DevRoomStrip />
    </>
  );
  const state = (body: ReactNode) => (
    <>
      {header}
      {isWide ? (
        <>
          <div ref={setBarSlot} data-studio-bar className="shrink-0" />
          <div className="flex min-h-80 flex-1 overflow-hidden">
            <div className="flex min-w-0 flex-[2] flex-col overflow-hidden">
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden border-b">
                <EmbeddedStudio barSlot={barSlot} />
              </div>
              <div className="p-4">{body}</div>
            </div>
            <QuestionsColumn />
          </div>
        </>
      ) : (
        <>
          {top}
          <div className="p-4">{body}</div>
        </>
      )}
      {studio}
    </>
  );
  const none = terminalState();
  if (none || !status || status.off) return state(none);
  return (
    <>
      {header}
      {status.blocked && (
        <div className="p-3">
          <State title={t.term.pair.blocked} />
        </div>
      )}
      {above && <div ref={setBarSlot} data-studio-bar className="shrink-0" />}
      <div className="flex min-h-80 flex-1 overflow-hidden">
        <section ref={box} aria-label={t.views.devroom} className="flex min-w-0 flex-[2] flex-col overflow-hidden bg-card">
          {above && (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <EmbeddedStudio barSlot={barSlot} />
            </div>
          )}
          {!isWide && top}
          {above && <SplitHandle height={height} setHeight={setHeight} box={box} />}
          <div className={cn("flex min-h-0 flex-col", above ? "shrink-0" : "flex-1")} style={above ? /* a lower window shrinks a saved height: the studio keeps STUDIO_MIN above the handle */ { height, minHeight: TERM_MIN, maxHeight: `calc(100% - ${STUDIO_MIN + HANDLE}px)` } : undefined}>
            <TerminalPane
              blocked={status.blocked}
              tools={
                <>
                  {isWide && !above && (
                    <>
                      <AppBrief />
                      <StudioButton size="sm" />
                    </>
                  )}
                  {isWide && (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={prefs.termMax ? t.devroom.termRestore : t.devroom.termMax}
                            aria-pressed={prefs.termMax}
                            onClick={() => setPrefs({ termMax: !prefs.termMax })}
                          />
                        }
                      >
                        {prefs.termMax ? <Minimize2Icon aria-hidden /> : <Maximize2Icon aria-hidden />}
                      </TooltipTrigger>
                      <TooltipContent>{prefs.termMax ? t.devroom.termRestore : t.devroom.termMax}</TooltipContent>
                    </Tooltip>
                  )}
                </>
              }
            />
          </div>
        </section>
        {isWide && <QuestionsColumn />}
      </div>
      {studio}
    </>
  );
}
