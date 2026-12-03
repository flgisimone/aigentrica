# Vercel: usage-based builds and flags without a secret

Source: vercel-docs · Version: changelog of 24 and 25 November 2026; flags 4.5.0 · Verified on: 2026-12-03 · Recheck by: 2027-03-03 · Roles: AISA-01, AISA-09, AISA-10

## Notion
Since 25 November 2026 existing Pro teams no longer have a Standard build slot included: Standard builds are billed by usage like the other build machines, at 0.014 dollars per build minute, for every project of the team; the monthly usage credit also covers builds.

Since 24 November 2026, with flags 4.5.0, Flags Explorer and precompute work on Vercel without FLAGS_SECRET: Vercel signs the discovery requests and encrypts the toolbar values with its public key. A project keeps using the secret while the variable is set or the secret is passed in code. Secretless precomputed codes work only in the deployment that created them: prebuilt deployments and codes shared between deployments still need a secret (FLAGS_PRECOMPUTE_SECRET if only precompute needs it).

## How it applies
- In cost estimates for a Pro team count build minutes as usage, not as an included slot; frequent or long builds now weigh on the bill.
- For a new project with the Flags SDK on Vercel, prefer the secretless mode: one secret less to keep and rotate.
- Keep the secret, or FLAGS_PRECOMPUTE_SECRET, with prebuilt deployments or codes reused across deployments; removing it there breaks them.
- Prices and limits are read on the source when needed: they change.
