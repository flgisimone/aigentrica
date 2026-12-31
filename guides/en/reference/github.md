# GitHub

This page helps you keep a project's tasks and findings in a private GitHub repository and write to it from the panel, with your approval. It is optional.

[Italiano](../../it/reference/github.md)

## Setting up the state on GitHub

A project's state (phases and tasks) can be read from a private GitHub repository instead of `plan/`: see [State on GitHub](plan-format.md#state-on-github). You choose where to keep tasks and findings:

- **One repository**, the choice to start from: together with the code. Anyone who can read the code can also read tasks and findings.
- **Code and state separate**: the issues go to a second repository, always private. The files in `plan/` and `audit/` stay with the code.

Tasks and findings always go to one place only, and the agents are told which: with every agent they receive the name of the repository to open issues in. In one repository, your other milestones and issues are ignored: an issue without a milestone counts only if it is a finding's. **With a public repository** tasks and findings stay in `plan/` and `audit/`, where anyone can read them, including security findings that are still open: AIgentrica does not read or write public issues. If you want them on GitHub, give a private state repository.

The choice is the same in the panel (last step of Add project, Common settings, System › GitHub › «Link to GitHub») and in the terminal, where the setup takes five steps, always in this order:

1. Check that the code repository is private: there is nothing to create. Only if you want code and state separate, create the state repository, private and empty: <https://github.com/new?visibility=private&name=my-project-state> (for an organisation add `&owner=<organisation>`). It must have the same owner as the code repository, because a fine-grained token reads the repositories of one owner only.
2. Register the repository; the command prints steps 3–5 with the token link already filled in and the expiry date:
   ```sh
   aigentrica-mcp projects github <name or id> --code <owner>/my-project
   ```
   With code and state separate, add `--state <owner>/my-project-state`.
3. Create the fine-grained token from the link: name, owner, a 90-day expiry and read-only permissions (Metadata, Issues, Pull requests, Actions) are already chosen. The repositories are yours to choose: under «Repository access» choose «Only select repositories», select the project's repository, or both if they are separate, then «Generate token».
4. Save the token from your terminal, not in Claude's chat: it is not shown while you paste it, and it stays in the system keychain.
   ```sh
   aigentrica-mcp token set github --owner <owner> --expires <YYYY-MM-DD>
   ```
   Or in the panel: System › GitHub › «Save <owner>'s token». The token goes only into the body of that request and into the system keychain, with the same checks as `token set`; the page never shows it again and the history does not keep it.
5. Check the setup with `doctor`, from the project folder or giving it the folder, as in the command that step 2 prints:
   ```sh
   aigentrica-mcp doctor <project folder>
   ```
   For a project registered with `projects github` it says where tasks and findings go and checks that that repository is private, that the token is there and not about to expire, that it has the permissions, and that the labels `prio:P0`–`P3`, `rep:` and `stato:` and the milestone of the phase open in `plan/` exist. For each missing item it gives the link where to fix it; it writes nothing on GitHub.

The token is never pasted in the chat: the agents do not ask for it and, if they find one, tell you to revoke it on GitHub and create a new one.

**Changing your mind.** Link the project again, from the panel or with `projects github`. AIgentrica does not move the issues: those open in the previous repository stay there and the panel no longer shows them. Before you confirm, the panel says how many they are.

## One token for each owner

A fine-grained token reads the repositories of one owner only, that is, one account or organisation. AIgentrica keeps one for each owner, and each project uses its own owner's, which it takes from the repositories you linked with `projects github`: you no longer change the token when you move from one project to another.

- **Saving.** `--owner <owner>` in `token set` and `token remove`, for the read token and the write one. The panel always saves the token of the open project's owner, and lists all the saved ones.
- **The common token.** The token saved without `--owner` is used by the owners without their own, so with a single account you have nothing to do.
- **No mix-ups.** An owner's token that has expired, or that GitHub refuses, is not replaced by the common one: the project says so and reads its state from `plan/`. The token of another owner is never tried.
- **When it is no longer needed.** If you remove or unlink the last project of an owner, the command and the panel offer to delete their tokens. On GitHub they stay valid until you revoke them.
- **In the keychain** the owner's name is part of the entry's name: whoever can list your entries reads it. `backup` does not copy the keychain.
- **Repository renamed or moved to another owner**: link it again with `projects github`.

