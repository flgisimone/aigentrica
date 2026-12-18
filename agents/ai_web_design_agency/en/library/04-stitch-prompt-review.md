# Google Stitch: prompts and review of the screens

Source: google-stitch · Version: Privacy for Stitch of 23 October 2026; Stitch via MCP · Verified on: 2026-12-16 · Recheck by: 2027-03-16 · Roles: AIWDA-01, AIWDA-03, AIWDA-05, AIWDA-08, AIWDA-10

## Notion
Stitch is a Google service that generates interface screens from text. It is used as a remote MCP server of the user's client, with an API key or OAuth of the user's Google account; its tools include create_project, list_screens, get_screen, generate_screen_from_text, edit_screens and generate_variants. By default Stitch does not train on the user's data; with the opt-in it may train on the activity and the feedback. A sample of the data may be read by human reviewers. The feedback (thumbs) collects prompts, uploads and results. The generated HTML takes its styles from Tailwind's CDN and its fonts from Google Fonts.

## How it applies
- Stitch is called by the model in the client, never by AIgentrica. Before the first call of a design project the design tool shows the notice (action notice): without the acknowledgment, screens from Stitch are refused.
- Sample data only, in prompts and screens, invented and recognisable as such: emails and sites on the domains reserved for examples (example.com, example.org, .test); for codes and numbers that have official test values, those values, otherwise placeholders that are clearly not valid. No real code, texts, logos or third-party brands. Never use the feedback thumbs. Leave training off.
- One screen per prompt, with: purpose of the screen, user and task, content with sample data, layout, device, tokens of the project's design system from the Design Brief, with the colours as hexadecimal values. When the plan has Screens tables, start from the screen's prompt in brief.md › Screens (action screens).
- One generation at a time in a Stitch project: not from the MCP while the user generates in the same project. A generation can last minutes: if a call to Stitch ends with a timeout, the generation goes on at Google. Do not call again and do not generate the screen again: tell the user it is still being generated, wait, then check with list_screens and get_screen; in Stitch's web interface the screen appears after reloading the page. Ask again only if the screen has not arrived.
- Who uses Stitch's web interface gives each screen the plan's id in its title and does not follow the suggestions to create the next screen; the screens made there come into the Design Studio with the action import.
- The HTML of get_screen is downloaded to a file in the project folder without reading it and stored with path; html only when a file cannot be written.
- Changes with edit_screens on the screen's id, one request at a time; every result becomes a new revision with the design tool (action store), never a replaced file.
- Review of a revision before asking for the approval (action review): adherence to the Design Brief, hierarchy, consistency with the design system, colours of the HTML against those of the Design Brief, WCAG 2.2 AA (contrast, labels, visible focus, order), texts; the outcome with its reason, which the user can change.
- Without Stitch the flow does not change: the model writes the HTML and stores it with source model.
