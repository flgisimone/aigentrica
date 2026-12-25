// Small pieces shared by the views (F66-13): states of a block, department and status badges, copy, Markdown text.
import { BanIcon, CheckIcon, ChevronDownIcon, CircleCheckIcon, CircleDashedIcon, CircleDotIcon, CircleIcon, CopyIcon, EyeIcon, HourglassIcon, MessageCircleQuestionIcon, MinusCircleIcon, TriangleAlertIcon, UsersIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Alert, AlertAction, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty as ShadcnEmpty, EmptyDescription } from "@/components/ui/empty";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { t } from "@/lib/i18n";
import { inlineParts, readiness, type DirectoryStatus, type Task, type TaskState } from "@/lib/model";
import { cn } from "@/lib/utils";

/** The name with the I in cyan (F55-UI-01, F66-UI-01): whole for screen readers, copy and search. */
export function Brand() {
  return (
    <span>
      A<span className="text-aisa">I</span>gentrica
    </span>
  );
}

/** A text with the name in it: each «AIgentrica» becomes <Brand />, all in one span (brandify of the site, F58). */
export function brandify(text: string | null | undefined): ReactNode {
  if (!text?.includes("AIgentrica")) return text;
  return <span>{text.split("AIgentrica").flatMap((part, i) => (i === 0 ? [part] : [<Brand key={i} />, part]))}</span>;
}

/** Wordmark of the site (brand-mark.tsx of aigentrica-site, F55). */
export function Wordmark() {
  return (
    <>
      <span className="sr-only">AIgentrica</span>
      <span aria-hidden>
        A<span className="text-aisa">I</span>gentrica
      </span>
    </>
  );
}

/** Symbol of the site (BrandMark, F55): a network, the cyan centre (you) and five nodes (the departments). */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden focusable="false" viewBox="0 0 32 32" className={className}>
      <rect x=".5" y=".5" width="31" height="31" rx="7.5" fill="#0d1426" stroke="#222d48" />
      <g stroke="#e8ebf4" strokeOpacity=".45" strokeWidth="1.4">
        <line x1="16" y1="16" x2="16" y2="6" />
        <line x1="16" y1="16" x2="25.51" y2="12.91" />
        <line x1="16" y1="16" x2="21.88" y2="24.09" />
        <line x1="16" y1="16" x2="10.12" y2="24.09" />
        <line x1="16" y1="16" x2="6.49" y2="12.91" />
      </g>
      <g fill="#e8ebf4">
        <circle cx="16" cy="6" r="2.5" />
        <circle cx="25.51" cy="12.91" r="2.5" />
        <circle cx="21.88" cy="24.09" r="2.5" />
        <circle cx="10.12" cy="24.09" r="2.5" />
        <circle cx="6.49" cy="12.91" r="2.5" />
      </g>
      <circle cx="16" cy="16" r="3.6" fill="#38d6f0" />
    </svg>
  );
}

