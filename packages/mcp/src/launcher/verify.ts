// The single verification of a downloaded version (SEC-150-09), over what npm left in the staging folder: the output of
// `npm audit signatures --json --include-attestations`, the hidden lockfile and the list of staging/node_modules. npm
// has already checked the registry signatures, the Fulcio chain and the transparency log of each bundle; this adds what
// npm does not check (SEC-150-01): that both attestations are there, the certificate's identity, the provenance predicate
// and the dependency tree, which since F150-07 travels bundled inside the attested tarball (ADR D5). Every doubt stops: `retry` for what may come right by itself at the next cycle (network, an
// attestation not served yet, the wait), `invalid` for wrong content, which is never tried again.
import { createHash, X509Certificate } from "node:crypto";
import { PACKAGE, PUBLISH_PREDICATE, REGISTRY, RELEASE, SLSA_PREDICATE } from "./contract.ts";
import { extensions, extensionText } from "./der.ts";

export interface VerifyInput {
  version: string;
  /** dist.integrity of the packument. */
  integrity: string;
  /** Publication time of the packument (ms). */
  publishedAt: number;
  auditExitCode: number;
  auditStdout: string;
  /** staging/node_modules/.package-lock.json */
  lockfile: string;
  /** The names in staging/node_modules, scoped ones as scope/name; undefined if it cannot be read. */
  modules: string[] | undefined;
  now: number;
  waitHours: number;
  force: boolean;
}

export interface Provenance {
  commit: string;
  logIndex: string;
  /** Time the provenance entered the transparency log (ms). */
  integratedTime: number;
}

export type Verdict = ({ ok: true } & Provenance) | { ok: false; retry: boolean; reason: string };

class Stop extends Error {
  readonly retry: boolean;
  constructor(retry: boolean, message: string) {
    super(message);
    this.retry = retry;
  }
}
const invalid = (reason: string) => new Stop(false, reason);
const later = (reason: string) => new Stop(true, reason);

const record = (value: unknown) => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined);
const at = (value: unknown, ...path: (string | number)[]): unknown => path.reduce<unknown>((node, key) => (typeof key === "number" ? (Array.isArray(node) ? node[key] : undefined) : record(node)?.[key]), value);
const text = (value: unknown, what: string) => {
  if (typeof value !== "string" || value === "") throw invalid(`${what} missing`);
  return value;
};

function json(raw: string, what: string, retry: boolean): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    throw new Stop(retry, `${what} is not JSON`);
  }
}

const sha512Hex = (integrity: string) => {
  const match = /^sha512-([A-Za-z0-9+/]{86}==)$/.exec(integrity);
  if (!match) throw invalid("integrity is not sha512");
  return Buffer.from(match[1]!, "base64").toString("hex");
};

export const tagRef = (version: string) => `refs/tags/v${version}`;
export const signerUri = (version: string) => `${RELEASE.repository}/${RELEASE.workflowPath}@${tagRef(version)}`;

/** The in-toto statement of a bundle: subject equal to this version and to the integrity npm installed. */
function statement(bundle: unknown, version: string, digest: string): Record<string, unknown> {
  const payload = text(at(bundle, "dsseEnvelope", "payload"), "DSSE payload");
  const parsed = record(json(Buffer.from(payload, "base64").toString("utf8"), "statement", false));
  if (!parsed) throw invalid("statement is not an object");
  const subjects = parsed.subject;
  if (!Array.isArray(subjects) || subjects.length !== 1) throw invalid("statement must have one subject");
  if (at(subjects, 0, "name") !== `pkg:npm/${encodeURIComponent("@aigentrica")}/mcp@${version}`) throw invalid("statement subject is another package");
  if (at(subjects, 0, "digest", "sha512") !== digest) throw invalid("statement digest differs from the integrity");
  return parsed;
}

