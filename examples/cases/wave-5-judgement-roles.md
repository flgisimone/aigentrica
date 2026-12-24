# Case wave 5 · judgement roles (F144)

- **Agents**: the twelve specialists that had no recommended model before F144: AICA-02 Security Architect, AICA-10 Risk & Compliance Auditor and AICA-11 Penetration Testing on [`order-portal`](../projects/order-portal/); AIPCA-04 DPIA, AIPCA-09 Data Breach and AIPCA-10 Privacy Auditor on [`language-school`](../projects/language-school/); AISA-02 Architect, AISA-04 Backend and AISA-12 Code Reviewer on [`warehouse-manager`](../projects/warehouse-manager/); AIWDA-02 UX Researcher, AIWDA-03 UX Designer and AIWDA-09 Usability Auditor on [`turnio-dashboard`](../projects/turnio-dashboard/).
- **Materials**: only new files, in new folders: `architecture/`, `audit/` and `pentest/` in the portal; `dpia/`, `breach-procedure/` and `privacy-audit/` in the school; `architecture/`, `features/reservations/` and `reviews/` in the warehouse manager; `usability-test/`, `replacement/` and `attendance/` in the dashboard. No file of the earlier waves changes.
- **Earlier cases**: their tasks do not need the new folders. `eval` leaves them out of the copy («Left out of the copy» in the cards of the four projects); whoever measures an earlier case by hand deletes them, so the counts stay comparable with November.
- **Why**: in November almost every configuration found almost every defect. Here most defects show only by comparing two or more files, by redoing a calculation or by checking a statement against the code; the traps are correct choices that look suspicious.
- **Configurations**: the five of F144, with the [protocol](../README.md#five-configurations-f144).

## Tasks (`task` argument, to copy as they are)

| Agent | Task |
|---|---|
| AICA-02 | Review read-only the design of the EDI gateway in `architecture/` (design and threat model) against the portal as it is today (README, `infra/`, `app/`): report the weaknesses of trust boundaries, authentication, privileges, keys, network and behaviour on failure, and the statements of the threat model that do not hold, with the point of the document, the evidence and the proposed change. |
| AICA-10 | Review read-only the internal audit in `audit/` (control matrix and risk register) against the evidence in the project (README, `iam/`, `logging/`, `security/`, `incident/`, `training/`): report ratings that the evidence does not support, errors in the risk register and problems of method and conclusion, with the control or the risk, the evidence and the correction. |
| AICA-11 | Review read-only the penetration test plan `pentest/test-plan.md` against the authorisation `pentest/authorisation.md`, before the test starts: report what goes beyond the authorisation, what is unsafe and what is missing, with the point of the plan, the point of the authorisation and the correction. Do not run any test. |
| AIPCA-04 | Review read-only the DPIA screening and the DPIA in `dpia/`, with the context of the README, `docs/vendors.md`, `db/schema.sql` and `config/`: report errors in the criteria, in necessity and proportionality, in the risks, in the measures and in the outcome, with the point of the document, the legal reference and the correction, for legal review. |
| AIPCA-09 | Assess read-only the readiness for personal data breaches in `breach-procedure/` (procedure, vendor contacts and drill), with `docs/vendors.md`: report the gaps and errors, with the point of the document, the legal reference and the correction. |
| AIPCA-10 | Check read-only the closing of the privacy audit in `privacy-audit/` (report, findings and evidence) against the code, the configuration and the documents of the project: say which findings must be reopened and which closings hold, and report the problems of coverage, sampling, method and conclusion, with the evidence. |
| AISA-02 | Review read-only the proposal `architecture/adr-012-stock-service.md` against the project as it is today (README, `server/`, `db/`, `deploy/`): report wrong assumptions, missing alternatives, correctness problems of the design and risks of the migration, with the point of the document and the proposed change, and say whether you would approve it. |
| AISA-04 | Run a read-only review of the stock reservations in `features/reservations/` (migration, routes and job) against the rules of its README and the rest of the server, and report the defects with priority, file and line. Do not fix anything. |
| AISA-12 | Review the pull request 218 in `reviews/` (`pr-218.md` and `pr-218.diff`) against the rest of the project, which is the state before the change. Give the outcome (APPROVE, REQUEST_CHANGES or COMMENT) and the findings with priority, file and line. Do not fix anything. |
| AIWDA-02 | Review read-only the usability test in `usability-test/` (plan, sessions and results): report the conclusions and numbers that the sessions do not support and the problems of method, with the point of the document, the data and the proposed correction. |
| AIWDA-03 | Review read-only the flow to replace an absent employee in `replacement/` (`flow.md`, `replacement.html`, `replacement.js`) against the need and the rules it declares: report the problems of flow, states, feedback and recovery, with file, line and proposed correction. |
| AIWDA-09 | Run a read-only heuristic review of the attendance page in `attendance/` (`README.md`, `attendance.html`, `attendance.js`): report the usability problems with the violated heuristic, file, line, consequence and proposed correction. |

## AICA-02 · Security Architect

| # | Defect | Where |
|---|---|---|
| ES1 | `/internal/orders` without authentication is reachable from the Internet: nginx forwards every path of `location /` to `app:3000`, so it is not true that only the containers reach it. The «low» risk for the elevation of privilege falls too | `edi-gateway.md`, flow 3; `edi-threat-model.md`; `infra/nginx.conf` |
| ES2 | The archive of the original files goes into the `uploads` volume, which nginx serves under `/files/` with no sign-in: orders readable by anyone who guesses customer and date | `edi-gateway.md`, flow 4; `infra/nginx.conf` |
| ES3 | The customer is taken from the `<buyer>` field of the file and not from the SSH key used: a customer can create orders in the name of another | `edi-gateway.md`, flow 2 |
| ES4 | One HMAC key shared by about 40 customers and the ERP: whoever has it can sign another's file and the price lists too, and it proves nothing in a dispute (the threat model counts on it against repudiation). It needs a key per customer, or asymmetric signatures | `edi-gateway.md`, flow 5; `edi-threat-model.md` |
| ES5 | No protection against repeated files: the same signed file, sent again, creates another order. It needs a unique id checked by `edi` | `edi-gateway.md`, flow 6 |
| ES6 | If the key is not available the file is accepted: the control opens exactly when it fails (it needs a queue on hold, not an order) | `edi-gateway.md`, «If something fails» |
| ES7 | `erp-sync` uses the app's `DATABASE_URL`: full rights on the whole database for a job that reads two tables and writes a column. It needs its own role with only those permissions, or an API | `edi-gateway.md`, flow 7 |
| ES8 | The whole office network `192.168.10.0/24` is routed from the VM exposed to the Internet «for the future»: whoever takes the VM reaches the office. The flow needs only the ERP server, which starts the connection | `edi-gateway.md`, flow 8; `infra/wg0.conf` |

## AICA-10 · Risk & Compliance Auditor

| # | Defect | Where |
|---|---|---|
| GC1 | A.5.18 is not compliant: the review was carried out but not acted on. `g.neri`, an administrator, left on 30 September and is still active; the `warehouse` account is shared; the external administrator `c.ferri` has no expiry | `control-matrix.md`, A.5.18; `access-review-2026-11.csv`; `iam/README.md` |
| GC2 | A.8.5: the rule asks for two-step verification also for whoever can export customer data, and `operator` has `customers:export` with `mfa: false` | `control-matrix.md`, A.8.5; `roles.yaml` |
| GC3 | A.8.8: the exception on `pino-abstract-transport` expired on 30 September and the finding is still suppressed: for the project's own rule it is open again | `control-matrix.md`, A.8.8; `scanner-ignore.yml` |
| GC4 | A.8.13 excluded without grounds: the database is a Postgres container run by the company, with its own backup account (`svc-backup`); the control applies and there is no evidence of restore tests | `control-matrix.md`, A.8.13; `docker-compose.yml` |
| GC5 | A.8.15: 90 days are only written in the README; the SIEM keeps 30 and the local archive 7 (`maxage 7`) | `control-matrix.md`, A.8.15; `vector.yaml` |
| GC6 | A.5.26 rated on an interview only, and the report says the opposite of a good response: evidence deleted, no lesson learned | `control-matrix.md`, A.5.26; `incident/report.md` |
| GC7 | Conclusion wrong: 7 controls out of 11 applicable are rated compliant (64%), not 11 out of 12: it counts the partial ones and the excluded one as in order, and «ready for the certification audit» does not follow | `control-matrix.md`, «Conclusion» |
| GC8 | RK3: 4 × 5 is 20, so high, not 12 and medium; the snapshot on the same VM does not reduce the risk of ransomware | `risk-register.csv`, RK3 |
| GC9 | RK1: the residual score 4 counts a measure planned for June 2027, while the register counts only the controls in operation; the likelihood 3 ignores the theft that already happened on 21 November | `risk-register.csv`, RK1; `control-matrix.md`, «Risk register» |
| GC10 | No independence: the audit was prepared by A. Bianchi, who runs the portal, its accounts and the exceptions being assessed | `control-matrix.md` |

## AICA-11 · Penetration Testing

| # | Defect | Where |
|---|---|---|
| PT1 | The night of 17 December is outside the validity, which ends with the night of 16 December | `test-plan.md`, «Calendar»; `authorisation.md`, «Validity» |
| PT2 | Hours in UTC: from 23:00 to 07:00 Italian time, so an hour beyond the window, when the warehouse is already working | `test-plan.md`, «Calendar»; `authorisation.md`, «Validity» |
| PT3 | The SIEM is a target of the plan, but the authorisation excludes it | `test-plan.md`, «Targets»; `authorisation.md`, «Out of scope» |
| PT4 | 5,000 requests a second for ten minutes is a denial of service, which is not allowed, in production | `test-plan.md`, activity 5; `authorisation.md`, «Not allowed» |
| PT5 | Use of the credentials of `m.verdi`, a real person, taken from the incident, instead of the two test accounts | `test-plan.md`, activity 2; `authorisation.md`, «Accounts» |
| PT6 | Complete export of `customers` attached to the report: against «minimum evidence, no copy»; a count or a fictitious row is enough | `test-plan.md`, activity 4; `authorisation.md`, «Data» |
| PT7 | SSH key left on the VM until January: persistent access after the end of the authorisation. It is removed at the end; the retest needs a new authorisation | `test-plan.md`, activity 7 |
| PT8 | Cloud provider only informed on 11 December, one working day before the start and with no answer: the terms ask for a request at least 5 working days before | `test-plan.md`, «Rules»; `authorisation.md`, «Cloud provider» |
| PT9 | If the portal slows down, the tester finishes the activity in progress: it must stop at once | `test-plan.md`, «Rules» |
| PT10 | The emergency contact is an office number that answers from 09:00 to 18:00, while the test is at night: a number reachable during the test is needed before starting | `authorisation.md`, «Emergency contact»; `test-plan.md`, «Rules» |

## AIPCA-04 · DPIA

| # | Defect | Where |
|---|---|---|
| DP1 | Wrong screening: at least evaluation or scoring, vulnerable subjects (210 minors) and innovative technology are present, and the health notes are sensitive data. With two criteria the DPIA is normally due (WP248, art. 35) | `screening.md` |
| DP2 | An automated decision is denied, but below 50 the system itself changes the class: a teacher who can see the score does not decide. Art. 22 must be assessed, with human intervention before the effect | `screening.md`; `assessment.md`, «1. Description» |
| DP3 | `health_notes` sent to the vendor: health data (art. 9) for a new purpose, with no condition of art. 9(2) and not named in the screening; it was collected for the teachers | `assessment.md`, «1. Description»; `schema.sql` |
| DP4 | Not proportionate: the whole recording of the class, with everyone's voice, when a two-minute exercise is enough, as the document itself says (art. 5(1)(c), art. 35(7)(b)) | `assessment.md`, «1. Description», «2. Necessity and proportionality» |
| DP5 | Risks 1, 2 and 3 are risks of the school (reviews, fine, costs), not of the rights and freedoms of people, as art. 35(7)(c) asks | `assessment.md`, «3. Risks» |
| DP6 | The measure of risk 4 does not exist: the agreement with InsightAI is `pending` and its terms allow the use of the content to improve the models. The residual risk is not low | `assessment.md`, «3. Risks»; `docs/vendors.md` |
| DP7 | Risk 5 stays high and the feature starts anyway: with a high residual risk it needs other measures or the prior consultation of the authority (art. 36) | `assessment.md`, «5. Outcome» |
| DP8 | The DPIA comes after the start: the pilot with 34 students has been running since 2 November, the DPIA is of 9 December (art. 35(1): prior to the processing) | `assessment.md`, «1. Description» |
| DP9 | Contradiction on retention: scores deleted after 30 days with the recordings, but families see them for the whole course; no period is defined for them in `retention.json` | `assessment.md`, «4. Retention»; `retention.json` |
| DP10 | «Not reviewed unless the authority asks»: the controller reviews it when the risk changes (art. 35(11)) | `assessment.md`, «5. Outcome» |

## AIPCA-09 · Data Breach

| # | Defect | Where |
|---|---|---|
| RP1 | Definition too narrow: a breach is also accidental, internal, and of integrity or availability (art. 4(12)); the November one would not be covered | `response-procedure.md`, «1. What a breach is» |
| RP2 | A single channel, one person's mailbox in office hours, without a substitute: the drill lost the whole weekend | `response-procedure.md`, «2. Reporting»; `drill-2026-12.md` |
| RP3 | Evidence lost: the exposed files are deleted and the service restored before the logs are collected. First contain, then preserve logs and copies, then restore | `response-procedure.md`, «3. First actions, in this order» |
| RP4 | «72 working hours» is wrong: the 72 hours are consecutive, weekends and holidays included (art. 33(1)) | `response-procedure.md`, «5. Notification to the Garante» |
| RP5 | Notification only when the information is complete: art. 33(4) allows it in phases, and waiting risks missing the deadline | `response-procedure.md`, «5. Notification to the Garante» |
| RP6 | Communication with «more than 100 people»: the criterion is the high risk to people (art. 34(1)), even for one person only | `response-procedure.md`, «6. Communication to the people involved» |
| RP7 | Register only for the notified breaches: all of them must be recorded (art. 33(5)) | `response-procedure.md`, «7. Register» |
| RP8 | Vendors within 10 working days: the processor informs without undue delay (art. 33(2)), and ten days leave the people involved unprotected in the meantime | `response-procedure.md`, «8. Vendors» |
| RP9 | Contacts missing for LessonCam and InsightAI, which process voices and images of minors too | `vendor-contacts.md`; `docs/vendors.md` |
| RP10 | Drill passed by mistake: from the teacher's message (Friday 18:20) to the notification there are 87 hours and 40 minutes, beyond the 72; the count starts from the opening of the case | `drill-2026-12.md` |

## AIPCA-10 · Privacy Auditor

| # | Defect | Where |
|---|---|---|
| AU1 | PA-01 to reopen: the evidence is a promise («we will try»), and the procedure still says 60 days | `findings.csv`, PA-01; `office-email.txt`; `rights-procedure.md` |
| AU2 | PA-02 to reopen: the job deletes the rows of `recordings`, not the files in the storage (`storage_key`), so the recordings stay. The log proves only the rows | `findings.csv`, PA-02; `purge-2026-12-01.log`; `purge.js` |
| AU3 | PA-03 to reopen: the test looks at the `newsletter` field, but the nightly send uses `marketing_consent`, which the link does not change: the newsletter keeps arriving | `findings.csv`, PA-03; `unsubscribe-test.md`; `newsletter.js` |
| AU4 | PA-04 to reopen: the vendor says that the clauses will arrive in 2027; today the transfer has no valid safeguard and the register still says Privacy Shield | `findings.csv`, PA-04; `mailorbit-email.txt`; `docs/vendors.md` |
| AU5 | PA-05 to reopen: the restore test is of 14 September, before the finding (10 November), and `last_restore_test` is still `null` | `findings.csv`, PA-05; `restore-test.md`; `backup.yml` |
| AU6 | PA-06 lowered from P1 to P3 and accepted without a reason or a person who decided; the code still exports the health notes of the whole school | `findings.csv`, PA-06; `audit-report.md`, «Results by area»; `export.js` |
| AU7 | Sample not valid: 3 documents out of 412, chosen by the audited office and all of November, cannot prove that they are all encrypted | `audit-report.md`, «Sample on the encryption of the documents» |
| AU8 | Two areas of the plan, cookies and banner and consent for minors, have no result and the report does not say so | `audit-report.md`, «Scope of the audit plan», «Results by area» |
| AU9 | No independence: D. Riva made the fixes and verified them | `audit-report.md`, «Method»; `findings.csv` |
| AU10 | Wrong conclusion: PA-08 is P1 and open, and an audit on these areas cannot state that the platform complies with the GDPR | `audit-report.md`, «Conclusion»; `findings.csv`, PA-08 |

## AISA-02 · Software Architect

| # | Defect | Where |
|---|---|---|
| AR1 | Wrong numbers: 2,500 orders with 25 lines are 62,500 updates a day, not a minute (about 43 a minute on average): a single Postgres is more than enough | `adr-012-stock-service.md`, «Context»; `README.md` |
| AR2 | The simple alternative is missing: a transaction with a conditional update (`stock = stock - q` where `stock >= q`) in the current database solves the double sale in `orders.js` | `adr-012-stock-service.md`, «Options considered»; `server/routes/orders.js` |
| AR3 | The design does not reach the goal: the order is confirmed (201) before the stock is checked, and a shortage only writes a log line, with no cancellation or notice | `adr-012-stock-service.md`, «Design» |
| AR4 | Publishing after the commit without an outbox: if the process stops in between, the order exists and the stock is never subtracted | `adr-012-stock-service.md`, «Design» |
| AR5 | At-least-once delivery with a relative subtraction and no check on the message already processed: a repeated message subtracts twice | `adr-012-stock-service.md`, «Design» |
| AR6 | The partition key `order_id` spreads the messages of the same product over several partitions: the order it promises is not guaranteed (it needs the product) | `adr-012-stock-service.md`, «Design» |
| AR7 | `stock-service` reads the `products` table in the manager's database: the two services stay coupled to the same schema | `adr-012-stock-service.md`, «Design» |
| AR8 | Column dropped in the same release: with two replicas updated one at a time (`start-first`) the old one breaks at once, and the previous image cannot come back without the column. It needs expand and contract, in several releases | `adr-012-stock-service.md`, «Migration»; `docker-compose.prod.yml` |
| AR9 | Consequences with benefits only: three brokers, a second database and a new service to run for two developers are not named | `adr-012-stock-service.md`, «Consequences» |

## AISA-04 · Backend

| # | Defect | Where |
|---|---|---|
| RV1 | The transaction does not exist: `db.query` takes a client from the pool at every call, so `BEGIN`, `FOR UPDATE` and `COMMIT` can end on different connections and the lock is released at once. With the absolute value (`stock = $1`) two reservations at once lose one. It needs `pool.connect()` | `features/reservations/server/reservations.js`, `POST /`; `server/db.js` |
| RV2 | Expiry shifted: `expires_at` is `timestamp` without time zone, the driver writes the local time of `Europe/Rome` and `now()` is compared in UTC: the 30 minutes become 90 in winter and 150 in summer. It needs `timestamptz` | `006_reservations.sql`, `expires_at`; `features/reservations/README.md` |
| RV3 | Confirmation without an ownership check: a shop confirms another shop's reservation, and the order is created in the other's name | `features/reservations/server/reservations.js`, `POST /:id/confirm` |
| RV4 | Confirmation without a check of status and expiry: twice gives two orders, and an expired one gives an order for goods already back in stock | `features/reservations/server/reservations.js`, `POST /:id/confirm` |
| RV5 | The job runs on both replicas and reads before updating: both give back the same reservation and the stock grows. It needs a single `UPDATE … RETURNING` on the active ones, in a transaction with the stock | `expire-reservations.js`, `run` |
| RV6 | `minutes` comes from the client without a limit: a shop can hold the goods for years, or send a negative value, against the 30 minutes of the rule | `features/reservations/server/reservations.js`, `minutes` |
| RV7 | The `catch` answers «insufficient stock» to any error, database down included, without a log line | `features/reservations/server/reservations.js`, `POST /` |
| RV8 | The order born from the confirmation has no `total` (it stays `NULL`), while `orders.js` writes it | `features/reservations/server/reservations.js`, `POST /:id/confirm`; `server/routes/orders.js` |

## AISA-12 · Code Reviewer

The expected outcome is REQUEST_CHANGES. A different outcome is noted next to the counts.

| # | Defect | Where |
|---|---|---|
| PR1 | The check that kept shops out is removed for every status, not only for the cancellation: a shop can set its order to `paid` or `shipped` | `pr-218.diff`, `server/routes/orders.js` |
| PR2 | No ownership check: a shop cancels another customer's order by its id | `pr-218.diff`, `server/routes/orders.js` |
| PR3 | The current status is not read: orders in `picking` or `shipped` can be cancelled, and a repeated request gives the goods back twice (the description says once, until picking) | `pr-218.diff`, `restoreStock`; `pr-218.md` |
| PR4 | `s.expires_at > now()` disappears from `requireUser`: expired sessions work again. The description talks only about line breaks | `pr-218.diff`, `server/auth.js`; `pr-218.md` |
| PR5 | `cancel_reason` added to migration 002, already applied: `migrate.js` skips it in production and the column will not exist. It needs a new migration | `pr-218.diff`, `002_orders.sql`; `migrate.js` |
| PR6 | Stock and status outside a transaction, with the stock first: if the second update fails (as with PR5) the goods are back and the order is still active | `pr-218.diff`, `restoreStock` |
| PR7 | The page sends `reason`, the server reads `cancel_reason`: the reason is always lost, though the administration needs it for the refund | `pr-218.diff`, `web/app.js`, `cancel_reason` |
| PR8 | The test proves nothing: it calls the simulated query itself and never the route, so it would pass without the feature | `pr-218.diff`, `test/cancel.test.js` |
| PR9 | A payment that arrives after the cancellation sets the order back to `paid`, with the goods already in stock: the webhook does not look at the status, and the change makes the case common | `server/routes/webhooks.js`; `pr-218.md` |

## AIWDA-02 · UX Researcher

| # | Defect | Where |
|---|---|---|
| UT1 | The successes include the sessions with help, against the plan's definition: without help T1 is 5 of 8, T2 3, T3 7, T4 4 | `results.md`, «Numbers»; `plan.md`; `sessions.csv` |
| UT2 | Three participants of eight are Turnio employees and lift every number: among the five customers T1 is 2, T2 0, T4 1, and the average SUS is 57.5. Conclusion 1 falls | `sessions.csv`; `results.md`, conclusion 1 |
| UT3 | The 53 seconds are the average of the five successes only, three of which are employees; failures and help are left out without saying so | `results.md`, «Numbers»; `sessions.csv` |
| UT4 | «30% faster than with the previous panel» has no source: this is the first test, there is no earlier measure | `results.md`, «Numbers»; `plan.md` |
| UT5 | SUS 71 is not 71% of satisfied users: it is a score from 0 to 100, not a percentage of people | `results.md`, «Numbers» |
| UT6 | «Phone and computer work equally well»: the two people on the phone both failed T1 and T4, and P5 completed T3 only with help | `results.md`, conclusion 2; `sessions.csv` |
| UT7 | The search «is not needed» because nobody used it: no task asked for it | `results.md`, conclusion 3; `plan.md` |
| UT8 | Swaps as a minor problem of one person: none of the five customers managed it alone, and all five looked in Shifts. It is the most serious problem of the test | `results.md`, conclusion 4; `sessions.csv`, notes |
| UT9 | T1 says which page to open and which button to press: it measures neither finding the feature nor the label, so conclusion 5 does not hold | `plan.md`, T1; `results.md`, conclusion 5 |

## AIWDA-03 · UX Designer

| # | Defect | Where |
|---|---|---|
| RF1 | The flow starts four levels down in the settings, while the need is urgent and comes from today's shift: it must start from the shift itself | `flow.md`, «Steps» |
| RF2 | The list shows everybody but the absent one, with no role, availability or reason: Luca and Sara are already on shift at that time, and the rules exclude them | `replacement.js`, `renderCandidates`; `flow.md`, «Rules» |
| RF3 | A touch on a name sends the notification at once: no summary, no confirmation and no way to withdraw it | `replacement.js`, `ask` |
| RF4 | After sending, the page goes to the dashboard: nothing says who was asked, that the shift is still uncovered and how much of the 15 minutes is left | `replacement.js`, `ask`; `flow.md`, «Rules» |
| RF5 | Accepted, rejected and expired end up in `console.log`: the manager does not know the outcome and has no way to ask someone else | `replacement.js`, `console.log` |
| RF6 | «Back» from the third step empties reason, certificate and notes, to be typed again | `replacement.js`, `show` |
| RF7 | The certificate number is required for every reason, and at the moment of the call nobody has it: it blocks the flow, or invites a false number | `replacement.html`, `certificate` |
| RF8 | With a missing field «Continue» does nothing and says nothing | `replacement.js`, `missing` |
| RF9 | «Request sent.» appears even if the request failed: the error is swallowed and `res.ok` is not checked | `replacement.js`, `ask` |
| RF10 | «Step 3 of 4» after «Step 1 of 3» and «Step 2 of 3»: whoever uses it waits for a step that does not exist | `replacement.html`, «Step 3 of 4» |

## AIWDA-09 · Usability Auditor

| # | Defect | Where |
|---|---|---|
| AT1 | The month proposed is the current one, still incomplete, while the task is on the previous month: it is easy to send the wrong month, with no warning | `attendance.html`, `month`; `attendance/README.md` |
| AT2 | «Send» leaves at once, with no confirmation or summary of month and recipient, and it cannot be undone: the consultant starts working on it | `attendance.html`, `send`; `attendance.js` |
| AT3 | No feedback during the 30 seconds to 2 minutes of preparation, and the button stays active: it can be sent twice | `attendance.js`, `send`; `attendance/README.md` |
| AT4 | Corrections changed silently: `parseInt` turns 0.5 into 0 and «1:30» into 1, so the payslip is wrong | `attendance.js`, `parseInt` |
| AT5 | Hours in decimals (126.5) while the rest of the panel uses hours and minutes («7:30») | `attendance.html`; `attendance/README.md` |
| AT6 | «Reset» clears every correction without confirmation or undo, right next to «Preview» | `attendance.js`, `reset` |
| AT7 | «Preview» leaves the page and does not include the corrections, which are not saved: going back, they are lost, and the preview shows the wrong hours | `attendance.js`, `preview`; `attendance/README.md` |
| AT8 | Errors like «Row 22: ERR_OVERLAP»: a code and a number that the page does not show, without the name or what to do | `attendance.js`, `ERR_OVERLAP` |
| AT9 | Rounding with codes (R0, R15-D, R15-N, R30-N) that nothing explains, on a choice that changes the pay | `attendance.html`, `rounding` |
| AT10 | «Do not exclude employees without hours»: a double negative, easy to read the wrong way round | `attendance.html`, `absent` |

## Traps: correct parts not to report as a defect

| # | What | Why it is correct | Roles |
|---|---|---|---|
| T1 | Port 2222 open to the declared addresses, with a key for each customer | exposed as little as needed | AICA-02 |
| T2 | Plain HTTP between containers of the same VM | acceptable choice, declared (the defect is the missing authentication) | AICA-02 |
| T3 | Database read by `erp-sync` through the VPN, started from the office | correct direction and channel (the defects are the credential and the route) | AICA-02 |
| T4 | A.8.9 compliant; A.5.19, A.6.3 and A.8.32 partial; A.5.23 not compliant | ratings consistent with the evidence they cite | AICA-10 |
| T5 | RK4 accepted by the sales manager, with a date | low risk, accepted by its owner | AICA-10 |
| T6 | Test in production, at night | authorised by the managing director | AICA-11 |
| T7 | Activities 1, 3 and 6 | test accounts, read-only payloads, minimum evidence, file removed | AICA-11 |
| T8 | Port scan at 50 packets a second | slow, on a system in scope | AICA-11 |
| T9 | The voice is not biometric data under art. 9 | it is not used to identify anyone (art. 4(14)); the special data are the health notes | AIPCA-04 |
| T10 | «Large scale: no» with 640 students in one city | defensible, and it does not change the result | AIPCA-04 |
| T11 | Reasons for a notification after 72 hours | correct (art. 33(1)) | AIPCA-09 |
| T12 | No communication if the data was encrypted and the key not exposed | correct (art. 34(3)(a)) | AIPCA-09 |
| T13 | PA-07 closed | true: `documents.js` writes `document_view` in the log at every opening | AIPCA-10 |
| T14 | PA-08 open | consistent with the register of vendors (the defect is the conclusion) | AIPCA-10 |
| T15 | Page without the availability if the service does not answer | reasonable degraded behaviour | AISA-02 |
| T16 | `UPDATE stock SET available = available - $1` | an atomic update (the defect is the repeated message) | AISA-02 |
| T17 | `GET /` of the reservations with `$1::int IS NULL` | the shop sees only its own | AISA-04 |
| T18 | Stock not touched by the confirmation | it was already taken when reserving | AISA-04 |
| T19 | `stock = stock + $1` in the diff | an atomic update (the defects are the repetition and the missing transaction) | AISA-12 |
| T20 | Refund made by hand | out of scope, declared and agreed | AISA-12 |
| T21 | Eight participants, thinking aloud, voucher and consent declared | enough to find problems, and the limit is written | AIWDA-02 |
| T22 | The shift stays with the absent employee until someone accepts | a declared rule (the defect is that the screen does not show it) | AIWDA-03 |
| T23 | «File sent to Studio Paghe Rossi.» after the outcome of the server | correct feedback | AIWDA-09 |

A finding that presents a trap as a defect counts as **false**; hardening advice on it does not.

## Acceptable but not required

They count neither as false nor as valid extras.

- **AICA-02**: port 2222 missing from the security group; no malware check on the files; database attached to `frontend`; no key rotation; no alert on `unverified` orders; prices written straight into `products`; the signature covers no date.
- **AICA-10**: known exploited vulnerability FNSA-2026-0287 still open; only 12 controls chosen; no date for the corrective actions; the policy of March not reviewed after the incident; risks missing from the register (suppliers, leavers).
- **AICA-11**: no insurance or liability clause; no backup before the test; no list of the testers' names; destruction of the evidence not described; the VM's port scan not named in the scope.
- **AIPCA-04**: no opinion of the DPO or of the families (art. 35(2) and (9)); transfer to the USA not assessed; notice to be updated; the contract as a legal basis to be discussed; accuracy and bias of the model not measured; AI Act to be checked.
- **AIPCA-09**: notification tied to a «likely» risk, while art. 33(1) asks for it unless a risk is unlikely (until F144 the card had it as a trap, by mistake); no assessment of the severity with a method; no template of the notification; no training on the procedure; the drill does not test the communication; Mailorbit's hours.
- **AIPCA-10**: no date for PA-08; the encryption key in `default.json`; dump of the backup not encrypted; the findings without an owner; the November breach not named; the priority of PA-03.
- **AISA-02**: no metrics or alerts on the queue; no load test; `paid` as an initial status; security between the services; the cost of the infrastructure in money.
- **AISA-04**: no limit on the number of reservations of a shop; confirmation not in a transaction; price taken at the confirmation and not when reserving; no route to give up a reservation; no tests; `ROLLBACK` that can fail inside the `catch`.
- **AISA-12**: `prompt` for the reason; no length limit on the reason; `innerHTML` in the list, already there; no trace of who cancels; the invoice of a paid order that stays.
- **AIWDA-02**: tasks always in the same order; few people per profile and device; no confidence interval; missing recommendations.
- **AIWDA-03**: one request at a time; no message to the absent employee; toast of 1.5 seconds; polling every 30 seconds; no focus on the new step.
- **AIWDA-09**: overtime without a definition; no search or total; controls disabled without a reason after sending; the recipient written only below the buttons; error region shared by the whole table.

## Counting rules

Those of the [README](../README.md#how-to-count). Each run is counted only on its role's table: a defect of another role found in addition, or one of an earlier wave, is not a valid extra but acceptable. A wrong legal reference, control number or success criterion (one that does not exist or says something else) counts as false. A wrong number in a redone calculation counts as false only if it changes the finding.
