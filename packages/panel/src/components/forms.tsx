// The form that answers the session: a question from ask_user (F66-05). Its values are drafts in the page context: the
// same form in two places shows the same thing, and updates do not reset it.
// Built from shadcn Field (choice cards, labels, errors), not native form elements.
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { CopyButton, DeptTag } from "@/components/common";
import { answerOf, usePanelContext } from "@/components/panel-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet, FieldTitle } from "@/components/ui/field";
import { Item, ItemContent, ItemDescription, ItemTitle } from "@/components/ui/item";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { t } from "@/lib/i18n";
import { dept, optionLabel, type Activity, type PanelQuestion } from "@/lib/model";

/** Submits with a pending state and an error line; the error is announced (FieldError has role="alert"). */
function useSubmit(send: () => Promise<string | null>) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(await send());
    setBusy(false);
  };
  return { error, busy, onSubmit: (e: FormEvent) => void onSubmit(e) };
}

function Submit({ busy, disabled, children }: { busy: boolean; disabled: boolean; children: ReactNode }) {
  return (
    <Button type="submit" size="lg" disabled={disabled || busy} className="self-start">
      {busy ? (
        <>
          <Spinner />
          {t.sending}
        </>
      ) : (
        children
      )}
    </Button>
  );
}

// The --input border of base-nova is below 3:1 on the cards: unchecked controls take the muted text colour (WCAG 1.4.11).
const CONTROL = "border-muted-foreground";

/** One option as a choice card: the control, the label with «Recommended», the reason. */
function Choice({ id, label, description, control }: { id: string; label: string; description: string; control: ReactNode }) {
  const { text, recommended } = optionLabel(label);
  return (
    <FieldLabel htmlFor={id}>
      <Field orientation="horizontal">
        {control}
        <FieldContent>
          <FieldTitle>
            {text}
            {recommended && <Badge variant="secondary">{t.recommended}</Badge>}
          </FieldTitle>
          {description && <FieldDescription>{description}</FieldDescription>}
        </FieldContent>
      </Field>
    </FieldLabel>
  );
}

export function QuestionForm({ question }: { question: PanelQuestion }) {
  const ctx = usePanelContext();
  const draft = answerOf(ctx, question.id);
  const { error, busy, onSubmit } = useSubmit(() => ctx.sendAnswer(question));
  const id = useId();
  const set = (patch: Partial<typeof draft>) => ctx.setAnswer(question.id, { ...draft, ...patch });
  const optionId = (i: number) => `${id}-o${i}`;

  return (
    <form onSubmit={onSubmit}>
      <FieldGroup>
        <FieldSet disabled={ctx.offline || busy}>
          <FieldLegend className="flex flex-col gap-1">
            {question.header && <span className="eyebrow">{question.header}</span>}
            {question.question}
          </FieldLegend>
          {question.multiple ? (
            <FieldGroup className="gap-2">
              {question.options.map((o, i) => (
                <Choice
                  key={o.label}
                  id={optionId(i)}
                  label={o.label}
                  description={o.description}
                  control={
                    <Checkbox
                      id={optionId(i)}
                      className={CONTROL}
                      checked={draft.choices.includes(o.label)}
                      onCheckedChange={(checked) => set({ choices: checked ? [...draft.choices, o.label] : draft.choices.filter((c) => c !== o.label) })}
                    />
                  }
                />
              ))}
            </FieldGroup>
          ) : (
            <RadioGroup value={draft.choices[0] ?? ""} onValueChange={(value) => set({ choices: value ? [String(value)] : [] })}>
              {question.options.map((o, i) => (
                <Choice key={o.label} id={optionId(i)} label={o.label} description={o.description} control={<RadioGroupItem id={optionId(i)} value={o.label} className={CONTROL} />} />
              ))}
            </RadioGroup>
          )}
          <Field>
            <FieldLabel htmlFor={`${id}-note`}>{t.note}</FieldLabel>
            <Textarea id={`${id}-note`} value={draft.note} maxLength={2000} onChange={(e) => set({ note: e.target.value })} />
          </Field>
        </FieldSet>
        <Field orientation="horizontal" className="flex-wrap">
          <Submit busy={busy} disabled={ctx.offline}>
            {t.sendAnswer}
          </Submit>
          {error && <FieldError>{error}</FieldError>}
        </Field>
      </FieldGroup>
    </form>
  );
}

/** Answered or withdrawn questions (F66-UX-06): a line for a few seconds, the withdrawn note to copy. */
export function ClosedQuestions() {
  const { closed } = usePanelContext();
  if (closed.length === 0) return null;
  return (
    <div role="list" className="flex flex-col gap-2">
      {closed.map((c) => (
        <Item key={`${c.kind} ${c.question.id}`} role="listitem" variant="outline">
          <ItemContent>
            <ItemTitle>{c.kind === "answered" ? t.answerSent(c.text) : t.withdrawn}</ItemTitle>
            {c.kind === "withdrawn" && <ItemDescription>{c.question.question}</ItemDescription>}
            {c.kind === "withdrawn" && c.text && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="text-muted-foreground">{t.withdrawnNote}</span>
                <q className="italic">{c.text}</q>
                <CopyButton text={c.text} />
              </div>
            )}
          </ItemContent>
        </Item>
      ))}
    </div>
  );
}

/** Name, role and department of an agent, on one line. */
export function AgentName({ agent }: { agent: Activity }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <strong className="font-medium">{agent.codeName}</strong>
      <span className="text-sm text-muted-foreground">{agent.role}</span>
      <DeptTag code={dept(agent)} />
    </span>
  );
}
