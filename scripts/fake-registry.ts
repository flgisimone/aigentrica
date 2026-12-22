// The test registry of F150-10 (scripts/prova-aggiornamento.ts), on 127.0.0.1 only: it serves @aigentrica/mcp versions
// built from the local release tarball, signed with a test key, and passes every other path (the bundled dependencies'
// packuments and attestations, which npm audit signatures checks again) to registry.npmjs.org. Its keys endpoint gives the
// registry's real keys plus the test one, so npm verifies the real signatures of the dependencies and the test signature
// of our package. Nothing is sent upstream but npm's own GET path and Accept header: no token, no session, no body.
import { createHash, generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export const NPMJS = "https://registry.npmjs.org";
export const PACKAGE = "@aigentrica/mcp";

export interface TestKey {
  keyid: string;
  privateKey: KeyObject;
  /** SPKI DER, base64, as the registry's keys endpoint gives it. */
  publicKey: string;
}

/** A new ECDSA P-256 key, the kind npm's registry signs with; `keyid` to impersonate another key's id. */
export function testKey(keyid?: string): TestKey {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const der = publicKey.export({ type: "spki", format: "der" });
  return { keyid: keyid ?? `SHA256:${createHash("sha256").update(der).digest("base64").replace(/=+$/, "")}`, privateKey, publicKey: der.toString("base64") };
}

export const keyEntry = (key: TestKey) => ({ expires: null, keyid: key.keyid, keytype: "ecdsa-sha2-nistp256", scheme: "ecdsa-sha2-nistp256", key: key.publicKey });

/** The registry signature npm checks: ECDSA over `name@version:integrity`. */
export const signatureOf = (key: TestKey, version: string, integrity: string) => ({
  keyid: key.keyid,
  sig: sign("sha256", Buffer.from(`${PACKAGE}@${version}:${integrity}`), key.privateKey).toString("base64"),
});

export const integrityOf = (data: Buffer) => `sha512-${createHash("sha512").update(data).digest("base64")}`;

export interface Published {
  version: string;
  /** The package.json inside the tarball: npm reads bundleDependencies and the rest from the packument. */
  manifest: Record<string, unknown>;
  tarball: string;
  /** dist.integrity as served: a wrong one is a test case. */
  integrity: string;
  signature: { keyid: string; sig: string };
  publishedAt: string;
}

/**
 * The tarball URL is the public registry's, as in a real packument: npm's replace-registry-host (default «npmjs») sends
 * the request to the configured registry, and the lockfile keeps registry.npmjs.org, which the launcher's tree check
 * requires.
 */
export const tarballUrl = (version: string) => `${NPMJS}/${PACKAGE}/-/mcp-${version}.tgz`;

export function packument(published: readonly Published[], latest: string | undefined): Record<string, unknown> {
  const versions: Record<string, unknown> = {};
  const time: Record<string, string> = {};
  for (const p of published) {
    versions[p.version] = { ...p.manifest, _id: `${PACKAGE}@${p.version}`, dist: { tarball: tarballUrl(p.version), integrity: p.integrity, signatures: [p.signature] } };
    time[p.version] = p.publishedAt;
  }
  const times = Object.values(time).sort();
  return { _id: PACKAGE, name: PACKAGE, "dist-tags": latest ? { latest } : {}, versions, time: { created: times[0], modified: times.at(-1), ...time } };
}

export type Route = { kind: "keys" } | { kind: "packument" } | { kind: "tarball"; version: string } | { kind: "upstream" };

/** What a GET path asks for; npm writes the scope's slash as %2f, the launcher too. */
export function route(url: string): Route {
  const path = decodeURIComponent(url.split("?")[0]!);
  if (path === "/-/npm/v1/keys") return { kind: "keys" };
  if (path === `/${PACKAGE}`) return { kind: "packument" };
  const tarball = new RegExp(`^/${PACKAGE}/-/mcp-(\\d{1,6}\\.\\d{1,6}\\.\\d{1,6})\\.tgz$`).exec(path);
  if (tarball) return { kind: "tarball", version: tarball[1]! };
  return { kind: "upstream" };
}

export class FakeRegistry {
  readonly published = new Map<string, Published>();
  latest: string | undefined;
  /** The paths asked, in order, with what answered them (the evidence of what left the computer). */
  readonly requests: { path: string; kind: Route["kind"]; status: number }[] = [];
  private readonly key: TestKey;
  private readonly cache = new Map<string, { status: number; type: string; body: Buffer }>();
  private upstreamKeys: unknown[] = [];
  private server: Server | undefined;

  constructor(key: TestKey) {
    this.key = key;
  }

  publish(p: Published, latest = true): void {
    this.published.set(p.version, p);
    if (latest) this.latest = p.version;
  }

  /** Starts on a free port of 127.0.0.1 and gives the URL for AIGENTRICA_REGISTRY_URL (with the final slash). */
  async start(): Promise<string> {
    const keys = (await (await fetch(`${NPMJS}/-/npm/v1/keys`)).json()) as { keys?: unknown[] };
    this.upstreamKeys = keys.keys ?? [];
    this.server = createServer((req, res) => void this.answer(req, res));
    await new Promise<void>((resolve) => this.server!.listen(0, "127.0.0.1", resolve));
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/`;
  }

  stop(): Promise<void> {
    return new Promise((resolve) => (this.server ? this.server.close(() => resolve()) : resolve()));
  }

  private async answer(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = req.url ?? "/";
    const r = route(url);
    const send = (status: number, type: string, body: Buffer | string) => {
      this.requests.push({ path: url.split("?")[0]!, kind: r.kind, status });
      res.writeHead(status, { "content-type": type });
      res.end(body);
    };
    if (req.method !== "GET") return send(405, "text/plain", "GET only");
    if (r.kind === "keys") return send(200, "application/json", JSON.stringify({ keys: [...this.upstreamKeys, keyEntry(this.key)] }));
    if (r.kind === "packument") return send(200, "application/json", JSON.stringify(packument([...this.published.values()], this.latest)));
    if (r.kind === "tarball") {
      const p = this.published.get(r.version);
      return p ? send(200, "application/octet-stream", readFileSync(p.tarball)) : send(404, "text/plain", "not found");
    }
    const accept = typeof req.headers.accept === "string" ? req.headers.accept : "application/json";
    const cached = `${accept} ${url}`;
    let hit = this.cache.get(cached);
    if (!hit) {
      try {
        const upstream = await fetch(`${NPMJS}${url}`, { headers: { accept }, signal: AbortSignal.timeout(30_000) });
        hit = { status: upstream.status, type: upstream.headers.get("content-type") ?? "application/octet-stream", body: Buffer.from(await upstream.arrayBuffer()) };
        if (upstream.ok) this.cache.set(cached, hit);
      } catch {
        hit = { status: 502, type: "text/plain", body: Buffer.from("upstream not reachable") };
      }
    }
    send(hit.status, hit.type, hit.body);
  }
}
