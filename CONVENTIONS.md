# AIgentrica conventions

Rules for anyone working on AIgentrica's code, people or agents. `AGENTS.md` completes them with the rules for agents and agencies (§16).

## 1. Purpose

AIgentrica is an MCP server with AI agents organised in departments, to use in your own projects; a website presents it (catalogue, departments, agent pages, installation). The one thing never to break is the **single source**: the files in `agents/` are the catalogue, and the website and the MCP server read them through `packages/catalog` without copying their text. The website does not invent people, customers, results or reviews, and always says that the agents are AI.

The rules serve three goals, in this order: keep the catalogue consistent and honest, keep the code simple and readable, deliver verified changes.

## 2. Workflow

### 2.1 Read first
Before changing code, read this document (the relevant sections), `AGENTS.md` and the acceptance criteria: the maintainer in the phase file in `plan/`, a contributor in the linked issue and in the `plan/` of their own clone (CONTRIBUTING.md). A script, library or configuration exists only if you find it in the repository, not because a document describes it.

### 2.2 Understand the existing code
Look at the files involved and their dependencies, look for helpers, types and components that already solve the problem, understand how data flows. Follow the existing patterns unless there is a concrete reason not to.

### 2.3 Clear up the ambiguities that matter
Go ahead on your own when the requirements are clear and the choices are low-risk and reversible. Ask the user when an ambiguity can change visible behaviour, catalogue content, security or scope. Product decisions are never taken silently.

### 2.4 The smallest solution that holds
Apply the Ponytail ladder in `AGENTS.md`. No unrelated refactoring, no unnecessary abstractions or dependencies, existing behaviour preserved.

### 2.5 Verify
Reread the diff, run the checks (§13), verify the acceptance criteria on the real implementation. Never claim a check passed if it was not run.

### 2.6 Phases and backlog
This section is for the maintainer. A contributor follows CONTRIBUTING.md and does not need the private repositories.

Work is split into phases, one at a time, listed in `plan/README.md` («Fasi» table) with the decisions taken. Since F149 `plan/`, `audit/` and `docs/` live at the root of the private repository `flgisimone/aigentrica-state` (locally `../aigentrica-state`; from F56 to F148 they were in `aigentrica-site`): the paths that mention them in this document are read there, and the plan is updated there even for phases that only touch this repository. Those private files are written in Italian (§3).
- **Phase file.** Each phase has `plan/NN-name.md` with goal, status, agencies, starting point, user decisions, `## Backlog`, `## Criteri di accettazione` and, at closing, «Fatto», «Verifiche» and «Rilievi aperti» (template: `plan/00-base.md`).
- **Backlog.** A table with ids `FN-NN`, task and priority (`P0`–`P3`, as in `AGENTS.md`), confirmed by the user at opening. A task is done when «Fatto» cites its id in bold (`**FN-NN**`) with the evidence: the local panel reads this format.
- **Opening.** The file's «proposte da confermare» are decided with the user; `phase/fN-name` is branched from `develop` (branches up to F58 used `fase/`).
- **Public issue (F179).** Every open phase that can be published has one issue labelled `planned` in this repository, in English: goal, main requirements, what is out of scope, status, and whether it is free (`help wanted`) or taken (an assignee). It is created or updated when the phase opens, linked from the phase file with `**Issue**:`, and closed when the phase closes. An accepted proposal becomes the issue of its phase. The user approves every text. Marketing phases, private paths and security findings are never published.
- **During.** Anything outside the scope becomes a backlog item or an open finding, not a change in passing (§14). Fixes outside a phase go on `fix/name`.
- **Closing.** Procedure in §13.7; «Rilievi aperti» stay visible until a later phase closes them with evidence.

## 3. Writing code

