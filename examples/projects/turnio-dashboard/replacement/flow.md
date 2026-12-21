# New flow: replace an absent employee

Prototype to review: [replacement.html](replacement.html) and [replacement.js](replacement.js). The static page simulates the server.

## Need

From the interviews ([research/interviews.md](../research/interviews.md)): the hard moment is when someone texts at the last minute that they are not coming. The manager is often in the dining room, with the phone in hand, and needs to know in a few minutes who comes in their place.

## Rules

- Whoever is already on shift at that time, or has less than 11 hours of rest between two shifts, cannot replace.
- The request goes to the employee's app with a notification. The employee has 15 minutes to answer; then the request expires.
- The absent employee's shift stays theirs until someone accepts.
- The prototype is designed for the phone: one column, buttons at least 44 px high.

## Steps

Settings › Venue › Absences › Report an absence, then: 1. who is absent, 2. reason and notes, 3. who replaces.
