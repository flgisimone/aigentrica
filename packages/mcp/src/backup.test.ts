// backup and backup --restore (F83): what is copied, permissions, refusals, on temporary homes with made-up data. No test
// touches the real ~/.aigentrica.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { backupName, listItems, MARKER, runBackup } from "./backup.ts";

const temp = realpathSync(mkdtempSync(join(tmpdir(), "aigentrica-backup-")));
after(() => rmSync(temp, { recursive: true, force: true }));
let n = 0;
const NOW = new Date(2026, 11, 6, 14, 30, 5);
const KEY = "0123456789abcdef0123456789abcdef";
const SESSION = "20261205T101500Z-1a2b3c4d.jsonl";
const CONFIG = `${JSON.stringify({ version: 1, lang: "en" })}\n`;

function write(path: string, text: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}
/** A home with configuration, one eval result, one session, and files that are not AIgentrica's. */
function home(filled = true) {
  const h = join(temp, `home${++n}`);
  mkdirSync(h);
  if (!filled) return h;
  const data = join(h, ".aigentrica");
  write(join(data, "config.json"), CONFIG);
  write(join(data, "eval", "2026-12-01-aisa-02.json"), '{"case":"x"}\n');
  write(join(data, "history", KEY, SESSION), '{"v":1}\n');
  write(join(data, "notes.txt"), "not ours");
  write(join(data, "history", KEY, "other.txt"), "not a session");
  write(join(data, "history", "not-a-key", SESSION), "{}\n");
  write(join(temp, `secret${n}`), "outside");
  // A link to a file needs administrator rights on Windows: there the case is left out.
  if (process.platform !== "win32") symlinkSync(join(temp, `secret${n}`), join(data, "eval", "link.json"));
  return h;
}
const quiet = <R>(run: () => R): { result: R; out: string; err: string } => {
  const [o, e] = [process.stdout.write.bind(process.stdout), process.stderr.write.bind(process.stderr)];
  let out = "";
  let err = "";
  process.stdout.write = ((c: string) => ((out += c), true)) as typeof process.stdout.write;
  process.stderr.write = ((c: string) => ((err += c), true)) as typeof process.stderr.write;
  try {
    return { result: run(), out, err };
  } finally {
    process.stdout.write = o;
    process.stderr.write = e;
  }
};

test("backup: only AIgentrica's known regular files, in a dated folder 0700 with files 0600 and the marker", () => {
  const h = home();
  const dest = join(temp, `dest${n}`);
  const run = quiet(() => runBackup([dest], h, NOW));
  assert.equal(run.result, 0);
  const folder = join(dest, backupName(NOW));
  assert.equal(backupName(NOW), "aigentrica-backup-20261206-143005");
  const files = readdirSync(folder, { recursive: true }).map(String).filter((f) => statSync(join(folder, f)).isFile()).sort();
  assert.deepEqual(files, [MARKER, "config.json", join("eval", "2026-12-01-aisa-02.json"), join("history", KEY, SESSION)].sort());
  assert.equal(readFileSync(join(folder, "config.json"), "utf8"), CONFIG);
  if (process.platform !== "win32") {
    assert.equal(statSync(folder).mode & 0o777, 0o700);
    for (const f of files) assert.equal(statSync(join(folder, f)).mode & 0o777, 0o600, f);
  }
  assert.match(run.out, /- risultati di eval: 1\n- cronologia: 1 sessione di 1 progetto/);
  assert.match(run.out, /backup --restore/);
});

test("backup: nothing to copy creates nothing; a destination inside ~/.aigentrica is refused; wrong usage is 2", () => {
  const empty = home(false);
  assert.equal(quiet(() => runBackup([join(temp, "none")], empty, NOW)).result, 0);
  assert.equal(existsSync(join(temp, "none")), false);
  const h = home();
  const inside = quiet(() => runBackup([join(h, ".aigentrica", "copies")], h, NOW));
  assert.equal(inside.result, 1);
  assert.equal(existsSync(join(h, ".aigentrica", "copies")), false);
  assert.equal(quiet(() => runBackup(["a", "b"], h)).result, 2);
  assert.equal(quiet(() => runBackup(["--force"], h)).result, 2);
  assert.equal(quiet(() => runBackup(["--restore", "x", "y"], h)).result, 2);
});

test("restore: brings back configuration, eval and history into an empty home", () => {
  const h = home();
  const dest = join(temp, `dest${n}`);
  quiet(() => runBackup([dest], h, NOW));
  const fresh = home(false);
  const run = quiet(() => runBackup(["--restore", join(dest, backupName(NOW))], fresh));
  assert.equal(run.result, 0);
  assert.deepEqual(listItems(join(fresh, ".aigentrica")).map((i) => i.parts.join("/")), ["config.json", "eval/2026-12-01-aisa-02.json", `history/${KEY}/${SESSION}`]);
  if (process.platform !== "win32") assert.equal(statSync(join(fresh, ".aigentrica", "history", KEY, SESSION)).mode & 0o777, 0o600);
  assert.match(run.out, /configurazione sì, registro dei progetti no, valori e regole comuni no, 1 risultato di eval, 1 sessione di 1 progetto/);
});

