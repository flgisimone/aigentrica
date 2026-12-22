// SEC-150-01, SEC-150-09, SEC-150-11: the real npm output for @aigentrica/mcp 2.12.5 (recorded on 2026-12-22 from the public
// registry, fixtures/) is accepted; every alteration npm would not catch is refused.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { extensions, extensionText } from "./der.ts";
import { verifyStaging, type VerifyInput } from "./verify.ts";

const fixtures = join(import.meta.dirname, "fixtures");
const AUDIT = readFileSync(join(fixtures, "audit-2.12.5.json"), "utf8");
const LOCK = readFileSync(join(fixtures, "lock-2.12.5.json"), "utf8");
const INTEGRITY = "sha512-/KKKWdsaL4GN8TvAV/zzH19whr4qfGeY0Hr8ifr8x/Mq15H2meAi19jR252X9KD+dmtcjYXRRetqOhUl8UP0/Q==";
const PUBLISHED = Date.parse("2026-12-21T21:30:05.654Z");
const DAY = 24 * 3_600_000;

/** The shrinkwrap 2.12.5 would have carried: the installed tree with the package as root. */
function shrinkwrapOf(lockText: string): string {
  const lock = JSON.parse(lockText) as { packages: Record<string, unknown> };
  const packages: Record<string, unknown> = { "": { name: "@aigentrica/mcp", version: "2.12.5" } };
  for (const [path, entry] of Object.entries(lock.packages)) if (path !== "node_modules/@aigentrica/mcp") packages[path] = entry;
  return JSON.stringify({ name: "@aigentrica/mcp", version: "2.12.5", lockfileVersion: 3, packages });
}

const base = (over: Partial<VerifyInput> = {}): VerifyInput => ({
  version: "2.12.5",
  integrity: INTEGRITY,
  publishedAt: PUBLISHED,
  auditExitCode: 0,
  auditStdout: AUDIT,
  lockfile: LOCK,
  shrinkwrap: shrinkwrapOf(LOCK),
  now: PUBLISHED + DAY + 60_000,
  waitHours: 24,
  force: false,
  ...over,
});

type Bundle = { predicateType: string; bundle: { dsseEnvelope: { payload: string }; verificationMaterial: { certificate: { rawBytes: string } } } };
type Audit = { invalid: unknown[]; missing: unknown[]; verified: { attestationBundles?: Bundle[] }[] };
const audit = () => JSON.parse(AUDIT) as Audit;
const slsa = (a: Audit) => a.verified[0]!.attestationBundles!.find((b) => b.predicateType.includes("slsa"))!.bundle;

/** The audit with the provenance certificate's bytes changed: same length, so the DER stays readable. */
function withCertificate(from: string, to: string): string {
  assert.equal(from.length, to.length);
  const a = audit();
  const material = slsa(a).verificationMaterial.certificate;
  const der = Buffer.from(material.rawBytes, "base64");
  const text = der.toString("latin1");
  assert.ok(text.includes(from), from);
  material.rawBytes = Buffer.from(text.replaceAll(from, to), "latin1").toString("base64");
  return JSON.stringify(a);
}

/** The audit with the provenance statement changed (npm verified the signature; here only its content counts). */
function withStatement(change: (statement: Record<string, unknown>) => void): string {
  const a = audit();
  const envelope = slsa(a).dsseEnvelope;
  const statement = JSON.parse(Buffer.from(envelope.payload, "base64").toString("utf8")) as Record<string, unknown>;
  change(statement);
  envelope.payload = Buffer.from(JSON.stringify(statement)).toString("base64");
  return JSON.stringify(a);
}

const refused = (input: VerifyInput, retry: boolean, reason: RegExp) => {
  const verdict = verifyStaging(input);
  assert.equal(verdict.ok, false, JSON.stringify(verdict));
  if (verdict.ok) return;
  assert.equal(verdict.retry, retry, verdict.reason);
  assert.match(verdict.reason, reason);
};

test("the real 2.12.5 output is accepted, with commit and transparency log entry", () => {
  const verdict = verifyStaging(base());
  assert.deepEqual(verdict, { ok: true, commit: "de571be1295ca3abd5243e922b38bd81d282f822", logIndex: verdict.ok ? verdict.logIndex : "", integratedTime: verdict.ok ? verdict.integratedTime : 0 });
  assert.ok(verdict.ok && /^\d+$/.test(verdict.logIndex) && verdict.integratedTime <= PUBLISHED);
});

test("SEC-150-01: no provenance, or only one of the two attestations → never accepted, retried later", () => {
  const none = audit();
  delete none.verified[0]!.attestationBundles;
  refused(base({ auditStdout: JSON.stringify(none) }), true, /not served/);
  const one = audit();
  one.verified[0]!.attestationBundles = one.verified[0]!.attestationBundles!.filter((b) => !b.predicateType.includes("slsa"));
  refused(base({ auditStdout: JSON.stringify(one) }), true, /not both/);
  const absent = audit();
  absent.verified = [];
  refused(base({ auditStdout: JSON.stringify(absent) }), true, /not among/);
});

test("SEC-150-01, SEC-150-11: certificate of another repository, workflow, tag or issuer → invalid", () => {
  refused(base({ auditStdout: withCertificate("flgisimone/aigentrica", "flgisimone/aigentricx") }), false, /certificate issued to/);
  refused(base({ auditStdout: withCertificate("workflows/release.yml", "workflows/publish.yml") }), false, /certificate issued to/);
  refused(base({ auditStdout: withCertificate("refs/tags/v2.12.5", "refs/tags/v2.12.4") }), false, /certificate issued to/);
  refused(base({ auditStdout: withCertificate("githubusercontent.com", "githubusercontent.org") }), false, /OIDC issuer/);
  refused(base({ auditStdout: withCertificate("0\x82", "1\x82") }), false, /certificate unreadable/);
});

