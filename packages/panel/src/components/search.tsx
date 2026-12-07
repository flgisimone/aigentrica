// The search of Conversation, Activity and Roadmap (F86-03, F86-04): a labelled search field whose text lives in the
// address («?q=», replaced, no history entry per letter, as in Findings and Agents), and the matches marked in the text.
// The mark has its own background and weight, so it does not rely on colour alone (A11Y-03).
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { matchParts } from "@/lib/model";

/** The field's own text, kept in step with the address when the address changes from outside (a link, back). */
export function useAddressSearch(q: string, address: (q: string) => string): [string, (value: string) => void] {
  const [query, setQuery] = useState(q);
  const [fromAddress, setFromAddress] = useState(q);
  if (fromAddress !== q) {
    setFromAddress(q);
    setQuery(q);
  }
  return [
    query,
    (value) => {
      setQuery(value);
      window.location.replace(address(value));
    },
  ];
}

export function SearchField({ id, label, placeholder, value, onChange }: { id: string; label: string; placeholder: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Label htmlFor={id} className="text-sm font-normal text-muted-foreground">
        {label}
      </Label>
      <Input
        id={id}
        type="search"
        value={value}
        placeholder={placeholder}
        className="max-w-xs"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            e.preventDefault();
            onChange("");
          }
        }}
      />
    </div>
  );
}

export function Highlight({ text, q }: { text: string; q: string }) {
  return matchParts(text, q).map((p, i) =>
    p.hit ? (
      <mark key={i} className="rounded-sm bg-warn/25 font-semibold text-foreground">
        {p.text}
      </mark>
    ) : (
      p.text
    ),
  );
}
