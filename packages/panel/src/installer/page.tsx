// The installer's page (F161-15), in the states approved in F161-13 (aigentrica-state docs/f161-installatore-design.md
// §3 and §6). The server decides everything and tells it with one event (`InstallerView`); here only the language, the
// boxes of the PATH and of the panel (F165-06) and whether this page is still connected.
import { AlertTriangleIcon, CircleAlertIcon, CircleCheckIcon, CircleIcon, CircleMinusIcon, ExternalLinkIcon, LoaderIcon } from "lucide-react";
import { Fragment, useCallback, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { BrandMark, Wordmark } from "@/components/common";
import { Reveal } from "@/components/reveal";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { TEXTS, type PageTexts } from "@/installer/texts";
import { cn } from "@/lib/utils";
import type { InstallerView } from "../../../mcp/src/installer.ts";
import type { Step } from "../../../mcp/src/installer-steps.ts";

type Lang = InstallerView["lang"];
/** How the page ended: closed from here, or replaced by the panel. */
type End = "closed" | "opened";

const CLAUDE_SITE = "https://claude.com/product/claude-code";
const SLOW_MS = 30_000;
const HINT = "text-body-md text-muted-foreground";
const WARN = "border-warn/50 bg-warn/10";

const post = (action: "install" | "open" | "close", body: object) =>
  fetch(`/api/installer/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);

/** The server's view, live until the page has ended; `lost` after two failed attempts in a row, and false again if the server answers. */
function useView(ended: boolean): { view: InstallerView | null; lost: boolean } {
  const [view, setView] = useState<InstallerView | null>(null);
  const [lost, setLost] = useState(false);
  useEffect(() => {
    if (ended) return;
    const events = new EventSource("/api/installer/events");
    let failures = 0;
    events.addEventListener("state", (event) => {
      failures = 0;
      setLost(false);
      setView(JSON.parse(event.data as string) as InstallerView);
    });
    events.onerror = () => {
      if (++failures > 1 || events.readyState === EventSource.CLOSED) setLost(true);
    };
    return () => events.close();
  }, [ended]);
  return { view, lost };
}

const failedOf = (view: InstallerView) => view.steps.filter((step) => step.state === "failed");

function headline(t: PageTexts, view: InstallerView): string {
  if (view.phase === "running") return t.running;
  // From a clone nothing has started: the page only says why it does not install (UX-161-22).
  if (view.phase === "failed") return view.steps.some((step) => step.error === "source") ? t.title : t.stopped;
  if (view.phase === "done") return failedOf(view).length > 0 ? t.readyBut : t.ready;
  return view.phase === "already" ? t.already : t.title;
}

/** What a change says to a screen reader: the end of each step and the outcome, not every state (A11Y-161-26). */
function news(t: PageTexts, before: InstallerView, now: InstallerView): string {
  if (before.phase !== "running") return "";
  const ended = now.steps.filter((step, i) => step.state !== before.steps[i]!.state && ["done", "there", "failed"].includes(step.state));
  return [...ended.map((step) => `${t.steps[step.id].title}: ${t.states[step.state]}.`), now.phase === "running" ? "" : headline(t, now)].join(" ").trim();
}

const STATE = {
  waiting: { Icon: CircleIcon, color: "text-muted-foreground" },
  running: { Icon: LoaderIcon, color: "text-brand" },
  done: { Icon: CircleCheckIcon, color: "text-ok" },
  there: { Icon: CircleCheckIcon, color: "text-ok" },
  skipped: { Icon: CircleMinusIcon, color: "text-muted-foreground" },
  failed: { Icon: CircleAlertIcon, color: "text-destructive" },
} satisfies Record<Step["state"], unknown>;

function StepState({ t, state }: { t: PageTexts; state: Step["state"] }) {
  const { Icon, color } = STATE[state];
  return (
    <span key={state} className={cn("flex items-center gap-1.5 whitespace-nowrap animate-in fade-in", color)}>
      <Icon aria-hidden className={cn("size-4", state === "running" && "animate-spin")} />
      {t.states[state]}
    </span>
  );
}

/** What a program said, closed: in its language and as text (SEC-161-29). */
function Details({ t, text }: { t: PageTexts; text: string | undefined }) {
  if (!text) return null;
  return (
    <Accordion className="rounded-lg border px-3">
      <AccordionItem value="details">
        <AccordionTrigger className="text-body-md">{t.details}</AccordionTrigger>
        <AccordionContent>
          <pre className="font-mono text-mono-md break-words whitespace-pre-wrap text-muted-foreground">{text}</pre>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

/** A text with a command to type in it: a line never ends inside one of its words, as in «--» and «off». */
function WithCommand({ text, command }: { text: string; command: string }) {
  const [before, after] = text.split(command) as [string, string];
  return (
    <>
      {before}
      <code className="font-mono text-mono-md">
        {command.split(" ").map((word, i) => (
          <Fragment key={word}>
            {i > 0 && " "}
            <span className="inline-block max-w-full break-words">{word}</span>
          </Fragment>
        ))}
      </code>
      {after}
    </>
  );
}

/** A box of a step, with what it does under it. */
function Choice({ label, on, set, children }: { label: string; on: boolean; set: (on: boolean) => void; children: ReactNode }) {
  const box = useId();
  return (
    <Field orientation="horizontal" className="items-start">
      <Checkbox id={box} checked={on} onCheckedChange={set} aria-describedby={`${box}-hint`} className="mt-0.5" />
      <FieldContent>
        <FieldLabel htmlFor={box} className="font-normal">
          {label}
        </FieldLabel>
        <div id={`${box}-hint`} className="flex flex-col gap-1.5">
          {children}
        </div>
      </FieldContent>
    </Field>
  );
}

const Actions = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center gap-2">{children}</div>;

export function InstallerPage() {
  const [end, setEnd] = useState<End | null>(null);
  const { view, lost } = useView(end !== null);
  const [chosen, setChosen] = useState<Lang | null>(null);
  const [toPath, setToPath] = useState(true);
  const [usePanel, setUsePanel] = useState(true);
  const [said, setSaid] = useState("");
  const title = useRef<HTMLHeadingElement>(null);
  const error = useRef<HTMLHeadingElement>(null);
  // Before the first state the language is the one the browser asks for.
  const lang: Lang = chosen ?? view?.lang ?? (navigator.language.startsWith("it") ? "it" : "en");
  const t = TEXTS[lang];
  const over = end ?? (lost ? "lost" : null);

  const heading = over ? t[over] : view ? headline(t, view) : t.title;
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = over || heading === t.title ? t.title : `${heading} · AIgentrica`;
  }, [lang, heading, over, t]);

  // The focus follows the work (A11Y-161-27): the title when it starts and at the outcome, the error where it stopped.
  const before = useRef<InstallerView | null>(null);
  useEffect(() => {
    const old = before.current;
    before.current = view;
    if (!old || !view) return;
    const words = news(t, old, view);
    if (words) setSaid(words);
    if (old.phase !== view.phase && (old.phase === "running" || view.phase === "running")) (view.phase === "failed" ? error : title).current?.focus();
    // Claude Code found: the notice goes away, with the button or the link that had the focus.
    else if (old.phase === "ready" && !old.claude && view.claude) {
      setSaid(`${t.claudeFound}.`);
      if (document.activeElement === document.body) title.current?.focus();
    }
  }, [view, t]);
  useEffect(() => {
    if (over) title.current?.focus();
  }, [over]);

  const missing = view?.phase === "ready" && !view.claude;
  const checkAgain = useCallback(async () => (await fetch("/api/installer/state?check=1").catch(() => null))?.ok === true, []);
  useEffect(() => {
    if (!missing) return;
    const back = () => {
      if (document.visibilityState === "visible") void checkAgain();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, [missing, checkAgain]);

  const finish = async (action: "open" | "close") => {
    const reply = await post(action, {});
    if (reply?.ok) setEnd(action === "open" ? "opened" : "closed");
    return reply;
  };
  const install = () => void post("install", { lang, panel: view?.panel ?? usePanel, addToPath: view?.path === true && toPath });
  // By its path where the terminal does not find it by name: the box unticked, or a line still to add by hand.
  const command = view?.path && toPath && !view.line ? "aigentrica-mcp" : (view?.command ?? "aigentrica-mcp");
  const close = (
    <Button variant="outline" size="lg" onClick={() => void finish("close")}>
      {t.close}
    </Button>
  );

  return (
    <main id="content" className="mx-auto flex w-full max-w-[640px] flex-col gap-5 px-4 pt-8 pb-12">
      <Top t={t} lang={lang} choose={setChosen} />
      <p role="status" className="sr-only">
        {said}
      </p>
      {over ? (
        <Alert role="none" className="p-4">
          <h1 ref={title} tabIndex={-1} className="text-sm font-normal outline-none">
            {heading}
          </h1>
        </Alert>
      ) : (
        <>
          <Heading t={t} view={view} title={title} />
          {!view || view.phase === "checking" ? (
            <Card>
              <CardContent className="flex items-center gap-2">
                <LoaderIcon aria-hidden className="size-4 animate-spin" />
                {t.loading}
              </CardContent>
            </Card>
          ) : (
            <>
              {missing && <ClaudeMissing t={t} checkAgain={checkAgain} say={setSaid} />}
              {(view.phase === "done" || view.phase === "already") && <Outcome t={t} view={view} command={command} retry={install} open={() => finish("open")} close={close} />}
              {view.phase === "ready" && <Needed t={t} view={view} />}
              {view.phase !== "already" && (
                <Steps t={t} view={view} error={error} retry={install} close={close} command={command} toPath={toPath} setToPath={setToPath} usePanel={usePanel} setUsePanel={setUsePanel}>
                  {view.phase === "ready" && (
                    <Actions>
                      <Button size="lg" disabled={missing} focusableWhenDisabled aria-describedby={missing ? "claude-first" : undefined} className="data-disabled:cursor-not-allowed data-disabled:opacity-50" onClick={install}>
                        {t.install}
                      </Button>
                      {close}
                      {missing && (
                        <span id="claude-first" className={HINT}>
                          {t.claudeFirst}
                        </span>
                      )}
                    </Actions>
                  )}
                </Steps>
              )}
            </>
          )}
        </>
      )}
    </main>
  );
}

function Top({ t, lang, choose }: { t: PageTexts; lang: Lang; choose: (lang: Lang) => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span className="flex items-center gap-2 text-headline-md font-extrabold">
        <BrandMark className="size-7" />
        <Wordmark />
      </span>
      <ToggleGroup aria-label={t.language} variant="outline" spacing={0} value={[lang]} onValueChange={(value) => value[0] && choose(value[0] as Lang)}>
        <ToggleGroupItem value="it" lang="it">
          Italiano
        </ToggleGroupItem>
        <ToggleGroupItem value="en" lang="en">
          English
        </ToggleGroupItem>
      </ToggleGroup>
    </div>
  );
}

function Heading({ t, view, title }: { t: PageTexts; view: InstallerView | null; title: RefObject<HTMLHeadingElement | null> }) {
  return (
    <header className="flex flex-col gap-1.5">
      <h1 ref={title} tabIndex={-1} className="flex items-center gap-2 text-headline-lg font-semibold outline-none">
        {(view?.phase === "already" || (view?.phase === "done" && failedOf(view).length === 0)) && <CircleCheckIcon aria-hidden className="size-6 shrink-0 text-ok" />}
        {view ? headline(t, view) : t.title}
      </h1>
      {(!view || view.phase === "checking" || view.phase === "ready") && (
        <>
          <p className="text-sm text-muted-foreground">{t.intro}</p>
          <p className={HINT}>{t.languageHint}</p>
        </>
      )}
      {view?.phase === "running" && <RunningNote t={t} />}
    </header>
  );
}

function RunningNote({ t }: { t: PageTexts }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className={HINT}>
      <p>{t.runningHint}</p>
      {slow && (
        <Reveal>
          <p>{t.slow}</p>
        </Reveal>
      )}
    </div>
  );
}

function ClaudeMissing({ t, checkAgain, say }: { t: PageTexts; checkAgain: () => Promise<boolean>; say: (text: string) => void }) {
  const [state, setState] = useState<"idle" | "busy" | "still">("idle");
  const check = async () => {
    setState("busy");
    say("");
    const answered = await checkAgain();
    // Found, this notice is no longer here: the page says it (A11Y-161-29).
    setState(answered ? "still" : "idle");
  };
  useEffect(() => {
    if (state === "still") say(t.stillMissing);
  }, [state, say, t]);
  return (
    <Alert role="none" className={cn("gap-3 p-4", WARN)}>
      <h2 className="flex items-center gap-2 text-headline-sm font-semibold text-warn">
        <AlertTriangleIcon aria-hidden className="size-4 shrink-0" />
        {t.claudeMissing}
      </h2>
      <p>{t.claudeMissingText}</p>
      {state === "still" && (
        <Reveal>
          <p>{t.stillMissing}</p>
        </Reveal>
      )}
      <Actions>
        <Button size="lg" nativeButton={false} render={<a href={CLAUDE_SITE} target="_blank" rel="noreferrer" />}>
          {t.claudeSite}
          <ExternalLinkIcon aria-hidden />
          <span className="sr-only">{t.newTab}</span>
        </Button>
        <Button variant="outline" size="lg" disabled={state === "busy"} focusableWhenDisabled onClick={() => void check()}>
          {state === "busy" && <LoaderIcon aria-hidden className="animate-spin" />}
          {t.checkAgain}
        </Button>
      </Actions>
    </Alert>
  );
}

function Needed({ t, view }: { t: PageTexts; view: InstallerView }) {
  const { node, claude } = view;
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="text-headline-md font-semibold">{t.needed}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-2">
          <li className="flex gap-2">
            <CircleCheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-ok" />
            {node.own ? t.ownNode(node.version) : t.userNode(node.version)}
          </li>
          <li key={claude ? "found" : "missing"} className="flex gap-2 animate-in fade-in">
            {claude ? <CircleCheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-ok" /> : <AlertTriangleIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warn" />}
            {claude ? (claude.inside ? t.claudeInside(claude.inside) : t.claudeFound) : t.claudeMissing}
          </li>
        </ul>
      </CardContent>
    </Card>
  );
}

function Steps({
  t,
  view,
  error,
  retry,
  close,
  command,
  toPath,
  setToPath,
  usePanel,
  setUsePanel,
  children,
}: {
  t: PageTexts;
  view: InstallerView;
  error: RefObject<HTMLHeadingElement | null>;
  retry: () => void;
  close: ReactNode;
  command: string;
  toPath: boolean;
  setToPath: (on: boolean) => void;
  usePanel: boolean;
  setUsePanel: (on: boolean) => void;
  children: ReactNode;
}) {
  const ready = view.phase === "ready";
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="text-headline-md font-semibold">{t.happens}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ol className="flex flex-col divide-y">
          {view.steps.map((step) => (
            <li key={step.id} className="flex flex-col gap-2 py-3 first:pt-0">
              <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
                <div className="min-w-0 flex-[1_1_16rem]">
                  <h3 className="text-sm font-medium">{t.steps[step.id].title}</h3>
                  <p className={HINT}>{t.steps[step.id].hint}</p>
                  {step.id === "command" && step.state === "there" && <p className={HINT}>{t.commandThere}</p>}
                </div>
                {/* Before the installation only what is already there has a state. */}
                {!(ready && step.state === "waiting") && <StepState t={t} state={step.state} />}
              </div>
              {ready && step.id === "command" && view.path && (
                <Choice label={t.path} on={toPath} set={setToPath}>
                  <FieldDescription>{t.pathHint(view.system)}</FieldDescription>
                </Choice>
              )}
              {ready && step.id === "icon" && view.panel === null && (
                <Choice label={t.usePanel} on={usePanel} set={setUsePanel}>
                  <FieldDescription className="nth-last-2:mt-0">{t.usePanelHint(view.system)}</FieldDescription>
                  <FieldDescription>
                    <WithCommand text={t.saved(command)} command={`${command} history --off`} />
                  </FieldDescription>
                </Choice>
              )}
              {/* Two failed steps: the message of the one that stopped the installation. */}
              {view.phase === "failed" && step.state === "failed" && !(step.kept && failedOf(view).length > 1) && (
                <Reveal>
                  <Alert role="none" className="gap-3 border-destructive/50 bg-destructive/10 p-4">
                    <h4 ref={error} tabIndex={-1} className="font-medium break-words text-destructive outline-none">
                      {t.errors[step.error ?? "other"](step.folder ?? "").split(/(--force)/).map((part) => (part === "--force" ? <span key={part} className="whitespace-nowrap">{part}</span> : part))}
                    </h4>
                    {step.error !== "source" && <p className={HINT}>{t.kept}</p>}
                    <Details t={t} text={step.detail} />
                    <Actions>
                      {/* From a clone, trying again would say the same. */}
                      {step.error !== "source" && (
                        <Button size="lg" onClick={retry}>
                          {t.retry}
                        </Button>
                      )}
                      {close}
                    </Actions>
                  </Alert>
                </Reveal>
              )}
            </li>
          ))}
        </ol>
        {children}
      </CardContent>
    </Card>
  );
}

function Outcome({ t, view, command, retry, open, close }: { t: PageTexts; view: InstallerView; command: string; retry: () => void; open: () => Promise<Response | null>; close: ReactNode }) {
  const [opening, setOpening] = useState<"idle" | "busy" | { detail: string }>("idle");
  const problem = useRef<HTMLHeadingElement>(null);
  const failed = failedOf(view);
  const openPanel = async () => {
    setOpening("busy");
    const reply = await open();
    if (reply?.ok) return;
    const answer = (await reply?.json().catch(() => null)) as { detail?: string } | null | undefined;
    setOpening({ detail: answer?.detail ?? "" });
  };
  useEffect(() => {
    if (typeof opening === "object") problem.current?.focus();
  }, [opening]);
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <p>{view.phase === "done" ? t.restart : view.node.updated ? t.nodeUpdated(view.node.version) : t.alreadyText}</p>
        {view.panel === false ? (
          <p className={HINT}>
            <WithCommand text={t.panelOff(command)} command={`${command} panel --on`} />
          </p>
        ) : (
          !failed.some((step) => step.id === "icon") && <p className={HINT}>{t.iconWhere(view.system)}</p>
        )}
        {view.line && (
          <div className="flex flex-col gap-2">
            <p>{t.pathByHand}</p>
            <code className="rounded-md border bg-muted p-2 font-mono text-mono-md break-all select-all">{view.line}</code>
          </div>
        )}
        {failed.length > 0 && (
          <Alert role="none" className={cn("gap-3 p-4", WARN)}>
            {failed.map((step) => (
              <div key={step.id} className="flex flex-col gap-3">
                <h2 className="font-medium text-warn">{t.errors[step.error ?? "other"](step.folder ?? "")}</h2>
                {step.kept && <p className={HINT}>{t.oldKept(step.kept)}</p>}
                <Details t={t} text={step.detail} />
              </div>
            ))}
            <Actions>
              <Button variant="outline" size="lg" onClick={retry}>
                {t.retry}
              </Button>
            </Actions>
          </Alert>
        )}
        {typeof opening === "object" && (
          <Reveal>
            <Alert role="none" className="gap-3 border-destructive/50 bg-destructive/10 p-4">
              <h2 ref={problem} tabIndex={-1} className="font-medium text-destructive outline-none">
                {t.openFailed}
              </h2>
              <Details t={t} text={opening.detail} />
            </Alert>
          </Reveal>
        )}
        <Actions>
          {view.panel !== false && (
            <Button size="lg" disabled={opening === "busy"} focusableWhenDisabled onClick={() => void openPanel()}>
              {opening === "busy" && <LoaderIcon aria-hidden className="animate-spin" />}
              {t.open}
            </Button>
          )}
          {close}
        </Actions>
      </CardContent>
    </Card>
  );
}