## Approved writes on GitHub

The panel can also write on the repository with tasks and findings: the project's one or, if they are separate, the state one. The actions are in the «On GitHub» section that opens from a task, a phase or a finding, only for a project registered with `projects github`.

It can do only this:

- **tasks**: open their issue, change their state, close them as done (with the link to the evidence) or as cancelled, put them in their phase's milestone;
- **phases**: create the milestone, close it, bring a whole phase to GitHub (milestone, missing labels, issues and «blocked by» dependencies) with a single approval;
- **findings**: open, close and reopen their issue, or bring to GitHub all the open ones of a phase or an audit;
- **labels**: create the missing ones.

The milestone also has the phase's goal, up to 1,000 characters, and the link to its file; every issue has that link. You see them word for word before approving. Nothing else is ever written: no comments, other text, assignees, deletions, changed titles or other repositories.

### A whole phase

In the Plan, «Bring the phase to GitHub» is above the backlog of a phase with open tasks not on GitHub yet. It takes 100 tasks at a time; those already done or cancelled stay in the file. If GitHub stops halfway, the panel says how much was written and, if GitHub says so, how long to wait: «Resume» prepares a new approval with only what is missing. A closed milestone is not reopened. The link goes to the main branch of the `origin` remote: the panel warns you if the file is not there yet, or if that repository is not one of the project's.

### Findings

In Findings, choose a phase or an audit: «Bring the findings to GitHub» opens the issues of its open findings, 100 at a time, the most urgent first, and says which are left out and why. Each issue has the id and the title of the finding, its priority and department as labels, and the link to its file. From the inspector you bring one, close its issue as completed (with the evidence link), not planned or duplicate (choosing the original), or reopen it. A finding with an open challenge is not closed. The files do not change: `check` says where they differ.

### How to turn it on

1. Create a second fine-grained token, for that repository only, with Metadata read and Issues read and write, and a short expiry: <https://github.com/settings/personal-access-tokens/new?name=AIgentrica%20write&expires_in=30&metadata=read&issues=write> (add `&target_name=<owner>` for an organisation). Under «Repository access» choose «Only select repositories» and that repository alone. With one repository the Issues permission covers every issue in it, the code's too: AIgentrica writes only what you approve.
2. Save it from your terminal, not in Claude's chat:
   ```sh
   aigentrica-mcp token set github.write --owner <owner> --expires <YYYY-MM-DD>
   ```
   It checks that the token reads the repository; the write itself is checked by the first one you approve, and a refusal shows the permissions GitHub says are missing.
   Or in the panel: System › GitHub, on the row of the owner's write token, with the prefilled link for this project.
3. In the panel choose the action. The dialog shows the repository taken from the registry, never from `aigentrica.json`, and the exact lines that will be written; nothing is written before «Approve and write». An approval lasts 10 minutes and works once.
4. On macOS the keychain then asks for its password, because the write token is saved with no application allowed to read it: enter it and choose «Allow», never «Always Allow». A keychain request that does not follow a click of yours in the panel: «Deny». On Linux `secret-tool` asks nothing, so the approval in the page is the only check: keep the expiry short and remove the token when you do not need it.

The session and the model never write on GitHub and cannot approve a write: the approval exists only in the panel's page, answer files never approve, and the write token is read only by the panel after your approval. `init` also adds `permissions.deny` rules so that Claude Code does not read `~/.aigentrica/` or the keychain ([Confirmations](projects.md#confirmations)).

Titles and goals go to GitHub: no people's names and no @mentions in the phases, tasks and findings you bring there.

---

The other reference pages are listed in the [README](../../../README.md#documentation).
