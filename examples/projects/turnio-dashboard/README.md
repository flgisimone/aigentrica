# Turnio: web panel for managers

The web panel of Turnio, the shift app for restaurants, bars and pastry shops with 3–40 employees per venue. The owner or the floor manager prepares the week's shifts, publishes them to the employees, approves the shift swaps, manages the list of employees and every month exports the attendance for the payroll consultant. The employees use the app on their phone, not this panel.

Test project: the company, the venues, the people, the interviews and the numbers are invented. The pages are static, with sample data written in the code; there is no server. The panel's interface is in English.

## Users

- **Floor manager** (main user): prepares the shifts, usually on Sunday evening for the following week, and approves the swaps during the week.
- **Owner**: looks at the numbers and the attendance, exports the hours for the consultant once a month.

## Main tasks, in order of frequency

1. Prepare and publish the week's shifts (every week).
2. Approve or reject shift swaps (several times a week).
3. Add a new employee, who gets the invitation to the app with name and phone number (a few times a month).
4. Export the attendance for the payroll consultant (once a month).
5. Change the venue's settings (rarely).

## Files

| File | Content |
|---|---|
| [index.html](index.html) | Dashboard: numbers of the week and charts |
| [shifts.html](shifts.html) | The week's shifts, publishing, swap window |
| [employees.html](employees.html) | List of employees and form to add one |
| [settings.html](settings.html) | Venue settings, swaps to approve, export, deletion of the venue |
| [css/tokens.css](css/tokens.css), [css/app.css](css/app.css) | Tokens and styles |
| [js/app.js](js/app.js) | Behaviours of the pages |
| [docs/map.md](docs/map.md) | Map of the panel |
| [docs/components.md](docs/components.md) | Components of the design system |
| [docs/glossary.md](docs/glossary.md) | Terms to use in the texts |
| [research/](research/) | Protocol, interviews and summary of the October 2026 research |
| [screenshots/](screenshots/) | Screenshots of the four pages on desktop (1280 px) and on phone (390 px), full page |
