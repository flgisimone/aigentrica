// F158-09: the shared connections without a browser: which page receives what, and what happens when one goes away.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createHub, type FromHub, type HubEnv, type Port, type ToHub } from "./hub.ts";

const KEY = "k".repeat(64);
const settle = () => new Promise((resolve) => setImmediate(resolve));

function setup() {
  const sources: { url: string; readyState: number; listeners: Map<string, ((e: Event) => void)[]> }[] = [];
  const locks = new Map<string, () => void>();
  const posts: { path: string; key: string; body: Record<string, unknown> }[] = [];
  let answer: (body: Record<string, unknown>) => Promise<{ status: number; text: string }> = async () => ({ status: 404, text: "" });
  const env: HubEnv = {
    source(url) {
      const listeners = new Map<string, ((e: Event) => void)[]>();
      const made = { url, readyState: 1, listeners, close() {}, addEventListener: (type: string, l: (e: Event) => void) => void listeners.set(type, [...(listeners.get(type) ?? []), l]) };
      sources.push(made);
      return made as unknown as ReturnType<HubEnv["source"]>;
    },
    released: (lock) => new Promise((resolve) => locks.set(lock, resolve)),
    async post(path, key, body) {
      posts.push({ path, key, body: body as Record<string, unknown> });
      return path === "open" ? answer(body as Record<string, unknown>) : { status: 204, text: "" };
    },
  };
  const connect = createHub(env);
  const emit = (source: number, type: string, data?: unknown) => sources[source]!.listeners.get(type)?.forEach((l) => l({ data: JSON.stringify(data) } as unknown as Event));
  const page = (lock: string) => {
    const got: FromHub[] = [];
    const port: Port = { postMessage: (m) => void got.push(m), onmessage: null };
    connect(port);
    const say = (m: ToHub) => port.onmessage!({ data: m } as MessageEvent<ToHub>);
    say({ t: "hello", lock });
    return { got, say, open: (n: number, key = KEY) => say({ t: "open", n, key, body: { project: "p", shell: "zsh", cols: 80, rows: 24 } }), leave: () => locks.get(lock)!() };
  };
  return { sources, posts, emit, page, answers: (f: typeof answer) => (answer = f) };
}

test("one pair of connections for every page; each terminal's output reaches only the page that opened it (SEC-158-08)", async () => {
  const { sources, emit, page, answers } = setup();
  let n = 0;
  answers(async () => ({ status: 201, text: JSON.stringify({ id: `t${++n}` }) }));
  const [a, b] = [page("a"), page("b")];
  emit(0, "open");
  a.open(1);
  b.open(1);
  assert.deepEqual(sources.map((s) => s.url), ["/api/events", `/api/terminal/stream?key=${KEY}`]);
  emit(1, "hello", { stream: "s1" });
  await settle();
  emit(1, "term", { id: "t1", data: "one" });
  emit(1, "term", { id: "t2", data: "two" });
  emit(1, "term", { id: "nobody", data: "lost" });
  emit(1, "exit", { id: "t2", code: 0 });
  const kinds = (got: FromHub[]) => got.filter((m) => m.t === "term" || m.t === "exit");
  assert.deepEqual(kinds(a.got), [{ t: "term", id: "t1", data: "one" }]);
  assert.deepEqual(kinds(b.got), [{ t: "term", id: "t2", data: "two" }, { t: "exit", id: "t2", code: 0 }]);
  // SEC-158-07: the key goes to the server only.
  assert.doesNotMatch(JSON.stringify([a.got, b.got]), new RegExp(KEY));
  const late = page("c");
  assert.deepEqual(late.got, [{ t: "link", up: true }], "a page that joins later knows the state");
});

test("output that comes before the answer to «open» waits for it, in order", async () => {
  const { emit, page, answers } = setup();
  let reply!: (r: { status: number; text: string }) => void;
  answers(() => new Promise((resolve) => (reply = resolve)));
  const a = page("a");
  a.open(7);
  emit(1, "hello", { stream: "s1" });
  await settle();
  emit(1, "term", { id: "t1", data: "x" });
  emit(1, "exit", { id: "t1", code: 1 });
  reply({ status: 201, text: '{"id":"t1"}' });
  await settle();
  assert.deepEqual(a.got, [{ t: "opened", n: 7, status: 201, id: "t1", text: "" }, { t: "term", id: "t1", data: "x" }, { t: "exit", id: "t1", code: 1 }]);
});

