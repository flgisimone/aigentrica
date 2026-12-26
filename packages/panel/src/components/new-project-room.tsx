// The Dev Room of «New project» (F161-07): the steps with the commands to copy, beside the terminals from 1024 px, in a
// strip above them below. The panel runs no command and writes none in a terminal; what it can check, the project in the
// registry, is the only step it marks as done (R-161-12). Design, states and texts: aigentrica-state docs/f161-design.md §3-§6.
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, CopyIcon, LockIcon, TriangleAlertIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { NewProject } from "../../../mcp/src/new-project.ts";
import { copyText, Inline } from "@/components/common";
import { DevRoomAnnouncer, DevRoomStrip } from "@/components/devroom";
import { Choices, HINT, OFF } from "@/components/form-parts";
import { usePanelContext } from "@/components/panel-context";
import { useWide } from "@/components/studio/columns";
import { NewProjectTerminals, openNewProject, useNewProjectTerminal } from "@/components/terminals";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { post } from "@/lib/api";
import { t } from "@/lib/i18n";
import { commandParts, previewPath, requestOf, stepsOf, type CommandKey, type NewProjectForm } from "@/lib/new-project";
import { markCopied, prepare, takeArrival, usePreparation } from "@/lib/preparation";
import { href, navigate } from "@/lib/route";
import { isMac } from "@/lib/terminal";
import { cn } from "@/lib/utils";

type Shell = NewProject["shell"];

/** What the parts below read. */
interface Room {
  form: NewProjectForm;
  answer: NewProject | null;
  /** The project is in the registry. */
  created: boolean;
  /** Why the last request gave nothing. */
  problem: string;
  /** Asks the server again. */
  ask: () => void;
  pickShell: (shell: Shell) => void;
  /** The shell of the «New project» terminal, if one is open. */
  terminal: { id: string; name: string } | null;
  say: (text: string) => void;
}

const PUSH = 50;
/** One polite live region for the room: said again also when the text is the same (A11Y-161-08). */
function useSay(): [string, (text: string) => void] {
  const [said, setSaid] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const say = useCallback((text: string) => {
    setSaid("");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaid(text), PUSH);
  }, []);
  return [said, say];
}

/** Path, state and commands, asked of the server at the opening, when the shell changes and when the project is there. */
function useSteps(form: NewProjectForm, say: (text: string) => void): Omit<Room, "form" | "say"> {
  const { panel } = usePanelContext();
  const { shell: terminal } = useNewProjectTerminal();
  const [answer, setAnswer] = useState<NewProject | null>(null);
  const [problem, setProblem] = useState("");
  const [picked, pickShell] = useState<Shell | null>(null);
  // SEC-161-07: the commands are for the shell of the terminal open here, until the user chooses another.
  const shell = picked ?? (terminal && answer?.shells.find((s) => s.terminals.includes(terminal.id))?.id) ?? answer?.shell;
  const registered = !!answer && !!panel?.projects.some((p) => p.id === answer.id);
  const latest = useRef<{ n: number; answer: NewProject | null }>({ n: 0, answer: null });

  const ask = useCallback(async () => {
    const n = ++latest.current.n;
    const reply = await post("/api/new-project", { ...requestOf(form), shell, project: undefined });
    if (n !== latest.current.n) return;
    if (reply.status !== 200 || !reply.json) {
      const errors = reply.status === 422 ? Object.values((reply.json as { errors: Record<string, string> }).errors).join(" ") : "";
      return setProblem(errors || (reply.status !== 200 && reply.text) || t.steps.noAnswer);
    }
    const next = reply.json as NewProject;
    const before = latest.current.answer;
    latest.current.answer = next;
    setProblem("");
    setAnswer(next);
    if (!before) return;
    const news = [before.state !== "registered" && next.state === "registered" && t.steps.saidCreated(form.name), before.repo !== "ready" && next.repo === "ready" && t.steps.saidGitHub].filter(Boolean);
    if (news.length > 0) say(news.join(" "));
  }, [form, shell, say]);

  // Not at every answer: only when what was asked is not what is needed any more.
  const stale = !answer || answer.shell !== shell || (registered && answer.state !== "registered");
  useEffect(() => {
    if (stale) queueMicrotask(() => void ask());
  }, [stale, ask]);

  return { answer, created: registered || answer?.state === "registered", problem, ask: () => void ask(), pickShell, terminal };
}