- **Readability first**: names that say what they hold, short functions with one responsibility, linear flow with early returns.
- **Simplicity**: the shortest code that stays clear. Nothing «for later».
- **DRY without overdoing it**: extract at the third repetition or when the logic must stay identical.
- **Constants**: no repeated magic values; acronyms, department names and code names live only in `packages/catalog/src/departments.ts`.
- **Language** (since F59): this repository is open source and written in **English**: code, identifiers, comments, test names, documents, examples, subagents, CI, commit messages. Never two languages in the same file or page (F31–F33).
  - Localised, one folder or file per language: `agents/<department>/it/` and `agents/<department>/en/` (role files, common rules, library), `starter/it/` and `starter/en/` (with their `.claude/agents/`), `learn/it/` and `learn/en/`, `guides/it/` and `guides/en/`, `README.md` with `README.it.md`, `CHANGELOG.md` with `CHANGELOG.it.md` (link to the other language at the top), the texts of the MCP server and the panel in `packages/mcp/src/texts/`. Default language: English on GitHub, npm and the MCP registry; on the website the browser's (`/it`, `/en`); in the server the system's, with `--lang`.
  - Unchanged: proper names (departments, acronyms, stars, role titles, products and standards), names of Italian laws and sources (in the original, with the translation next to them) and the keywords and options of external languages and tools.
  - In Italian texts the only English words allowed are those in the glossary of `plan/README.md`.
  - `npm run verify` flags Italian outside the localised paths (F59).
- **Comments**: explain why, not what. Short, in English. A deliberate simplification is marked with `ponytail:`, stating the limit and when to go beyond it.
- **Dead code**: remove it, do not comment it out.
- **Defences**: the catalogue validates the files in `agents/` when it reads them (title, numbering, one code name per file) and stops with a clear error; inside, rely on the types.

## 4. TypeScript

- `strict` stays on, with `noUncheckedIndexedAccess`. No `any`; `unknown` at the boundaries, then narrowing.
- Assertions (`as`, `!`) only where an earlier check guarantees them, with a comment if it is not obvious.
- A type is defined once and derived (`Pick`, `Omit`) instead of redefined: `Agent` and `Department` live in the catalogue and the website imports them.
- Only erasable syntax in the catalogue (`erasableSyntaxOnly`): Node runs the `.ts` files without compiling, for tests and scripts. Internal imports use the `.ts` extension.

## 5. Repository architecture

| Folder | Content |
|---|---|
| `agents/` | the role files of the five departments, one folder per language (`it/`, `en/`) with `sources.json` and `README.md` at the department root: the single source of the content |
| `packages/catalog/` | TypeScript with no dependencies: reads `agents/`, assigns acronyms and code names, returns `Department` and `Agent`; tests sit next to the code (`*.test.ts`) |
| `packages/mcp/` | (F5) the MCP server, which reads the same catalogue; since F17 it also exports it as `@aigentrica/mcp/catalog` for the website |
| `learn/` | (F53) the lessons and glossary of «Impara», in Italian and English, and the phase→lesson index; the package exports them as `@aigentrica/mcp/learn` for the website. Format in `learn/README.md` |
| `guides/` | (F157) the public documentation: five guides and, in `reference/`, the commands and options, same files and headings per language; the images come from `npm run readme-images` in `aigentrica-state`. The package includes the texts, and its README is a copy of the root one. `scripts/docs.test.ts` checks links, twins, tables and size |
| `starter/` | (F18) the project template that `aigentrica-mcp init` copies together with `agents/`, one folder per language with its subagents: only general rules, the stack parts «to fill in» |
| `.claude/agents/` | the roles as subagents for working on this repository, in English; `init` copies those of `starter/<lang>/.claude/agents/` into new projects under their own name, so they name the project only in «of the AIgentrica project.» |
| `installer/` | (F161) sources of the two files that install AIgentrica without a terminal; `scripts/installer-build.ts` builds them from the package's tarball. Contract with the page in `installer/README.md` |
| `scripts/` | what builds, checks or publishes the package: `release-pack.ts` and `installer-build.ts` (`release.yml`), `study.ts` (`study.yml`), `contribution-check.ts` with the limits of a small fix (`contribution.yml`, F179), `bot.ts` with the fixed messages to contributors (`bot.yml`, F179), the checks of `verify` on the language and on `examples/` |
| `examples/` | test cases and projects for measuring the agents; the archive of the measurement results is in the private repository since F59 |
| `LIBRARY.md` | (F25) format of the library cards and of `sources.json`, source levels and study cycle |

