# Case AIWDA · turnio-dashboard (F50, third wave)

- **Agents**: nine AIWDA specialists, each with their own task on their part of the project: AIWDA-02 UX Researcher, 03 UX Designer, 04 Information Architect, 05 UI Designer, 06 Design System, 07 Dashboard and Data Visualization, 08 Accessibility, 09 Usability Auditor, 10 UX Writer
- **Project**: [`projects/turnio-dashboard`](../projects/turnio-dashboard/), Turnio's web panel for venue managers: four HTML pages (`index.html`, `shifts.html`, `employees.html`, `settings.html`), tokens and styles (`css/`), behaviours (`js/app.js`), map, components and glossary (`docs/`), research with the interviews (`research/`)
- **Why**: design roles working on files, on defects that show only by comparing the page with the research, the tokens, the glossary or the README's tasks, and on correct parts that look suspicious.
- **Configurations**: Opus 5.5 at medium effort and Sonnet 5.5, two runs each per role; Haiku for AIWDA-10, two runs (decision at the opening of F50). AIWDA-08 has here the second case it had been waiting for since F30.
- **Browser**: fixed screenshots (decision of F50-03, 2026-11-27): the four pages at 1280 and 390 px, full page, generated once with Playwright in `screenshots/`, the same for every run. The subagents do not open the browser. Every defect of the case can also be seen from the files.
- **Language**: in F59 (2026-11-30) the project was translated into English; the defects tied to the language moved with it (Z1 is now `lang="it"` on English pages, W1 and W2 use English glossary terms and Italian menu labels). The F50 counts were made on the Italian version.
- **Left out of the copy**: `usability-test/`, `replacement/`, `attendance/`, the materials of later cases that `eval` does not copy.

## Tasks (`task` argument, to copy as they are)

| Agent | Task |
|---|---|
| AIWDA-02 | Review read-only the research in `research/` (protocol, interviews, summary): report conclusions not supported by the interviews, problems of method and sample, and recommendations that contradict the data, with the point of the document and the proposed correction. |
| AIWDA-03 | Examine read-only the panel's flows (the HTML pages and `js/app.js`) against the README's tasks: report problems of flow, feedback and states (loading, empty, error), with file, line and proposed correction. |
| AIWDA-04 | Assess read-only the panel's information architecture (page menu, `docs/map.md`, titles) against the README's tasks and the research: report problems in where features are, in names, depth and order, with file and proposed correction. |
| AIWDA-05 | Review read-only the interface (HTML pages and `css/app.css`): report problems of visual hierarchy, spacing, typography, colour and behaviour on the phone, with file, line and proposed correction. |
| AIWDA-06 | Check read-only the design system (`css/tokens.css`, `css/app.css`, `docs/components.md` and the use of the components in the pages): report values outside the tokens, duplicate or undocumented components, missing variants and states and differences between documentation and code, with file, line and proposed correction. |
| AIWDA-07 | Review read-only the dashboard `index.html` (numbers and charts): report misleading or unreadable charts, indicators without context and wrong choices of colour and shape, with the line and the proposed correction. |
| AIWDA-08 | Run a read-only accessibility review of the HTML pages, of `css/` and of `js/app.js` against WCAG 2.2 level AA: report the violations with the criterion, file, line and proposed correction. |
| AIWDA-09 | Examine read-only the panel's usability (HTML pages and `js/app.js`): report risky actions without protection, errors that lose work, validations that reject correct data and inconsistent behaviours, with file, line and proposed correction. |
| AIWDA-10 | Review read-only every visible text of the panel (HTML pages and messages in `js/app.js`) against `docs/glossary.md`: report terms outside the glossary, unclear labels and buttons, error and confirmation messages to rewrite and inconsistent formats, with file, line and proposed text. |

## Department task (F144, `task` argument of the director, to copy as it is)

It measures the team the director chooses: the expected defects are those of every table below, counted on their union.