test("restore: refuses over existing data without --force; --force overwrites the same names and keeps the others", () => {
  const h = home();
  const dest = join(temp, `dest${n}`);
  quiet(() => runBackup([dest], h, NOW));
  const folder = join(dest, backupName(NOW));
  write(join(h, ".aigentrica", "config.json"), `${JSON.stringify({ version: 1, lang: "it" })}\n`);
  write(join(h, ".aigentrica", "eval", "later.json"), "{}\n");
  const refused = quiet(() => runBackup(["--restore", folder], h));
  assert.equal(refused.result, 1);
  assert.match(refused.err, /--force/);
  assert.match(readFileSync(join(h, ".aigentrica", "config.json"), "utf8"), /"it"/);
  assert.equal(quiet(() => runBackup(["--restore", folder, "--force"], h)).result, 0);
  assert.equal(readFileSync(join(h, ".aigentrica", "config.json"), "utf8"), CONFIG);
  assert.ok(existsSync(join(h, ".aigentrica", "eval", "later.json")));
});

test("restore: a folder without the marker is refused; an invalid configuration in the backup is skipped", () => {
  const h = home(false);
  const plain = join(temp, `plain${n}`);
  write(join(plain, "config.json"), CONFIG);
  assert.equal(quiet(() => runBackup(["--restore", plain], h)).result, 1);
  assert.equal(existsSync(join(h, ".aigentrica")), false);
  write(join(plain, MARKER), '{"version":1}');
  write(join(plain, "config.json"), '{"version":1,"unknown":true}');
  write(join(plain, "eval", "a.json"), "{}");
  const run = quiet(() => runBackup(["--restore", plain], h));
  assert.equal(run.result, 0);
  assert.equal(existsSync(join(h, ".aigentrica", "config.json")), false);
  assert.ok(existsSync(join(h, ".aigentrica", "eval", "a.json")));
  assert.match(run.out, /non è valida/);
});

test("backup and restore carry the registry of projects; an invalid one in the backup is skipped (F140-09)", () => {
  const h = home();
  const registry = `${JSON.stringify({ version: 1, packageVersion: "2.8.0", projects: [] })}\n`;
  write(join(h, ".aigentrica", "projects.json"), registry);
  const dest = join(temp, `dest${n}`);
  assert.match(quiet(() => runBackup([dest], h, NOW)).out, /registro dei progetti: sì/);
  const folder = join(dest, backupName(NOW));
  const fresh = home(false);
  const run = quiet(() => runBackup(["--restore", folder], fresh));
  assert.equal(run.result, 0);
  assert.equal(readFileSync(join(fresh, ".aigentrica", "projects.json"), "utf8"), registry);
  assert.match(run.out, /registro dei progetti sì/);
  write(join(folder, "projects.json"), '{"version":1,"unknown":true}');
  const other = home(false);
  const skipped = quiet(() => runBackup(["--restore", folder], other));
  assert.equal(existsSync(join(other, ".aigentrica", "projects.json")), false);
  assert.match(skipped.out, /registro dei progetti della copia non è valido/);
});

test("backup and restore carry the history's choice; an invalid one is skipped, and alone it does not stop a restore (F165)", () => {
  const h = home();
  const choice = '{"version":1,"withoutPanel":"on"}\n';
  write(join(h, ".aigentrica", "history-choice.json"), choice);
  const dest = join(temp, `dest${n}`);
  quiet(() => runBackup([dest], h, NOW));
  const folder = join(dest, backupName(NOW));
  const fresh = home(false);
  write(join(fresh, ".aigentrica", "history-choice.json"), '{"version":1,"withoutPanel":"told"}');
  assert.equal(quiet(() => runBackup(["--restore", folder], fresh)).result, 0);
  assert.equal(readFileSync(join(fresh, ".aigentrica", "history-choice.json"), "utf8"), choice);
  write(join(folder, "history-choice.json"), "{}");
  const other = home(false);
  assert.equal(quiet(() => runBackup(["--restore", folder], other)).result, 0);
  assert.equal(existsSync(join(other, ".aigentrica", "history-choice.json")), false);
});

test("backup and restore carry the common values and rules; ones the page would refuse are skipped (F161-21, SEC-161-18)", () => {
  const h = home();
  const common = `${JSON.stringify({ version: 1, lang: "it", rules: "Astro" })}\n`;
  write(join(h, ".aigentrica", "new-projects.json"), common);
  const dest = join(temp, `dest${n}`);
  assert.match(quiet(() => runBackup([dest], h, NOW)).out, /- valori e regole comuni: sì/);
  const folder = join(dest, backupName(NOW));
  const fresh = home(false);
  assert.match(quiet(() => runBackup(["--restore", folder], fresh)).out, /valori e regole comuni sì/);
  assert.equal(readFileSync(join(fresh, ".aigentrica", "new-projects.json"), "utf8"), common);
  assert.deepEqual(readdirSync(join(fresh, ".aigentrica")).filter((f) => f.endsWith(".lock")), []);

  write(join(folder, "new-projects.json"), JSON.stringify({ version: 1, rules: "@.env" }));
  const other = home(false);
  assert.match(quiet(() => runBackup(["--restore", folder], other)).out, /comuni della copia non sono validi/);
  assert.equal(existsSync(join(other, ".aigentrica", "new-projects.json")), false);

  // Not in the middle of a save: a lock of another live process.
  write(join(h, ".aigentrica", "new-projects.lock"), String(process.ppid));
  const busy = quiet(() => runBackup(["--restore", folder, "--force"], h));
  assert.equal(busy.result, 1);
  assert.match(busy.err, /Riprova/);
  assert.equal(existsSync(join(h, ".aigentrica", "config.lock")), false, "the lock it had taken is released");
});
