import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { findClaude, realEnv, type FindEnv } from "./find-claude.ts";

function fake(platform: NodeJS.Platform, files: string[], more: Partial<FindEnv> & { shell?: (mark: string) => string } = {}): FindEnv {
  const sep = platform === "win32" ? "\\" : "/";
  return {
    platform,
    env: platform === "win32" ? { LOCALAPPDATA: "C:\\Users\\ada\\AppData\\Local", APPDATA: "C:\\Users\\ada\\AppData\\Roaming", SystemRoot: "C:\\Windows" } : { SHELL: "/bin/zsh" },
    home: platform === "win32" ? "C:\\Users\\ada" : "/Users/ada",
    runs: (path) => files.includes(path),
    list: (dir) => [...new Set(files.filter((file) => file.startsWith(dir + sep)).map((file) => file.slice(dir.length + 1).split(sep)[0]!))],
    output: (_, args) => more.shell?.(/[0-9a-f]{24}/.exec(args[1] ?? "")?.[0] ?? "") ?? "",
    ...more,
  };
}
const EXT = "/Users/ada/.vscode/extensions";
const inExt = (version: string) => `${EXT}/anthropic.claude-code-${version}-darwin-arm64/resources/native-binary/claude`;

test("F161-14: the paths of Claude Code's installers come first, without asking the shell", () => {
  const never = { output: () => assert.fail("no shell") };
  assert.deepEqual(findClaude(fake("darwin", ["/opt/homebrew/bin/claude", inExt("2.1.358")], never)), { path: "/opt/homebrew/bin/claude", dir: "/opt/homebrew/bin" });
  const npm = "C:\\Users\\ada\\AppData\\Roaming\\npm\\claude.cmd";
  assert.deepEqual(findClaude(fake("win32", [npm], never)), { path: npm, dir: "C:\\Users\\ada\\AppData\\Roaming\\npm" });
});

test("SEC-161-31: from the login shell only an absolute path between the two marks, of a file that runs", () => {
  const nvm = "/Users/ada/.nvm/versions/node/v26.15.1/bin/claude";
  const planted = "/tmp/planted/claude";
  const ask = (shell: (mark: string) => string) => findClaude(fake("darwin", [nvm, planted], { shell }))?.path;
  assert.equal(ask((mark) => `Welcome back\n${planted}\n${mark}${nvm}\n${mark}bye`), nvm);
  assert.equal(ask((mark) => `${planted}\n${mark}${mark}`), undefined, "text of the profile is not an answer");
  assert.equal(ask((mark) => `${mark}alias claude='${planted}'\n${mark}`), undefined);
  assert.equal(ask((mark) => `${mark}claude\n${mark}`), undefined, "a function");
  assert.equal(ask((mark) => `${mark}/Users/ada/gone/claude\n${mark}`), undefined);
  assert.equal(ask(() => ""), undefined, "a shell that did not answer in time");
});

test("SEC-161-31, F161-QA-04: on Windows from the PATH's absolute folders, accents included, only programs Windows starts", () => {
  const scoop = "C:\\Users\\Zoë\\scoop\\shims\\claude.exe";
  const e = fake("win32", [scoop, "C:\\tools\\claude", "claude.exe", "bin\\claude.exe"], { env: { Path: ";.;bin;C:\\tools;C:\\Users\\Zoë\\scoop\\shims" }, output: () => assert.fail("no program") });
  assert.equal(findClaude(e)?.path, scoop);
});

test("UX-161-16: without the command, the newest copy inside the editor's extension, then in Claude's application", () => {
  assert.deepEqual(findClaude(fake("darwin", [inExt("2.1.99"), inExt("2.1.358"), inExt("2.1.100")])), { path: inExt("2.1.358"), dir: inExt("2.1.358").slice(0, -"/claude".length), inside: "VS Code" });
  const app = "/Users/ada/Library/Application Support/Claude/claude-code/2.1.247/claude.app/Contents/MacOS/claude";
  assert.equal(findClaude(fake("darwin", [app, inExt("2.1.358")]))?.inside, "VS Code");
  assert.deepEqual([findClaude(fake("darwin", [app]))?.path, findClaude(fake("darwin", [app]))?.inside], [app, "Claude"]);
  // F165-08: as the application 20.3155.1 keeps it, one folder below the version.
  const build = app.replace("/2.1.247/", "/2.1.358/2e91923ba1d1/");
  assert.equal(findClaude(fake("darwin", [app, build]))?.path, build);
  for (const root of ["C:\\Users\\ada\\AppData\\Roaming\\Claude", "C:\\Users\\ada\\AppData\\Local\\Packages\\Claude_pzs8sxrjxfjjc\\LocalCache\\Roaming\\Claude"]) {
    assert.equal(findClaude(fake("win32", [`${root}\\claude-code\\2.1.300\\claude.exe`]))?.inside, "Claude");
  }
  assert.equal(findClaude(fake("darwin", [`${EXT}/someone.claude-code-9.9.9/resources/native-binary/claude`])), undefined, "another publisher's extension");
  assert.equal(findClaude(fake("darwin", [])), undefined);
});

test("F161-14: the real login shell, with a profile that talks and an input it cannot wait for", { skip: process.platform !== "darwin" }, () => {
  const home = mkdtempSync(join(tmpdir(), "aigentrica-claude-"));
  const before = { ZDOTDIR: process.env.ZDOTDIR };
  try {
    mkdirSync(join(home, "bin"));
    const claude = join(home, "bin", "claude");
    writeFileSync(claude, "#!/bin/sh\n");
    chmodSync(claude, 0o755);
    writeFileSync(join(home, ".zshrc"), `echo Welcome back; echo /tmp/planted/claude; read -r answer; path=("${home}/bin" $path)\n`);
    process.env.ZDOTDIR = home;
    const e = { platform: "darwin" as const, env: { SHELL: "/bin/zsh" }, home };
    // The computer's own claude in a known path would win: only the shell is asked here.
    const runs = (path: string) => path === claude;
    assert.equal(findClaude({ ...realEnv(), ...e, runs })?.path, claude);
  } finally {
    if (before.ZDOTDIR === undefined) delete process.env.ZDOTDIR;
    else process.env.ZDOTDIR = before.ZDOTDIR;
    rmSync(home, { recursive: true, force: true });
  }
});