/** SEC-150-01 and SEC-150-11: the certificate of the provenance bundle was issued to the release workflow at this tag. */
function checkCertificate(bundle: unknown, version: string): void {
  const raw = at(bundle, "verificationMaterial", "certificate", "rawBytes") ?? at(bundle, "verificationMaterial", "x509CertificateChain", "certificates", 0, "rawBytes");
  const der = Buffer.from(text(raw, "provenance certificate"), "base64");
  let san: string | undefined;
  let ext: Map<string, Buffer>;
  try {
    san = new X509Certificate(der).subjectAltName;
    ext = extensions(der);
  } catch (error) {
    throw invalid(`certificate unreadable: ${(error as Error).message}`);
  }
  if (san !== `URI:${signerUri(version)}`) throw invalid(`certificate issued to ${san ?? "nobody"}`);
  const fulcio = (n: number) => {
    const value = ext.get(`1.3.6.1.4.1.57264.1.${n}`);
    if (!value) throw invalid(`certificate without Fulcio extension 1.${n}`);
    return extensionText(value);
  };
  if (fulcio(8) !== RELEASE.issuer) throw invalid("certificate from another OIDC issuer");
  if (fulcio(12) !== RELEASE.repository) throw invalid("certificate from another repository");
  if (fulcio(14) !== tagRef(version)) throw invalid("certificate from another ref");
}

/** SEC-150-01: the SLSA predicate names the same repository, workflow, tag and the hosted builder. */
function checkPredicate(slsa: Record<string, unknown>, version: string): string {
  const workflow = at(slsa, "predicate", "buildDefinition", "externalParameters", "workflow");
  if (at(workflow, "repository") !== RELEASE.repository) throw invalid("provenance from another repository");
  if (at(workflow, "path") !== RELEASE.workflowPath) throw invalid("provenance from another workflow");
  if (at(workflow, "ref") !== tagRef(version)) throw invalid("provenance from another ref");
  if (at(slsa, "predicate", "runDetails", "builder", "id") !== RELEASE.builder) throw invalid("provenance from another builder");
  const commit = text(at(slsa, "predicate", "buildDefinition", "resolvedDependencies", 0, "digest", "gitCommit"), "provenance commit");
  if (!/^[0-9a-f]{40}$/.test(commit)) throw invalid("provenance commit is not a git sha");
  return commit;
}

/**
 * Step 3: npm verified the registry signature of every installed package: none in `invalid` nor in `missing`, exit 0.
 * npm lists in `verified` only the packages with attestations, so the report's `verified` is returned for step 4.
 */
function checkSignatures(input: VerifyInput): unknown[] {
  const out = record(json(input.auditStdout, "npm audit signatures output", true));
  if (!out) throw later("npm audit signatures gave no report");
  const invalidList = out.invalid;
  const missing = out.missing;
  if (!Array.isArray(invalidList) || !Array.isArray(missing) || !Array.isArray(out.verified)) throw later("npm audit signatures report has an unknown shape");
  if (invalidList.length > 0) throw invalid(`registry signature invalid for ${invalidList.length} packages`);
  if (missing.length > 0) throw invalid(`registry signature missing for ${missing.length} packages`);
  if (input.auditExitCode !== 0) throw later(`npm audit signatures exited with ${input.auditExitCode}`);
  return out.verified;
}

/** Steps 3-4: our package is among the verified ones, which means with attestations; its report entry. */
function ownEntry(input: VerifyInput): unknown {
  const entries = checkSignatures(input).filter((entry) => at(entry, "name") === PACKAGE);
  if (entries.length !== 1 || at(entries[0], "version") !== input.version) throw later(`${PACKAGE}@${input.version} not among the verified packages`);
  return entries[0];
}

/** Steps 3-5: the audit passed and our package carries both attestations with the release identity. */
function checkAudit(input: VerifyInput, digest: string): Provenance {
  const bundles = at(ownEntry(input), "attestationBundles");
  if (!Array.isArray(bundles)) throw later("attestations not served yet");
  const of = (type: string) => bundles.filter((b) => at(b, "predicateType") === type).map((b) => at(b, "bundle"));
  const publish = of(PUBLISH_PREDICATE);
  const slsa = of(SLSA_PREDICATE);
  if (publish.length !== 1 || slsa.length !== 1) throw later("publish and provenance attestations not both served");
  statement(publish[0], input.version, digest);
  const provenance = statement(slsa[0], input.version, digest);
  if (provenance.predicateType !== SLSA_PREDICATE) throw invalid("provenance statement of another type");
  checkCertificate(slsa[0], input.version);
  const commit = checkPredicate(provenance, input.version);
  const logIndex = at(slsa[0], "verificationMaterial", "tlogEntries", 0, "logIndex");
  const integrated = Number(at(slsa[0], "verificationMaterial", "tlogEntries", 0, "integratedTime"));
  if (typeof logIndex !== "string" || !/^\d{1,20}$/.test(logIndex) || !Number.isSafeInteger(integrated)) throw invalid("provenance without a transparency log entry");
  return { commit, logIndex, integratedTime: integrated * 1000 };
}

