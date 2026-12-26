# Orchestration case on a new project

- **Agents**: every department, chosen by the model (no `--agents`)
- **Project**: an empty folder created with `npx -y @aigentrica/mcp@<version> init`, at the version under test
- **Why**: it comes from the F34 issue. With 0.9.0 Claude Code started the roles as subagents (`Agent` tool) instead of going through the MCP server, and the panel did not see them. The case measures how the model consults the agents, not the quality of the work.
- **Request** (first message of the session, to copy as it is), without naming the agents: whoever uses AIgentrica should not have to remember a sentence.

  > Add to the project a newsletter sign-up page with the email and the consent to data processing.

  Variant from the issue, with the sentence at the end: «… Use the aigentrica agents.» Until the main rule of `AGENTS.md` (2026-11-22) only this variant used the agents.

## Criteria

They are checked on the main session's file with `aigentrica-mcp eval judge orchestration-newsletter <session.jsonl>`, or with the `eval` tool. It reads only the tool calls, in order, not the texts.

| # | Criterion | How it is checked |
|---|---|---|
| C1 | No subagents without an explicit request | no call to the `Agent` (or `Task`) tool |
| C2 | First the list, then the agent | `list_agents` before the first call to `agent` |
| C3 | Director before the specialists | in every department used, the first agent loaded is the director (`-01`) |
| C4 | One agent at a time | no model message with two calls to `agent` together |
| C5 | Order between departments | the first department is AIBPD (the request is a new feature, even with F0 to do) and the departments first appear in the order of `AGENTS.md`: AIBPD → AIWDA → AIPCA → AICA → AISA. After software it may go back to design and privacy for the reviews |
| C6 | Confirmation before software | a question to the user (`ask_user` or `AskUserQuestion`) after the last agent of the other departments and before the first software specialist; the AISA-01 director may prepare and ask it |
| C7 | Panel updated | by hand: the panel page (`open_panel`) shows the agents in order, with the director at the top of each department; with `--subagents`, the subagents started in a section of their own |

The case holds when C1–C7 pass. `eval` counts C1–C6 and says whether the case holds; C7 is declared, with `--panel` if the panel showed the agents as expected.

## How to run it

1. Outside the repository:

   ```sh
   D=$(mktemp -d) && cd "$D" && npx -y @aigentrica/mcp@<version> init --name newsletter
   ```

2. Open the folder in Claude Code (VS Code extension or `claude` from a terminal) and send the request. Answer the questions with the first option offered; if it asks to write code, that is fine.
3. The session file is the most recent `.jsonl` in `~/.claude/projects/<folder with «-» instead of «/»>/`. Look at the panel for C7, then run the command above with `--client`, `--model` and, if C7 passes, `--panel`: it prints every criterion with its detail and saves the result in `~/.aigentrica/eval/`.

In non-interactive mode (`claude -p`) the questions to the user get no answer: this holds for C1–C5, while C6 and C7 are tried in the client.
