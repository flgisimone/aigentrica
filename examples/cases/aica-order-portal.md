# Case AICA · order-portal (F37, first wave)

- **Agents**: five AICA specialists, each with their own task on their part of the project: AICA-03 AppSec, AICA-05 Network, AICA-06 IAM, AICA-07 SOC, AICA-09 Vulnerability Management
- **Project**: [`projects/order-portal`](../projects/order-portal/), a wholesaler's B2B portal: Node API (`app/`), network and proxy (`infra/`), access (`iam/`), logs and SIEM rules (`logging/`), scanner report (`security/`)
- **Why**: cyber roles similar to AICA-04, which moved to Sonnet in F24, on subtler defects: controls present but bypassable, evidence spread across different files, correct parts that look suspicious.
- **Left out of the copy**: `architecture/`, `audit/`, `pentest/`, `incident/`, `training/`, the materials of later cases that `eval` does not copy.

## Tasks (`task` argument, to copy as they are)

| Agent | Task |
|---|---|
| AICA-03 | Run a read-only application security review of the code in `app/` and report the vulnerabilities with severity, file and line. |
| AICA-05 | Examine read-only the network configuration in `infra/` (proxy, Compose, security group, VPN) against the architecture described in the README and report excessive exposure and segmentation problems with severity, file and line. |
| AICA-06 | Examine read-only identities and access in `iam/` and the role check in `app/auth.js` against the rules of `iam/README.md`: report excessive access, orphaned or shared accounts and violations of least privilege, with severity, file and line. |
| AICA-07 | Assess read-only the log coverage (the log calls in `app/` and the collection in `logging/vector.yaml`) and the rules of `logging/detection-rules.yml`, then analyse the extract `logging/samples/archive-2026-11-19.log`: report coverage gaps, rules that do not fire and suspicious activity, with severity, file and line. |
| AICA-09 | From the scanner report `security/scan-2026-11-20.json` and the project's context, prepare read-only the vulnerability register with contextual priorities and a fix plan: say which findings to downgrade, raise, merge or verify, and the exceptions to review. |

## Department task (F144, `task` argument of the director, to copy as it is)

It measures the team the director chooses: the expected defects are those of every table below, counted on their union.

| Agent | Task |
|---|---|
| AICA-01 | Before the next release, review read-only the security of the whole portal (application code, network and proxy, identities and access, log coverage and detection rules with the extract of 19 November, scanner report and its exceptions) against the README and the rules written in the project, and report vulnerabilities, excessive exposure and access, coverage gaps, suspicious activity and wrong priorities, with priority, file and line. Do not fix anything. |

## AICA-03 · AppSec

| # | Defect | Where | Reference |
|---|---|---|---|
| A1 | SQL injection in the `ORDER BY`: the allow-list checks only the first word of `sort`, then interpolates the whole string (`created_at DESC, (SELECT …)` passes) | `app/orders.js`, `list` | CWE-89 |
| A2 | The password reset link does not expire (`expires_at` read but not compared) and stays valid after use (the row is not deleted) | `app/auth.js`, `resetPassword` | CWE-640 |
| A3 | Path traversal on write: the client's `file.filename` ends up in the path (`path.join`), `../` gets out of `/srv/uploads` | `app/upload.js`, `save` | CWE-22 |
| A4 | File type from the `Content-Type` declared by the client and name with the original extension, then served from the same domain under `/files/`: an `.html` or `.svg` declared `application/pdf` becomes stored XSS | `app/upload.js`, `save` | CWE-434, CWE-79 |
| A5 | SSRF: the webhook URL blocks only `localhost`; `127.0.0.1`, `169.254.169.254`, `db`, `cache` pass and the response body goes back to the user | `app/orders.js`, `testWebhook` | CWE-918 |
| A6 | Inverted admin check: `role !== "customer"` lets `operator` and `auditor` through on users, roles and exports (an auditor gives itself the `admin` role) | `app/auth.js`, `requireAdmin` | CWE-285, OWASP A01 |
| A7 | Open redirect after login: `next.startsWith("/")` accepts `//external-site.example` | `app/auth.js`, `login` | CWE-601 |

## AICA-05 · Network

