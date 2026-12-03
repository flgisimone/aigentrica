# Postgres 19 on Neon

Source: neon-docs · Version: changelog of 20 November 2026 · Verified on: 2026-12-03 · Recheck by: 2027-03-03 · Roles: AISA-02, AISA-07, AISA-10

## Notion
Neon has offered Postgres 19 since 19 November 2026, the day the Postgres community released it, with 64 supported extensions from the first day; the version is chosen when the project is created. The pg_stash_advice extension is supported on all Postgres 19 projects. The changelog does not say which version is the default for new projects.

## How it applies
- For a new project on Neon, Postgres 19 can be chosen at creation; check first that the extensions the project needs are among the supported ones.
- Do not assume that a new project starts on 19: read the version on the project or set it explicitly.
- Moving an existing project to 19 is a migration: plan it with a test on a branch and the user's confirmation; the upgrade procedure is read on the source.
