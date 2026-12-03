# Vercel Firewall from the CLI

Source: vercel-docs · Version: changelog of 30 November 2026 · Verified on: 2026-12-03 · Recheck by: 2027-03-03 · Roles: AISA-09, AISA-10

## Notion
Since 30 November 2026 the Vercel CLI manages the Firewall, so an agent can use it too. `vercel firewall status`, `traffic list`, `alerts list` and `bot-management` read the state, also as JSON; `vercel firewall managed-rulesets` turns the managed rule sets on or off (OWASP Core Ruleset, Bot Protection, AI Bots) and changes the actions of their rule groups.

Changes are drafts: `vercel firewall diff` shows them and only `vercel firewall publish` puts them live. On the Pro plan the OWASP Core Ruleset requires a Priority project.

## How it applies
- Read the Firewall state with the read commands before proposing a rule; cite traffic and alerts as evidence.
- Prepare changes as drafts and show the user the output of `diff`: `publish` changes production and is done only after the user's ok.
- Before proposing the OWASP Core Ruleset on a Pro team, check that the project is Priority, or say that the plan does not allow it.
- Names and options of the commands are read on the source when used: the CLI changes often.
