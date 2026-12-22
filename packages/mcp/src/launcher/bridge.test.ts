// ADR D1-D3 with fake children: the switch waits for a quiet moment and never cuts a call, a version that does not start
// never goes in use, one that falls in its first minute gives way to the previous one, the children's requests are
// renumbered and their answers go back to the right child.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Bridge, type ChildEvents, type Message, type SpawnChild } from "./bridge.ts";

type Behaviour = "ok" | "silent" | "refuse";

class Fake {
  readonly received: Message[] = [];
  stopped = false;
  stoppedNow = false;
  readonly version: string;
  readonly events: ChildEvents;
  readonly behaviour: Behaviour;
  constructor(version: string, events: ChildEvents, behaviour: Behaviour) {
    this.version = version;
    this.events = events;
    this.behaviour = behaviour;
  }
  handle(message: Message) {
    this.received.push(message);
    if (this.behaviour === "silent") return;
    if (message.method === "initialize") this.events.message(this.behaviour === "refuse" ? { jsonrpc: "2.0", id: message.id, error: { code: -1, message: "no" } } : { jsonrpc: "2.0", id: message.id, result: { serverInfo: { version: this.version } } });
    if (message.method === "tools/list") this.events.message({ jsonrpc: "2.0", id: message.id, result: { tools: [{ name: `t${this.version}` }] } });
  }
  answer(id: unknown, result: unknown = { ok: this.version }) {
    this.events.message({ jsonrpc: "2.0", id, result });
  }
}

function setup(behaviours: Record<string, Behaviour> = {}, previous: Record<string, string> = {}) {
  const children: Fake[] = [];
  const client: Message[] = [];
  const failed: string[] = [];
  const slow: boolean[] = [];
  const switched: string[] = [];
  const restored: string[] = [];
  const gone: string[] = [];
  let clock = 1_000_000;
  const spawn: SpawnChild = (version, events) => {
    const fake = new Fake(version, events, behaviours[version] ?? "ok");
    children.push(fake);
    return {
      send: (m) => queueMicrotask(() => fake.handle(m)),
      stop: (now) => {
        fake.stopped = true;
        fake.stoppedNow = now === true;
      },
    };
  };
  const bridge = new Bridge({
    spawn,
    toClient: (m) => client.push(m),
    failed: (v, r, s) => {
      failed.push(`${v}: ${r}`);
      slow.push(s);
    },
    switched: (from, to) => switched.push(`${from}→${to}`),
    restored: (from, to) => restored.push(`${from}→${to}`),
    previous: (v) => previous[v],
    gone: (r) => gone.push(r),
    now: () => clock,
    prepareMs: 50,
    rollbackMs: 60_000,
  });
  const child = (version: string, nth = 0) => children.filter((c) => c.version === version)[nth]!;
  const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
  const init = async () => {
    bridge.fromClient({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-11-25" } });
    await tick();
    bridge.fromClient({ jsonrpc: "2.0", method: "notifications/initialized" });
    await tick();
  };
  return { bridge, children, client, failed, slow, switched, restored, gone, child, tick, init, advance: (ms: number) => (clock += ms) };
}

const methods = (messages: Message[]) => messages.map((m) => m.method ?? `#${String(m.id)}`);

test("the client's messages reach the child and its answers come back unchanged", async () => {
  const t = setup();
  t.bridge.start("2.13.0");
  await t.init();
  t.bridge.fromClient({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "agent" } });
  await t.tick();
  t.child("2.13.0").answer(1);
  assert.deepEqual(t.client, [
    { jsonrpc: "2.0", id: 0, result: { serverInfo: { version: "2.13.0" } } },
    { jsonrpc: "2.0", id: 1, result: { ok: "2.13.0" } },
  ]);
});

test("D2: the new version is prepared beside the old one and takes over only when no call is open", async () => {
  const t = setup();
  t.bridge.start("2.13.0");
  await t.init();
  t.bridge.fromClient({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "eval" } });
  await t.tick();
  t.bridge.offer("2.14.0");
  await t.tick();
  await t.tick();
  const next = t.child("2.14.0");
  assert.deepEqual(methods(next.received), ["initialize", "notifications/initialized", "tools/list"], "initialize repeated, then the proof");
  assert.equal(t.bridge.version, "2.13.0", "a call is open: no switch");
  assert.equal(t.child("2.13.0").stopped, false);
  // The long call ends on the old version and its answer reaches the client: never cut.
  t.child("2.13.0").answer(7);
  assert.equal(t.bridge.version, "2.14.0");
  assert.equal(t.child("2.13.0").stopped, true);
  assert.deepEqual(t.client.slice(-3), [{ jsonrpc: "2.0", id: 7, result: { ok: "2.13.0" } }, { jsonrpc: "2.0", method: "notifications/tools/list_changed" }, { jsonrpc: "2.0", method: "notifications/prompts/list_changed" }]);
  assert.deepEqual(t.switched, ["2.13.0→2.14.0"]);
  t.bridge.fromClient({ jsonrpc: "2.0", id: 8, method: "tools/list" });
  await t.tick();
  assert.deepEqual(t.client.at(-1), { jsonrpc: "2.0", id: 8, result: { tools: [{ name: "t2.14.0" }] } });
});