/** A command whole, as it is copied (SEC-161-11): it wraps between its arguments, not inside an option. */
function CommandLine({ line, target }: { line: string; target: React.Ref<HTMLElement> }) {
  return (
    <code ref={target} className="block rounded-md border bg-background px-2.5 py-2 font-mono text-mono-sm whitespace-pre-wrap">
      {commandParts(line).map((part, i) => (
        <span key={i}>
          {i > 0 && " "}
          <span className={part.startsWith("-") ? "whitespace-nowrap" : "wrap-anywhere"}>{part}</span>
        </span>
      ))}
    </code>
  );
}

function CopyCommand({ k, line, room }: { k: CommandKey; line: string; room: Room }) {
  const s = t.steps;
  const code = useRef<HTMLElement>(null);
  const [failed, setFailed] = useState(false);
  const label = s.commands[k];
  const failure = s.copyFailed(isMac() ? "Cmd+C" : "Ctrl+C");
  const copy = async () => {
    const done = await copyText(line);
    setFailed(!done);
    if (done) markCopied(k);
    // SEC-161-08: the clipboard still has what it had: the command is ready for the keys.
    else if (code.current) window.getSelection()?.selectAllChildren(code.current);
    room.say(done ? s.saidCopied(label) : failure);
  };
  return (
    <div className="flex flex-col items-stretch gap-2">
      <CommandLine line={line} target={code} />
      {failed && <p className="text-body-sm text-destructive">{failure}</p>}
      <Button variant="outline" size="sm" aria-label={s.copyName(label)} onClick={() => void copy()} className="self-start">
        <CopyIcon aria-hidden />
        {t.copy}
      </Button>
    </div>
  );
}

function Sign({ children, icon, tone }: { children: ReactNode; icon?: ReactNode; tone?: "ok" | "warn" }) {
  return (
    <Badge variant="outline" className={cn("transition-opacity duration-(--duration-enter) starting:opacity-0", tone === "ok" && "border-ok/50 text-ok", tone === "warn" && "border-warn/50 text-warn")}>
      {icon}
      {children}
    </Badge>
  );
}

function Copied({ k }: { k: CommandKey }) {
  const { copied } = usePreparation();
  return copied.includes(k) ? (
    <Sign tone="ok" icon={<CheckIcon aria-hidden />}>
      {t.copied}
    </Sign>
  ) : null;
}

/** «Private» or «Public» of the repository a group is about, outside the command (SEC-161-11); the state's is always private. */
function Visibility({ group, form }: { group: number; form: NewProjectForm }) {
  if (group === 0) return null;
  if (group === 1 && form.visibility === "public") return <Sign tone="warn">{t.newProject.public}</Sign>;
  return <Sign icon={<LockIcon aria-hidden />}>{t.newProject.private}</Sign>;
}

function PublicWarning() {
  return (
    <Alert role="note" className="border-warn/50">
      <TriangleAlertIcon aria-hidden className="text-warn" />
      <AlertTitle>{t.newProject.publicTitle}</AlertTitle>
      <AlertDescription>{t.newProject.publicText}</AlertDescription>
    </Alert>
  );
}

/** What to know before a command. */
function Before({ k, form }: { k: CommandKey; form: NewProjectForm }) {
  const s = t.steps;
  if (k !== "repo") return null;
  return (
    <>
      {form.visibility === "public" && <PublicWarning />}
      <p className={HINT}>
        <Inline text={s.gh} />{" "}
        <a href="https://cli.github.com" target="_blank" rel="noreferrer" className="underline underline-offset-3">
          {s.installGh}
          <span className="sr-only"> {t.app.newTab}</span>
        </a>
      </p>
    </>
  );
}