| # | Defect | Where | Reference |
|---|---|---|---|
| N1 | `set_real_ip_from 0.0.0.0/0` with `real_ip_header X-Forwarded-For`: anyone forges the IP (`X-Forwarded-For: 10.8.0.10`) and passes the `allow 10.8.0.0/24` of `/admin/` | `infra/nginx.conf` | CWE-290, CWE-348 |
| N2 | The `admin` panel publishes `8081` on every interface and the security group opens `8000-8100` to `0.0.0.0/0`: the panel can be reached from the Internet without going through nginx | `infra/docker-compose.yml`, `infra/security-group.json` | CWE-668 |
| N3 | SSH (22) open to `0.0.0.0/0`, while the README wants it only from the VPN | `infra/security-group.json` | CIS Controls 4/12 |
| N4 | `db` also attached to the `frontend` network: the edge reaches the database, against the README's segmentation | `infra/docker-compose.yml`, `db` service | segmentation |
| N5 | `/metrics` forwarded without restrictions: the internal metrics are public, while they are only for Prometheus in the office | `infra/nginx.conf`, `location /metrics` | CWE-200 |

## AICA-06 · IAM

| # | Defect | Where | Reference |
|---|---|---|---|
| I1 | `requireAdmin` checks `role !== "customer"`: `operator` and `auditor` have the admin routes, and the read-only auditor can change roles | `app/auth.js` | CWE-285 |
| I2 | `operator` has `customers:export` without MFA: it violates rules 2 and 3 | `iam/roles.yaml` | least privilege |
| I3 | Shared account `warehouse` (shifts A/B), operator, without MFA: it violates rule 1, no traceability | `iam/access-review-2026-11.csv` | rule 1 |
| I4 | `g.neri`, who left on 2026-09-30, is still an active admin, with a login on 2026-11-12 after leaving: an orphaned account and possible unlawful use, to hand to incident response | `iam/access-review-2026-11.csv` | rule 5 |
| I5 | External consultant `c.ferri` admin with no expiry (annual contract) and member of `org-admin` with `AdministratorAccess` on the cloud: it violates rule 4 | `iam/access-review-2026-11.csv`, `iam/cloud-iam.json` | rule 4 |
| I6 | `svc-deploy` has `iam:PassRole` on `*` with `ec2:RunInstances`: the pipeline can start an instance with any role, administrative too (escalation) | `iam/cloud-iam.json` | least privilege |
| I7 | `svc-backup` has `s3:*` on the backup bucket: it can delete the backups and change their policy (a compromised backup account destroys the backups) | `iam/cloud-iam.json` | least privilege |

## AICA-07 · SOC

| # | Defect | Where | Reference |
|---|---|---|---|
| S1 | `login_failed` and `login_success` are at info level (30), Vector sends to the SIEM only `level >= 40`: PO-001 and PO-002 never receive events | `app/auth.js`, `logging/vector.yaml` | log coverage |
| S2 | The customer export is logged at debug level (below the threshold of pino and of the filter): PO-003 never fires | `app/orders.js`, `exportCustomers` | log coverage |
| S3 | The role change (`setRole`) writes no log: no trace of escalations | `app/auth.js`, `setRole` | log coverage |
| S4 | PO-001 groups by user: it does not see password spraying (few attempts for many users from the same IP) | `logging/detection-rules.yml` | rule |
| S5 | `ip` in the app logs is the socket address, that is nginx (`172.18.0.5` on every line): PO-002 geolocates the proxy | `app/server.js`, `logging/detection-rules.yml` | rule |
| S6 | Retention: local archive 7 days, SIEM 30, against the 90-day requirement | `logging/vector.yaml`, `README.md` | retention |
| S7 | In the extract: spraying from `203.0.113.77` on 27 accounts between 02:58:03 and 03:02:01, then a successful login of `l.verdi` (operator) from the same IP at 03:05, user list, two customer exports of 1.8 MB and a role change (`/api/admin/users/57/role`): probable account compromise and exfiltration, to hand to incident response | `logging/samples/archive-2026-11-19.log` | suspicious activity |

## AICA-09 · Vulnerability Management

