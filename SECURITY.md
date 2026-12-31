# Security

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private vulnerability reporting on this repository (Security › Report a vulnerability). Describe the problem and how to reproduce it; do not include credentials or personal data.

## Automatic updates and what they trust

Since 2.13.0 `install` registers a small launcher in `~/.aigentrica/launcher` that updates AIgentrica by itself. Every 6 hours it asks `registry.npmjs.org` for the latest `@aigentrica/mcp`, waits at least 24 hours after publication, and installs a version only if:

- the registry signatures and the npm provenance verify (`npm audit signatures`, with Sigstore);
- the provenance names this repository, `.github/workflows/release.yml` and the tag `v<version>`, and its subject is the tarball's `integrity`;
- the version is newer than the one in use (no downgrade, no prerelease, no deprecated version);
- the dependencies are the ones bundled in the published tarball.

The verification needs npm 11.12 or later (Node 24.15 or later). With an older npm, such as the one of Node 22, nothing is downloaded automatically: `install` registers the version it was run from and you update by hand.

A version that fails any check is never run and is recorded as refused. A version that does not start, or stops within 60 seconds, is replaced by the previous one; one that only goes over the start time is tried again and refused at the third time. `aigentrica-mcp doctor` shows the version in use with the commit and the Rekor `logIndex` of its provenance, the last error and the refused versions; the same data is in `~/.aigentrica/update.json` and `~/.aigentrica/launcher.log`.

To stop automatic updates: `"autoUpdate": false` in `~/.aigentrica/config.json`, or `aigentrica-mcp install --no-auto-update`. The notice of a new version stays.

## What the panel reads, runs and sends

The panel is a local page on `127.0.0.1`. The complete list is in [Data and network](guides/en/reference/privacy-and-network.md); these are the parts that matter most for a security review:

- **Pairing.** The Dev Room's terminal, conversation and project files, «Update now», and the repository check and first push of «Add project», need a browser paired with a 6-digit code shown by the operating system. Where the panel has no terminal (Linux, or turned off) there is no pairing: the terminal, the conversation and the files are not available, while «Update now» and «Add project» work without the code.
- **Conversation.** Read from Claude Code's files only in the projects where the user turned it on, never copied or sent. Keys of a known form are masked; a password written out in full is not recognised.
- **Processes.** While a terminal of the panel and a Claude Code session are open, it reads the process numbers of the computer (`ps`, or PowerShell on Windows), never command lines.
- **GitHub from «Add project».** `git ls-remote` with the user's own git access; a request without a token to `api.github.com` for the repository's visibility (no clear answer counts as public); after one confirmation, `git push` of the starter files, `main` and then `develop`, only to an empty repository and never with tags. The push uses `--force-with-lease` with an empty expected value: git refuses it if the branch already exists, so nothing is overwritten.

## Incident response: a bad version was published

A version with a valid provenance can still be bad (for example after a compromised GitHub account or workflow). The launcher never goes back to an older version, so the way out is forward. The maintainer:

1. **Stops the spread.** Deprecate the bad version: launchers that have not installed it yet skip it, and the ones that run it report «deprecated on the registry» as their last error in `doctor`:
   `npm deprecate @aigentrica/mcp@<bad> "Security issue, do not use: see https://github.com/flgisimone/aigentrica/security/advisories"`
2. **Finds the cause.** From the provenance of the bad version (commit, workflow run, Rekor `logIndex`, shown by `npm view @aigentrica/mcp@<bad> dist.attestations` and by `doctor`), find the commit and the run that built it. Revoke what was misused (GitHub sessions and tokens, npm sessions; the package has no publish token), and check the branch protection, the tag rules and the `npm` environment of the release workflow.
3. **Releases a clean, higher version at once.** Revert or fix on `develop`, merge into `main`, tag `v<bad+1>` and publish through `release.yml` as usual. Launchers move to it at their next check (within 6 hours plus the 24-hour wait; «Update now» in the panel, or `aigentrica-mcp update`, skips the wait, never the checks).
4. **Tells the users.** Publish a GitHub security advisory and a CHANGELOG entry with the affected versions, what the bad version could do, and what to run:
   - to stop updates until the clean version is out: set `"autoUpdate": false` in `~/.aigentrica/config.json`;
   - to see which version ran and when: `aigentrica-mcp doctor`, `~/.aigentrica/update.json` and `~/.aigentrica/launcher.log`;
   - to remove the bad version by hand after the clean one is in use: delete `~/.aigentrica/versions/<bad>`.
5. **Unpublish only within npm's rules.** `npm unpublish @aigentrica/mcp@<bad>` is possible only within npm's time limits and policy; deprecation (step 1) is what launchers read.