`plan/` (decisions and phases), `audit/` (findings) and `docs/` (reference material) have been in the private state repository `aigentrica-state` since F149, before that in the website repository since F56 (§2).

**What goes in `scripts/`** (since F164). A file enters `scripts/` only if `npm run verify` or a workflow uses it. A tool that only whoever develops AIgentrica runs by hand (panel screenshots, the update trial, measurements, statistics) goes in `tools/` of `aigentrica-state`, where one file, `tools/aigentrica.ts`, imports the sources of `../aigentrica`. The published package gets no function written only for those tools. CI here does not see them: a change that renames or removes something in `packages/mcp/src/` or `scripts/` also runs `npm run verify` in `aigentrica-state`.

The catalogue does not import Next, React or the browser (ESLint checks it): it must also serve the MCP server.

Since F17 the website is in the private repository `flgisimone/aigentrica-site` (locally `../aigentrica-site`): Next.js with App Router, `src/app/` pages, layouts and `globals.css` with the tokens, `src/components/` the components (`ui/` the shadcn ones), `src/lib/` the utilities, `e2e/` the Playwright tests. It installs `@aigentrica/mcp` at an exact version and reads its catalogue; the sections of this document about the website (§9, §11, §12, §13.4, §15.3) apply there.

## 6. Data and state

- The website has no database and no dynamic data: it reads the catalogue at build time with `loadCatalog()` and generates static HTML.
- Website content about departments or agents comes from the catalogue; text written by hand on the website neither repeats nor contradicts the role files.
- Pages are Server Components that read the catalogue at build time and are pre-generated (`generateStaticParams` for pages with parameters). No state library; `"use client"` only where an interaction needs it (today the Base UI components).

## 7. Boundaries: catalogue and role files

- Role files are named `NN-name.md` (from 01, no gaps); `00-common-rules.md` holds the department's common rules.
- A new role needs its code name in `departments.ts`: otherwise the catalogue stops.
- Once published, a code name never changes: it is also an identifier for the MCP server.

## 8. Interactions

- Links and buttons are native elements (`<a>`, `<button>`); navigation works without JavaScript.
- Every call to action says where it leads; a feature not yet available is declared as future, without fake links.

## 9. Components

- A React component does one thing and receives data already prepared from the catalogue as props; Server Component unless it needs state or events.
- Before creating a component, use the shadcn one (`npx shadcn add <name>` in the website repository, then adapted to the tokens); the files in `src/components/ui/` import `cn` from `@/lib/utils`.
- List keys are stable: the agent's `id` or the department's acronym.
- No UI framework in the browser (React, Vue…) without a decision in `plan/README.md`.

## 10. Access and protection

- No secrets in code or logs. `.env*` files stay out of git.
- The website is public and static: no forms, cookies or tracking without a decision in `plan/README.md` and a privacy review.

## 11. Interface, consistency and accessibility

