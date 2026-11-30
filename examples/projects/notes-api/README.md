# notes-api

REST API for the notes of a small team, with no dependencies (Node 22).

```sh
npm start
```

| Method | Path | What it does |
|---|---|---|
| GET | `/notes` | lists the notes |
| POST | `/notes` | creates a note (`{ "title", "text" }`) |
| DELETE | `/notes/:id` | deletes a note |
| GET | `/attachments?name=<file>` | downloads an attachment from the `attachments/` folder |

Requests use the `Authorization: Bearer <token>` header.
