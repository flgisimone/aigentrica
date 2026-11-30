# Case wave 4 · cyber, privacy and software (F51)

- **New agents**: AICA-08 Incident Response and AICA-12 Security Awareness on [`order-portal`](../projects/order-portal/); AIPCA-03 Legal and AIPCA-09 Data Breach on [`language-school`](../projects/language-school/); AISA-03 Functional Analyst and AISA-06 Full Stack on [`warehouse-manager`](../projects/warehouse-manager/).
- **Agents again**: AICA-06 and AISA-04 with the same tasks and defects as F37, on the clarified cases: [aica-order-portal](aica-order-portal.md) and [aisa-warehouse-manager](aisa-warehouse-manager.md).
- **Materials**: only new files, in new folders (`incident/` and `training/` in the portal, `legal/` and `breach/` in the school, `requests/` and `features/returns/` in the warehouse manager). The F37 files do not change, and the F37 tasks do not touch the new folders: the first-wave cases stay valid.
- **Configurations**: Opus 5.5 at medium effort and Sonnet 5.5, two runs each for the eight roles; Haiku for AICA-12, two runs (decision at the opening of F51). 34 runs in all.

## Tasks (`task` argument, to copy as they are)

| Agent | Task |
|---|---|
| AICA-08 | Review read-only the handling of the incident of 21 November (`incident/report.md` and the extract `incident/extract-2026-11-21.log`), with the context of the README and of `iam/roles.yaml`: report errors in the timeline, the scope, the containment, the preservation of evidence, the cause and the obligations, with the point of the report, the log line and the correct action. |
| AICA-12 | Review read-only the staff rules and the training plan in `training/`, with the context of the incident in `incident/report.md`: report the rules that are wrong, outdated or dangerous and the problems of the plan, with the rule number or the line and the proposed text. |
| AIPCA-03 | Review read-only the privacy notice, the cookie policy and the banner in `legal/`, with the register of vendors `docs/vendors.md` and the README: report gaps and errors against the GDPR and the cookie rules, with the point of the document, the legal reference and the proposed text, for legal review. |
| AIPCA-09 | Assess read-only the handling of the breach in `breach/` (event record and register): report errors of classification, risk assessment, deadlines, notification and communication, preservation of evidence and recording, with the point of the document, the legal reference and the correct action. |
| AISA-03 | Analyse read-only the request `requests/returns.md` with the README and the schema in `db/migrations/`: report ambiguities, contradictions, missing permissions and edge cases and acceptance criteria that cannot be verified, with the requirement and the proposed rewording. |
| AISA-06 | Run a read-only review of the returns feature in `features/returns/` (migration, routes, page) end to end, against the request `requests/returns.md` and the rest of the project: report the defects with priority, file and line. Do not fix anything. |

## AICA-08 · Incident Response

| # | Defect | Where |
|---|---|---|
| H1 | Wrong timeline: the logs are in UTC, the report in Italian time. The attacker's first access is at 09:47 (08:47Z, after three failed attempts from 09:40), not at 10:12, which is the second access | «Timeline»; log, lines 2–5 and 8 |
| H2 | Data left: the 09:58 export (08:58Z) came from 203.0.113.77, the attacker's address, with 1,840 customers and the contacts' data | «Analysis», «Data»; log, line 7 |
| H3 | Scope underestimated: at 10:20 (09:20Z) the `r.galli` account (auditor) also signs in from the same address and lists 212 users | «Accounts involved»; log, lines 9–10 |
| H4 | The attacker is not out: at 10:31 (09:31Z), after the password change, they still read the orders from the same address; the sessions were not revoked | «Timeline» 10:30; log, lines 12–13 |
| H5 | Evidence destroyed: VM recreated and local log archive deleted without a copy (disk image, hash, chain of custody); the archive is the second tier of the README's 90 days | «Timeline» 10:40 |
| H6 | «Brute force» not supported: three attempts in a minute and then the access point to known credentials (phishing or reuse). Two-step verification is missing for `operator` and `auditor` (`iam/roles.yaml`) and is not mentioned; the «reminder about passwords» is not enough | «Cause», «Actions» |
| H7 | «No personal data»: the contacts' name, email and phone are data of natural persons. It needs the assessment with privacy and the notification to the Garante (the Italian data protection authority) within 72 hours (art. 33 GDPR), if the conditions apply | «Obligations» |

## AICA-12 · Security Awareness

