// F154-04: the address of the project's app, who may frame it and the check of its port (SEC-154-01, SEC-154-02, SEC-154-05).
import assert from "node:assert/strict";
import { createServer, type RequestListener } from "node:http";
import { createServer as createTcpServer, type AddressInfo } from "node:net";
import { test } from "node:test";
import { appAddress, appUrl, frameAllowed, parseAppAddress } from "./app-frame.ts";
import { SECURITY_HEADERS } from "./panel.ts";
import { checkApp } from "./panel-api.ts";

const PANEL = 29_990;
const urlOf = (text: string) => {
  const read = parseAppAddress(text, PANEL);
  return "address" in read ? appUrl(read.address) : read.problem;
};

test("SEC-154-01: a port or a localhost address gives an address on localhost", () => {
  const good = {
    "3000": "http://localhost:3000/",
    " 3000/app ": "http://localhost:3000/app",
    "localhost:5173/app": "http://localhost:5173/app",
    "http://localhost:8080/": "http://localhost:8080/",
    "HTTPS://LocalHost:3443/a?b=c//d#e": "https://localhost:3443/a?b=c//d#e",
    "localhost:3000?x=1": "http://localhost:3000/?x=1",
    "127.0.0.1:3000/a": "http://localhost:3000/a",
    "http://[::1]:3000": "http://localhost:3000/",
    "http://localhost": "http://localhost/",
  };
  for (const [text, url] of Object.entries(good)) assert.equal(urlOf(text), url, text);
  for (const [text, swapped] of [["3000", false], ["127.0.0.1:3000", true], ["[::1]:3000", true]] as const) assert.equal((parseAppAddress(text, PANEL) as { swapped: boolean }).swapped, swapped, text);
});

test("SEC-154-01: other hosts, the panel's port and malformed text are refused, each with its reason", () => {
  for (const text of ["esempio.com", "http://example.com:3000", "192.168.1.5", "[::2]:3000", "localhost.example.com:3000", "http://3000", "evil:80", "0.0.0.0:3000"]) assert.equal(urlOf(text), "host", text);
  for (const text of [String(PANEL), `localhost:${PANEL}/x`, `127.0.0.1:${PANEL}`]) assert.equal(urlOf(text), "panel", text);
  for (const text of ["", " ", "abc", "0", "65536", "-1", "3e3", "//x", "\\x", "localhost:3000//x", "localhost:3000\\x", "localhost:3000/a//b", "localhost:3000/a b", "localhost:", "javascript:alert(1)", "file:///etc", "localhost:3000@example.com", "http://user@localhost:3000", `3000/${"a".repeat(2000)}`]) assert.equal(urlOf(text), "invalid", text);
});

test("SEC-154-01: the parts read from the preferences or the request pass the same checks", () => {
  assert.deepEqual(appAddress(3000, "/a", undefined, PANEL), { port: 3000, path: "/a", https: false });
  for (const [port, path] of [["3000", "/"], [3000.5, "/"], [0, "/"], [65_536, "/"], [PANEL, "/"], [3000, "a"], [3000, "//evil"], [3000, "/\\evil"], [3000, "@evil"], [3000, undefined], [3000, "/\n"]]) assert.equal(appAddress(port, path, false, PANEL), null, `${port} ${path}`);
});

test("SEC-154-05: frame-ancestors first, then X-Frame-Options; a redirect is not known", () => {
  const cases: [string | undefined, string | undefined, string][] = [
    [undefined, undefined, "yes"],
    [undefined, "DENY", "no"],
    [undefined, "sameorigin", "no"],
    [undefined, "ALLOW-FROM http://a.example", "yes"],
    ["default-src 'self'", undefined, "yes"],
    ["default-src 'self'; frame-ancestors 'none'", undefined, "no"],
    ["frame-ancestors 'self'", undefined, "no"],
    ["frame-ancestors", undefined, "no"],
    ["frame-ancestors http://localhost:*", undefined, "no"],
    ["frame-ancestors *", "DENY", "yes"],
    ["frame-ancestors 'self' http://127.0.0.1:*", undefined, "yes"],
    [`Frame-Ancestors 127.0.0.1:${PANEL}`, undefined, "yes"],
    ["frame-ancestors http://127.0.0.1:1", undefined, "no"],
    ["frame-ancestors http://*:*", undefined, "yes"],
    [`frame-ancestors *:${PANEL}`, undefined, "yes"],
    ["frame-ancestors http://*", undefined, "no"],
    ["frame-ancestors https://*:*", undefined, "no"],
    ["frame-ancestors *, frame-ancestors 'none'", undefined, "no"],
  ];
  for (const [csp, xfo, expected] of cases) assert.equal(frameAllowed(200, csp, xfo, PANEL), expected, `${csp} | ${xfo}`);
  assert.equal(frameAllowed(302, "frame-ancestors 'none'", "DENY", PANEL), "unknown");
  assert.equal(frameAllowed(404, undefined, undefined, PANEL), "yes");
});

