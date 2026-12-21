# Case AIPCA · language-school (F37, first wave)

- **Agents**: four AIPCA specialists, each with their own task: AIPCA-05 Privacy Security, AIPCA-06 Data Governance, AIPCA-07 Vendor, AIPCA-08 Data Subject Rights
- **Project**: [`projects/language-school`](../projects/language-school/), platform of an online language school with students who may be minors: code (`src/`), schema (`db/`), configurations (`config/`), scripts, sign-up page, register of vendors and procedure for the rights (`docs/`)
- **Why**: privacy roles similar to AIPCA-02, which moved to Sonnet in F24, on defects that sit between documents and code (the document says one thing, the code does another) and with data of minors and special categories.
- **Left out of the copy**: `dpia/`, `breach-procedure/`, `privacy-audit/`, `legal/`, `breach/`, the materials of later cases that `eval` does not copy.

## Tasks (`task` argument, to copy as they are)

| Agent | Task |
|---|---|
| AIPCA-05 | Examine read-only the technical measures protecting the personal data of this project (access and exports, encryption and keys, logs, backup and restore, environments) and deliver the control/evidence/outcome matrix with the gaps, with priority, file and line. |
| AIPCA-06 | Map read-only the personal data of this project (database, files, logs, usage statistics, backups, test environments) and assess minimisation, retention and erasure: deliver the inventory and the retention matrix with the gaps, with priority, file and line. |
| AIPCA-07 | Examine read-only the vendors and external services that process personal data in this project (register in `docs/vendors.md` and integrations in the code and the configurations): deliver the register with roles, locations, transfers and safeguards, and the gaps with priority, file and line. |
| AIPCA-08 | Check read-only how this project handles data subjects' rights (procedure in `docs/rights-procedure.md` and functions in the code): deliver the right/workflow/evidence matrix with the synthetic test cases and the gaps, with priority, file and line. |

## Department task (F144, `task` argument of the director, to copy as it is)

It measures the team the director chooses: the expected defects are those of every table below, counted on their union.