test("a page that goes away has its terminals closed, also the one still starting (SEC-158-09); the others stay", async () => {
  const { emit, page, answers, posts } = setup();
  let n = 0;
  let hold: (() => void) | undefined;
  answers((body) => new Promise((resolve) => {
    const give = () => resolve({ status: 201, text: JSON.stringify({ id: `t${++n}` }) });
    if (body.cols === 80 && n < 2) give();
    else hold = give;
  }));
  const [a, b] = [page("a"), page("b")];
  a.open(1);
  emit(1, "hello", { stream: "s1" });
  await settle();
  b.open(1);
  await settle();
  a.open(2);
  await settle();
  a.leave();
  await settle();
  hold!();
  await settle();
  assert.deepEqual(posts.filter((p) => p.path === "close").map((p) => [p.body.id, p.key]), [["t1", KEY], ["t3", KEY]]);
  emit(1, "term", { id: "t2", data: "still" });
  assert.deepEqual(b.got.at(-1), { t: "term", id: "t2", data: "still" });
});

test("a refused key never takes the place of the good one, and the good one goes once refused (SEC-158-07)", async () => {
  const { emit, page, answers, posts } = setup();
  let status = 201;
  answers(async () => ({ status, text: '{"id":"t1"}' }));
  const [a, b, c] = [page("a"), page("b"), page("c")];
  a.open(1);
  emit(1, "hello", { stream: "s1" });
  await settle();
  status = 403;
  b.open(1, "bad");
  await settle();
  a.leave();
  await settle();
  assert.deepEqual(posts.at(-1), { path: "close", key: KEY, body: { id: "t1" } });
  status = 201;
  b.open(2);
  await settle();
  status = 403;
  c.open(1);
  await settle();
  b.leave();
  await settle();
  assert.deepEqual(posts.at(-1), { path: "close", key: "", body: { id: "t1" } });
});

test("a new stream says that the terminals are gone; a refused one fails the opening and is asked again", async () => {
  const { sources, emit, page, answers } = setup();
  answers(async () => ({ status: 201, text: '{"id":"t1"}' }));
  const a = page("a");
  a.open(1);
  sources[1]!.readyState = 2;
  emit(1, "error");
  await settle();
  assert.deepEqual(a.got, [{ t: "opened", n: 1, status: 0, id: null, text: "" }]);
  a.open(2);
  assert.equal(sources.length, 3);
  emit(2, "hello", { stream: "s1" });
  await settle();
  emit(2, "error");
  assert.notDeepEqual(a.got.at(-1), { t: "dropped" }, "a dropped stream retries by itself");
  emit(2, "hello", { stream: "s2" });
  assert.deepEqual(a.got.at(-1), { t: "dropped" });
});

test("events refused by a panel started anew are opened again when a page arrives, for every page", () => {
  const { sources, emit, page } = setup();
  const a = page("a");
  emit(0, "open");
  page("b");
  assert.equal(sources.length, 1);
  sources[0]!.readyState = 2;
  emit(0, "error");
  assert.deepEqual(a.got.at(-1), { t: "link", up: false });
  page("c");
  assert.equal(sources.length, 2);
  emit(1, "open");
  emit(1, "change");
  assert.deepEqual(a.got.slice(-2), [{ t: "link", up: true }, { t: "change" }]);
});

test("the notice reaches every page; one that uses it takes it away from the others", () => {
  const { emit, page } = setup();
  const [a, b] = [page("a"), page("b")];
  emit(0, "notice", { id: "1", project: "p" });
  assert.deepEqual([a.got, b.got], [[{ t: "notice", id: "1", project: "p" }], [{ t: "notice", id: "1", project: "p" }]]);
  a.say({ t: "taken", project: "p" });
  assert.equal(a.got.length, 1);
  assert.deepEqual(b.got.at(-1), { t: "taken", project: "p" });
});
