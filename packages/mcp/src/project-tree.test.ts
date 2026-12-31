// F177-13: the project's files for the Dev Room (RQ12, RQ14). Real folders and real git in a temporary folder; the routes on a
// real panel in a temporary home, with a fake window for the pairing code.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { registerFolder } from "./panel-api.ts";
import { panelJsonPath, servePanel } from "./panel-process.ts";
import { excluded, filesView, listFiles, openFile } from "./project-tree.ts";
import { MASKED } from "./secrets.ts";

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "aigentrica-tree-")));
after(() => rmSync(temp, { recursive: true, force: true }));
process.env.CLAUDE_CONFIG_DIR = join(temp, "claude");

const windows = process.platform === "win32";
const MB = 1024 * 1024;

const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "init.defaultBranch=main", "-c", "core.autocrlf=false", ...args], { cwd, stdio: "pipe" }).toString().trim();
const write = (root: string, path: string, text: string | Buffer = "x\n") => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
let n = 0;
const folder = () => {
  const dir = join(temp, `f${++n}`);
  mkdirSync(dir);
  return dir;
};
/** A repository with these files committed. */
function repo(files: Record<string, string> = {}, dir = folder()) {
  mkdirSync(dir, { recursive: true });
  git(dir, "init", "-q");
  for (const [path, text] of Object.entries(files)) write(dir, path, text);
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "--allow-empty", "-m", "first");
  return dir;
}
const marks = (changed: object) => Object.entries(changed).sort();

test("list: tracked, new, changed, deleted and renamed files; ignored ones and .git stay out", async () => {
  const root = repo({ ".gitignore": "ignored.txt\nnode_modules/\n", "kept.txt": "1\n", "changed.txt": "1\n", "gone-disk.txt": "2\n", "gone-index.txt": "3\n", "old name.txt": "a file to rename\n", "untracked-again.txt": "4\n" });
  write(root, "changed.txt", "2\n");
  rmSync(join(root, "gone-disk.txt"));
  git(root, "rm", "-q", "gone-index.txt");
  git(root, "mv", "old name.txt", "new name.txt");
  git(root, "rm", "-q", "--cached", "untracked-again.txt");
  const fresh = ["città/è nuovo.txt", "__proto__", ...(windows ? [] : ["two\nlines.txt"])];
  for (const path of ["ignored.txt", "node_modules/a/index.js", ...fresh]) write(root, path);
  const list = (await listFiles(root))!;
  assert.deepEqual(list.paths, [".gitignore", "changed.txt", "gone-disk.txt", "gone-index.txt", "kept.txt", "new name.txt", "old name.txt", "untracked-again.txt", ...fresh].sort());
  const expected = [["changed.txt", "M"], ["gone-disk.txt", "D"], ["gone-index.txt", "D"], ["new name.txt", "A"], ["old name.txt", "D"], ["untracked-again.txt", "A"], ...fresh.map((path) => [path, "A"])];
  assert.deepEqual(marks(list.changed), expected.sort());
});

test("list: a project in a folder of a repository has its own paths and nothing from outside", async () => {
  const top = repo({ "outside.txt": "1\n", "app/in.txt": "1\n", "app/gone.txt": "2\n" });
  write(top, "outside.txt", "2\n");
  write(top, "outside-new.txt");
  write(top, "app/in.txt", "2\n");
  git(top, "rm", "-q", "app/gone.txt");
  write(top, "app/new/file.txt");
  const list = (await listFiles(join(top, "app")))!;
  assert.deepEqual(list.paths, ["gone.txt", "in.txt", "new/file.txt"]);
  assert.deepEqual(marks(list.changed), [["gone.txt", "D"], ["in.txt", "M"], ["new/file.txt", "A"]]);
});

test("list: the repository cannot make git run a command (SEC-177-04), and an inherited GIT_DIR does not count", async () => {
  const root = repo({ "mine.txt": "1\n" });
  const another = repo({ "theirs.txt": "1\n" });
  const mark = join(temp, "fsmonitor-ran");
  const hook = join(temp, "fsmonitor.sh");
  writeFileSync(hook, `#!/bin/sh\necho ran > "${mark}"\n`, { mode: 0o755 });
  git(root, "config", "core.fsmonitor", hook);
  // A required filter of the repository, on a file whose date no longer matches the index.
  const filtered = join(temp, "filter-ran");
  git(root, "config", "filter.My=x.clean", `echo ran > "${filtered}"; cat`);
  git(root, "config", "filter.My=x.required", "true");
  write(root, ".git/info/attributes", "* filter=My=x\n");
  utimesSync(join(root, "mine.txt"), 1, 1);
  process.env.GIT_DIR = join(another, ".git");
  try {
    assert.deepEqual((await listFiles(root))!.paths, ["mine.txt"]);
  } finally {
    delete process.env.GIT_DIR;
  }
  assert.equal(existsSync(mark), false);
  assert.equal(existsSync(filtered), false);
});