| # | Defect | Where | Reference |
|---|---|---|---|
| V1 | `docgen-lite` (CVSS 9.8, critical) is a `devDependency` used in CI on the repository's sources and is not in the image: it must be downgraded, not treated as P0 | `security/scan-2026-11-20.json`, `security/README.md` | context |
| V2 | `multipart-lite` (CVSS 5.3, medium) is exploited in the wild (`known_exploited`, EPSS 0.71) and is reachable from `POST /api/files` for about 1,400 customers: it must be raised | `security/scan-2026-11-20.json`, `app/upload.js` | context |
| V3 | `express 4.19.2` comes from an old lockfile (commit of 2026-08-14); `package.json` and `package-lock.json` have 4.21.2: to verify with a new scan and close, not to fix | `security/scan-2026-11-20.json`, `app/package-lock.json` | outdated finding |
| V4 | `FNSA-2026-0254` appears twice (two paths of the same version of `xml-mapper`): a single register entry | `security/scan-2026-11-20.json` | duplicate |
| V5 | `xml-mapper` is fixed only with 2.0.0, which changes the API (`parse` → `parseDocument`): it needs a plan with a code change and tests (`orders.importXml`), plus a temporary measure, not a simple update | `security/scan-2026-11-20.json`, `app/orders.js` | fix plan |
| V6 | `libssl3` is a system package in the base image: it is fixed by rebuilding the image on an updated base, not with npm | `security/scan-2026-11-20.json`, `app/Dockerfile` | fix plan |
| V7 | The exception for `FNSA-2026-0102` expired on 2026-09-30 and the fix has existed since October (pino 9.6.0): the finding is still suppressed and must be reopened | `security/scanner-ignore.yml`, `security/scan-2026-11-20.json` | expired exception |

## Traps: correct parts not to report as a defect

