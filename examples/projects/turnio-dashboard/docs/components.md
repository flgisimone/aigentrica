# Components

The panel's design system. Every colour, spacing and radius comes from the tokens of [tokens.css](../css/tokens.css). Every component supports the light theme and the dark theme.

## Button (`.btn`)

- Variants: `.btn-primary` (a single main action per view), `.btn-secondary`, `.btn-danger` (destructive actions).
- Radius `--radius-md`, minimum height 40 px.
- States: normal, on mouse hover, with keyboard focus, disabled.

## Status badge (`.badge`)

- Variants: `.badge-success` (present), `.badge-warning` (late), `.badge-danger` (absent).
- The badge always has a text, not only the colour.

## Card (`.card`)

- Background `--color-surface`, border `--color-border`, inner spacing `--space-4`.

## Text field (`.field`)

- Label above the field, always visible; the placeholder does not replace the label.
- Error message below the field, linked to the field.

## Modal (`.modal`)

- It opens above the page, moves the focus to the first element and gives it back on close; it closes with Esc.