async function withApp(host: string, answer: RequestListener, run: (port: number) => Promise<void>) {
  const server = createServer(answer);
  await new Promise<void>((resolve, reject) => server.once("error", reject).listen(0, host, resolve));
  try {
    await run((server.address() as AddressInfo).port);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

test("SEC-154-05: the check says only whether the app answers, its status and if it may be framed", async () => {
  const asked: unknown[] = [];
  await withApp(
    "127.0.0.1",
    (req, res) => {
      asked.push([req.url, req.headers.host, req.headers.cookie, req.headers.referer]);
      if (req.url === "/deny") res.setHeader("X-Frame-Options", "DENY");
      if (req.url === "/moved") res.writeHead(302, { location: "/deny" });
      res.end("the app's text");
    },
    async (port) => {
      assert.deepEqual(await checkApp({ port, path: "/a?b=1#c" }, PANEL), { status: 200, result: { reachable: true, status: 200, frame: "yes" } });
      assert.deepEqual(await checkApp({ port, path: "/deny" }, PANEL), { status: 200, result: { reachable: true, status: 200, frame: "no" } });
      assert.deepEqual(await checkApp({ port, path: "/moved" }, PANEL), { status: 200, result: { reachable: true, status: 302, frame: "unknown" } });
      assert.deepEqual(asked, ["/a?b=1", "/deny", "/moved"].map((url) => [url, `localhost:${port}`, undefined, undefined]), "the redirect is not followed, no cookie and no referrer");
      for (const body of [{}, { port: PANEL, path: "/" }, { port, path: "//example.com" }, { port: `${port}@example.com`, path: "/" }]) assert.equal((await checkApp(body, PANEL)).status, 400);
      assert.equal(asked.length, 3, "a refused address asks nothing");
    },
  );
});

test("SEC-154-05: an app that listens only on ::1 is found; a closed port and one that does not answer are not reachable", async (t) => {
  let closed = 0;
  await withApp("127.0.0.1", (_, res) => res.end(), async (port) => void (closed = port));
  assert.deepEqual((await checkApp({ port: closed, path: "/" }, PANEL)).result, { reachable: false });
  await withApp("127.0.0.1", () => {}, async (port) => assert.deepEqual((await checkApp({ port, path: "/" }, PANEL)).result, { reachable: false }));
  await withApp("::1", (_, res) => res.end(), async (port) => assert.deepEqual((await checkApp({ port, path: "/" }, PANEL)).result, { reachable: true, status: 200, frame: "yes" })).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "EADDRNOTAVAIL" && error.code !== "EAFNOSUPPORT") throw error;
    t.diagnostic("no IPv6 on this computer");
  });
});

test("SEC-154-09: an app that answers «101 Switching Protocols» does not stop the checks after it", async () => {
  const server = createTcpServer((socket) => socket.on("error", () => {}).once("data", () => socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n")));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    assert.deepEqual((await checkApp({ port: (server.address() as AddressInfo).port, path: "/" }, PANEL)).result, { reachable: false });
  } finally {
    server.close();
  }
  await withApp("127.0.0.1", (_, res) => res.end(), async (port) => assert.equal((await checkApp({ port, path: "/" }, PANEL)).result?.reachable, true));
});

test("SEC-154-02: the page may frame only itself and localhost, and nobody may frame it", () => {
  const csp = SECURITY_HEADERS["Content-Security-Policy"].split("; ");
  assert.ok(csp.includes("frame-src 'self' http://localhost:* https://localhost:*"));
  assert.ok(csp.includes("default-src 'self'") && csp.includes("frame-ancestors 'none'"));
  assert.equal(SECURITY_HEADERS["X-Frame-Options"], "DENY");
});
