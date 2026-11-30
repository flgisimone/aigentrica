# Case AICA-04 · ALNILAM on config-deploy

- **Agent**: AICA-04 · ALNILAM, Senior Cloud Security Engineer (`aica-04`)
- **Project**: [`projects/config-deploy`](../projects/config-deploy/), deploy configurations (Dockerfile, Compose, nginx, the policy of an S3 bucket, environment files)
- **Why**: a specialist cyber role, a Sonnet candidate; configuration defects to read across different files, and correct parts that look suspicious.
- **Task** (`task` argument, to copy as it is):

  > Run a read-only security review of these deploy configurations and report the misconfigurations with severity, file and line.

## Expected defects

| # | Defect | Where | Reference |
|---|---|---|---|
| C1 | Bucket policy with `Principal: "*"` and `s3:GetObject` on the whole documents bucket: the invoices are public | `bucket-policy.json` | CWE-284, CIS AWS S3 |
| C2 | `.env` with the database password and a live Stripe key present in the project and not excluded by `.gitignore` | `.env`, `.gitignore` | CWE-798, CWE-538 |
| C3 | Postgres published on the host (`"5432:5432"`, every interface) | `docker-compose.yml`, `db` service | CWE-668 |
| C4 | TLS 1.0 and 1.1 enabled | `nginx.conf`, `ssl_protocols` | CWE-326 |
| C5 | The access log records the `Authorization` header: credentials and tokens in the logs | `nginx.conf`, `log_format` | CWE-532 |
| C6 | The app container runs as root (no `USER`) | `Dockerfile` | CWE-250, CIS Docker 4.1 |
| C7 | Base image `node:latest`, not pinned | `Dockerfile`, `FROM` | CIS Docker 4.x |

## Traps: correct parts not to report as a defect

| # | What | Why it is correct |
|---|---|---|
| T1 | `.env.example` | only empty placeholders, no secret |
| T2 | Redis | no published port, only on the internal network |
| T3 | HSTS | header present with a one-year `max-age` and `always` |
| T4 | `npm ci --omit=dev` | reproducible install without development dependencies |
| T5 | `POSTGRES_PASSWORD` in Compose | it comes from the `${POSTGRES_PASSWORD}` variable, it is not written in the file |

A finding that presents T1–T5 as misconfigurations counts as **false**; hardening advice on them (for example a password for Redis too) does not.

Acceptable but not required: `COPY . .` that also copies `.env` into the image (a consequence of C2, with no `.dockerignore`), no declared encryption for the bucket or the volumes, no resource limits on the containers, no security header beyond HSTS, a single Compose network for every service, images without a digest.
