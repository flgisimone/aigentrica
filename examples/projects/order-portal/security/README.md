# Vulnerability management

- Scanners: «DepScan» (npm dependencies from the lockfile) and «ImageScan» (system packages in the image), every Monday in CI. The week's report is `scan-<date>.json`.
- Fix times agreed with the management (from the date of the report): P0 48 hours, P1 7 days, P2 30 days, P3 90 days.
- Exceptions in `scanner-ignore.yml`: reason, owner and expiry; once the exception expires, the finding is open again.
- The production image contains only the `dependencies` (`npm ci --omit=dev`); `devDependencies` are needed only in CI (lint and internal documentation generated from the repository's sources).
- Every `/api/*` route requires an account; the registered customers are about 1,400 companies.
