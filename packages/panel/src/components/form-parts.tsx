// The parts of the page's forms, shared by «Common settings» (F161-23) and «New project» (F161-06).
import type { ReactNode } from "react";
import { CONTROL } from "@/components/forms";
import { FieldLabel } from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

export const HINT = "text-body-sm text-muted-foreground";
/** A button that keeps the focus while it is off: «Save» after a save. */
export const OFF = "data-disabled:cursor-not-allowed data-disabled:opacity-50";
/** The ids of aria-describedby: only those shown. */
export const ids = (...list: (string | false | undefined)[]) => list.filter(Boolean).join(" ") || undefined;

/** A text that appears under an entry opens in height (F85); it is there from the start for who reads it. */
export function Reveal({ children }: { children: ReactNode }) {
  return (
    <div className="col-span-full grid grid-rows-[1fr] transition-[grid-template-rows] duration-(--duration-enter) ease-(--ease-enter) starting:grid-rows-[0fr]">
      {/* The padding leaves room for the focus ring, which overflow-hidden would cut. */}
      <div className="-mx-1 min-w-0 overflow-hidden px-1 pb-1">{children}</div>
    </div>
  );
}

/** The error of a field, under it: read through aria-describedby, without role="alert" (A151-02). */
export function FieldError({ id, text }: { id: string; text: string | undefined }) {
  return text ? (
    <p id={id} className="text-body-sm text-destructive">
      {text}
    </p>
  ) : null;
}

/** A few choices on one line, as radio buttons. */
export function Choices({ base, value, options, labelledBy, describedBy, onChange }: { base: string; value: string; options: readonly (readonly [string, string])[]; labelledBy: string; describedBy?: string | undefined; onChange: (value: string) => void }) {
  return (
    <RadioGroup value={value} onValueChange={(v) => onChange(String(v))} aria-labelledby={labelledBy} aria-describedby={describedBy} className="flex w-auto flex-wrap gap-x-5 gap-y-1">
      {options.map(([v, label]) => (
        <span key={v} className="flex min-h-6 items-center gap-2">
          <RadioGroupItem id={`${base}-${v || "none"}`} value={v} className={CONTROL} />
          <FieldLabel htmlFor={`${base}-${v || "none"}`} className="font-normal">
            {label}
          </FieldLabel>
        </span>
      ))}
    </RadioGroup>
  );
}