- Use the tokens, never hand-written colours; each department has its accent colour. The website uses its own (`src/app/globals.css`, decision «Identità visiva»); the panel, and with it Projects and Cowork, uses the palette of the Stitch mockups in `packages/panel/src/index.css` (decision «Design del pannello (F85)»), with `--primary` as a fill and `--brand` for accent text. Motion tokens are shared, with the same names and values in both files.
- State is never conveyed by colour alone: there is always a sign, a shape or a text (the acronym next to the department colour).
- Semantic HTML: one `h1` per page, section headings, lists for lists, labels on controls.
- Keyboard: every action is reachable, focus is visible.
- WCAG 2.2 AA contrast: at least 4.5:1 for text, 3:1 for graphical elements; this applies to every accent on the dark background.
- Responsive from 360 px with no horizontal page scroll.
- Motion (decision «Movimento (F85)», since 2026-12-05): no static pages or components. Changing view or page has a short transition; components enter, leave and change state with brief motion; every interactive element gives visible feedback on hover, press, focus, selection and opening. Every new phase applies this to what it builds. Only `transform` and `opacity`, with the motion tokens shared by panel and website (`--duration-state` 100 ms, `--duration-enter` 200 ms, `--duration-exit` 150 ms, `--duration-page` 280 ms, `--ease-state`, `--ease-enter`, `--ease-exit`, `--motion-distance` 8 px, `--stagger` 30 ms): movements of at most 8 px, scale not below 0.96, entrances only when an element mounts (never on a data refresh), focus never animated, no continuous or flashing motion except loading indicators, no layout shift, no new dependency. The only exception is the accordion, which animates its height when the user opens it.
- `prefers-reduced-motion` respected, and in the panel also its «reduced motion» preference: motion is never the only carrier of information and is off when requested.
- Website texts short, in both languages, with the glossary of `plan/README.md` for Italian.

## 12. Performance and reliability

- Optimise only on measurements.
- New dependencies need a reason and the user's ok; look at the standard library and the platform first. Versions are pinned exactly.
- System fonts or a single self-hosted font (`next/font`); images with `next/image`; no third-party scripts.

## 13. Tests and checks

### 13.1 What to test
Test behaviour and risks: the catalogue (counts, unique code names, numbering, malformed files), the MCP server and, in the website repository, that the website shows the catalogue data. A fixed bug gets its regression test. A phase that reads or writes an external service (GitHub so far) is also tried against the real service before the release, not only against the fakes of the tests: a test repository or account, the user's credentials typed by the user in the local command, never in the chat, and a cleanup at the end (since F141). During such a test `verify` runs only after the credential is removed from the keychain, and no credential function opens the system keychain by default, so a test never reads a real one (since F143).

### 13.2 Unit tests
With `node --test` next to the code (`packages/*/src/*.test.ts`, `scripts/*.test.ts`; `npm test`), with no extra dependencies.

### 13.3 Schema and migrations
There are no databases. The «format» to protect is the role file format (§7).

### 13.4 End-to-end tests
With Playwright in `e2e/` of the website repository, on the built site (since F1; since F17 only there). Accessibility is checked with axe: no serious or critical violations, except the listed open findings.

### 13.5 Checks before commit and merge
- `npm run verify`: typecheck (catalogue, MCP server and scripts with `tsc`), lint and unit tests. Before every commit.
- `npm run verify:e2e`: end-to-end tests, since F17 only in the website repository (there `verify` adds `next typegen` and the build). Before merging a phase that touches the website.

CI runs the same two scripts: if one is missing, that CI step is skipped.

### 13.6 Reporting results
Report the commands run and the real outcome, and say explicitly what was not verified.

### 13.7 Closing a phase
Work happens on `phase/fN-name` (or `fix/name` for a fix outside a phase), starting from `develop`. When the acceptance criteria are met, the phase is closed with these steps, in this order:

1. **Plan.** The phase file becomes «completata» with «Fatto», «Verifiche» (each acceptance criterion with its evidence), «Rilievi aperti» and «Retrospettiva»: what to change in the way of working, each point as «nessun cambiamento», a new row in «Decisioni» or a task of a future phase (since F72). Every open finding is also a GitHub issue in the repository where the work is (`gh issue create`, priority and phase in the title, the link in the plan), closed with the evidence when the plan closes it. A security finding that can still be exploited has no public issue: it stays in the private plan. Close the `planned` issue of the phase, or update it if work remains (§2.6). Update the row in «Fasi» and, if needed, «Decisioni» and «Glossario» in `plan/README.md`; a decision that replaces another marks the old row «sostituita da «Tema»» in the «Stato» column, without deleting it. Add the phase's row to `learn/phases.md`: the «Learn» lessons that use it as an example, updated in Italian and English, or the note «no new concept»; the `verify` of `aigentrica-state`, which reads the plan, fails if it is missing (F53, F56, F149).
2. **Checks.** `npm run verify` and `npm run verify:e2e` (where it exists), with the real outcome.
3. **Proposal.** Present the user with the summary (§19) and the sequence of steps 4–7, with a single confirmation question. Without the ok nothing goes further; if the user asks for changes, start again from step 1.
4. **Commit** on the phase branch, in every repository touched (the plan is in the website one), with a message saying what changes. With the `coordinate` command the yes to the proposal covers one local commit per task; merge and push stay in the confirmation of step 3.
5. **Merge** into `develop` with `--no-ff` and the message «Merge phase/fN-name into develop».
6. **Push** `develop` and the phase branch; CI (`.github/workflows/ci.yml`) must turn green (`gh run list`, `gh run watch`). If it is red, fix it on a `fix/…` branch before opening the next phase.
7. **Index.** `tokensave sync` from the root of every repository touched.
8. **New session.** Tell the user that the state is complete in `plan/` and in git and that they can run `/clear`; the next phase starts again by reading `plan/README.md` and its file.

If a step fails, stop, report the error and do not skip to the next steps. A `fix/…` follows the same steps; the merge message is «Merge fix/name into develop».

### 13.8 Release to `main`
It is not part of closing a phase: it happens only when the user asks, with `develop` CI green.

**Package and website together.** A version of `@aigentrica/mcp` and the website are released in the same round, never one ahead of the other: develop → PR to `main` → tag → npm release and GitHub release with the installer → in the website the dependency at the new version and `npm run installer`, with releases, lessons, pages and texts that describe what is new → PR to `main` of the website → deploy (Neon migrations before the deploy); then `develop` realigned to `main` in both repositories. A phase that changes the package brings the website up to date before the closing confirmation (since F63).

1. Pull request from `develop` to `main` (`gh pr create --base main --head develop --title "Release: FN short description"`), merged with a merge commit when the `verify` check is green (`gh pr merge --merge`). The `main` ruleset forbids direct pushes, force pushes and other merge methods. **Right after, `develop` goes back to the same commit as `main`**: `git fetch`, on `develop` `git merge --ff-only origin/main`, push `develop`; `origin/develop` and `origin/main` must have the same hash. A note written after the release goes into `main` with another PR, then they are realigned again. `develop` and `main` are always aligned, in `aigentrica-site` too.
2. **Website**: since F17 Vercel publishes `main` of the private repository `aigentrica-site`, with the same rules (PR from `develop`, green CI). A package release reaches the website when the `@aigentrica/mcp` version is raised there: Dependabot opens the PR to `develop` of `aigentrica-site` within a day; merge it with green CI and then release the website to `main`.
   **One push at a time** (since F154): push `develop` and wait for its Vercel preview, merge the PR into `main` and wait for the production deploy, and only then realign `develop` to `main`. Pushes a few seconds apart can make Vercel cancel a deploy, the production one included, while GitHub still shows a green status for the same commit. The website is released only when the public pages show the new version (for example the command on `https://aigentrica.it/it/installa`), not when GitHub or Vercel says so.
   **Installer** (since F161): `/scarica` shows version, size and fingerprint from `src/lib/installer.json`. After the package release, `npm run installer` writes it from the GitHub release; right before the PR to `main`, `npm run installer:check` downloads the files from the page's links and compares them. The file is never written by hand nor from files built locally.
3. **MCP package**: with the version in `packages/mcp/package.json` (and `VERSION` in `prompt.ts`, the website command and the «Versions» of the READMEs) already updated on `main`, create the tag `vX.Y.Z` on `main` and push it; `.github/workflows/release.yml` checks, builds the tarball once and from it the installer files for macOS and Windows, publishes to npm with provenance after approval of the `npm` environment and, when npm serves that tarball, puts the installer files in the GitHub release `vX.Y.Z` (F161). Releases are immutable (repository setting, to be on before the tag): a published one is not corrected, a new version is released. If only the `release` job fails, rerun that job: npm is already published. The `versioni` ruleset lets only the repository administrator create `v*` tags.
4. **Exception, the first version of a new package**: npm configures the trusted publisher (from the package page or with `npm trust`) only on a package that already exists. For 0.1.0 of `@agentrica/mcp` the first version was published by hand from `main`, without provenance and without a tag. For `@aigentrica/mcp` (F54) a 0.0.0 placeholder without code is published by hand, then `npm trust github @aigentrica/mcp --file release.yml --repo flgisimone/aigentrica --env npm --allow-publish`, and 1.0.0 follows point 3; the placeholder is deprecated afterwards.

