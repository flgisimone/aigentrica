# Google Stitch: prompts and review of the screens

Source: google-stitch · Version: Privacy for Stitch of 23 October 2026; Stitch via MCP · Verified on: 2026-12-09 · Recheck by: 2027-03-09 · Roles: AIWDA-01, AIWDA-03, AIWDA-05, AIWDA-08, AIWDA-10

## Notion
Stitch is a Google service that generates interface screens from text. It is used as a remote MCP server of the user's client, with an API key or OAuth of the user's Google account; its tools include create_project, list_screens, get_screen, generate_screen_from_text, edit_screens and generate_variants. By default Stitch does not train on the user's data; with the opt-in it may train on the activity and the feedback. A sample of the data may be read by human reviewers. The feedback (thumbs) collects prompts, uploads and results. The generated HTML takes its styles from Tailwind's CDN and its fonts from Google Fonts.

## How it applies
- Stitch is called by the model in the client, never by AIgentrica. Before the first call of a design project the design tool shows the notice (action notice): without the acknowledgment, screens from Stitch are refused.
- Sample data only, in prompts and screens: invented names, emails and figures recognisable as such, no real code, texts, logos or third-party brands. Never use the feedback thumbs. Leave training off.
- One screen per prompt, with: purpose of the screen, user and task, content with sample data, layout, device, tokens of the project's design system, from the Design Brief.
- Changes with edit_screens on the screen's id, one request at a time; every result becomes a new revision with the design tool (action store), never a replaced file.
- Review of a revision before asking for the approval (action review): adherence to the Design Brief, hierarchy, consistency with the design system, WCAG 2.2 AA (contrast, labels, visible focus, order), texts; the outcome with its reason, which the user can change.
- Without Stitch the flow does not change: the model writes the HTML and stores it with source model.
