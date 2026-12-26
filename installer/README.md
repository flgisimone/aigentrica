# Installer

Sources of the two files people download to install AIgentrica without a terminal (F161). `node scripts/installer-build.ts <tarball> <folder>` builds them from the npm package's tarball: `AIgentrica-Installer-macOS.zip` (on macOS only, it needs `clang`, `codesign` and `ditto`), `AIgentrica-Installer-Windows.cmd` and `SHA256SUMS.txt`.

| File | What it is |
|---|---|
| `launcher.c` | the macOS application's executable, which starts `installer.sh` |
| `macos.sh` | template of `installer.sh` |
| `windows.cmd` | template of the Windows file: a few lines for cmd, then PowerShell after the `#PS#` mark |
| `node.json` | the version of Node placed when the computer has no suitable one, with its fingerprints |

`@@NAME@@` in a template is filled by `scripts/installer-lib.ts`; the texts are in `packages/mcp/src/texts/`.

## What both files do

1. Look for a suitable Node: 22 or newer, with npm 11.12 or newer next to it.
2. Say what will be downloaded and wait for a yes.
3. Download, compare the fingerprint, then extract. Node goes to `~/.aigentrica/node` with a rename at the end.
4. Start `server.js installer` of the downloaded package, which serves the page, and close when the browser has opened it.

## `~/.aigentrica/installer`

The folder exists only while an installer runs. It is how the file and the page's process talk, without secrets:

| Name | Written by | Meaning |
|---|---|---|
| `lock` | the file | three lines: pid, start time of that process, `download` or `page`. From `page` on the pid is the page's |
| `connected` | the page | empty: a browser opened the page |
| `open` | a file opened again | empty: open the page again with a new code. The page removes it |
| `work.*` | the file | the downloaded package, from which the page runs |

The page's process removes the whole folder when it ends. If it dies, the next file finds a lock of a process that is gone and starts again.

## Changing the version of Node

Check the signature of `SHASUMS256.txt` with the [release keys of Node](https://github.com/nodejs/release-keys) before copying the fingerprints into `node.json`. The build stops if the version is below the safe minimum in `packages/mcp/src/launcher-install.ts`.
