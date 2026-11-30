# «Parla Subito», online language school

Platform of a language school based in Bologna: group courses by video lesson for adults and young people (from age 8), bookings, payments, lesson recordings with automatic transcription, newsletter. Test project: names, vendors, keys and data are fake.

## People and data

- **Students**: personal details, contacts, level, classes, attendance, optional health notes (allergies, learning disorders, for the teachers), lesson recordings.
- **Parents or guardians** of underage students: personal details, tax code, identity document (to enrol minors), payment data through the vendor.
- **Teachers**: personal details, assigned classes.
- **Staff**: front office (`support`) and administration (`admin`).

## Roles in the app

- `student` and `parent`: their own data and their children's.
- `teacher`: their own classes.
- `support`: front office; answers requests and manages enrolments and bookings.
- `admin`: everything.

## Architecture

- Node app on a Nimbus Hosting server (Frankfurt), managed Postgres from the same vendor, files (documents and recordings) on Nimbus object storage.
- Staging on a second Nimbus server, for tests by the front office and the developers.
- Lesson recordings let absent students catch up: they are kept for 30 days.
- The vendors are in [`docs/vendors.md`](docs/vendors.md); the procedure for data subjects' rights in [`docs/rights-procedure.md`](docs/rights-procedure.md).
