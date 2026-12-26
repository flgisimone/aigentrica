// tokensave, optional in `aigentrica-mcp install` (F159): an index of the code by other authors, installed only after a
// yes (or --tokensave), from an official channel already on the computer, and connected to Claude Code only once its
// worldwide counter is off. Whatever happens here, AIgentrica is already registered and install exits with 0.
// Programs and arguments are constants of this file (SEC-159-01): nothing from the user, the project or a program's
// output enters a command. The npm package «tokensave» is another product: never install it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { clientServers, realRun, type RunOptions, type RunResult } from "./setup.ts";
import { T } from "./texts/index.ts";

export const SCOOP_BUCKET = "https://github.com/aovestdipaperino/scoop-bucket";
const RELEASES = "https://github.com/tokensave-dev/tokensave-cli/releases/latest";
const readmeLink = () => `https://github.com/flgisimone/aigentrica/blob/main/packages/mcp/${T.readme}#tokensave`;

type Command = readonly [string, ...string[]];
const BREW: Command = ["brew", "install", "aovestdipaperino/tap/tokensave"];
const BUCKET_ADD: Command = ["scoop", "bucket", "add", "tokensave", SCOOP_BUCKET];
const SCOOP: Command = ["scoop", "install", "tokensave/tokensave"];
const CARGO: Command = ["cargo", "install", "tokensave"];
const COUNTER_OFF: Command = ["tokensave", "disable-upload-counter"];
const CONNECT: Command = ["tokensave", "install", "--agent", "claude", "--git-hook", "no"];

export interface TokensaveDeps {
  platform: NodeJS.Platform;
  arch: string;
  /** os.release(): on macOS the Darwin version. */
  release: string;
  home: string;
  cwd: string;
  env: NodeJS.ProcessEnv;
  run(command: string, args: string[], options?: RunOptions): RunResult;
  read(path: string): string;
  /** process.umask: sets the mask and returns the previous one. */
  umask(mask: number): number;
  /** The yes/no question; absent without an interactive terminal. */
  ask?: ((question: string) => Promise<boolean | undefined>) | undefined;
}

export type TokensaveState = { kind: "connected" | "unconnected"; version: string } | { kind: "absent" | "silent" | "other" };

/** Whether tokensave is here and connected to Claude Code: only `tokensave --version`, with a time limit, and file reads. */
export function tokensaveState(deps: Pick<TokensaveDeps, "run" | "home" | "cwd" | "read">): TokensaveState {
  const linked = Object.values(clientServers(deps.home, deps.cwd, deps.read)).some((servers) => Object.hasOwn(servers, "tokensave"));
  const answer = deps.run("tokensave", ["--version"], { timeout: 5_000 });
  const version = answer.status === 0 ? /^tokensave (\d+\.\d+\.\d+[\w.+-]*)\s*$/.exec(answer.stdout)?.[1] : undefined;
  if (version) return { kind: linked ? "connected" : "unconnected", version };
  if (answer.status === 0) return { kind: "other" };
  if (linked) return { kind: "silent" };
  return { kind: answer.missing ? "absent" : "other" };
}

/** The state on this computer, for `doctor` and `init`, with `cwd` as the project folder. */
export const localState = (home: string, cwd: string): TokensaveState => tokensaveState({ run: realRun(process.platform), home, cwd, read: (path) => readFileSync(path, "utf8") });

/** The command that connects tokensave to Claude Code, for the messages. */
export const connectCommand = CONNECT.join(" ");

/** The official channel with a ready-made binary for this system, if its program is here; undefined: only show the commands. */
function channel(deps: TokensaveDeps): "brew" | "scoop" | undefined {
  const answers = (program: string) => deps.run(program, ["--version"], { timeout: 20_000 }).status === 0;
  // The formula has bottles for macOS 15 (Darwin 24) on Apple Silicon and for Linux x64: elsewhere brew would compile.
  const bottle =
    (deps.platform === "darwin" && deps.arch === "arm64" && Number(deps.release.split(".")[0]) >= 24) || (deps.platform === "linux" && deps.arch === "x64");
  if (bottle) return answers("brew") ? "brew" : undefined;
  if (deps.platform === "win32" && (deps.arch === "x64" || deps.arch === "arm64")) return answers("scoop") ? "scoop" : undefined;
  return undefined;
}

/**
 * Whether Scoop's bucket «tokensave» is the official one, from its git configuration. `scoop bucket add` cannot say so:
 * for a name already taken it returns 2 inside scoop.ps1, which ends without passing the code on. Every url of the file
 * counts, in any section and case: git also reads a second [remote "origin"] and «URL».
 * ponytail: it looks in $SCOOP or ~/scoop, not in root_path of Scoop's configuration: there it stops and shows the commands.
 */
