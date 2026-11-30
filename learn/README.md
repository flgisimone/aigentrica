# Learn

The site's study path on AI (`/it/impara`, `/en/learn`), built on AIgentrica's examples (F53). The package includes this folder and exports it as `@aigentrica/mcp/learn`; the site reads it at the exact version, with no copies of the texts. Format and checks: `packages/mcp/src/learn.ts` and `learn.test.ts`.

## Files

- `it/NN-id.md` and `en/NN-id.md`: one lesson per file, same name in both languages, numbered from 01 with no gaps.
- `it/glossario.md` and `en/glossary.md`: the glossary, with the same terms in the same order.
- `phases.md`: every completed phase of the plan with the linked lessons (ids separated by commas) or the note «no new concept».

## Lesson

```markdown
# Title

Slug: address-segment · Description: one line for the index

## In short
## The idea
## In AIgentrica
## Try it
## Terms
```

In Italian the labels are `Slug` and `Descrizione`, the sections «In breve», «L'idea», «In AIgentrica», «Prova», «Termini». Between 600 and 1200 words; short sentences, second person, acronyms spelled out, no numbers of agents or departments, facts about AI with source and date, no invented results (CONVENTIONS §1 and §3).

Bodies hold only paragraphs, lists, code blocks, bold, inline code and links. Links, the same and in the same order in both languages:

- `glossary.md#id` (`glossario.md#id` in Italian): a glossary term. «Terms» holds only these.
- `NN-id.md`: another lesson.
- `../../path`: a file of the repository, which must exist; «In AIgentrica» has at least one. The site points them to GitHub at the package version.
- `/path`: a page of the site, in the Italian form without the language (the site translates it). The last lesson leads to `/installa`.
- `https://…`: an external source.

## Glossary

```markdown
## Term
Id: id-equal-in-both-languages

Definition.
```

## Updating

At every phase close (CONVENTIONS §13.7) the phase's row is added to `phases.md` and the affected lesson is updated, in both languages; the site's `verify`, where the plan is, fails if the row of a completed phase is missing (F56).
