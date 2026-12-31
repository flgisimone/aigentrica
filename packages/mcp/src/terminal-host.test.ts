// F177-15: which of the panel's terminals a session runs in (SEC-177-23).
import assert from "node:assert/strict";
import { test } from "node:test";
import { hostOf, parseProcesses, processes } from "./terminal-host.ts";

// 10 is a shell of the panel; 20 claude in it; 30 claude started by 20; 40 a shell elsewhere, 41 claude in it.
const table = parseProcesses("   10     1    10    20\n   20    10    20    20\n   25    20    25     0\n   30    25    20    20\n   40     1    40    41\n   41    40    41    41\n");
const shells = new Map([[10, "term"]]);
const host = (pid: number, sessions = [20, 30, 41], from = table) => hostOf(pid, new Set(sessions), shells, from);

test("a session is in a terminal of the panel only if its shell is one of ours", () => {
  assert.equal(host(20), "term");
  assert.equal(host(41), null, "opened elsewhere");
  assert.equal(host(99), null, "not in the list");
  assert.equal(hostOf(10, new Set([10]), shells, parseProcesses("10 1 10 10")), "term", "exec claude: it took the shell's place");
});

test("a suspended session, or one started by another, has not the keys", () => {
  assert.equal(host(20, [20], parseProcesses("10 1 10 10\n20 10 20 10")), null, "Ctrl+Z: the shell is in front");
  assert.equal(host(20, [20], parseProcesses("10 1 10 10\n20 10 20 0")), null, "without a terminal");
  assert.equal(host(30), null, "a paste would reach the session that started it");
});

test("Windows gives pid and parent alone; a circle of reused numbers ends", () => {
  assert.equal(host(20, [20], parseProcesses("10 1\r\n20 10\r\n")), "term");
  assert.equal(host(20, [20], parseProcesses("20 21\r\n21 20\r\n")), null);
  assert.equal(parseProcesses("").size, 0);
});

test("the processes of this computer, with this one under its parent", async () => {
  assert.equal((await processes()).get(process.pid)?.parent, process.ppid);
});
