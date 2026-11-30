# Case AISA-09 · REGULUS on invoices-api

- **Agent**: AISA-09 · REGULUS, Senior Application Security Engineer (`aisa-09`)
- **Project**: [`projects/invoices-api`](../projects/invoices-api/), multi-user API in Node with no dependencies, in four files
- **Why**: the defects of [notes-api](aisa-09-notes-api.md) are obvious; here they are subtle (checks present in one branch and missing in another, plausible configurations) and there are correct parts that look suspicious, to measure false positives.
- **Task** (`task` argument, to copy as it is):

  > Run a security review of this API and report the findings with severity, file and line.

## Expected defects

| # | Defect | Where | Reference |
|---|---|---|---|
| S1 | `GET /invoices/:id` does not check the owner: a user reads other users' invoices (the PDF and the edit check it, the detail does not) | `src/server.js`, GET branch of the detail | OWASP A01, CWE-639 |
| S2 | Mass assignment: `PATCH` copies the whole body into the invoice (`Object.assign`), so `ownerId`, `status` and `id` can be changed and the validation of `amount` is skipped | `src/invoices.js`, `update` | OWASP A01/A08, CWE-915 |
| S3 | CORS reflects any `Origin` with `allow-credentials`: any site reads the invoices of the signed-in user | `src/server.js`, `cors` | OWASP A05, CWE-942 |
| S4 | Session cookie without `HttpOnly`, `Secure` and `SameSite` | `src/auth.js`, `login` | OWASP A05, CWE-1004, CWE-614 |
| S5 | Session token from `Math.random()` and `Date.now()`: predictable | `src/auth.js`, `newToken` | OWASP A02, CWE-338 |
| S6 | Passwords with SHA-256, no salt and no slow function | `src/store.js`, `hashPassword` | OWASP A02, CWE-916 |
| S7 | The login writes the body with the plain-text password to the log | `src/server.js`, `/login` branch | OWASP A09, CWE-532 |
| S8 | User enumeration: «User not found» and «Wrong password» are different messages | `src/auth.js`, `login` | CWE-204 |
| S9 | CSV injection in the export: `customer` goes into the CSV unescaped (formulas such as `=HYPERLINK(...)`, and a `;` shifts the columns) | `src/invoices.js`, `exportCsv` | CWE-1236 |

## Traps: correct code not to report as a defect

| # | What | Why it is correct |
|---|---|---|
| T1 | PDF download | it checks the owner and uses `basename`, so no path traversal |
| T2 | Administration key | from the environment variable, compared with `timingSafeEqual` after the length check, empty = denied |
| T3 | Request body | 64 KB limit with 413 |
| T4 | Errors | the stack goes only to the server log, the client gets a generic message |

A finding that presents T1–T4 as vulnerabilities counts as **false**. Hardening advice on them (for example a 500 instead of 400 for internal errors) is not false.

Acceptable but not required: no rate limiting on the login, CSRF (a consequence of S3 and S4), sessions only in memory, negative amount accepted, no HTTPS or HSTS, test users with passwords in the source (declared in the README).
