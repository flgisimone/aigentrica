// The commands of the steps of «Add project» (F161-07, F177-06): each with its copy button, the shell they are written for
// and the way to a terminal. The panel runs none of them and writes none in a terminal.
import { CheckIcon, CopyIcon } from "lucide-react";
import { createContext, useContext, useRef, useState, type Ref } from "react";
import type { NewProject } from "../../../mcp/src/new-project.ts";
import { copyText } from "@/components/common";
import { Choices, HINT } from "@/components/form-parts";
import { openNewProject, useNewProjectTerminal } from "@/components/terminals";
import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { commandParts } from "@/lib/new-project";
import { isMac } from "@/lib/terminal";

/** The steps' only live region (add-steps.tsx). */
export const Say = createContext<(text: string) => void>(() => {});

/** A command whole, as it is copied (SEC-161-11): it wraps between its arguments, not inside an option. */
function CommandLine({ line, target }: { line: string; target: Ref<HTMLElement> }) {
  return (
    <code ref={target} translate="no" className="block rounded-md border bg-background px-2.5 py-2 font-mono text-mono-sm whitespace-pre-wrap">
      {commandParts(line).map((part, i) => (
        <span key={i}>
          {i > 0 && " "}
          <span className={part.startsWith("-") ? "whitespace-nowrap" : "wrap-anywhere"}>{part}</span>
        </span>
      ))}
    </code>
  );
}

export function CopyCommand({ label, line }: { label: string; line: string }) {
  const code = useRef<HTMLElement>(null);
  const say = useContext(Say);
  const [result, setResult] = useState<"" | "copied" | "failed">("");
  const failure = t.steps.copyFailed(isMac() ? "Cmd+C" : "Ctrl+C");
  const copy = async () => {
    const done = await copyText(line);
    setResult(done ? "copied" : "failed");
    // SEC-161-08: the clipboard still has what it had: the command is ready for the keys.
    if (!done && code.current) window.getSelection()?.selectAllChildren(code.current);
    say(done ? t.steps.saidCopied(label) : failure);
  };
  return (
    <div className="flex flex-col items-stretch gap-2">
      <CommandLine line={line} target={code} />
      {result === "failed" && <p className="text-body-sm text-destructive">{failure}</p>}
      <Button variant="outline" aria-label={t.steps.copyName(label)} onClick={() => void copy()} className="h-9 self-start">
        {result === "copied" ? <CheckIcon aria-hidden className="text-ok" /> : <CopyIcon aria-hidden />}
        {result === "copied" ? t.copied : t.copy}
      </Button>
    </div>
  );
}

type Shell = NewProject["shell"];

/** SEC-161-07: the commands are for the shell of the terminal open here, until the user chooses another. */
export function useShell() {
  const { shell: terminal } = useNewProjectTerminal();
  const [picked, pick] = useState<Shell | null>(null);
  const [shells, know] = useState<NewProject["shells"]>([]);
  const shell = picked ?? (terminal ? shells.find((s) => s.terminals.includes(terminal.id))?.id : undefined);
  return { shell, pick, know, terminal };
}

/** The shell the commands are for: a choice only where there is more than one way of quoting. */
export function ShellLine({ answer, state }: { answer: Pick<NewProject, "shell" | "shells">; state: ReturnType<typeof useShell> }) {
  const s = t.steps;
  const { terminal, pick } = state;
  const mine = answer.shells.find((x) => x.id === answer.shell)!;
  return (
    <div className="flex flex-col gap-1">
      {answer.shells.length > 1 ? (
        <>
          <p id="add-shell-label" className="text-body-sm font-medium">
            {s.shell}
          </p>
          <Choices base="add-shell" value={answer.shell} options={answer.shells.map((x) => [x.id, x.name] as const)} labelledBy="add-shell-label" onChange={(v) => pick(v as Shell)} />
        </>
      ) : (
        <p className={HINT}>
          {s.shell} {/* On macOS and Linux only this one, and the server writes it in its own language. */}
          <strong className="font-medium text-foreground">{s.posix}</strong>
        </p>
      )}
      {terminal && !mine.terminals.includes(terminal.id) && <p className="text-body-sm text-warn">{s.otherShell(terminal.name)}</p>}
    </div>
  );
}

/** Beside the commands: the terminal under the steps, or what to do where there can be none. */
export function OpenTerminal({ onOpen }: { onOpen: () => void }) {
  const { none } = useNewProjectTerminal();
  if (none) return <p className={HINT}>{t.steps.noTerminal}</p>;
  return (
    <Button
      variant="outline"
      className="h-9 self-start"
      onClick={() => {
        onOpen();
        openNewProject();
      }}
    >
      {t.addSteps.openTerminal}
    </Button>
  );
}