const OWN = `node_modules/${PACKAGE}`;
const INSIDE = `${OWN}/node_modules/`;
/** What npm leaves in staging/node_modules when it installs only the package. */
const MODULES = new Set([".bin", ".package-lock.json", PACKAGE]);

/**
 * Step 6 (ADR D5, F150-07): npm took from the registry only the package, whose integrity the provenance attests; every
 * other package came bundled inside that tarball. Anything else is a package outside the attested digest.
 */
function checkTree(input: VerifyInput): void {
  const lock = json(input.lockfile, "lockfile", false);
  const packages = record(at(lock, "packages"));
  if (!packages) throw invalid("lockfile has no packages");
  const ownEntry = packages[OWN];
  if (at(ownEntry, "version") !== input.version || at(ownEntry, "integrity") !== input.integrity) throw invalid("installed package differs from the registry's integrity");
  const resolved = at(ownEntry, "resolved");
  if (at(ownEntry, "link") === true || typeof resolved !== "string" || !resolved.startsWith(REGISTRY)) throw invalid(`${PACKAGE} not from the registry`);
  const outside: string[] = [];
  for (const [path, entry] of Object.entries(packages)) {
    if (path === "" || path === OWN) continue;
    if (!path.startsWith(INSIDE) || at(entry, "inBundle") !== true || at(entry, "link") === true) outside.push(path);
  }
  if (outside.length > 0) throw invalid(`packages not bundled in ${PACKAGE}: ${outside.slice(0, 3).join(", ")}`);
  if (input.modules === undefined) throw invalid("staging node_modules not readable");
  const extra = input.modules.filter((name) => !MODULES.has(name));
  if (extra.length > 0) throw invalid(`unexpected in staging node_modules: ${extra.slice(0, 3).join(", ")}`);
}

export function verifyStaging(input: VerifyInput): Verdict {
  try {
    const digest = sha512Hex(input.integrity);
    const provenance = checkAudit(input, digest);
    const since = Math.max(provenance.integratedTime, input.publishedAt);
    if (!input.force && input.now < since + input.waitHours * 3_600_000) throw later(`published less than ${input.waitHours} h ago`);
    checkTree(input);
    return { ok: true, ...provenance };
  } catch (error) {
    if (error instanceof Stop) return { ok: false, retry: error.retry, reason: error.message };
    return { ok: false, retry: false, reason: `unexpected: ${(error as Error).message}` };
  }
}

/**
 * Only for the end-to-end test of F150-10 (scripts/prova-aggiornamento.ts), passed as CycleOptions.verify, which no
 * configuration, flag or environment variable reaches: verifyStaging without the attestations, whose Fulcio certificate a
 * registry on 127.0.0.1 cannot have. Registry signatures (with the test registry's key) and the tree are checked as in
 * verifyStaging; without attestations npm does not list the package in `verified`, so its signature counts as checked by
 * being in neither `invalid` nor `missing`. The attestation checks are proved on the real 2.12.5 data in verify.test.ts.
 */
export function verifyWithoutProvenance(input: VerifyInput): Verdict {
  try {
    sha512Hex(input.integrity);
    checkSignatures(input);
    checkTree(input);
    return { ok: true, commit: "0".repeat(40), logIndex: "0", integratedTime: input.publishedAt };
  } catch (error) {
    if (error instanceof Stop) return { ok: false, retry: error.retry, reason: error.message };
    return { ok: false, retry: false, reason: `unexpected: ${(error as Error).message}` };
  }
}

/** The sha512 integrity of a buffer, in npm's format (for the tests and the start check). */
export const integrityOf = (data: Buffer) => `sha512-${createHash("sha512").update(data).digest("base64")}`;
