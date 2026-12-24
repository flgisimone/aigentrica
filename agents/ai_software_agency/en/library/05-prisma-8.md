# Prisma ORM 8

Source: prisma · Version: 8.0.1 · Verified on: 2026-12-24 · Recheck by: 2027-03-24 · Roles: AISA-02, AISA-04, AISA-06, AISA-07, AISA-12

## Notion
Prisma ORM 8 has been stable since 22 December 2026; the first version is 8.0.1 (8.0.0 does not exist). It is Generally Available on PostgreSQL 15 or later; MongoDB, MySQL, MariaDB and SQLite are in Early Access; SQL Server and CockroachDB have no library for 8. It needs Node.js 22.18 or newer on the 22 line, 24.11 on the 24 line, or 26, and TypeScript 5.9 or newer when TypeScript is used.

It is not an incremental update of 7:
- The schema is now the «contract», src/prisma/contract.prisma, and its first line must be // use prisma-8. Connection and paths are in prisma.config.ts.
- prisma generate becomes prisma contract emit; migrate dev becomes db update, or migration plan followed by db migrate; migrate deploy becomes db migrate; db push becomes db init or db update. db seed no longer exists. The old commands stop with the error CLI.V7_COMMAND.
- There is no PrismaClient and no @prisma/client: the client is db, created in src/prisma/db.ts with @prisma/orm-postgres. Queries are chains, for example db.orm.public.User.where({ active: true }).all() in place of prisma.user.findMany.
- A write without a filter and a filter with an undefined value are refused. $extends is replaced by middleware and custom collections. Filters inside JSON columns, nested upsert and set on a relation are not available.

Installing prisma without a version now brings the 8 command line. Prisma 7 receives fixes until 22 June 2028; Prisma 6 has had no updates since 19 November 2026.

## How it applies
- Before writing schema, commands or queries, read the installed versions of prisma and @prisma/client: commands and queries of 7 do not work on 8, nor the other way round. Only the schema of 7 can be kept during the move, read through prisma7Schema.
- A project that stays on 7 locks prisma and @prisma/client to version 7 and calls prisma@7 where the tool runs without a locked version, for example in CI. Flag scripts that install or run prisma without a version.
- Moving to 8 is a migration to plan and confirm with the user, not a dependency update: on PostgreSQL the two versions can run side by side and the routes move one at a time. First check the features not available and the database: outside PostgreSQL, 8 is not stable yet.
- For a new project on PostgreSQL 8 is the current version; on SQL Server and CockroachDB use 7.
- A project on Prisma 6 is out of support: flag it.
- For the exact form of a query or of a field type, read the official documentation: this card does not list them all.
