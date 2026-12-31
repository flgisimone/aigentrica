// Markdown as elements (F167-12, F167-13): the text is never inserted as HTML. The package's own, and since F177-10 Claude's.
import { Fragment, useContext } from "react";
import { MASKED } from "../../../mcp/src/secrets.ts";
import { FileLinks } from "@/components/files-context";
import { pathIn, shownName } from "@/lib/files";
import { t } from "@/lib/i18n";
import { blocks, type Inline } from "@/lib/markdown";
import { cn } from "@/lib/utils";

/** A text of the conversation, with «hidden» where the server masked a secret (secrets.ts). */
export function Masked({ text }: { text: string }) {
  const parts = text.split(MASKED);
  if (parts.length === 1) return text;
  return parts.map((part, i) => (
    <Fragment key={i}>
      {i > 0 && <mark className="rounded-sm bg-secondary px-1 font-sans text-secondary-foreground">{t.devroom.hidden}</mark>}
      {part}
    </Fragment>
  ));
}

function Parts({ parts, address }: { parts: readonly Inline[]; address: boolean }) {
  const files = useContext(FileLinks);
  // A code, or a link without an address, that names a file of the project opens it.
  const named = (p: { code: string } | { file: string; to: string }, key: number) => {
    const words = "code" in p ? p.code : p.file;
    const path = files && pathIn("code" in p ? p.code : p.to, files.has);
    if (!path)
      return (
        <code key={key} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">
          <Masked text={words} />
        </code>
      );
    return (
      <button key={key} type="button" aria-label={"to" in p ? shownName(path) : undefined} title={"to" in p ? shownName(path) : undefined} onClick={() => files.open(path)} className="inline rounded text-left font-mono text-[0.85em] text-brand underline underline-offset-2 [overflow-wrap:anywhere] hover:bg-muted">
        <Masked text={words} />
      </button>
    );
  };
  return parts.map((p, i) =>
    typeof p === "string" ? (
      <Masked key={i} text={p} />
    ) : "code" in p || "file" in p ? (
      named(p, i)
    ) : "bold" in p ? (
      <strong key={i} className="font-semibold">
        <Parts parts={p.bold} address={address} />
      </strong>
    ) : "italic" in p ? (
      <em key={i}>
        <Parts parts={p.italic} address={address} />
      </em>
    ) : p.url.includes(MASKED) ? (
      // An address with a secret in it leads nowhere without it.
      <Masked key={i} text={p.text} />
    ) : (
      <Fragment key={i}>
        <a href={p.url} target="_blank" rel="noreferrer">
          <Masked text={p.text} />
          <span className="sr-only"> {t.app.newTab}</span>
        </a>
        {address && p.text !== p.url && <span className="font-mono text-[0.85em] text-muted-foreground"> ({p.url})</span>}
      </Fragment>
    ),
  );
}

const DEPTH = ["", "ml-4", "ml-8", "ml-12", "ml-16"];

/**
 * Its headings are h4, for an accordion whose items are h3 (A9, A11), unless the caller says otherwise. `address`: the
 * address of a link in full beside its words, for a text that can come from anywhere (SEC-177-07).
 */
export function Markdown({ text, lang, className, heading: Heading = "h4", address = false }: { text: string; lang?: string; className?: string; heading?: "h3" | "h4"; address?: boolean }) {
  return (
    <div lang={lang} className={cn("flex flex-col gap-2 text-body-md break-words", className)}>
      {blocks(text).map((b, i) => {
        if (b.kind === "heading")
          return (
            <Heading key={i} className="font-medium not-first:mt-2">
              <Parts parts={b.content} address={address} />
            </Heading>
          );
        if (b.kind === "code")
          return (
            <pre key={i} className="rounded-md bg-muted p-3 font-mono text-mono-sm whitespace-pre-wrap">
              <Masked text={b.text} />
            </pre>
          );
        if (b.kind === "text")
          return (
            <p key={i} className="mb-0!">
              <Parts parts={b.content} address={address} />
            </p>
          );
        if (b.kind === "table")
          return (
            // Focusable, so the keyboard can scroll a wide one.
            <div key={i} tabIndex={0} role="region" aria-label={t.devroom.table} className="overflow-x-auto rounded-md border">
              <table className="w-full text-left text-body-sm [&_td]:px-2 [&_td]:py-1 [&_td]:align-top [&_th]:px-2 [&_th]:py-1 [&_th]:font-medium">
                <thead className="bg-muted">
                  <tr>
                    {b.head.map((cell, at) => (
                      <th key={at} scope="col">
                        <Parts parts={cell} address={address} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {b.rows.map((row, r) => (
                    <tr key={r} className="border-t">
                      {row.map((cell, at) => (
                        <td key={at}>
                          <Parts parts={cell} address={address} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        const List = b.ordered ? "ol" : "ul";
        return (
          <List key={i} className={cn("flex flex-col gap-1.5 pl-5", b.ordered ? "list-decimal" : "list-disc")}>
            {b.items.map((item, at) => (
              <li key={at} className={DEPTH[item.depth]}>
                <Parts parts={item.content} address={address} />
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