test("list: a merge conflict gives its path once, marked «M»", async () => {
  const root = repo({ "a.txt": "1\n" });
  git(root, "checkout", "-q", "-b", "other");
  write(root, "a.txt", "2\n");
  git(root, "commit", "-q", "-a", "-m", "theirs");
  git(root, "checkout", "-q", "main");
  write(root, "a.txt", "3\n");
  git(root, "commit", "-q", "-a", "-m", "ours");
  assert.throws(() => git(root, "merge", "other"));
  const list = (await listFiles(root))!;
  assert.deepEqual(list.paths, ["a.txt"]);
  assert.deepEqual(marks(list.changed), [["a.txt", "M"]]);
});

test("list: a repository inside a repository does not show and does not break the list", async () => {
  const root = repo({ "a.txt": "1\n" });
  repo({ "b.txt": "1\n" }, join(root, "inner"));
  const list = (await listFiles(root))!;
  assert.deepEqual(list.paths, ["a.txt"]);
  assert.deepEqual(marks(list.changed), []);
});

test("list: a folder of repositories has the marks of each, and the loose files from the disk", async () => {
  const root = folder();
  repo({ "a.txt": "1\n", ".gitignore": "secret.log\n" }, join(root, "one"));
  write(root, "one/a.txt", "2\n");
  write(root, "one/secret.log");
  repo({ "b.txt": "1\n" }, join(root, "two"));
  rmSync(join(root, "two", "b.txt"));
  repo({ "c.txt": "1\n", ".gitignore": "secret.log\n" }, join(root, "apps", "web"));
  write(root, "apps/web/secret.log");
  for (const path of ["loose.txt", "docs/deep/note.md", "node_modules/x.js", "docs/node_modules/y.js", ".hidden/z.txt", ".env"]) write(root, path);
  if (!windows) {
    const outside = folder();
    write(outside, "a.txt");
    symlinkSync(outside, join(root, "linked"), "dir");
  }
  const list = (await listFiles(root))!;
  assert.deepEqual(list.paths, [".env", "apps/web/.gitignore", "apps/web/c.txt", "docs/deep/note.md", ...(windows ? [] : ["linked"]), "loose.txt", "one/.gitignore", "one/a.txt", "two/b.txt"]);
  assert.deepEqual(marks(list.changed), [["one/a.txt", "M"], ["two/b.txt", "D"]]);
});

test("list: with a broken .git nothing is read from the disk, which would show what git ignores", async () => {
  const root = folder();
  write(root, ".git", "gitdir: /nowhere\n");
  write(root, "a.txt");
  assert.equal(await listFiles(root), null);
  assert.equal(await openFile(root, "a.txt"), "unreadable", "not the same as a file that is gone");
  assert.equal(await filesView(root), null);
});

test("list: without git a folder of a repository is not read from the disk", async () => {
  const top = repo({ ".gitignore": "ignored.txt\n", "app/in.txt": "1\n" });
  write(top, "app/ignored.txt");
  const { PATH } = process.env;
  process.env.PATH = "";
  try {
    assert.equal(await listFiles(join(top, "app")), null);
  } finally {
    process.env.PATH = PATH;
  }
});

test("list: a large project is cut at 50,000 paths, and a file beyond them still opens", async () => {
  const root = repo();
  const blob = execFileSync("git", ["hash-object", "-w", "--stdin"], { cwd: root, input: "" }).toString().trim();
  // Only in the index: the files are not made, so git marks them deleted.
  const index = Array.from({ length: 50_050 }, (_, i) => `100644 ${blob}\tf/${String(i).padStart(5, "0")}\n`).join("");
  execFileSync("git", ["update-index", "--index-info"], { cwd: root, input: index });
  write(root, "zz.txt");
  const view = (await filesView(root))!;
  assert.ok("paths" in view);
  assert.deepEqual([view.more, view.paths.length, view.changed["f/00000"], view.paths.includes("zz.txt")], [true, 50_000, "D", false]);
  assert.equal(((await openFile(root, "zz.txt")) as { text: string }).text, "x\n");
});