test("D2: a request from the server to the client (elicitation) open keeps the moment not quiet; ids are renumbered", async () => {
  const t = setup();
  t.bridge.start("2.13.0");
  await t.init();
  t.child("2.13.0").events.message({ jsonrpc: "2.0", id: 0, method: "elicitation/create", params: {} });
  const asked = t.client.at(-1)!;
  assert.equal(asked.method, "elicitation/create");
  assert.notEqual(asked.id, 0, "the child's id 0 would collide with the client's ids");
  t.bridge.offer("2.14.0");
  await t.tick();
  await t.tick();
  assert.equal(t.bridge.version, "2.13.0");
  t.bridge.fromClient({ jsonrpc: "2.0", id: asked.id, result: { action: "accept" } });
  await t.tick();
  assert.deepEqual(t.child("2.13.0").received.at(-1), { jsonrpc: "2.0", id: 0, result: { action: "accept" } }, "the answer goes back with the child's own id");
  assert.equal(t.bridge.version, "2.14.0");
});

test("D3: a version that does not answer or refuses initialize never goes in use", async () => {
  for (const behaviour of ["silent", "refuse"] as const) {
    const t = setup({ "2.14.0": behaviour });
    t.bridge.start("2.13.0");
    await t.init();
    t.bridge.offer("2.14.0");
    await new Promise((resolve) => setTimeout(resolve, 80));
    assert.equal(t.bridge.version, "2.13.0");
    assert.equal(t.child("2.14.0").stopped, true);
    assert.match(t.failed[0] ?? "", /^2\.14\.0: /);
    assert.deepEqual(t.slow, [behaviour === "silent"], "only the time limit is «slow», so tried again (SEC-150-14)");
    assert.ok(!t.client.some((m) => m.method === "notifications/tools/list_changed"), "the client sees nothing");
  }
});

test("D3: a version that falls within a minute of the switch gives way to the previous one; open calls get an error", async () => {
  const t = setup({}, { "2.14.0": "2.13.0" });
  t.bridge.start("2.13.0");
  await t.init();
  t.bridge.offer("2.14.0");
  await t.tick();
  await t.tick();
  assert.equal(t.bridge.version, "2.14.0");
  t.bridge.fromClient({ jsonrpc: "2.0", id: 9, method: "tools/call" });
  await t.tick();
  t.child("2.14.0").events.exit();
  t.bridge.fromClient({ jsonrpc: "2.0", id: 10, method: "tools/list" });
  assert.deepEqual(t.failed, ["2.14.0: exited soon after the switch"]);
  assert.deepEqual(t.slow, [false]);
  assert.equal((t.client.find((m) => m.id === 9)?.error as { code: number }).code, -32603, "not repeated, not left hanging");
  await t.tick();
  await t.tick();
  const back = t.child("2.13.0", 1);
  assert.deepEqual(methods(back.received).slice(0, 2), ["initialize", "notifications/initialized"]);
  assert.equal(t.bridge.version, "2.13.0");
  assert.deepEqual(t.restored, ["2.14.0→2.13.0"], "said, so update.json names the version that runs (F150-10)");
  assert.deepEqual(t.client.find((m) => m.id === 10), { jsonrpc: "2.0", id: 10, result: { tools: [{ name: "t2.13.0" }] } }, "queued while restarting, then answered");
});

test("D3 at startup: no answer to initialize → the previous version answers the same initialize", async () => {
  const t = setup({ "2.14.0": "silent" }, { "2.14.0": "2.13.0" });
  t.bridge.start("2.14.0");
  t.bridge.fromClient({ jsonrpc: "2.0", id: 0, method: "initialize", params: {} });
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(t.bridge.version, "2.13.0");
  assert.deepEqual(t.client, [{ jsonrpc: "2.0", id: 0, result: { serverInfo: { version: "2.13.0" } } }]);
  assert.match(t.failed[0]!, /2\.14\.0: no answer to initialize/);
  assert.deepEqual(t.slow, [true]);
  assert.deepEqual(t.restored, ["2.14.0→2.13.0"]);
});

test("without a version to go back to, a version that does not start ends the session", async () => {
  const t = setup({ "2.14.0": "silent" });
  t.bridge.start("2.14.0");
  t.bridge.fromClient({ jsonrpc: "2.0", id: 0, method: "initialize", params: {} });
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(t.gone.length, 1);
});

test("a later crash restarts the same version, at most three times a minute", async () => {
  const t = setup();
  t.bridge.start("2.13.0");
  await t.init();
  for (let i = 1; i <= 3; i++) {
    t.children.at(-1)!.events.exit();
    await t.tick();
    assert.equal(t.children.length, i + 1);
  }
  t.children.at(-1)!.events.exit();
  assert.deepEqual(t.gone, ["the server keeps stopping"]);
});

test("closing the session terminates every child at once, also one with a form open (regression of the real-server proof)", async () => {
  const t = setup();
  t.bridge.start("2.13.0");
  await t.init();
  t.child("2.13.0").events.message({ jsonrpc: "2.0", id: 0, method: "elicitation/create", params: {} });
  t.bridge.offer("2.14.0");
  await t.tick();
  await t.tick();
  t.bridge.close();
  assert.deepEqual(t.children.map((c) => c.stoppedNow), [true, true]);
});
