import assert from "node:assert/strict";
import { test } from "node:test";
import { aigentricaEntry, clientWriter, STITCH_URL, stitchScope, type Run } from "./client-config.ts";
import type { RunResult, Scope } from "./setup.ts";

const SENTINEL = "SENTINEL-KEY-0123456789";
const empty = (): Record<Scope, Record<string, unknown>> => ({ user: {}, project: {}, local: {} });
const npxEntry = (version: string) => ({ type: "stdio", command: "npx", args: ["-y", `@aigentrica/mcp@${version}`, "--lang", "it"], env: { X: "1" } });

/** A fake `claude`: it records the arguments and answers with `answers` in order, then with success. */
function fake(...answers: Partial<RunResult>[]) {
  const calls: string[][] = [];
  const run: Run = async (command, args) => {
    calls.push([command, ...args]);
    return { status: 0, stdout: "", stderr: "", ...answers.shift() };
  };
  return { run, calls };
}

test("stitchScope: finds Stitch by the url's host, under any name, in the nearest scope", () => {
  const servers = empty();
  assert.equal(stitchScope(servers), null);
  servers.user.design = { type: "http", url: STITCH_URL, headers: { "X-Goog-Api-Key": SENTINEL } };
  assert.equal(stitchScope(servers), "user");
  servers.local.s = { type: "http", url: "https://stitch.googleapis.com/mcp?x=1" };
  assert.equal(stitchScope(servers), "local");
  assert.equal(stitchScope({ ...empty(), user: { a: { url: "not a url" }, b: { url: "https://evil.example/stitch.googleapis.com" } } }), null);
});

test("aigentricaEntry: the scope in effect is the nearest; pinned only with @x.y.z", () => {
  const servers = empty();
  servers.user.aigentrica = npxEntry("2.0.0");
  servers.project.aigentrica = { command: "npx", args: ["-y", "@aigentrica/mcp@latest"] };
  assert.deepEqual(aigentricaEntry(servers), { scope: "project", entry: servers.project.aigentrica, pinned: false });
  delete servers.project.aigentrica;
  assert.equal(aigentricaEntry(servers)?.pinned, true);
  assert.equal(aigentricaEntry(empty()), null);
});

test("upgrade: only the @x.y.z of the args changes, in the same scope; the rest of the entry stays", async () => {
  const servers = empty();
  servers.local.aigentrica = npxEntry("2.0.0");
  const { run, calls } = fake();
  assert.deepEqual(await clientWriter(run).upgrade(servers, "2.1.0"), { ok: true, scope: "local" });
  assert.deepEqual(calls[0], ["claude", "mcp", "remove", "aigentrica", "--scope", "local"]);
  assert.deepEqual(calls[1]!.slice(0, 4), ["claude", "mcp", "add-json", "aigentrica"]);
  assert.deepEqual(JSON.parse(calls[1]![4]!), npxEntry("2.1.0"));
  assert.deepEqual(calls[1]!.slice(5), ["--scope", "local"]);
});

test("upgrade: if add-json fails the original entry goes back; without a pinned version nothing is written", async () => {
  const servers = empty();
  servers.user.aigentrica = npxEntry("2.0.0");
  const { run, calls } = fake({}, { status: 1 });
  assert.deepEqual(await clientWriter(run).upgrade(servers, "2.1.0"), { ok: false, reason: "failed" });
  assert.equal(calls.length, 3);
  assert.deepEqual(JSON.parse(calls[2]![4]!), npxEntry("2.0.0"));

  servers.user.aigentrica = { command: "npx", args: ["-y", "@aigentrica/mcp"] };
  const none = fake();
  assert.deepEqual(await clientWriter(none.run).upgrade(servers, "2.1.0"), { ok: false, reason: "not-pinned" });
  assert.equal(none.calls.length, 0);
});

test("stitch: an http entry at user scope; the key never comes back in the result", async () => {
  const { run, calls } = fake();
  const result = await clientWriter(run).stitch(empty(), SENTINEL);
  assert.deepEqual(result, { ok: true, scope: "user" });
  assert.ok(!JSON.stringify(result).includes(SENTINEL));
  assert.deepEqual(calls[0]!.slice(0, 4), ["claude", "mcp", "add-json", "stitch"]);
  assert.deepEqual(JSON.parse(calls[0]![4]!), { type: "http", url: STITCH_URL, headers: { "X-Goog-Api-Key": SENTINEL } });
  assert.deepEqual(calls[0]!.slice(5), ["--scope", "user"]);

  const failed = fake({ status: 1, stderr: `error with ${SENTINEL}` });
  const outcome = await clientWriter(failed.run).stitch(empty(), SENTINEL);
  assert.deepEqual(outcome, { ok: false, reason: "failed" });
  assert.ok(!JSON.stringify(outcome).includes(SENTINEL));
});

test("stitch: invalid keys, Stitch already there, claude missing, one write at a time", async () => {
  for (const key of ["", "short", `${SENTINEL}\r\nX-Evil: 1`, `${SENTINEL} x`, 42, undefined, "x".repeat(513)]) {
    const { run, calls } = fake();
    assert.deepEqual(await clientWriter(run).stitch(empty(), key), { ok: false, reason: "bad-key" }, String(key));
    assert.equal(calls.length, 0);
  }
  const servers = empty();
  servers.user.stitch = { command: "something-else" };
  assert.deepEqual(await clientWriter(fake().run).stitch(servers, SENTINEL), { ok: false, reason: "exists" });
  assert.deepEqual(await clientWriter(fake({ status: null, missing: true }).run).stitch(empty(), SENTINEL), { ok: false, reason: "no-claude" });

  let release = () => {};
  const slow: Run = () => new Promise((resolve) => (release = () => resolve({ status: 0, stdout: "", stderr: "" })));
  const writer = clientWriter(slow);
  const first = writer.stitch(empty(), SENTINEL);
  assert.deepEqual(await writer.stitch(empty(), SENTINEL), { ok: false, reason: "busy" });
  release();
  assert.deepEqual(await first, { ok: true, scope: "user" });
});