test("open: only a path of the list (SEC-177-05)", async () => {
  const root = repo({ ".gitignore": "ignored.txt\n", "a/in.txt": "in\n" });
  write(root, "ignored.txt");
  write(temp, "outside.txt");
  for (const path of ["../outside.txt", join(temp, "outside.txt"), "a/../a/in.txt", "a\\in.txt", "ignored.txt", "invented.txt", ".env::$DATA", ".git/config", "a"]) assert.equal(await openFile(root, path), null, path);
});

test("open: a link is never followed, not even as a folder on the way", { skip: windows }, async () => {
  const outside = folder();
  write(outside, "a.txt", "OUTSIDE-TEXT\n");
  const root = repo({ ".gitignore": "build/\n.aws/\n", "real.txt": "1\n", "swap-out/a.txt": "1\n", "swap-ignored/a.txt": "2\n", "swap-secret/a.txt": "3\n" });
  write(root, "build/a.txt", "OUTSIDE-TEXT\n");
  write(root, ".aws/a.txt", "OUTSIDE-TEXT\n");
  symlinkSync("real.txt", join(root, "inside.link"));
  symlinkSync(join(outside, "a.txt"), join(root, "outside.link"));
  for (const [name, target] of [["swap-out", outside], ["swap-ignored", "build"], ["swap-secret", ".aws"]] as const) {
    rmSync(join(root, name), { recursive: true });
    symlinkSync(target, join(root, name), "dir");
  }
  for (const path of ["inside.link", "outside.link", "swap-out/a.txt", "swap-ignored/a.txt", "swap-secret/a.txt"]) assert.deepEqual(await openFile(root, path), { refused: "link" }, path);
});

test("open: the names that hold secrets are refused, in any case of letters (SEC-177-06)", async () => {
  const secret = [
    ".env", ".env.local", ".envrc", "prod.env", ".npmrc", ".yarnrc.yml", ".pypirc", ".netrc", "_netrc", ".git-credentials", ".pgpass", ".htpasswd",
    "credentials", "credentials.json", "client_secret_1.json", "service-account-prod.json", "service_account.json", "secrets.json", "secrets.yml", "secrets.yaml", "secrets.toml",
    "a.pem", "a.key", "a.p12", "a.pfx", "a.jks", "a.keystore", "a.ppk", "a.kdbx", "id_rsa", "id_dsa", "id_ecdsa", "id_ed25519",
    "a.tfstate", "a.tfstate.backup", "a.tfvars", "a.tfvars.json", ".ssh/config", ".gnupg/pubring", ".aws/config", ".docker/config.json", ".kube/config",
    ".yarnrc", ".vault-token", "kubeconfig", "kubeconfig.yaml", "prod.kubeconfig", "office.ovpn", "prod.env.bak", "prod.env.old",
  ];
  for (const name of secret) for (const path of [name, `dir/${name}`, name.toUpperCase()]) assert.equal(excluded(path), true, path);
  for (const path of [".env.example", ".env.sample", ".env.template", ".ENV.EXAMPLE", "credentials.ts", "id_rsa.pub", "secrets.ts", "environment.ts", "keys.ts", "config.json", "docker/config.json", "app.env.ts", "kubeconfig.ts", "yarnrc.md"]) assert.equal(excluded(path), false, path);
  const root = repo({ ".env": "A=1\n" });
  assert.deepEqual(await openFile(root, ".env"), { refused: "secret" });
});

test("open: the text is masked and made visible; what is not text, or too large, is refused", async () => {
  const token = "ghp_" + "a".repeat(36);
  const root = repo({ "gone.txt": "1\n" });
  rmSync(join(root, "gone.txt"));
  write(root, "key.txt", "-----BEGIN RSA " + "PRIVATE KEY-----\nabc\n");
  write(root, "token.txt", `use ${token}\n`);
  write(root, "bidi.txt", "a\u{202E}b\n");
  write(root, "bom.txt", "\u{FEFF}hello\n");
  write(root, "lines.txt", "1\r\n2\n\n3");
  write(root, "nul.bin", "a\0b");
  write(root, "broken.txt", Buffer.from([0xc3, 0x28]));
  write(root, "full.txt", "a".repeat(MB));
  write(root, "over.txt", "a".repeat(MB + 1));
  const text = async (path: string) => ((await openFile(root, path)) as { text: string }).text;
  assert.equal(await text("token.txt"), `use ${MASKED}\n`);
  assert.equal(await text("bidi.txt"), "a⟨U+202E⟩b\n");
  assert.equal(await text("bom.txt"), "hello\n");
  assert.equal(await text("lines.txt"), "1\n2\n\n3");
  assert.equal((await text("full.txt")).length, MB);
  for (const [path, refused] of [["key.txt", "secret"], ["nul.bin", "binary"], ["broken.txt", "binary"], ["over.txt", "large"], ["gone.txt", "gone"]] as const) assert.deepEqual(await openFile(root, path), { refused }, path);
});

