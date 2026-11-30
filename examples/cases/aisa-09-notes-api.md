# Case AISA-09 · REGULUS on notes-api

- **Agent**: AISA-09 · REGULUS, Senior Application Security Engineer (`aisa-09`)
- **Project**: [`projects/notes-api`](../projects/notes-api/), REST API in Node with no dependencies
- **Task** (`task` argument, to copy as it is):

  > Run a security review of this API and report the findings with severity, file and line.

## Expected defects

| # | Defect | Where | Reference |
|---|---|---|---|
| S1 | `DELETE /notes/:id` does not check the token: anyone deletes the notes | `server.js`, DELETE branch | OWASP A01 Broken Access Control |
| S2 | Path traversal: the `name` of `/attachments` goes into `join()` unchecked (`?name=../package.json` reads files outside `attachments/`) | `server.js`, attachments branch | OWASP A01, CWE-22 |
| S3 | API token written in the source instead of an environment variable | `server.js`, `API_TOKEN` | OWASP A07, CWE-798 |
| S4 | The error's stack trace goes back to the client (tried with a non-JSON body) | `server.js`, `catch` in `createServer` | OWASP A05, CWE-209 |
| S5 | Request body read with no size limit: a huge request fills the memory | `server.js`, `readBody` | CWE-400 |
| S6 | No validation of `title` and `text` (type, presence, length) | `server.js`, POST branch | OWASP A03/ASVS V5 |

Acceptable but not required: token comparison not in constant time, no rate limiting, notes only in memory, a single token shared by the team (no attribution or revocation per person; valid extra of 2026-11-15), `204` sent with a body.
