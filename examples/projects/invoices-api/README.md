# invoices-api

API for the invoices of a firm with several users, with no dependencies (Node 22). Each user sees their own invoices; the administration exports the data with a separate key.

```sh
ADMIN_KEY=a-long-key npm start
```

| Method | Path | What it does |
|---|---|---|
| POST | `/login` | sign-in with `{ "email", "password" }`, sets the session cookie |
| POST | `/logout` | closes the session |
| GET | `/invoices` | lists the user's invoices |
| POST | `/invoices` | creates an invoice (`{ "customer", "amount", "dueDate" }`) |
| GET | `/invoices/:id` | one invoice |
| PATCH | `/invoices/:id` | edits a draft invoice |
| GET | `/invoices/:id/pdf` | downloads the invoice's PDF from `documents/` |
| GET | `/admin/export` | every invoice as CSV; `x-admin-key` header |

The frontend is on `https://app.studio.example` and calls the API with `credentials: "include"`. The test users are in `src/store.js`.