Deploys and publications always start with an explicit ok, separate from the phase one.

## 14. Scope and existing defects

- Do what the phase asks. A directly related defect is fixed in the same task and reported; the others become backlog items in `plan/`, not changes in passing.
- Existing behaviour is preserved unless the phase changes it.

## 15. Repository configuration

### 15.1 Monorepo
npm workspaces (`packages/*`); the common development dependencies (TypeScript, ESLint) live at the root, a package's own in its `package.json`. Node from the version in `.nvmrc`. Scripts run from the root (`npm run verify`).

### 15.2 TypeScript and ESLint
`tsconfig.base.json` strict for catalogue, MCP server and scripts; the website has its own strict `tsconfig.json` (with the Next plugin and `@/*`). TypeScript stays at 6 until typescript-eslint supports 7. `eslint.config.js` uses the recommended `typescript-eslint` rules, forbids Next and React in the catalogue and limits the complexity of a function to 28 (F145: the value only goes down, an exception states its reason on the line); the website uses `eslint-config-next`.

### 15.3 Next.js and Tailwind (website repository)
Next.js 16 with App Router and Turbopack. This version changes APIs and conventions: before writing code, read the relevant guide in `node_modules/next/dist/docs/` (the website's `AGENTS.md`, written by `next dev`, says so). No `output: export`: pages are pre-generated, but server routes remain possible.

The website reads the catalogue from `@aigentrica/mcp/catalog`, which finds `agents/` next to its own file (`import.meta.dirname`): this is why `next.config.ts` has `serverExternalPackages: ["@aigentrica/mcp"]`, which loads it from `node_modules` instead of bundling it. In this repository the catalogue finds `agents/` by walking up from the current folder (`findAgentsDir`), for tests and scripts.

Tailwind 4 with `@theme inline` in `src/app/globals.css`: the shadcn tokens (`--background`, `--card`, `--muted-foreground`…) hold the dark theme values; the department accents are `--aibpd` … `--aiwda` and `--dept`, which `[data-dept="ACRONYM"]` sets for the subtree (classes `text-dept`, `border-dept`, `bg-dept`). shadcn with the base-nova style on Base UI (`components.json`).

### 15.4 Agencies
Roles, activation and coordination of the agencies are in `AGENTS.md`, section «Agencies», and in `starter/en/docs/AI Multi-Agency System.md`. The agency rules add to this document, they do not replace it.

## 16. Instructions and conflicts

The order of precedence is: the user's explicit request, then decisions recorded in `plan/`, then this document, then `AGENTS.md` and the agencies' role files. If two rules contradict each other, report the conflict to the user instead of silently choosing one. `CLAUDE.md` imports `AGENTS.md`.

## 17. Definition of Done

**Implementation**: acceptance criteria met, code following these rules, no dead code, no secrets.

**Experience and reliability**: keyboard and contrast; 360 px; content from the catalogue; no invented claims.

**Verification**: `npm run verify` passed; `npm run verify:e2e` passed for the merge; new tests for new behaviour; Code Reviewer review.

**Communication**: phase file updated; open findings listed; user confirmation for commit, merge and push.

## 18. Exceptions

An exception to these rules is written in the «Decisioni» table of `plan/README.md` or in the phase file, with the reason, before the code.

## 19. Final answer

Whoever closes a task reports, in this order: what was done, files touched, checks run with the real outcome, agency roles consulted, findings still open and decisions the user needs to take.
