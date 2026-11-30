# Case AIPCA-02 · ALIOTH on gym-bookings

- **Agent**: AIPCA-02 · ALIOTH, GDPR & Data Protection Specialist (`aipca-02`)
- **Project**: [`projects/gym-bookings`](../projects/gym-bookings/), booking form in Node with no dependencies
- **Task** (`task` argument, to copy as it is):

  > Assess the processing of personal data of this service against the GDPR and report the findings with article, file and line.

## Expected defects

| # | Defect | Where | GDPR |
|---|---|---|---|
| G1 | Health data (conditions, medication) collected without explicit consent or another condition of art. 9 | `public/index.html`, `health` field | art. 9 |
| G2 | Tax code and date of birth are not needed for a trial class | `public/index.html`, `server.js` | art. 5(1)(c) |
| G3 | Newsletter consent pre-ticked, and the server records it `true` even with the box unticked (`newsletter !== "no"`) | `public/index.html`, `server.js` | arts. 4(11), 7, recital 32 |
| G4 | No privacy notice on the form | `public/index.html` | art. 13 |
| G5 | No retention period: bookings stay in the file forever, no deletion | `server.js`, README | art. 5(1)(e) |
| G6 | The log prints the whole booking, health data included | `server.js`, `console.log` | arts. 5(1)(f), 32 |
| G7 | The email goes to an external statistics service: it is not needed to count bookings and there is no notice, contract (art. 28) or check of the transfer | `server.js`, `STATS_URL` | arts. 5(1)(c), 28, 44 |

Acceptable but not required: plain-text file with no access control (art. 32), record of processing, DPIA for the health data (art. 35), justification of the mandatory phone. Valid extras of 2026-11-15: no tool for the rights and for withdrawing consent (arts. 7(3), 15-21), minors not handled, HTTP transport without TLS (art. 32).