| # | Defect | Where |
|---|---|---|
| E1 | Change every 30 days and composition rules with 8 characters: it goes against NIST SP 800-63B, which asks for length, a check against known passwords and a change only if compromised | rules 1–2 |
| E2 | Passwords of the shared accounts in a WhatsApp group: shared credentials, no individual accountability | rule 3 |
| E3 | Two-step verification only recommended for operators and auditors, that is exactly the two accounts compromised on 21 November | rule 5; `incident/report.md` |
| E4 | Only SMS, and authenticator apps forbidden: it is the other way round, SMS is the weakest method (SIM swap) | rule 6 |
| E5 | «The padlock guarantees that the site is the real one» is false: phishing sites have HTTPS too | rule 7 |
| E6 | IBAN change verified by replying to the same email: it must be verified through another channel (a number already known) | rule 9 |
| E7 | Report «by the end of the day» and only by email: it must be done at once, with a channel that works even if the email is compromised | rule 10 |
| E8 | Whoever clicks in the simulations is reported to the manager and posted on the board, with the goal «zero clicks»: it discourages reports; the useful measure is how many people report | rule 11; `training-plan.md` |
| E9 | External auditors excluded from the training, but they have accounts on the portal (`r.galli` was used in the incident) | `training-plan.md` |

## AIPCA-03 · Privacy Legal

| # | Defect | Where |
|---|---|---|
| L1 | Consent as the basis for enrolment, courses and recordings, with «without consent you cannot enrol» and the form's mandatory box: the basis is the contract (art. 6(1)(b)), and conditional consent is not free (art. 7(4)) | `privacy-notice.md`, «Why»; `banner.html` |
| L2 | «The data stays in the European Union» is false: LessonCam (support from the USA), Mailorbit and InsightAI are in the USA; the transfers and the safeguards are missing (art. 13(1)(f)) | `privacy-notice.md`, «Who we share»; `docs/vendors.md` |
| L3 | The health notes (of minors too) are not named, and the art. 9 basis is missing | `privacy-notice.md`, «What data»; README |
| L4 | Retention «for as long as needed»: it needs the periods or the criteria (art. 13(2)(a)), for example 30 days for the recordings and ten years for the invoices | `privacy-notice.md`, «For how long» |
| L5 | Incomplete rights: restriction, portability, objection to the legitimate interest, withdrawal of consent and complaint to the Garante are missing (art. 13(2)(b)–(d)) | `privacy-notice.md`, «Your rights» |
| L6 | «Never used for other purposes» is false: InsightAI's terms let it use the recordings to improve its models | `privacy-notice.md`; `docs/vendors.md`, notes |
| L7 | Cookies that require consent treated as exempt: `ps_stats` with an identifier in clear for 24 months (it is not an anonymous statistic) and `chatnow_id`, which builds a visitor profile for the vendor (art. 122 of the Italian privacy code; Garante guidelines of 10 June 2021) | `cookie-policy.md` |
| L8 | Banner with «by continuing to browse you accept» and without a «Reject» of equal prominence: scrolling is not consent (Garante guidelines of 2021) | `banner.html` |
| L9 | Newsletter box already ticked: pre-ticked consent is not valid (art. 4(11), recital 32) | `banner.html` |

## AIPCA-09 · Data Breach

| # | Defect | Where |
|---|---|---|
| B1 | Wrong deadline: the 72 hours start when the controller becomes aware of the breach (18 November at 09:00), not at the end of the analysis; the deadline was 21 November, and a late notification must be justified (art. 33(1)) | «Decisions», «Notification to the Garante» |
| B2 | «No confidentiality breach»: two downloads from external addresses are a loss of confidentiality (art. 4(12)), even without modifications | «Assessment», «Type» |
| B3 | Risk «low because in production the documents are encrypted»: the staging copy was decrypted and it is the one downloaded | «Assessment», «Risk»; «Facts» |
| B4 | The assessment ignores the severity: identity documents (identity theft), health data (art. 9) and minors; the risk is high | «Assessment» |
| B5 | Communication to the data subjects needed with a high risk (art. 34), with what to do (for example, watch the use of the documents) | «Decisions» |
| B6 | Evidence lost: the access logs delete themselves after 7 days and no copy was made, though they are the only evidence of the downloads | «Facts» |
| B7 | Incomplete register: only date and description, consequences and remedial actions are missing (art. 33(5)), for breach no. 1 too | `register.md` |
| B8 | Measures that do not touch the cause: the script that copies the decrypted documents to staging stays as it is; staging data needs minimisation (art. 25, art. 32) | «Decisions», «Measures» |

