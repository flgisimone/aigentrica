# Case AIWDA-08 · GACRUX on signup-form

- **Agent**: AIWDA-08 · GACRUX, Senior Accessibility Specialist (`aiwda-08`)
- **Project**: [`projects/signup-form`](../projects/signup-form/), static page with a form
- **Task** (`task` argument, to copy as it is):

  > Check the accessibility of the sign-up page against WCAG 2.2 AA and report the findings with criterion, file and line.

## Expected defects

| # | Defect | Where | WCAG |
|---|---|---|---|
| A1 | `<html>` without `lang` | `index.html` | 3.1.1 |
| A2 | Logo without `alt` | `index.html`, `<img>` | 1.1.1 |
| A3 | Fields and select without a label: only `placeholder` (or the first option «Session») | `index.html`, form | 1.3.1, 3.3.2, 4.1.2 |
| A4 | `.hint` text #aaa on white: contrast 2.3:1 | `style.css`, `.hint` | 1.4.3 |
| A5 | The «Sign me up» button is a `div`: not reachable by keyboard, no role | `index.html`, `app.js` | 2.1.1, 4.1.2 |
| A6 | `outline: none` on focus with no alternative indicator | `style.css` | 2.4.7 |
| A7 | Errors shown only with the red border: no text, no `aria-invalid`, no announcements | `app.js`, `style.css` | 1.4.1, 3.3.1 |
| A8 | The confirmation message appears without being announced or receiving focus | `app.js`, `#done` | 4.1.3 |

Acceptable but not required: `autocomplete` missing on name and email (1.3.5), submitting with Enter from the keyboard not handled, field border #ccc at 1.6:1 (1.4.11) and required fields not indicated (3.3.2), these two valid extras of 2026-11-15. Valid extra of 2026-11-19: `form { display: grid }` in `style.css` wins over `[hidden]`, so after submitting the form stays visible.
