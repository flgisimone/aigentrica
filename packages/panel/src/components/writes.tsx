// GitHub writes from the page (F142-05): the inspector's «On GitHub» section and one Dialog for every operation of the
// closed list (F142-01). The page sends only the operation's ids; the server (writes.ts) validates them, writes the text
// and keeps the approval. The Dialog shows what prepare returns, word for word: the state repository of the registry,
// the exact lines, the rows skipped and the keychain notice (W9), then writes only after «Approve and write».
import { useEffect, useRef, useState } from "react";
import { TriangleAlertIcon } from "lucide-react";
import { usePanelContext } from "@/components/panel-context";
import { toast } from "@/components/toaster";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel, FieldSet, FieldLegend } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { post } from "@/lib/api";
import { serverLang, t } from "@/lib/i18n";

export type WriteOp = keyof typeof t.gh.ops;
/** The ids an operation names (writes.ts, `Operation`): a task, a phase, a finding or nothing (O6). */
export type WriteArgs = { task: string } | { phase: string } | { source: string; finding: string } | Record<string, never>;

const OPEN_STATES = ["todo", "inProgress", "blocked", "inReview"] as const;

interface Prepared {
  approval: string;
  fingerprint: string;
  repository: string;
  lines: string[];
  skipped: string[];
  notice: string;
}
interface Executed {
  done: number;
  total: number;
  failed?: { status: number; permissions: string | null; public?: true };
}

type Step = { at: "input" } | { at: "preparing" } | { at: "review"; prepared: Prepared } | { at: "writing"; prepared: Prepared } | { at: "done"; text: string; detail: string; failed: boolean; server: boolean };

/** The «On GitHub» section: shown only when the registry gives the project a state repository. */
export function GitHubActions({ ops, args, what }: { ops: readonly WriteOp[]; args: WriteArgs; what: string }) {
  const { state, offline } = usePanelContext();
  const [op, setOp] = useState<WriteOp | null>(null);
  if (!state?.source?.repo || ops.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="eyebrow">{t.gh.section}</h3>
      <div className="flex flex-wrap gap-2">
        {ops.map((o) => (
          <Button key={o} variant="outline" size="sm" disabled={offline} onClick={() => setOp(o)}>
            {t.gh.ops[o]}
          </Button>
        ))}
      </div>
      {offline && <p className="text-body-sm text-muted-foreground">{t.gh.offline}</p>}
      {op && <WriteDialog key={op} op={op} args={args} what={what} onClose={() => setOp(null)} />}
    </section>
  );
}