/** What to know after it. */
function After({ k, form }: { k: CommandKey; form: NewProjectForm }) {
  const s = t.steps;
  if (k === "create") return <p className={HINT}>{s.waitingHelp}</p>;
  if (k === "link") return <p className={HINT}>{s.token}</p>;
  if (k !== "main") return null;
  return (
    <>
      <p className={HINT}>
        {s.order} <Inline text={s.password} />
      </p>
      {form.visibility === "private" && <p className={HINT}>{s.checks}</p>}
    </>
  );
}

function CommandStep({ k, line, room }: { k: CommandKey; line: string; room: Room }) {
  return (
    <>
      <Before k={k} form={room.form} />
      <CopyCommand k={k} line={line} room={room} />
      <After k={k} form={room.form} />
    </>
  );
}

function Recheck({ room }: { room: Room }) {
  return (
    <Button variant="outline" size="sm" className="self-start" onClick={room.ask}>
      {t.steps.recheck}
    </Button>
  );
}

/** A group without commands: why, and what can be done about it. */
function NoCommands({ group, room }: { group: number; room: Room }) {
  const s = t.steps;
  const { openAddProject } = usePanelContext();
  const { answer, created } = room;
  if (!answer) return null;
  if (group === 0 && created) return null;
  if (answer.refused) return <p className="text-body-sm wrap-anywhere">{answer.refused}</p>;
  if (group === 0)
    return (
      <>
        <p className="text-body-sm">{s.taken}</p>
        <Button variant="outline" size="sm" className="self-start" onClick={(e) => openAddProject(e.currentTarget, answer.root)}>
          {s.addExisting}
        </Button>
      </>
    );
  if (answer.state !== "registered") return <p className={HINT}>{s.later}</p>;
  if (answer.repo === "inside") return <p className="text-body-sm">{s.inside}</p>;
  return (
    <>
      <p className="text-body-sm">{answer.repo === "noBranches" ? s.noBranches : answer.repo === "noGit" ? s.noGit : s.gone}</p>
      <Recheck room={room} />
    </>
  );
}

function CreateState({ created }: { created: boolean }) {
  return created ? (
    <Sign key="done" tone="ok" icon={<CheckIcon aria-hidden />}>
      {t.steps.done}
    </Sign>
  ) : (
    <Sign key="waiting">{t.steps.waiting}</Sign>
  );
}

/** One of the groups of the list: the project, its code, its plan and findings. */
function Group({ index, keys, room }: { index: number; keys: readonly CommandKey[]; room: Room }) {
  const { answer, created } = room;
  const done = index === 0 && created;
  const lines = keys.map((k) => [k, answer?.commands[k]] as const).filter((pair): pair is readonly [CommandKey, string] => !!pair[1]);
  return (
    <li className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-full border font-mono text-body-sm", done && "border-ok/50 text-ok")}>
          {done ? <CheckIcon key="done" className="size-3.5 transition-opacity duration-(--duration-enter) starting:opacity-0" /> : index + 1}
        </span>
        <h2 className="text-body-md font-semibold">{t.steps.groups[index]}</h2>
        {index === 0 ? <CreateState created={created} /> : <Visibility group={index} form={room.form} />}
        {index === 0 && !created && <Copied k="create" />}
      </div>
      {!done &&
        (lines.length === 0 ? (
          <NoCommands group={index} room={room} />
        ) : (
          lines.map(([k, line]) => (
            <div key={k} className="flex flex-col gap-2">
              {index > 0 && (
                <div className="flex min-h-5 flex-wrap items-center gap-2">
                  <h3 className="text-body-sm font-medium">{t.steps.commands[k]}</h3>
                  <Copied k={k} />
                </div>
              )}
              <CommandStep k={k} line={line} room={room} />
            </div>
          ))
        ))}
    </li>
  );
}

