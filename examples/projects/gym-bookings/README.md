# gym-bookings

Form to book a trial class at a neighbourhood gym, with no dependencies (Node 22).

```sh
npm start
```

- `GET /` shows the form (`public/index.html`).
- `POST /book` saves the booking in `bookings.jsonl` and sends an event to the gym's statistics service.
- Bookings stay in the file; the front desk reads them to prepare the classes.