function officialBucket(deps: TokensaveDeps): boolean {
  let config: string;
  try {
    config = deps.read(join(deps.env.SCOOP || join(deps.home, "scoop"), "buckets", "tokensave", ".git", "config"));
  } catch {
    return false;
  }
  const urls = [...config.matchAll(/^\s*(?:\[.*\]\s*)?url\s*=\s*(.*?)\s*$/gim)].map((match) => match[1]);
  return urls.length === 1 && urls[0] === SCOOP_BUCKET;
}

/** The file, not the exit code: `disable-upload-counter` answers 0 even when it cannot write it. */
function counterOff(deps: TokensaveDeps): boolean {
  try {
    return /^upload_enabled\s*=\s*false\s*$/m.test(deps.read(join(deps.home, ".tokensave", "config.toml")));
  } catch {
    return false;
  }
}

/** A program's error on one line, without colours and control characters, at most 300 characters. */
export function cleanError(text: string): string {
  return text.replace(/\u001b(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007\u001b]*(?:\u0007|\u001b\\)?)/g, "").replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim().slice(0, 300);
}

/** The parts of readline the question uses. */
export interface Prompt {
  question(text: string): Promise<string>;
  once(event: "close", listener: () => void): unknown;
  close(): void;
}

/** Yes only for a written yes. Ctrl-C and Ctrl-D reject the question or, with other versions of Node, only close it: both are no answer, undefined. */
export async function askYes(question: string, prompt: Prompt = createInterface({ input: process.stdin, output: process.stdout }), byDefault = false): Promise<boolean | undefined> {
  try {
    const answer = await new Promise<string | undefined>((resolve) => {
      prompt.once("close", () => resolve(undefined));
      prompt.question(`${question} `).then(resolve, () => resolve(undefined));
    });
    // Nobody pressed Enter: the next line would continue the question's.
    if (answer === undefined) return void process.stdout.write("\n");
    return (byDefault && answer.trim() === "") || /^(s|si|sì|y|yes)$/i.test(answer.trim());
  } finally {
    prompt.close();
  }
}

/** The step of `install`; `confirmed` is --tokensave, the only confirmation besides the question. */
export async function tokensaveStep(confirmed: boolean, deps: TokensaveDeps, say: (line?: string) => void): Promise<void> {
  const t = T.tokensave;
  const list = (commands: Command[]) => commands.forEach((command) => say(`  ${command.join(" ")}`));
  const run = ([program, ...args]: Command, options?: RunOptions) => deps.run(program, args, options);
  // The files tokensave writes stay readable by this user only: without it ~/.claude.json goes from 600 to 644.
  const privately = (command: Command) => {
    const before = deps.umask(0o077);
    try {
      return run(command);
    } finally {
      deps.umask(before);
    }
  };

  const state = tokensaveState(deps);
  if (state.kind === "connected") return say(t.present(state.version));
  if (state.kind === "unconnected") {
    say(t.unconnected(state.version));
    return list([CONNECT]);
  }
  if (state.kind !== "absent") return say(state.kind === "silent" ? t.silent : t.other);

  const via = channel(deps);
  if (!via) {
    say(t.noChannel(readmeLink(), RELEASES));
    return list([CARGO, COUNTER_OFF, CONNECT]);
  }
  const commands = [...(via === "brew" ? [BREW] : [BUCKET_ADD, SCOOP]), COUNTER_OFF, CONNECT];
  if (!confirmed && !deps.ask) {
    say(t.notAsked(readmeLink()));
    return list(commands);
  }
  say(t.about);
  say(confirmed ? t.runNow : t.runIfYes);
  list(commands);
  say(t.details(readmeLink()));
  if (!confirmed && !(await deps.ask?.(t.question))) return say(t.no);

  let version: string | undefined;
  let quiet = false;
  try {
    // Without HOMEBREW_NO_ASK brew asks again, with the input closed; old versions ignore the variable.
    if (via === "brew") run(BREW, { env: { HOMEBREW_NO_ASK: "1" }, show: true });
    else {
      run(BUCKET_ADD, { show: true });
      if (!officialBucket(deps)) {
        say(t.badBucket(SCOOP_BUCKET));
        return list([SCOOP, COUNTER_OFF, CONNECT]);
      }
      run(SCOOP, { show: true });
    }
    // The proof is the program that answers, whatever code the channel gave.
    const installed = tokensaveState(deps);
    if (!("version" in installed)) {
      say(t.failed);
      return list(commands);
    }
    version = installed.version;
    privately(COUNTER_OFF);
    quiet = counterOff(deps);
    if (!quiet) {
      say(t.counterOn(version));
      return list([COUNTER_OFF, CONNECT]);
    }
    const connected = privately(CONNECT);
    if (connected.status === 0) return say(t.done(version));
    say(t.incomplete(version, cleanError(connected.stderr || connected.stdout)));
    list([CONNECT]);
  } catch (error) {
    // Nothing here may stop install: it says how far it got.
    if (!version) say(t.failed);
    else say(quiet ? t.incomplete(version, cleanError(String(error))) : t.counterOn(version));
    list(!version ? commands : quiet ? [CONNECT] : [COUNTER_OFF, CONNECT]);
  }
}