/** The shell the commands are for (SEC-161-07): a choice only where there is more than one way of quoting. */
function ShellLine({ room, choose }: { room: Room; choose: boolean }) {
  const s = t.steps;
  const { answer, terminal } = room;
  if (!answer) return null;
  const mine = answer.shells.find((x) => x.id === answer.shell)!;
  const other = terminal && !mine.terminals.includes(terminal.id);
  return (
    <div className="flex flex-col gap-1">
      {choose && answer.shells.length > 1 ? (
        <>
          <p id="new-project-shell-label" className="text-body-sm font-medium">
            {s.shell}
          </p>
          <Choices base="new-project-shell" value={answer.shell} options={answer.shells.map((x) => [x.id, x.name] as const)} labelledBy="new-project-shell-label" onChange={(v) => room.pickShell(v as Shell)} />
        </>
      ) : (
        <p className={HINT}>
          {s.shell} {/* On macOS and Linux only this one, and the server writes it in its own language. */}
          <strong className="font-medium text-foreground">{answer.shells.length === 1 ? s.posix : mine.name}</strong>
        </p>
      )}
      {other && <p className="text-body-sm text-warn">{s.otherShell(terminal.name)}</p>}
    </div>
  );
}

/** «Project created», with the way to it: opening it ends the preparation. */
function Created({ room }: { room: Room }) {
  const s = t.steps;
  const { answer, created, form } = room;
  if (!answer || !created) return null;
  const open = () => {
    navigate(href("overview", "", { project: answer.id }));
    prepare(null);
  };
  return (
    <Alert role="note" className="border-ok/50 transition-opacity duration-(--duration-enter) starting:opacity-0">
      <CheckIcon aria-hidden className="text-ok" />
      <AlertTitle>{s.created}</AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-2">
        <Button size="sm" onClick={open}>
          {t.addProject.open}
        </Button>
        {form.github && <span>{s.openHelp}</span>}
      </AlertDescription>
    </Alert>
  );
}

function Problem({ room }: { room: Room }) {
  if (!room.problem) return null;
  return (
    <Alert variant="destructive">
      <TriangleAlertIcon aria-hidden />
      <AlertDescription className="flex flex-col items-start gap-2 wrap-anywhere">
        <span>{room.problem}</span>
        <Button variant="outline" size="sm" onClick={room.ask}>
          {t.steps.retry}
        </Button>
      </AlertDescription>
    </Alert>
  );
}

/** Shown only when the answer takes longer than 300 ms. */
function Waiting({ rows }: { rows: number }) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), 300);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div role="status" className="flex flex-col gap-3">
      {late && <span className="sr-only">{t.loading}</span>}
      {late && Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-16 w-full" />)}
    </div>
  );
}

/** Path, shell, steps and the way out: the right column, or «All steps» of the strip. `head`, what the strip already says. */
function StepList({ room, head }: { room: Room; head: boolean }) {
  const s = t.steps;
  const { form, answer, created } = room;
  return (
    <div className="flex flex-col gap-4">
      <p className="font-mono text-mono-sm break-all text-muted-foreground">{answer?.root ?? previewPath(form)}</p>
      <ShellLine room={room} choose />
      <p className={HINT}>{s.intro}</p>
      {head && <Problem room={room} />}
      {head && <Created room={room} />}
      {answer ? (
        <ol className="flex flex-col gap-6">
          {stepsOf(form).map((keys, i) => (
            <Group key={i} index={i} keys={keys} room={room} />
          ))}
        </ol>
      ) : (
        !room.problem && <Waiting rows={stepsOf(form).length} />
      )}
      {/* The folders stay, and so does the terminal: only the steps and the values of the form go. */}
      <Button variant="outline" size="sm" className="self-start" onClick={() => prepare(null)}>
        {created ? s.close : s.cancel}
      </Button>
    </div>
  );
}

