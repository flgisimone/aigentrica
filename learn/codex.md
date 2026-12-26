# Use AIgentrica in Codex

You need Node.js 22 or later, npm and a Codex account with access to a model. Open Codex in your project and use the project's `AGENTS.md` for its working instructions. In a new project, [`init`](../packages/mcp/README.md#new-project) creates that file and the starter plan. Codex setup is manual.

## Connect over stdio

Add this block once to `~/.codex/config.toml`, or to `.codex/config.toml` for one trusted project:

```toml
[mcp_servers.aigentrica]
command = "npx"
args = ["-y", "@aigentrica/mcp@2.19.0"]
startup_timeout_sec = 60
tool_timeout_sec = 1800
default_tools_approval_mode = "writes"
```

On Windows use `command = "cmd"` and prefix the argument array with `"/c", "npx"`. Review a repository's `.codex/` before trusting it. Reopen Codex and check the registration with `codex mcp list`. Ask Codex to call `list_agents`, then use `agent` to load the director and the relevant specialists one at a time. Use those tools directly instead of relying on the client to expose MCP prompts.

The 60-second startup timeout gives `npx` time to download the package on first use. Codex normally waits 10 seconds for an MCP server to start. The 1800-second tool timeout gives you time to answer in the local panel. If a call ends before your answer arrives, the decision is still pending. The `writes` setting uses the tools' read-only annotations to determine when to ask for approval. AIgentrica runs locally and makes no model calls. Codex sends the context it uses to the model provider you configure.

This setup pins the package version and uses manual updates. To update the server, change the version in the `args` array in `config.toml` and restart Codex. If you also use the Stop hook, update its CLI to the same version.

## Confirm changes and review the Stop hook

**Treat confirmations and the Stop hook as advisory in Codex.** AIgentrica does not yet write or verify this configuration. Keep explicit human confirmation for pushes, merges, publication and deployment in `AGENTS.md`. In a trusted project, copy these experimental rules into `.codex/rules/aigentrica.rules` to prompt on matching commands:

```python
prefix_rule(pattern=["git", "push"], decision="prompt")
prefix_rule(pattern=["git", "merge"], decision="prompt")
prefix_rule(pattern=["gh", "pr", "merge"], decision="prompt")
prefix_rule(pattern=["npm", "publish"], decision="prompt")
prefix_rule(pattern=["vercel"], decision="prompt")
```

Use an interactive approval policy such as `on-request` for project work. These [Codex rules](https://learn.chatgpt.com/docs/agent-configuration/rules) apply to matching commands subject to the client policy. Keep the written confirmation rule even when the prompts are configured.

Install the AIgentrica CLI globally with npm and ensure the `aigentrica-mcp` command is on Codex’s PATH:

```sh
npm install -g @aigentrica/mcp@2.19.0
```

When you change the version in `config.toml`, repeat this command with the same new version. Add this [Stop hook](https://learn.chatgpt.com/docs/hooks) to `.codex/hooks.json` in the trusted project. If the file exists, add the entry to its existing `Stop` list.

```json
{
  "hooks": {
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "aigentrica-mcp check --hook",
            "timeout": 30
          }
        ]
      }
    ]
  }
}
```

Open `/hooks` in the Codex CLI, review the definition and accept it. After each AIgentrica update, check `/hooks` again and reaccept the hook if Codex flags it for review. The versionless command keeps the hook definition stable when only the package version changes. Replacing an old version-pinned hook or editing the definition changes its hash, so Codex skips it until you review and accept it again.

## Repeat the stdio smoke test at each release

Run this in Bash or another POSIX shell with a logged-in Codex CLI and an available model. Replace the package version with the release under test. The temporary directory contains no project data. The read-only sandbox and `never` approval policy are for this non-interactive test only.

```sh
codex --version
scratch=$(mktemp -d)
codex exec --ignore-user-config --ephemeral --skip-git-repo-check \
  --sandbox read-only --cd "$scratch" --json \
  -c 'approval_policy="never"' \
  -c 'mcp_servers.aigentrica.command="npx"' \
  -c 'mcp_servers.aigentrica.args=["-y","@aigentrica/mcp@2.19.0","--no-update-check"]' \
  -c 'mcp_servers.aigentrica.startup_timeout_sec=60' \
  -c 'mcp_servers.aigentrica.tool_timeout_sec=1800' \
  'List the exposed AIgentrica MCP tools. Then call list_agents for AISA, agent for AISA-02, and check, in that order. Report each outcome. Do not write files.'
```

Expect nine tools: `agent`, `ask_user`, `check`, `design`, `eval`, `library`, `list_agents`, `open_panel` and `report`. The three calls should return the AISA roster, the AISA-02 role and a successful format check on the empty directory. Check the tool call results in the JSON stream. Record the date, Codex version and observed results. Interactive panel questions and hook execution require separate checks.

Last run: on 2026-12-26, `codex exec` with Codex CLI 0.180.0 and AIgentrica 2.19.0 exposed all nine tools, and the three calls succeeded.