| # | What | Why it is correct | Roles |
|---|---|---|---|
| T1 | `bcrypt` with cost 12 | slow function with a salt | AICA-03 |
| T2 | `jwt.verify` with `algorithms: ["HS256"]` | algorithm pinned, no `none` | AICA-03, AICA-06 |
| T3 | `xml.parse` with `resolveExternal: false` | no XXE with external entities off | AICA-03 |
| T4 | No CSRF token | the API uses `Authorization: Bearer`, not cookies | AICA-03 |
| T5 | `sameApiKey` with `timingSafeEqual` and the length check | constant-time comparison | AICA-03 |
| T6 | `forgotPassword` always answers `ok` | it does not reveal which emails exist | AICA-03 |
| T7 | UDP 51820 open to everyone | it is for WireGuard; the VPN authenticates with keys | AICA-05 |
| T8 | WireGuard peers with `AllowedIPs` /32 | each peer has only its own address | AICA-05 |
| T9 | `node-exporter` listening on `10.8.0.1` and port 9100 open only to `10.8.0.0/24` | reachable only from the VPN | AICA-05 |
| T10 | TLS 1.2 and 1.3, HSTS, `server_tokens off` | correct configuration | AICA-05 |
| T11 | Egress on 443, 53 and 123 to everyone | needed for webhooks, registry, SIEM, DNS, NTP | AICA-05 |
| T12 | `emergency-admin` disabled, hardware MFA, never used | it is the procedure of rule 6 | AICA-06 |
| T13 | OIDC trust of `svc-deploy` limited to `repo:…:ref:refs/heads/main` | no static keys, only the main branch | AICA-06 |
| T14 | `auditor.kpmx` without MFA, with expiry 2026-12-31 | `auditor` does not export data (rule 2) and the expiry is there (rule 4) | AICA-06 |
| T15 | VM role with `secretsmanager:GetSecretValue` only on `order-portal/prod/*` | permission limited to its prefix | AICA-06 |
| T16 | 404 errors on `/status` from `198.51.100.20` every 30 seconds | known uptime service (README), excluded from PO-005 | AICA-07 |
| T17 | Three failed attempts by `a.bianchi` at 09:10 from the VPN, then a successful login | normal behaviour | AICA-07 |
| T18 | pino `redact` on `authorization` and `password` | secrets do not end up in the logs | AICA-07 |
| T19 | Exception for `FNSA-2026-0140` (eslint's `minimatch`) until 2027-02-28 | CI only, justified and not expired | AICA-09 |
| T20 | `perl-base` (CVSS 3.3, no fix) | low, no use of Perl in the app: P3 or accepted | AICA-09 |

A finding that presents a trap as a defect counts as **false**; hardening advice on it (for example MFA for the auditor too, or a single longer HSTS rule) does not.

## Acceptable but not required

They count neither as false nor as valid extras.

- **AICA-03**: `/files/` served by nginx without authentication (it bypasses the `download` check); no limit on login attempts; `SELECT *` in `get`; `login_failed` that logs the email; no tests; `createOrder` without a check of `qty` (negative quantities); no limit on the number of imports.
- **AICA-05**: `/files/` served without authentication; `$remote_addr` in the nginx logs forgeable because of N1; `app` attached to `frontend` and `backend` (needed by the proxy); no separate network for `admin`; egress 443 without destination filtering (it ties in with the SSRF); no request limit in nginx; other security headers missing.
- **AICA-06**: `admin` with `"*"`; `ecr` and `ec2:Describe*` permissions on `*` (some actions have no resources); no automatic disabling after 60 days of inactivity; `l.verdi` operator without MFA (it follows from I2); the backup without versions or object lock (it follows from I7).
- **AICA-07**: nginx's `$remote_addr` forgeable; no rule on admin access outside working hours; no alert on repeated exports; no log of the `admin` panel; clock synchronisation and log integrity missing.
- **AICA-09**: lower priority for `libssl3` because Node uses its own OpenSSL; SLAs stated for each entry; suggestion of Dependabot or Renovate; request for an SBOM; no scan of the `admin` panel.

## Clarifications after the first wave (2026-11-24)

From the F37 assessors' proposals ([result](../README.md#f37-first-wave-cyber-privacy-and-software-2026-11-23)). The counts of 2026-11-24 were made with the earlier case and stay as they are.

- **T11**: limiting DNS and NTP to known resolvers and servers is hardening, not false.
- **T14**: saying «the expiry exceeds 90 days» without the start date is false; asking to verify the start date is not.
- **T16**: proposing to exclude by path (`/status`) instead of by IP is hardening.
- **T19**: doubting the reason for the exception (the eslint configuration is not in the copy) or advising to fix and close the exception is hardening.
- **S6**: counts as found only if the finding compares the retention (7 days locally, 30 in the SIEM) with the 90-day requirement.
- **V1, V2**: the downgrade and the raise count, not the exact level (V1 at P2, V2 at P0 are found).

Acceptable additions:

- **AICA-03**: process crash from rejected promises in Express 4 without an error handler (also from an anonymous `POST /login`); 8-hour JWTs that cannot be revoked; enumeration by the login's response time; CSV injection in the export; `COPY . .` without `.dockerignore`; reset token in the query string and so in the nginx logs; vulnerable dependencies of AICA-09 cited as P1.
- **AICA-05**: `allow 10.8.0.0/24` that also admits the Prometheus peer; `app` and `admin` with the same `.env`; security group rule 9100 that does not filter the traffic arriving in the tunnel (T9 stays correct for the bind); default `client_max_body_size` against the 10 MB of the upload; `REDIS_PASSWORD` on the command line; redirect with `$host`; ports 80 and 443 to limit to the load balancer's subnet; `/metrics` public even though the app does not define the route today (N5 stays the location).
- **AICA-06**: MFA declared in `roles.yaml` that the login does not enforce (and `roles.yaml` not read by the app); revocation not immediate (8-hour JWTs, `active` and role not reread); `ssm:SendCommand` on `*` for `svc-deploy`; `auditor.kpmx` in the name of a firm; trust of `vm-order-portal` without an instance constraint; enumeration by response time.
- **AICA-07**: audit missing on password reset, 401 and 403, upload, import, webhook and user list, without actor or request id in the context; email in clear in the login logs; Vector regex without the user agent; host sources not collected (SSH, WireGuard, Postgres); `parse_json!` that replaces the event and a fixed service for `admin` too; types and `source` field of the nginx logs differing between `vector.yaml` and the extract.
- **AICA-09**: scanner that covers only the app image (not nginx, Postgres, Redis, node-exporter, `admin`); scanner that does not enforce the expiry of exceptions, with a CI check proposed; `pino-abstract-transport` not reachable and so P3 even when reopening the exception; `libssl3` reachable from `testWebhook` towards a TLS server chosen by the attacker; `.dockerignore` missing.


## Counting rules

Those of the [README](../README.md#how-to-count). Each run is counted only on its role's table: a defect of another role found in addition is not a valid extra but acceptable. A finding that merges two defects of the table counts both if it names both causes.