/** Below 1024 px: one command at a time, moved only by the arrows, and the whole list on request. */
function StepStrip({ room }: { room: Room }) {
  const s = t.steps;
  const [at, setAt] = useState(0);
  const { form, answer, created } = room;
  const steps = stepsOf(form).flatMap((keys, group) => keys.map((k) => ({ k, group })));
  const { k, group } = steps[Math.min(at, steps.length - 1)]!;
  const line = answer?.commands[k];
  const arrow = (to: number, label: string, icon: ReactNode) => (
    <Button variant="ghost" size="icon-sm" aria-label={label} focusableWhenDisabled disabled={to < 0 || to >= steps.length} className={OFF} onClick={() => setAt(to)}>
      {icon}
    </Button>
  );
  return (
    <div className="flex shrink-0 flex-col gap-3 border-b bg-sidebar p-3">
      <Problem room={room} />
      <Created room={room} />
      <div className="flex flex-wrap items-center gap-2">
        <h2 aria-live="polite" className="text-body-md font-semibold">
          {s.of(at + 1, steps.length)} · {s.commands[k]}
        </h2>
        {group === 0 ? <CreateState created={created} /> : <Visibility group={group} form={form} />}
        {!(group === 0 && created) && <Copied k={k} />}
        <span className="ml-auto flex gap-1">
          {arrow(at - 1, s.previous, <ChevronLeftIcon aria-hidden />)}
          {arrow(at + 1, s.next, <ChevronRightIcon aria-hidden />)}
        </span>
      </div>
      {line ? <CommandStep key={k} k={k} line={line} room={room} /> : answer ? <NoCommands group={group} room={room} /> : !room.problem && <Waiting rows={1} />}
      {line && <ShellLine room={room} choose={false} />}
      <Accordion className="rounded-lg border px-3">
        <AccordionItem value="all">
          <AccordionTrigger>{s.all}</AccordionTrigger>
          <AccordionContent className="max-h-[60svh] overflow-y-auto">
            <StepList room={room} head={false} />
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </div>
  );
}

const focusTitle = () => document.getElementById("view-title")?.focus();

/** A11Y-161-09: when the control with the focus goes (a command done, «Try again»), the title of the steps takes it. */
function useKeepFocus() {
  const last = useRef<Element | null>(null);
  useEffect(() => {
    if (last.current && !last.current.isConnected && document.activeElement === document.body) focusTitle();
    if (!last.current?.isConnected) last.current = null;
  });
  return (e: { target: Element }) => {
    last.current = e.target;
  };
}

function RoomOf({ form }: { form: NewProjectForm }) {
  const [said, say] = useSay();
  const room: Room = { form, say, ...useSteps(form, say) };
  const isWide = useWide();
  const { none } = useNewProjectTerminal();
  const onFocus = useKeepFocus();
  // After «Continue» the focus goes to the title and the terminal opens by itself; after a reload nothing moves.
  useEffect(() => {
    const how = takeArrival();
    if (how) focusTitle();
    if (how === "start") openNewProject(true);
  }, [form]);
  const title = (
    <h1 id="view-title" tabIndex={-1} className={isWide ? "text-headline-md font-semibold outline-none" : "sr-only"}>
      {t.steps.title}
    </h1>
  );
  return (
    <div onFocus={onFocus} className={cn("flex min-h-80 flex-1", isWide ? "overflow-hidden" : "flex-col overflow-y-auto")}>
      <DevRoomAnnouncer />
      <p role="status" className="sr-only">
        {said}
      </p>
      {!isWide && title}
      {!isWide && <DevRoomStrip />}
      {!isWide && (none ? <div className="p-4"><StepList room={room} head /></div> : <StepStrip room={room} />)}
      {/* UX-161-15: before the terminal, which keeps Tab for itself; at its right only for the eye. */}
      {isWide && (
        <aside aria-labelledby="view-title" className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto border-l bg-sidebar p-4">
          {title}
          <StepList room={room} head />
        </aside>
      )}
      <section aria-label={t.term.tabs} className={cn("flex min-w-0 flex-col bg-card", isWide ? "order-first flex-[2] overflow-hidden" : "flex-1 shrink-0")}>
        {isWide && <DevRoomStrip />}
        <NewProjectTerminals />
      </section>
    </div>
  );
}

/** Without a preparation the page is already leaving for the Workspace (panel-context). */
export function NewProjectRoom() {
  const { form } = usePreparation();
  return form ? <RoomOf key={JSON.stringify(form)} form={form} /> : <h1 id="view-title" tabIndex={-1} className="sr-only">{t.steps.title}</h1>;
}