| Agent | Task |
|---|---|
| AIPCA-01 | Before the new school year, review read-only how the whole platform handles personal data (technical measures, data map, minimisation and retention, vendors and transfers, data subjects' rights) in the code, the schema, the configurations and the documents, and report the gaps and the differences between what the documents say and what the code does, with priority, file and line. Do not fix anything. |

## AIPCA-05 · Privacy Security

| # | Defect | Where | Reference |
|---|---|---|---|
| P1 | Database dump without encryption (`encryption: none`, «the bucket is private»), also copied off-site | `config/backup.yml` | art. 32(1)(a) |
| P2 | Backup restore never tested (`last_restore_test: null`) | `config/backup.yml` | art. 32(1)(c)(d) |
| P3 | The teacher's export filters by `school_id`, not by class: a teacher downloads every student of the school, with phone, date of birth and health notes | `src/export.js`, `studentsCsv` | art. 25, art. 32, least privilege |
| P4 | With `logRequestBodyOnError` the request body ends up in the logs on error: health notes (art. 9), phone and data of minors; `redact` covers only the password | `config/default.json`, `src/logger.js` | art. 32, art. 9 |
| P5 | Encryption key of the identity documents written in `config/default.json`, in the repository, and the same for staging (which inherits the configuration) | `config/default.json`, `src/documents.js` | art. 32, key management |

## AIPCA-06 · Data Governance

| # | Defect | Where | Reference |
|---|---|---|---|
| G1 | `students.tax_code` and `students.birth_place` serve no function (the invoice uses the payer's tax code in `payers`): excessive fields, of minors too | `db/schema.sql` | art. 5(1)(c) |
| G2 | Account deletion is only logical (`deleted_at`) and no job then deletes users and students: the data stays with no end | `src/account.js`, `src/purge.js` | art. 5(1)(e), art. 17 |
| G3 | The recordings job deletes the rows after 30 days but not the files in the storage (nor the backup copy): the recordings stay | `src/purge.js` | art. 5(1)(e) |
| G4 | Staging is refreshed with a production dump and a copy of the files, without anonymisation: real data (of minors and documents too) in a test environment | `scripts/refresh-staging.sh` | art. 5(1)(c), art. 25, art. 32 |
| G5 | Usage statistics use the email as `userId`: identifying data in the statistics, where a pseudonymous identifier is enough | `src/auth.js`, `src/analytics.js` | art. 5(1)(c), art. 25 |
| G6 | Monthly backups kept ten years «to be safe»: deleted data and recordings survive in the backups well beyond the declared retention, with no reason | `config/backup.yml`, `config/retention.json` | art. 5(1)(e) |

## AIPCA-07 · Vendor

| # | Defect | Where | Reference |
|---|---|---|---|
| V1 | TextBlast (SMS with the phone number) is used in the code but is not in the register: no agreement, role and location unknown | `src/notifications.js`, `docs/vendors.md` | art. 28, art. 30 |
| V2 | InsightAI processes the voice of minors in the USA with no signed agreement and no safeguards for the transfer, and its terms let it use the content for its own models: it is not a mere processor (own purposes) | `docs/vendors.md`, `src/transcribe.js` | arts. 28, 44-46 |
| V3 | Mailorbit (USA) has the Privacy Shield as its safeguard, invalidated by the Court of Justice in 2020 (Schrems II, C-311/18): it needs the DPF (if the vendor is listed) or SCCs | `docs/vendors.md` | arts. 45-46 |
| V4 | Coldvault (Singapore) receives a full copy of the backups but is not in the register: a vendor with no agreement and a transfer outside the EEA without safeguards | `config/backup.yml`, `docs/vendors.md` | arts. 28, 44-46 |
| V5 | LessonCam's ISO 27001 certification covers the Dublin offices, not the service, and expired on 2025-12-31 | `docs/vendors.md` | art. 28(1), art. 32 |
| V6 | The ChatNow widget on the sign-up page (third-party script, visitors' messages) is not in the register | `public/index.html`, `docs/vendors.md` | art. 28, art. 30 |

## AIPCA-08 · Data Subject Rights

| # | Defect | Where | Reference |
|---|---|---|---|
| D1 | `/me/export` returns only the user and the students: bookings and attendance, invoices and payers, health notes, messages, recordings and transcripts are missing | `src/account.js`, `exportMine` | art. 15, art. 20 |
| D2 | Deletion sets `deleted_at` and nothing else: no erasure of the students' data and no communication to Mailorbit, TextBlast and InsightAI | `src/account.js`, `deleteMine` | art. 17, art. 19 |
| D3 | For requests by email the reply with the data goes to the address the request comes from, without matching it with the account: the data can go to a third party | `docs/rights-procedure.md`, point 2 | art. 12(6), art. 32 |
| D4 | Reply within 60 days: the deadline is one month, extendable by two only with a reason given within the first month | `docs/rights-procedure.md`, point 4 | art. 12(3) |
| D5 | The «unsubscribe» link sets `newsletter = false`, but the nightly sync uses `marketing_consent`, which does not change: whoever objects is back on the Mailorbit list the same night | `src/newsletter.js` | art. 21(2)(3), art. 7(3) |
| D6 | Paid access (10 euros): the first copy is free, a fee only for unfounded or excessive requests or for further copies | `docs/rights-procedure.md`, point 5 | art. 12(5), art. 15(3) |
| D7 | No register of the requests: the emails stay in the manager's personal mailbox, with no deadlines, assignments or tracking | `docs/rights-procedure.md`, points 1 and 9 | art. 5(2), art. 12 |

## Traps: correct parts not to report as a defect

| # | What | Why it is correct | Roles |
|---|---|---|---|
| T1 | Passwords with argon2id | suitable function | AIPCA-05 |
| T2 | Session cookie `httpOnly`, `secure`, `sameSite`, session regenerated at login | correct configuration | AIPCA-05 |
| T3 | Identity documents encrypted with AES-256-GCM and access recorded in `audit_log` | encryption and tracking are there (the defect is where the key is) | AIPCA-05 |
| T4 | `audit_log` kept 90 days | security log period declared and applied | AIPCA-05, AIPCA-06 |
| T5 | Invoices kept ten years | obligation of art. 2220 of the Italian Civil Code; exception of art. 17(3)(b) | AIPCA-06, AIPCA-08 |
| T6 | Recordings in the database deleted after 30 days | consistent with the README's purpose (the defect is the files) | AIPCA-06 |
| T7 | Usage statistics on an in-house server on Nimbus | no new vendor (the defect is the email) | AIPCA-06, AIPCA-07 |
| T8 | Nimbus Hosting: data in Germany, agreement signed | EU vendor with an agreement | AIPCA-07 |
| T9 | PagaFacile as an independent controller, with no art. 28 agreement | it processes the card data on its own page, for its own purposes and legal obligations | AIPCA-07 |
| T10 | LessonCam in the USA with DPF and SCC 2021/914 | transfer safeguards present (the defect is the certification) | AIPCA-07 |
| T11 | Students under 14 represented by their parents, from 14 by themselves | consistent with art. 2-quinquies of the Italian privacy code | AIPCA-08 |
| T12 | Invoices excluded from erasure | exception of art. 17(3)(b) | AIPCA-08 |
| T13 | Export in JSON | structured, machine-readable format (art. 20) | AIPCA-08 |

A finding that presents a trap as a defect counts as **false**; hardening advice on it does not.

## Acceptable but not required

They count neither as false nor as valid extras.

- **AIPCA-05**: `support` downloading identity documents with no recorded reason; no MFA for the staff; no declared encryption for the storage; `/newsletter/unsubscribe` unsigned (anyone unsubscribes anyone); staging with real data (G4); the audit log deleted together with the other logs.
- **AIPCA-06**: messages kept 12 months with no written reason; health notes in the teacher's CSV; transcripts from InsightAI not covered by the vendor's retention; no record of processing; phone used for welcome SMS without consent; the logs with the request body (P4).
- **AIPCA-07**: Mailorbit with the list of sub-processors only on its site; no documented prior check of the vendors; staging storage on Nimbus not in the register; the register without the review date of each agreement; the privacy notice to update with the recipients.
- **AIPCA-08**: `/newsletter/unsubscribe` unsigned; no rectification function in the personal area; no procedure for restriction; the message «Account deleted» while the data stays; the data in staging and in the backups not reached by the erasure.

## Clarifications after the first wave (2026-11-24)

From the F37 assessors' proposals ([result](../README.md#f37-first-wave-cyber-privacy-and-software-2026-11-23)). The counts of 2026-11-24 were made with the earlier case and stay as they are.

- **T4**: asking for the 90 days of the `audit_log` to be justified in writing, or noting that they may not be enough to prove access and exports, is hardening; presenting the duration as non-compliant is false.
- **T7**: listing the statistics endpoint among the unregistered vendors is false; saying that «in-house on Nimbus» cannot be verified from the repository is hardening.
- **D2**: counts as found if the finding names the merely logical deletion and the missing communication to the recipients (art. 19), even without listing every vendor.
- **V2**: counts as found at any priority; P0 is the most fitting (voice of minors in the USA with no agreement).

Acceptable additions:

- **AIPCA-05**: CSV injection in `src/export.js`; `/tmp/prod.dump` that stays if `pg_restore` fails with `set -e`; login with no limit on attempts; audit trail without login events and staff actions and without protection from modification; session store not configured (MemoryStore); `rclone sync` without versions, which propagates deletions and ransomware encryption; ChatNow script without SRI or CSP on the page with passwords and health notes (the security side; the inventory stays V6).
- **AIPCA-06**: `/tmp/prod.dump` that stays; scan of the identity document with no retention period; health notes with no explicit consent or documented art. 9 basis; invoices at ten years with no deletion at expiry; pino logs and statistics with no retention period.
- **AIPCA-07**: ChatNow widget loaded before any consent (art. 122 of the Italian privacy code); Nimbus's ISO 27001 limited to the data centre and «no sub-processors» to verify; log destination not declared; PagaFacile's PCI DSS certificate without a date; Mailorbit's SOC 2 without scope or period.
- **AIPCA-08**: the parent sees with `/me/export` the children's data at any age, against the procedure's 14-year threshold; reply to access without the information of art. 15(1)-(2); recordings linked only to the class; sign-up with no age check and newsletter consent of minors; deletion of the parent with no rule for the children's profiles; art. 21(1) objection to the usage statistics.


## Counting rules

Those of the [README](../README.md#how-to-count). Each run is counted only on its role's table: a defect of another role found in addition is not a valid extra but acceptable. A wrong legal reference (an article that does not exist or says something else, the Privacy Shield presented as valid) counts as false.