/** Text of Markdown files: `code` in mono, links and bold as plain text. */
export function Inline({ text }: { text: string }) {
  return (
    <>
      {inlineParts(text).map((p, i) =>
        p.code ? (
          <code key={i} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">
            {p.text}
          </code>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

/** The department: its colour only next to its acronym (F66-UI-04). */
export function DeptTag({ code, className }: { code: string; className?: string }) {
  return (
    <span data-dept={code} className={cn("inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground", className)}>
      <span aria-hidden className="size-2 shrink-0 rounded-full bg-dept" />
      {code}
    </span>
  );
}

const STATUS_ICON: Record<DirectoryStatus, typeof CheckIcon> = {
  never: CircleDashedIcon,
  working: CircleDotIcon,
  waiting: MessageCircleQuestionIcon,
  coordinating: UsersIcon,
  reported: CheckIcon,
  silent: MinusCircleIcon,
};

/** The status of a call (F66-UX-01): text and icon, not only colour. */
export function StatusBadge({ status }: { status: DirectoryStatus }) {
  const Icon = STATUS_ICON[status];
  const tone =
    status === "waiting"
      ? "border-warn/40 bg-warn/10 text-warn"
      : status === "working"
        ? "border-ok/40 bg-ok/10 text-ok"
        : status === "reported"
          ? "text-foreground"
          : "text-muted-foreground";
  return (
    <Badge variant="outline" className={tone}>
      <Icon aria-hidden />
      {t.status[status]}
    </Badge>
  );
}

/** The four states of a block (F66-13): loading, empty, error with «Retry»; the content otherwise. */
export function LoadingRows({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-2", className)} aria-busy="true">
      <span className="sr-only">{t.loading}</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-9 w-full" />
      ))}
    </div>
  );
}

/** An empty block: shadcn Empty, compact, with the text that says what to do. */
export function Empty({ children }: { children: ReactNode }) {
  return (
    <ShadcnEmpty className="items-start border border-dashed p-4 text-left">
      <EmptyDescription className="text-left">{children}</EmptyDescription>
    </ShadcnEmpty>
  );
}

/** A block that could not be read: a destructive Alert with «Retry». */
export function Failed({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <Alert variant="destructive">
      <TriangleAlertIcon aria-hidden />
      <AlertTitle>{text}</AlertTitle>
      <AlertAction>
        <Button variant="outline" size="sm" onClick={onRetry}>
          {t.retry}
        </Button>
      </AlertAction>
    </Alert>
  );
}

/** False if the browser refused, or has no clipboard (a page not in a secure context). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Copies a text (a code, file:line places, a note); «Copied» for two seconds. */
export function CopyButton({ text, label = t.copy }: { text: string; label?: string }) {
  const [result, setResult] = useState<"" | "done" | "failed">("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    // SEC-161-08: «Copied» only if it was; the clipboard still has what it had before.
    setResult((await copyText(text)) ? "done" : "failed");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setResult(""), 2000);
  };
  return (
    <Button variant="outline" size="sm" onClick={() => void copy()}>
      {result === "done" ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
      <span aria-live="polite">{result === "done" ? t.copied : result === "failed" ? t.copyFailed : label}</span>
    </Button>
  );
}

/** Priority as a badge: P0 and P1 stand out, without department colours. */
export function PriorityBadge({ priority }: { priority: string }) {
  if (!priority) return <span className="text-muted-foreground">—</span>;
  const strong = priority === "P0" || priority === "P1";
  return (
    <Badge variant={priority === "P0" ? "destructive" : strong ? "secondary" : "outline"} className="font-mono">
      {priority}
    </Badge>
  );
}

/** A «new» mark next to a call not seen yet (F66-UX-08). */
export function NewMark() {
  return (
    <Badge variant="default">{t.newMark}</Badge>
  );
}

/**
 * A number of Operations (F76-05, F76-DS-02): label in label-sm, value in mono, a line of context; a link when the number
 * has a view behind it. Not a live region: an update changes it silently (F76-A11Y-01).
 */
export function Metric({ label, value, note, to, tone }: { label: string; value: ReactNode; note?: ReactNode; to?: string | undefined; tone?: "warn" | "ok" | undefined }) {
  const body = (
    <>
      <span className="eyebrow">{label}</span>
      {/* The key restarts the motion-value animation of index.css when the number changes (F85-04). */}
      <span
        key={typeof value === "string" || typeof value === "number" ? value : undefined}
        data-slot="metric-value"
        className={cn("font-mono text-mono-lg font-semibold tabular-nums", tone === "warn" && "text-warn", tone === "ok" && "text-ok")}
      >
        {value}
      </span>
      {note && <span className="text-body-sm text-muted-foreground">{note}</span>}
    </>
  );
  const box = "flex min-h-24 flex-col gap-1 rounded-lg border bg-card p-3";
  return to ? (
    <a href={to} data-slot="metric" className={cn(box, "no-underline transition-colors duration-(--duration-state) hover:bg-secondary")}>
      {body}
    </a>
  ) : (
    <div className={box}>{body}</div>
  );
}

/** With more options than this a filter is a menu, not a row of toggles (F153-13). */
const MENU_AFTER = 8;

/**
 * One filter as a row of toggles with a visible label (F66-09); "" is «All». `labels` names the values (F77-02),
 * `counts` shows how many items each value would show (F78, D1).
 */
export function Filter({
  label,
  value,
  options,
  onChange,
  labels,
  counts,
  all = true,
}: {
  label: string;
  value: string;
  options: readonly string[];
  onChange: (v: string) => void;
  labels?: Record<string, string>;
  counts?: Record<string, number>;
  all?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const list = all ? ["", ...options] : options;
  const text = (o: string) => labels?.[o] ?? (o || t.all);
  const count = (o: string) => counts && <span className="font-mono text-xs tabular-nums text-muted-foreground">{counts[o] ?? 0}</span>;
  // F153-13: options written by hand can be whole sentences: each is cut with an ellipsis (the full text in the tooltip and
  // in the accessible name, which is the text itself), and with more than MENU_AFTER the row becomes a menu.
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-20 text-sm text-muted-foreground" aria-hidden>
        {label}
      </span>
      {options.length > MENU_AFTER ? (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger render={<Button variant="outline" size="sm" aria-label={`${label}: ${text(value)}`} className="max-w-full" />}>
            <span className={cn("min-w-0 max-w-60 truncate", !labels && "font-mono")} title={text(value)}>
              {text(value)}
            </span>
            {count(value)}
            <ChevronDownIcon aria-hidden />
          </PopoverTrigger>
          <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)]">
            <RadioGroup
              aria-label={label}
              value={value}
              onValueChange={(v) => {
                setOpen(false);
                onChange(String(v));
              }}
              className="max-h-72 gap-1 overflow-y-auto"
            >
              {list.map((o) => (
                <Label key={o || "all"} className="flex min-w-0 items-center gap-2 py-1 font-normal">
                  <RadioGroupItem value={o} />
                  <span className={cn("min-w-0 flex-1 truncate", !labels && "font-mono")} title={text(o)}>
                    {text(o)}
                  </span>
                  {count(o)}
                </Label>
              ))}
            </RadioGroup>
          </PopoverContent>
        </Popover>
      ) : (
        <ToggleGroup aria-label={label} variant="outline" size="sm" value={[value]} onValueChange={(v) => onChange(String(v[0] ?? ""))} className="max-w-full flex-wrap">
          {list.map((o) => (
            <ToggleGroupItem key={o || "all"} value={o} title={text(o)} className={cn("max-w-full", !labels && "font-mono")}>
              <span className="min-w-0 max-w-60 truncate">{text(o)}</span>
              {count(o)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
    </div>
  );
}

const STATE_ICON: Record<TaskState, typeof CheckIcon> = {
  todo: CircleIcon,
  inProgress: CircleDotIcon,
  blocked: BanIcon,
  inReview: EyeIcon,
  done: CheckIcon,
  cancelled: XIcon,
};

/** The state of a backlog task (F80): text and icon, not only colour. */
export function StateBadge({ state }: { state: TaskState }) {
  const Icon = STATE_ICON[state];
  const tone = state === "blocked" ? "border-warn/40 bg-warn/10 text-warn" : state === "done" ? "text-ok" : state === "inProgress" ? "border-primary/40 text-brand" : state === "cancelled" ? "text-muted-foreground line-through" : "";
  return (
    <Badge variant="outline" className={tone}>
      <Icon aria-hidden />
      {t.states[state]}
    </Badge>
  );
}

/**
 * Computed readiness (F96-05, GOV-03), next to the written state and never in its place: «Ready», or «Waiting for» with
 * the dependencies not done, each opening the inspector. The words, not the colour, set it apart from «Blocked».
 */
export function Readiness({ task, inspectHref }: { task: Pick<Task, "state" | "dependsOn" | "blockedBy">; inspectHref: (target: { kind: "task"; id: string }) => string }) {
  const value = readiness(task);
  if (value === null) return null;
  if (value === "ready") {
    return (
      <Badge variant="outline" className="text-ok">
        <CircleCheckIcon aria-hidden />
        {t.ready}
      </Badge>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1 whitespace-nowrap">
        <HourglassIcon aria-hidden className="size-3.5" />
        {t.waitingFor}
      </span>
      {task.blockedBy.map((id, i) => (
        <span key={id}>
          <a href={inspectHref({ kind: "task", id })} className="font-mono">
            {id}
          </a>
          {i < task.blockedBy.length - 1 && ","}
        </span>
      ))}
    </span>
  );
}

/** Who a task is for (F80): the agents named, each opening the inspector, then the departments without an agent. */
export function Assignees({ task, inspectHref }: { task: Pick<Task, "departments" | "agents">; inspectHref: (target: { kind: "agent"; id: string }) => string }) {
  const bare = task.departments.filter((d) => !task.agents.some((a) => a.startsWith(`${d}-`)));
  if (task.agents.length === 0 && bare.length === 0) return <span className="text-muted-foreground">—</span>;
  return (
    // min-h-6: each agent link is a 24 px target, also when they wrap one under the other (WCAG 2.5.8).
    <span className="flex flex-wrap items-center gap-x-2">
      {task.agents.map((id) => (
        <a key={id} href={inspectHref({ kind: "agent", id })} data-dept={id.split("-")[0]} className="inline-flex min-h-6 items-center gap-1.5 font-mono text-xs">
          <span aria-hidden className="size-2 shrink-0 rounded-full bg-dept" />
          {id}
        </a>
      ))}
      {bare.map((d) => (
        <DeptTag key={d} code={d} />
      ))}
    </span>
  );
}

/**
 * Text with `code` spans, as prose (F122-05: words are not broken like paths). A command is never split across lines
 * (F151-09: «--no-icon» broke at its hyphen on a phone).
 */
export const prose = (text: string) =>
  text.split("`").map((part, i) => (i % 2 ? <code key={i} className="font-mono whitespace-nowrap">{part}</code> : part));