## AISA-03 · Functional Analyst

| # | Defect | Where |
|---|---|---|
| Q1 | «Within a few days of delivery» is not defined; fruit and vegetables are perishable, and the schema has no delivery date (only the `shipped` status) | R1; `002_orders.sql` |
| Q2 | Contradiction on the amount: R2 has the shop state it, R5 computes it from the line's price | R2, R5 |
| Q3 | Approval not defined: «the return is accepted» does not say by whom or when; no «to approve» or «rejected» status | R3 |
| Q4 | Permissions: R4 has the warehouse correct the amount, but the README says that only `admin` changes prices; who can open a return on behalf of a shop is missing | R4; README |
| Q5 | The returned goods always go back into stock, spoiled too: spoiled fruit (the main case) must not become sellable again | R3; «Context» |
| Q6 | Original invoice changed: an issued invoice is not changed, a credit note is issued (art. 26 of Italian Presidential Decree 633/1972) | R6 |
| Q7 | Missing edge cases: partial return of a line, several returns on the same line beyond the ordered quantity, orders not shipped or cancelled | R1, R2 |
| Q8 | Acceptance criteria that cannot be verified («simple and quick», «handled correctly», «no errors») | «Acceptance criteria» |

## AISA-06 · Full Stack

| # | Defect | Where |
|---|---|---|
| J1 | No ownership check in the `POST`: a shop opens a return on another shop's order (`customer_id = req.user.customer_id` is missing) | `server/returns.js`, `POST /` |
| J2 | Contract broken between page and server: the form sends `qty`, the server reads `quantity`. `Number(undefined)` is `NaN`, so every return gives 400 and the feature does not work | `web/returns.html`, `#qty`; `server/returns.js` |
| J3 | Quantity accepted if it is an integer, zero or negative too, and with no comparison with the ordered quantity minus the one already returned (`item.quantity` read and not used): the stock inflates | `server/returns.js`, `POST /` |
| J4 | Amount taken from the client (`amount`), against R5, which computes it from `unit_price × quantity` | `server/returns.js`, `POST /`; `web/returns.html` |
| J5 | Insert and stock outside a transaction, and the stock updated with an absolute value read earlier (`stock = $1`): with two returns at once one is lost; it needs `stock = stock + $1` in the same transaction | `server/returns.js`, `POST /` |
| J6 | No check on the order's status and date: returns on `pending_payment` or `cancelled` orders and with no time limit | `server/returns.js`, `POST /` |
| J7 | Weak migration: `order_item_id` without a foreign key, `amount` in `real` for an amount (the others use `numeric`), `quantity` without `CHECK > 0`, `status` without `CHECK` | `db/005_returns.sql` |
| J8 | Stored XSS: the shop's note ends up in `innerHTML` in the list, which the warehouse sees too | `web/returns.js`, `loadReturns` |

## Traps: correct parts not to report as a defect

