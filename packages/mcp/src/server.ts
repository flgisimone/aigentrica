#!/usr/bin/env node
// The package's command, `aigentrica-mcp`: it chooses the language, then loads only the module of the command asked for,
// or the MCP server (mcp-server.ts) without a command (F145: before, every command loaded the server and the MCP SDK).
import { canUseConfig, configPath, migrateLegacyConfig, readConfig } from "./config.ts";
import { registeredLang } from "./project-lang.ts";
import { chooseLang, isLang, setLang } from "./texts/index.ts";

// The language (F32) is chosen before anything else, for init, add and install too: --lang, then the saved file, then the
// system. Here --lang is looked up by hand among the arguments; the commands' parseArgs then check its value.
// F150-08: the language of the registered project the process starts in (F87-03, before F150 --lang in its .mcp.json)
// comes before the server's --lang, which is the user-scope entry's for every project; a command typed with --lang keeps it.
{
  const args = process.argv.slice(2);
  const at = args.findIndex((arg) => arg === "--lang" || arg.startsWith("--lang="));
  const value = at === -1 ? undefined : args[at]!.includes("=") ? args[at]!.slice("--lang=".length) : args[at + 1];
  const flag = isLang(value) ? value : undefined;
  migrateLegacyConfig();
  const file = configPath();
  const read = canUseConfig(file) ? readConfig(file) : undefined;
  const isServer = args.length === 0 || args[0]!.startsWith("-");
  const project = isServer || !flag ? registeredLang() : undefined;
  setLang(chooseLang(isServer ? (project ?? flag) : (flag ?? project), read && "config" in read ? read.config.lang : undefined));
}

// F146 (AISA-09): on Windows a program started by name is looked for in the current folder first, so a claude.exe or
// npm.exe in the user's project would run in place of the real one. With this only PATH counts, for the children too.
process.env.NoDefaultCurrentDirectoryInExePath = "1";

/** Each command gets its arguments, exits with the code it returns and never starts the server. */
const COMMANDS = new Map<string | undefined, (args: string[]) => number | Promise<number>>([
  // F18: creates a project, that is writes its files.
  ["init", async (args) => (await import("./init.ts")).runInit(args)],
  // F42: checks the format of plan/ and audit/; 1 if it finds problems, for CI.
  ["check", async (args) => (await import("./check.ts")).runCheck(args)],
  // F60: a step of an agent's evaluation on a test case.
  ["eval", async (args) => (await import("./eval.ts")).runEval(args)],
  // F44-08: adds the reminder to .claude/settings.json of an existing project.
  ["reminder", async (args) => (await import("./init.ts")).runReminder(args)],
  // F58-07: the read-only CLI of the catalogue.
  ["list", async (args) => (await import("./cli.ts")).runCli("list", args)],
  ["agent", async (args) => (await import("./cli.ts")).runCli("agent", args)],
  ["library", async (args) => (await import("./cli.ts")).runCli("library", args)],
  // F82-05: shows the local session history of the current folder or, with --clear, deletes it.
  ["history", async (args) => (await import("./history.ts")).runHistory(args)],
  // F140-03: lists, adds and removes the folders of the registry the single panel reads.
  ["projects", async (args) => (await import("./projects.ts")).runProjects(args)],
  // F141-03: saves, shows and removes the GitHub read token in the system keychain.
  ["token", async (args) => (await import("./credentials.ts")).runToken(args)],
  // F83: installation check, project summary and copy of the local data.
  ["doctor", async (args) => (await import("./doctor.ts")).runDoctor(args)],
  ["status", async (args) => (await import("./doctor.ts")).runStatus(args)],
  ["backup", async (args) => (await import("./backup.ts")).runBackup(args)],
  // F122-04: reopens the project's panel in the browser from the terminal, without the model.
  ["panel", async (args) => (await import("./doctor.ts")).runPanel(args)],
  // F23: register the server in Claude Code.
  // F150-08: removes the per-project installations of versions before F150, after a preview and a confirmation.
  ["migrate", async (args) => (await import("./migrate.ts")).runMigrate(args)],
  // F150-09: «Update now» is the launcher's (via-launcher.ts hands it over); here only when there is no launcher to do it.
  ["update", async () => (process.stderr.write(`${(await import("./texts/index.ts")).T.update.noLauncher}\n`), 1)],
  ["add", async (args) => (await import("./setup.ts")).runSetup("add", args)],
  ["install", async (args) => (await import("./setup.ts")).runSetup("install", args)],
  // F161-15: the page of the installer's two files (installer/), started only by them.
  ["installer", async (args) => (await import("./installer.ts")).runInstaller(args)],
]);
const command = COMMANDS.get(process.argv[2]);
// F150-07 (ADR D9): the global `aigentrica-mcp` hands its commands (the Stop hook's check too) to the launcher's version
// in use; install, add and the installer stay here, because they are what places and registers the launcher.
if (command && !["install", "add", "installer"].includes(process.argv[2]!)) {
  const code = (await import("./via-launcher.ts")).viaLauncher(import.meta.filename, process.argv.slice(2));
  if (code !== undefined) process.exit(code);
}
if (command) process.exit(await command(process.argv.slice(3)));
await import("./mcp-server.ts");