test("SEC-150-01: provenance predicate of another repository, workflow, ref or builder → invalid", () => {
  type Workflow = { repository: string; path: string; ref: string };
  const workflow = (s: Record<string, unknown>) => (s.predicate as { buildDefinition: { externalParameters: { workflow: Workflow } } }).buildDefinition.externalParameters.workflow;
  refused(base({ auditStdout: withStatement((s) => (workflow(s).repository = "https://github.com/someone/aigentrica")) }), false, /another repository/);
  refused(base({ auditStdout: withStatement((s) => (workflow(s).path = ".github/workflows/other.yml")) }), false, /another workflow/);
  refused(base({ auditStdout: withStatement((s) => (workflow(s).ref = "refs/heads/main")) }), false, /another ref/);
  refused(base({ auditStdout: withStatement((s) => ((s.predicate as { runDetails: { builder: { id: string } } }).runDetails.builder.id = "https://example.test/runner")) }), false, /another builder/);
  refused(base({ auditStdout: withStatement((s) => ((s.subject as { name: string }[])[0]!.name = "pkg:npm/%40aigentrica/mcp@2.12.6")) }), false, /another package/);
  refused(base({ auditStdout: withStatement((s) => ((s.subject as { digest: { sha512: string } }[])[0]!.digest.sha512 = "00")) }), false, /digest differs/);
});

test("SEC-150-09: npm's own verdicts are followed, and an unreadable report is retried", () => {
  refused(base({ auditStdout: JSON.stringify({ ...audit(), invalid: [{ name: "zod" }] }), auditExitCode: 1 }), false, /signature invalid/);
  refused(base({ auditStdout: JSON.stringify({ ...audit(), missing: [{ name: "zod" }] }), auditExitCode: 1 }), false, /signature missing/);
  refused(base({ auditStdout: "npm error network", auditExitCode: 1 }), true, /not JSON/);
  refused(base({ auditExitCode: 1 }), true, /exited with 1/);
  refused(base({ integrity: INTEGRITY.replace("/KKK", "/KKL") }), false, /digest differs/);
});

test("SEC-150-09: the installed tree must be the shrinkwrap's, nothing more, nothing less", () => {
  refused(base({ shrinkwrap: undefined }), false, /without npm-shrinkwrap/);
  const lock = JSON.parse(LOCK) as { packages: Record<string, { version: string; integrity: string; resolved?: string }> };
  const shrinkwrap = shrinkwrapOf(LOCK);
  const changed = structuredClone(lock);
  changed.packages["node_modules/zod"]!.version = "4.6.8";
  refused(base({ lockfile: JSON.stringify(changed), shrinkwrap }), false, /differs from the shrinkwrap/);
  const extra = structuredClone(lock);
  extra.packages["node_modules/left-pad"] = { version: "1.3.0", integrity: INTEGRITY };
  refused(base({ lockfile: JSON.stringify(extra), shrinkwrap }), false, /differs from the shrinkwrap/);
  const elsewhere = structuredClone(lock);
  elsewhere.packages["node_modules/zod"]!.resolved = "https://evil.test/zod.tgz";
  refused(base({ lockfile: JSON.stringify(elsewhere), shrinkwrap: shrinkwrapOf(JSON.stringify(elsewhere)) }), false, /outside the registry/);
  const other = structuredClone(lock);
  other.packages["node_modules/@aigentrica/mcp"]!.integrity = INTEGRITY.replace("/KKK", "/KKL");
  refused(base({ lockfile: JSON.stringify(other) }), false, /registry's integrity/);
  // Development and other-platform optional packages of the shrinkwrap are not installed, rightly.
  const withDev = JSON.parse(shrinkwrap) as { packages: Record<string, unknown> };
  withDev.packages["node_modules/typescript"] = { version: "6.0.3", integrity: INTEGRITY, dev: true };
  withDev.packages["node_modules/fsevents"] = { version: "2.3.3", integrity: INTEGRITY, optional: true };
  assert.equal(verifyStaging(base({ shrinkwrap: JSON.stringify(withDev) })).ok, true);
});

test("SEC-150-05: within the wait it is retried later; «Update now» skips the wait and nothing else", () => {
  refused(base({ now: PUBLISHED + DAY - 60_000 }), true, /less than 24 h/);
  refused(base({ now: PUBLISHED + 30 * DAY, waitHours: 24 * 31 }), true, /less than 744 h/);
  assert.equal(verifyStaging(base({ now: PUBLISHED + 60_000, force: true })).ok, true);
  refused(base({ now: PUBLISHED + 60_000, force: true, shrinkwrap: undefined }), false, /shrinkwrap/);
});

test("der: the Fulcio extensions of the real certificate, and malformed DER refused", () => {
  const der = Buffer.from(slsa(audit()).verificationMaterial.certificate.rawBytes, "base64");
  const ext = extensions(der);
  assert.equal(extensionText(ext.get("1.3.6.1.4.1.57264.1.8")!), "https://token.actions.githubusercontent.com");
  assert.equal(extensionText(ext.get("1.3.6.1.4.1.57264.1.12")!), "https://github.com/flgisimone/aigentrica");
  assert.equal(extensionText(ext.get("1.3.6.1.4.1.57264.1.14")!), "refs/tags/v2.12.5");
  assert.throws(() => extensions(der.subarray(0, der.length - 1)), /DER/);
  assert.throws(() => extensions(Buffer.from([0x30, 0x84, 0xff, 0xff, 0xff, 0xff])), /DER/);
  assert.throws(() => extensions(Buffer.from([0x30])), /DER/);
});