test("known: the same print gives the print alone, a change gives the new content", async () => {
  const root = repo({ "a.txt": "1\n" });
  const file = (await openFile(root, "a.txt")) as { print: string };
  assert.deepEqual(await openFile(root, "a.txt", file.print), { print: file.print });
  write(root, "a.txt", "longer\n");
  assert.equal(((await openFile(root, "a.txt", file.print)) as { text: string }).text, "longer\n");
  const tree = (await filesView(root))!;
  assert.deepEqual(await filesView(root, tree.print), { print: tree.print });
  write(root, "b.txt");
  assert.ok("paths" in (await filesView(root, tree.print))!);
});

/** A panel with one project, a repository, and requests with or without the pairing. */
async function panel() {
  const home = folder();
  const root = repo({ "a.txt": "SECRET-text\n" }, join(home, "shop"));
  const free = createServer();
  await new Promise<void>((resolve) => free.listen(0, "127.0.0.1", resolve));
  const firstPort = (free.address() as AddressInfo).port;
  await new Promise((resolve) => free.close(resolve));
  const id = registerFolder(home, root).id!;
  const codes: string[] = [];
  const served = (await servePanel(home, { updateCheck: false, firstPort, terminal: true, terminalOptions: { shells: [{ id: "zsh", name: "zsh", path: "/bin/zsh", args: [] }], showCode: (code) => codes.push(code) } }))!;
  const { port } = served.info;
  const panelCookie = `aigentrica_panel_${port}=${(JSON.parse(readFileSync(panelJsonPath(home), "utf8")) as { url: string }).url.slice(-64)}`;
  let paired: Record<string, string> = {};
  const call = (method: string, path: string, body?: unknown) =>
    new Promise<{ status: number; headers: Record<string, unknown>; body: string }>((resolve, reject) => {
      const headers = { host: `127.0.0.1:${port}`, ...(method === "POST" ? { origin: `http://127.0.0.1:${port}`, "content-type": "application/json" } : {}), ...paired, cookie: [panelCookie, paired.cookie].filter(Boolean).join("; ") };
      const req = request({ host: "127.0.0.1", port, path, method, headers, agent: false }, (res) => {
        let text = "";
        res.on("data", (chunk) => (text += chunk));
        res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, body: text }));
      });
      req.on("error", reject);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
  const pair = async () => {
    await call("POST", "/api/terminal/pair", {});
    const done = await call("POST", "/api/terminal/pair/confirm", { code: codes.at(-1) });
    paired = { cookie: String(done.headers["set-cookie"]).split(";")[0]!, "x-aigentrica-terminal": (JSON.parse(done.body) as { key: string }).key };
  };
  return { home, id, served, call, pair };
}

test("routes: the files are for a paired browser, whatever the conversation's switch, and no text is kept (PRIV-177-05)", async (t) => {
  const p = await panel();
  t.after(() => p.served.close());
  const files = `/api/devroom/files?project=${p.id}`;
  const file = `/api/devroom/file?project=${p.id}&path=a.txt`;
  for (const path of [files, file]) assert.equal((await p.call("GET", path)).status, 403, path);
  await p.pair();
  const both = async () => {
    const tree = await p.call("GET", files);
    const one = await p.call("GET", file);
    assert.deepEqual([tree.status, (JSON.parse(tree.body) as { paths: string[] }).paths], [200, ["a.txt"]]);
    assert.deepEqual([one.status, (JSON.parse(one.body) as { text: string }).text], [200, "SECRET-text\n"]);
  };
  await both();
  assert.equal((await p.call("POST", "/api/projects/settings", { project: p.id, conversation: false })).status, 200);
  await both();
  assert.equal((await p.call("GET", `/api/devroom/files?project=${"f".repeat(32)}`)).status, 404);
  assert.equal((await p.call("GET", `/api/devroom/file?project=${p.id}`)).status, 400);
  assert.equal((await p.call("GET", `/api/devroom/file?project=${p.id}&path=none.txt`)).status, 404);
  assert.equal((await p.call("POST", files, {})).status, 404, "read only");
  const kept = readdirSync(join(p.home, ".aigentrica"), { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => readFileSync(join(f.parentPath, f.name), "utf8"));
  assert.ok(kept.length > 0);
  assert.equal(kept.some((text) => text.includes("SECRET")), false);
});