function WriteDialog({ op, args, what, onClose }: { op: WriteOp; args: WriteArgs; what: string; onClose: () => void }) {
  const { refresh, offline } = usePanelContext();
  const title = useRef<HTMLHeadingElement>(null);
  const needsInput = op === "O2" || op === "O3";
  const [step, setStep] = useState<Step>({ at: needsInput ? "input" : "preparing" });
  const [newState, setNewState] = useState("");
  const [evidence, setEvidence] = useState("");
  const [error, setError] = useState("");

  // Every setState after the answer, so the first request can start from an effect.
  const request = async () => {
    const operation = { op, ...args, ...(op === "O2" ? { state: newState } : op === "O3" ? { evidence: evidence.trim() } : {}) };
    const reply = await post("/api/github/prepare", { operation });
    if (reply.status === 200) return setStep({ at: "review", prepared: reply.json as Prepared });
    const text = reply.status === 0 ? t.noResponse : reply.text || t.noResponse;
    // A refusal before any approval: back to the fields to correct them, or the reason with «Prepare again».
    if (needsInput) {
      setError(text);
      setStep({ at: "input" });
    } else setStep({ at: "done", text, detail: "", failed: true, server: reply.status !== 0 });
  };
  const prepare = () => {
    setError("");
    setStep({ at: "preparing" });
    void request();
  };
  // Operations without arguments are prepared as the Dialog opens, once (the ref survives StrictMode's second run).
  const started = useRef(false);
  useEffect(() => {
    if (needsInput || started.current) return;
    started.current = true;
    void request();
  });
  // The button pressed is gone with the review or the outcome: the focus goes back to the title, which is read next.
  useEffect(() => {
    if (step.at === "review" || step.at === "done") title.current?.focus();
  }, [step.at]);

  const approve = async (prepared: Prepared) => {
    // The button is disabled while writing: the focus moves to the title first, so it is not lost to the page.
    title.current?.focus();
    setStep({ at: "writing", prepared });
    const reply = await post("/api/github/approve", { approval: prepared.approval, fingerprint: prepared.fingerprint });
    const result = reply.status === 200 ? (reply.json as Executed) : null;
    if (!result) return setStep({ at: "done", text: reply.status === 0 ? t.noResponse : reply.text || t.noResponse, detail: "", failed: true, server: reply.status !== 0 });
    if (result.done > 0) void refresh(true);
    const f = result.failed;
    if (!f) {
      toast(t.gh.toast(what));
      return setStep({ at: "done", text: t.gh.written(result.done, result.total), detail: "", failed: false, server: false });
    }
    setStep({
      at: "done",
      failed: true,
      text: f.public ? t.gh.public : f.status === 0 ? t.gh.noAnswer : t.gh.failed(result.done, result.total, f.status),
      detail: f.permissions ? t.gh.permissions(f.permissions) : "",
      server: false,
    });
  };

  const busy = step.at === "preparing" || step.at === "writing";
  return (
    // While writing the Dialog stays open: the keychain may wait up to 2 minutes and the outcome must be seen.
    <Dialog open onOpenChange={(open) => !open && step.at !== "writing" && onClose()}>
      <DialogContent className="sm:max-w-lg" initialFocus={title} showCloseButton={step.at !== "writing"}>
        <DialogHeader>
          <DialogTitle ref={title} tabIndex={-1} className="outline-none">
            {t.gh.ops[op]}
          </DialogTitle>
          <DialogDescription>{what}</DialogDescription>
        </DialogHeader>

        {step.at === "input" && (
          <form
            id="gh-input"
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              prepare();
            }}
          >
            {op === "O2" ? (
              <FieldSet>
                <FieldLegend variant="label">{t.gh.newState}</FieldLegend>
                <RadioGroup value={newState} onValueChange={(v) => setNewState(String(v))}>
                  {OPEN_STATES.map((s) => (
                    <div key={s} className="flex items-center gap-2">
                      <RadioGroupItem id={`gh-state-${s}`} value={s} />
                      <Label htmlFor={`gh-state-${s}`} className="font-normal">
                        {t.states[s]}
                      </Label>
                    </div>
                  ))}
                </RadioGroup>
              </FieldSet>
            ) : (
              <Field>
                <FieldLabel htmlFor="gh-evidence">{t.gh.evidence}</FieldLabel>
                <Input id="gh-evidence" type="url" required value={evidence} placeholder="https://github.com/…" onChange={(e) => setEvidence(e.target.value)} />
                <FieldDescription>{t.gh.evidenceHint}</FieldDescription>
              </Field>
            )}
          </form>
        )}

        <div aria-live="polite" className="flex flex-col gap-3">
          {busy && (
            <p className="flex items-center gap-2 text-body-sm text-muted-foreground">
              <Spinner aria-hidden />
              {step.at === "writing" ? t.gh.waiting : t.gh.preparing}
            </p>
          )}
          {error && step.at === "input" && (
            <Alert variant="destructive">
              <TriangleAlertIcon aria-hidden />
              <AlertDescription lang={serverLang}>{error}</AlertDescription>
            </Alert>
          )}
          {step.at === "done" && step.text && (
            <Alert variant={step.failed ? "destructive" : "default"}>
              {step.failed && <TriangleAlertIcon aria-hidden />}
              <AlertDescription lang={step.server ? serverLang : undefined}>
                {step.text}
                {step.detail && <span className="mt-1 block font-mono text-xs break-all">{step.detail}</span>}
              </AlertDescription>
            </Alert>
          )}
        </div>

        {(step.at === "review" || step.at === "writing") && <Review prepared={step.prepared} />}

        <DialogFooter>
          {step.at !== "writing" && (
            <DialogClose render={<Button variant="outline" />}>{step.at === "done" ? t.gh.close : t.gh.cancel}</DialogClose>
          )}
          {step.at === "input" && (
            <Button type="submit" form="gh-input" disabled={offline || (op === "O2" && !newState)}>
              {t.gh.prepare}
            </Button>
          )}
          {(step.at === "review" || step.at === "writing") && (
            <Button disabled={step.at === "writing" || offline} onClick={() => void approve(step.prepared)}>
              {step.at === "writing" && <Spinner aria-hidden />}
              {t.gh.approve}
            </Button>
          )}
          {step.at === "done" && step.failed && (
            <Button variant="outline" disabled={offline} onClick={() => (needsInput ? (setError(""), setStep({ at: "input" })) : prepare())}>
              {t.gh.again}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** What prepare returned: the repository, the exact lines, the rows skipped, the W9 notice right above the buttons. */
function Review({ prepared }: { prepared: Prepared }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <p className="eyebrow">{t.gh.repository}</p>
        <p className="rounded-md bg-muted px-3 py-2 font-mono text-body-sm break-all">{prepared.repository}</p>
      </div>
      <div className="flex flex-col gap-1">
        <p className="eyebrow">{t.gh.lines}</p>
        <ol lang={serverLang} className="max-h-64 list-decimal space-y-1 overflow-y-auto rounded-md border px-3 py-2 pl-8 text-body-sm break-words">
          {prepared.lines.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ol>
      </div>
      {prepared.skipped.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="eyebrow">{t.gh.skipped}</p>
          <p className="font-mono text-body-sm break-words">{prepared.skipped.join(", ")}</p>
        </div>
      )}
      <p className="text-body-sm text-muted-foreground">{t.gh.validity}</p>
      <Alert>
        <TriangleAlertIcon aria-hidden />
        <AlertDescription lang={serverLang}>{prepared.notice}</AlertDescription>
      </Alert>
    </div>
  );
}