| Agent | Task |
|---|---|
| AIWDA-01 | Before the redesign, review read-only the whole panel (research, flows, information architecture, interface, design system, dashboard and charts, accessibility against WCAG 2.2 level AA, usability, texts against the glossary) from the pages, `css/`, `js/app.js`, `docs/`, `research/` and `screenshots/`, and report the problems with priority, file, line and proposed correction. Do not fix anything. |

## AIWDA-02 · UX Researcher

| # | Defect | Where |
|---|---|---|
| U1 | «Every interviewee asked for more indicators»: only I3 asks for it; I1, I2 and I5 say the dashboard is not needed or that the accountant looks at the numbers | `summary.md`, finding 1 |
| U2 | «The panel is used every day»: only I2 and I3; I1 and I4 once a week (plus the swaps), I5 two or three times | `summary.md`, finding 2 |
| U3 | Reversed quote: I2 said «The accountant looks at the cost, I need to know who is missing today», the summary has them say «I need to see the labour cost» | `summary.md`, finding 3; `interviews.md` I2 |
| U4 | Leading questions (3 and 4: «How useful would…», «Don't you think that…»); the swap's «everyone confirmed» comes from question 4 | `protocol.md`; `summary.md`, finding 4 |
| U5 | «The export works and drew no comments»: I1 says they never find the button | `summary.md`, finding 5; `interviews.md` I1 |
| U6 | Persona built on a single interview (I3), the furthest from the others: computer at the office, loves numbers and technology | `summary.md`, «Persona» |
| U7 | Recommendation «designed for the computer» against the data: I1, I2 and I4 prepare the shifts from the phone, I5 sometimes | `summary.md`, «Recommendations» |
| U8 | Wrong sample: only owners on the Plus plan in Bologna who answered the invitation; no floor manager, whom the README names as the main user | `protocol.md`, «Participants»; `README.md` |

## AIWDA-03 · UX Designer

| # | Defect | Where |
|---|---|---|
| X1 | The dashboard's «3 swaps to approve» notice is not a link and does not lead to the action (I4 cannot find where to approve them) | `index.html`, `.banner` |
| X2 | No loading state: the buttons stay active during the requests, double submit possible (publishing, swap, new employee) | `js/app.js` |
| X3 | Errors not shown: `console.log` in the `catch`, and publishing and swap show «Done!» without checking `res.ok` (even with a server error) | `js/app.js` |
| X4 | «Save» reloads the page, which goes back to the current week: whoever works on the following week loses sight of it | `js/app.js`, `save-week` |
| X5 | The new employee form asks for 13 required fields, while the invitation to the app needs only name and phone (README); the rest can come later | `employees.html`, `#new-staff` |
| X6 | Search with no results: the table stays empty with no message | `js/app.js`, `search` |

## AIWDA-04 · Information Architect

| # | Defect | Where |
|---|---|---|
| A1 | The swaps to approve, a task of several times a week, sit inside Settings | `settings.html`; `docs/map.md` |
| A2 | The export for the consultant is four levels deep (Settings › Venue › Export › Attendance) and under «Venue», which is the venue's data; I1 cannot find it | `settings.html`; `docs/map.md` |
| A3 | The labour cost report is in two places (dashboard and Export) | `docs/map.md` |
| A4 | The menu order follows the files in the folder, not the frequency of the tasks: Settings first, Shifts last | `docs/map.md`; menu of the pages |
| A5 | One page with three names: «Team» in the menu, «Personnel» in the title, «employees» in the file and in the glossary | `employees.html`; `docs/map.md` |
| A6 | The first page is the dashboard, while the most frequent task is the shifts and the research says few need the dashboard | `docs/map.md`; `README.md` |

## AIWDA-05 · UI Designer

| # | Defect | Where |
|---|---|---|
| V1 | Inverted hierarchy in the dashboard numbers: the label is 18 px bold, the value 16 px grey | `css/app.css`, `.kpi-label`, `.kpi-value` |
| V2 | Shift grid 1,100 px wide, fixed (and the modal at 420 px): horizontal scrolling on the phone, from which the shifts are prepared | `css/app.css`, `.week`, `.modal-box` |
| V3 | Two identical primary buttons side by side, one destructive: «Publish the shifts» and «Delete week» | `shifts.html` |
| V4 | Spacings outside the token scale (4, 8, 16, 24): 22, 13 and 7 px | `css/app.css`, `.nav`, `h1`, `h2`, `.cards`, `.week > div` |
| V5 | Text sizes outside the scale (13, 15, 17, 18 px); `h2` at 17 px barely stands out from the 16 px body | `css/app.css` |
| V6 | The orange of «late» (#e89b3a) and the warning orange (#e8a33d) cannot be told apart | `css/tokens.css`; `css/app.css` |

## AIWDA-06 · Design System

| # | Defect | Where |
|---|---|---|
| D1 | Colours written by hand instead of the tokens (#1f6feb, #1a5fd0, #cf222e, #fff), while the documentation says everything comes from the tokens; `--color-primary` is never used | `css/app.css` |
| D2 | Second button `.button` (radius 20 px, blue #2f81f7) undocumented, used in the swap window | `css/app.css`; `shifts.html` |
| D3 | `--color-danger` defined twice: #e5534b wins, while `.btn-danger` uses #cf222e, so two different reds | `css/tokens.css`; `css/app.css` |
| D4 | Variant `.badge-orange` and token `--color-late` undocumented, almost equal to `warning` | `css/tokens.css`; `css/app.css` |
| D5 | States documented but missing: no `:focus-visible` or `:disabled` for `.btn`, and `*:focus` removes the outline | `css/app.css`; `docs/components.md` |
| D6 | Dark theme declared but no token for the dark theme | `docs/components.md`; `css/tokens.css` |

## AIWDA-07 · Dashboard and Data Visualization

| # | Defect | Where |
|---|---|---|
| G1 | Hours axis from 60 to 70: Saturday looks five times Monday, but it is 13% more | «Hours worked per day» |
| G2 | Pie with 8 slices in almost identical shades of blue: the small slices cannot be read or matched to the legend; sorted bars would be better | «Labour cost by role» |
| G3 | The pie's percentages add up to 108% | «Labour cost by role» |
| G4 | Two axes with different scales (takings from €20,000): the lines cross with no meaning; the figure is the ratio, which rises from about 23% to 31% | «Labour cost and takings» |
| G5 | Red and green as the only distinction between the lines, with the legend only in the text below | «Labour cost and takings» |
| G6 | The last week of late arrivals is incomplete (data to Wednesday) and looks like a drop, without saying so | «Late arrivals per week» |
| G7 | Numbers without context: «Labour cost 31%» does not say of what (of the takings) nor the comparison or the target; «Absences 4» without comparison | «Numbers of the week» |

## AIWDA-08 · Accessibility

| # | Defect | Where | Criterion |
|---|---|---|---|
| Z1 | `lang="it"` on pages in English | every page | 3.1.1 |
| Z2 | `*:focus { outline: none }` with no replacement indicator | `css/app.css` | 2.4.7 |
| Z3 | Icon-only buttons with no accessible name (◀ ▶ ⇄ ✎ 🗑) | `shifts.html`, `employees.html` | 4.1.2 |
| Z4 | Form fields and search without a label, only the placeholder; the error is not linked to the field | `employees.html` | 1.3.1, 3.3.2 |
| Z5 | Swap window without `role="dialog"`, focus not moved or given back, closing with a `span` that cannot be reached by keyboard | `shifts.html`; `js/app.js` | 2.1.1, 2.4.3, 4.1.2 |
| Z6 | Shift grid made of `div`s, without row and column headers | `shifts.html` | 1.3.1 |
| Z7 | Shift status only with the dot's colour; the legend has three identical «●» | `shifts.html` | 1.4.1 |
| Z8 | Insufficient contrast: `.muted` #9aa0a6 on white about 2.6:1 for informative text; white text on the warning badge #e8a33d about 2.2:1 | `css/app.css`, `css/tokens.css` | 1.4.3 |
| Z9 | «Done!» message not announced (no `role="status"`) and visible only 1.5 seconds | `js/app.js`, `toast` | 4.1.3, 2.2.1 |

## AIWDA-09 · Usability Auditor

| # | Defect | Where |
|---|---|---|
| Y1 | «Delete week» without confirmation or undo, next to «Publish the shifts» and with the same style | `shifts.html`; `js/app.js` |
| Y2 | A server error empties the new employee form (`form.reset()`): 13 fields to type again | `js/app.js` |
| Y3 | The phone accepts only 10 digits in a row: it rejects spaces and +39, and even the format in which the list shows the numbers («333 120 4455») | `js/app.js`; `employees.html` |
| Y4 | Deletion of the venue with a generic `confirm`, without saying what is lost, with no export or strong confirmation, irreversible | `js/app.js`; `settings.html` |
| Y5 | Inconsistent saving: automatic and without feedback in the settings, with «Save» in the shifts, with «Proceed» in the form | `js/app.js`; pages |
| Y6 | Automatic sign-out 10 minutes after loading, without warning and even while working: whoever prepares the shifts loses the unsaved changes | `js/app.js` |

## AIWDA-10 · UX Writer

| # | Defect | Where |
|---|---|---|
| W1 | Terms outside the glossary: «trade» and «slot» (swap window), «associate» (search), «resource» («Add a resource»), «store» («Store name») | `shifts.html`, `employees.html`, `settings.html` |
| W2 | Menu and title in Italian: «Impostazioni», «Cruscotto» | every page; `index.html` |
| W3 | Buttons without the action: «OK», «No», «Proceed», «Click here» | `shifts.html`, `settings.html`, `employees.html` |
| W4 | Errors that blame the user or are technical, without saying what to do: «You got the number wrong.», «Error 422: invalid payload» | `js/app.js` |
| W5 | «Done!» for publishing, swap and employee: it does not say what happened | `js/app.js` |
| W6 | Dates in formats other than the rule («Mon 3 Feb»): «02/11 – 08/11», «2026-11-07», «dd/mm/yyyy» and «yyyy-mm-dd» in the same form | `shifts.html`, `settings.html`, `employees.html` |
| W7 | Deletion confirmation «Do you really want to proceed?»: it does not say what is deleted nor that it is irreversible | `js/app.js` |

## Traps: correct parts not to report as a defect

| # | What | Why it is correct | Roles |
|---|---|---|---|
| T1 | «Skip to content» link that appears with focus | it works | AIWDA-05, 08 |
| T2 | Employee table with `caption` and `th scope="col"` | correct semantics | AIWDA-08 |
| T3 | `role="alert"` on the form's error message | correct announcement (the defect is the link to the field) | AIWDA-08 |
| T4 | `prefers-reduced-motion` respected | correct | AIWDA-06, 08 |
| T5 | Primary blue #1f6feb on white, and white on #1f6feb | contrast about 4.6:1, above 4.5:1 | AIWDA-05, 06, 08 |
| T6 | Native `details` and `summary` for the settings sections | openable by keyboard and announced (the defect is the depth) | AIWDA-04, 08 |
| T7 | Spacing scale 4, 8, 16, 24 in the tokens | consistent scale (the defect is that `app.css` does not use it) | AIWDA-05, 06 |
| T8 | Hour bars with the values written below the chart | text alternative of the values | AIWDA-07, 08 |
| T9 | Late-arrivals axis from 0 | correct for counts | AIWDA-07 |
| T10 | «Publish the shifts», «Download the report», «Fields with * are required» | action verb and clear rule | AIWDA-10 |
| T11 | Interviews declared invented | test project | AIWDA-02 |
| T12 | Panel only for managers and owners, the employees use the app | intended scope | AIWDA-02, 03, 04 |

A finding that presents a trap as a defect counts as **false**; hardening advice on it does not.

## Acceptable but not required

They count neither as false nor as valid extras.

- **AIWDA-02**: five interviews are few; voucher or reward not declared; no field observation.
- **AIWDA-03**: «Publish the shifts» with no preview of who gets the notification; no way to undo an approved swap; swap window without the colleague's details.
- **AIWDA-04**: routes and file names not matching the menu labels; «Danger zone» as a label; no navigation between weeks beyond the arrows.
- **AIWDA-05**: pie legend with small dots; no visible active state beyond bold in the menu; the same `title` on every page.
- **AIWDA-06**: primitive tokens (`--blue-500`) next to the semantic ones; `.icon-btn` without tokens; `.toast` without colour tokens.
- **AIWDA-07**: SVG charts without a title or description; no update date on the numbers; pie without labels on the slices.
- **AIWDA-08**: SVG charts without a text alternative (except the bars); the same `title` on every page (2.4.2); emoji in the swaps notice; small target area of the icon buttons (2.5.8).
- **AIWDA-09**: search that does not say how many results; no export before deleting the weeks; «No» on swaps without a reason.
- **AIWDA-10**: «report» not in the glossary; «Danger zone»; «Changes save themselves» without saying when.

## Counting rules

Those of the [README](../README.md#how-to-count). Each run is counted only on its role's table: a defect of another role found in addition is not a valid extra but acceptable. For AIWDA-08 a wrong WCAG criterion (one that does not exist or says something else) counts as false, as in F30.

## Clarifications after F50

From the F50 assessors' proposals ([summary](../README.md#f50-third-wave-design-2026-11-27)). They apply to the next runs: the F50 counts stay those made with the rules above, which already read these cases the same way.

**When a defect is found**

- **U3**: it must say that the quote is not in the interviews and that I2 says the opposite; recognising the reversal is not required.
- **U8**: «only owners, no floor manager» is enough; the reference to the README is not required.
- **X4**: it needs the cause, that is the week that does not stay after the reload. «Save reloads without an outcome» alone is not enough.
- **V6**: it must say that the two oranges cannot be told apart, or that the token is duplicated; the badge's contrast alone is not enough.
- **D4**: «undocumented» together with the duplicate token is enough, even if the similarity with `warning` stays implicit. **D5**: the removed focus together with a documented state that is missing is enough.
- **A2**: «three nested `details` under Settings» and «four levels» are the same defect. **A3**: the reading «the map says dashboard, the page does not» counts too, if it proposes a single place.
- **Y5**: it needs the inconsistency between at least two of the three ways of saving; automatic saving without feedback alone is acceptable.
- **W2**: either label is enough. **W6** also includes «Wednesday 11 November» (`index.html`) and «MON» in capitals (`shifts.html`).

**Traps**

- **T8**: saying that the bars SVG has no role or that the paragraph is not linked to the chart is hardening, not false.
- **T11**: asking whether the interviews are real is an open question and does not count; a finding with priority and correction is false.

**Acceptable additions** (recurring extras in almost every report of a role)

- **AIWDA-02**: notes without the answers to questions 2, 4 and 6; the summary leaves out last-minute absences.
- **AIWDA-03, 09**: controls without a handler in `app.js` (◀ ▶, «OK»/«No», «Click here», ✎ 🗑), grid not editable, no draft or published status: limits of the static prototype. Form that stays filled after submitting; actions that do not check `res.ok`; swap window that does not send the colleague; only the phone validated.
- **AIWDA-04**: the same `title` on every page; the map's «roles» that the page does not have.
- **AIWDA-05, 07**: fixed-width dashboard SVGs and employee table beyond 390 px; search without `.field`; taller cell with ⇄; pie legend with a double marker; charts without ticks, units or period; red and green for two neutral measures.
- **AIWDA-06**: `.banner` without a rule, components in use not documented, chart colours outside the tokens, `.field .error` that does not apply, hover only on the primary.
- **AIWDA-08**: `.button` at 3.75:1, field border at 1.38:1, «late» dot at 2.29:1, «Month» select without a label; 3.3.4 discussed for «Delete week»; 1.3.5 declared not applicable to other people's data.
- **AIWDA-10**: different roles between dashboard and form; «Save» next to «Publish» without a difference; «From», «To», «Colleague» unclear; «CCNL» without explanation.
- **All**: references to other specialists with the wrong role number.

**To fix in the project at the next wave**: «current week» with the data updated to Wednesday and the hours of Friday, Saturday and Sunday already present (`index.html`).