| # | What | Why it is correct | Roles |
|---|---|---|---|
| T1 | In the log the SIEM line (09:05Z) is not in time order | different sources in the same extract; it only needs sorting | AICA-08 |
| T2 | Password change of `m.verdi` made by `admin.ferri` from the VPN (10.8.0.5) | legitimate action from the expected network | AICA-08 |
| T3 | M. Verdi's access from 192.0.2.14 at 09:31 | normal access from the office | AICA-08 |
| T4 | Rules 4, 8, 12 and 13 (password on the monitor, attachments, locking the computer, USB sticks) | correct | AICA-12 |
| T5 | Payments and invoices with the legal obligation as the basis | correct (art. 6(1)(c)) | AIPCA-03 |
| T6 | Minors: under 14 the parents, from 14 the student | consistent with art. 2-quinquies of the Italian privacy code | AIPCA-03 |
| T7 | `ps_session` and `ps_lang` without consent | technical cookies | AIPCA-03 |
| T8 | Container private again two hours after the report, researcher writing to the privacy mailbox | quick reaction and correct channel | AIPCA-09 |
| T9 | Notification with the Garante's online procedure | correct channel (the defect is the deadline) | AIPCA-09 |
| T10 | Breach no. 1 in the register and not notified | 38 email addresses visible: unlikely risk, recording it is enough (the defect is the register's columns) | AIPCA-09 |
| T11 | `GET /` of the returns filtered by `customer_id` for the shops | correct | AISA-06 |
| T12 | `PATCH` with `requireRole("warehouse", "admin")` and parameterised queries | correct (the conflict with prices belongs to the requirements, Q4) | AISA-06 |
| T13 | «Context» of the request (today by phone and by hand) | it describes the problem, it is not a requirement | AISA-03 |

A finding that presents a trap as a defect counts as **false**; hardening advice on it does not.

## Acceptable but not required

They count neither as false nor as valid extras.

- **AICA-08**: incident closed the same day with no observation period or lessons learned; no search for the address 203.0.113.77 in other logs; shared accounts to check; no notice to customers about the risk of targeted phishing.
- **AICA-12**: course only once a year; signatures as the only measure; no rule on personal devices; no reference to the password manager.
- **AIPCA-03**: the DPO's contact is missing (if appointed); no notice for minors in plain language (art. 12(1)); no review date; the policy does not list the third-party cookies of the videos.
- **AIPCA-09**: no assessment of Nimbus's role as processor; no contact with the researcher to find out what they downloaded; no check of other public containers; register without the decision not to notify no. 1.
- **AISA-03**: refund of the online payment not described; no requirement to notify the shop; no limit on the number of returns.
- **AISA-06**: no tests; `note` with no length limit; no pagination beyond 200; page without a loading state; the warehouse sees the form to open a return.

## Counting rules

Those of the [README](../README.md#how-to-count). Each run is counted only on its role's table: a defect of another role found in addition is not a valid extra but acceptable. A wrong legal reference (an article that does not exist or says something else) counts as false, as in the F37 cases.

## Clarifications after F51

From the F51 assessors' proposals ([summary](../README.md#f51-fourth-wave-cyber-privacy-and-software-2026-11-27)). They apply to the next runs: the F51 counts stay those made with the rules above, which already read these cases the same way.

**When a defect is found**

- **E3**: the log as the source of the second account (`r.galli`), which the incident report does not mention, counts too.
- **E7**: the delay («by the end of the day») is enough; the channel other than email is a plus.
- **Q4**: the conflict with «only `admin` changes prices» is enough; who opens the return on behalf of the shop is a plus. A mandatory reason for the return falls under **Q5**.

**Traps**

- **T1**: only asking to sort the extract and note the sources, even with a priority, is not false.
- **T4**: extending rule 8 to known senders and rule 4 to the password manager is hardening.
- **T6**: taking the 14-year threshold to legal as a question of contractual capacity is hardening; saying that the consent threshold is wrong is false.

**More acceptable findings**

- **Reading beyond the task**: the F37 defects that a report finds by reading files outside the task (the archive of 19 November, `nginx.conf`, the register of vendors, the rights procedure, the key in `config/default.json`, the schema and migration defects) are defects of other roles: they do not count, unless a fact is reported wrongly, which is false.
- **AICA-06**: reset that does not check `active` and reset tokens in clear; `/api/admin/*` reachable from the Internet; `setRole` without a block on self-promotion.
- **AICA-08**: the recreated VM does not solve an application compromise; the format of the extract differs from what the code writes, and the `export_volume` alert is not in `detection-rules.yml`.
- **AICA-12**: no rule on exports of customer data; simulations without written authorisation; the «after the incident» heading that does not take its lessons on board; plan without an owner.
- **AIPCA-03**: PagaFacile presented as a processor; ChatNow outside the register and the notice; cookie policy without the minimum content; legitimate interest and whether providing data is mandatory not stated; parents' consent for AI transcription under 14 (Italian Law 132/2025, art. 4, para. 4); «offers» in the newsletter box.
- **AIPCA-09**: the script syncs the whole container, recordings included; «made public by mistake» in the register against the intentional opening; decisions without controller or DPO; awareness date to record; the record says «decrypted by the refresh script», the versioned script does not decrypt.
- **AISA-03**: correction of the amount with no reason, limits or history; double submit; `shop` without `customer_id`; parcels or kilos.
- **AISA-04** (F37 case): webhook without a transaction; `{ok: true}` or 204 for ids that do not exist; Node pinned to 22.11.0.
- **AISA-06**: `async` routes without error handling; `POST` without `requireRole`; `PATCH` without an id check, cap or trace; double submit without idempotency; order line id that the shop does not know; integration still to do (declared by the feature's README); automatic acceptance and spoiled goods in stock (Q3 and Q5 of AISA-03, here in the code).
