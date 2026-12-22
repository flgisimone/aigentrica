// The test registry of F150-10 without the network: routes, packument and signatures as npm checks them.
import assert from "node:assert/strict";
import { createPublicKey, verify } from "node:crypto";
import { test } from "node:test";
import { integrityOf, keyEntry, packument, route, signatureOf, tarballUrl, testKey, type Published } from "./fake-registry.ts";

test("route: keys, the packument with the scope's slash escaped or not, tarballs, the rest upstream", () => {
  assert.deepEqual(route("/-/npm/v1/keys"), { kind: "keys" });
  assert.deepEqual(route("/@aigentrica%2fmcp"), { kind: "packument" });
  assert.deepEqual(route("/@aigentrica%2Fmcp?write=true"), { kind: "packument" });
  assert.deepEqual(route("/@aigentrica/mcp/-/mcp-2.14.0.tgz"), { kind: "tarball", version: "2.14.0" });
  assert.deepEqual(route("/zod"), { kind: "upstream" });
  assert.deepEqual(route("/-/npm/v1/attestations/zod@4.0.0"), { kind: "upstream" });
  assert.deepEqual(route("/@aigentrica/mcp/-/mcp-2.14.0-beta.tgz"), { kind: "upstream" });
});

test("signatureOf: verifiable with the key the keys endpoint gives, and only for that name, version and integrity", () => {
  const key = testKey();
  const integrity = integrityOf(Buffer.from("tarball"));
  const { keyid, sig } = signatureOf(key, "2.14.0", integrity);
  const entry = keyEntry(key);
  assert.equal(keyid, entry.keyid);
  const pub = createPublicKey({ key: Buffer.from(entry.key, "base64"), format: "der", type: "spki" });
  const ok = (message: string) => verify("sha256", Buffer.from(message), pub, Buffer.from(sig, "base64"));
  assert.equal(ok(`@aigentrica/mcp@2.14.0:${integrity}`), true);
  assert.equal(ok(`@aigentrica/mcp@2.14.1:${integrity}`), false);
  // Another key with the same id: the signature npm will find invalid.
  const impostor = testKey(key.keyid);
  assert.equal(signatureOf(impostor, "2.14.0", integrity).keyid, key.keyid);
});

test("packument: the manifest of each version with dist, the latest tag and the publication times", () => {
  const key = testKey();
  const p = (version: string): Published => ({
    version,
    manifest: { name: "@aigentrica/mcp", version, bundleDependencies: true },
    tarball: "/nowhere",
    integrity: integrityOf(Buffer.from(version)),
    signature: signatureOf(key, version, integrityOf(Buffer.from(version))),
    publishedAt: `2026-12-2${version.at(-3)}T00:00:00.000Z`,
  });
  const doc = packument([p("2.13.0"), p("2.14.0")], "2.13.0") as { "dist-tags": { latest: string }; versions: Record<string, { bundleDependencies: boolean; dist: { tarball: string } }>; time: Record<string, string> };
  assert.equal(doc["dist-tags"].latest, "2.13.0");
  assert.equal(doc.versions["2.14.0"]!.bundleDependencies, true);
  assert.equal(doc.versions["2.14.0"]!.dist.tarball, tarballUrl("2.14.0"));
  assert.ok(doc.versions["2.14.0"]!.dist.tarball.startsWith("https://registry.npmjs.org/"));
  assert.equal(doc.time["2.14.0"], "2026-12-24T00:00:00.000Z");
});
