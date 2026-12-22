// Which version the launcher may install (SEC-150-03, SEC-150-05): pure functions over the registry's packument, which is
// external data and is read field by field with checks.
import { MIN_VERSION, SEMVER } from "./contract.ts";

const parse = (version: string) => SEMVER.exec(version)?.slice(1, 4).map(Number);

export const isVersion = (value: unknown): value is string => typeof value === "string" && SEMVER.test(value);

/** Negative, zero or positive as a is older, equal or newer than b; both must be x.y.z. */
export function compareVersions(a: string, b: string): number {
  const x = parse(a);
  const y = parse(b);
  if (!x || !y) throw new Error(`not a version: ${!x ? a : b}`);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i]! - y[i]!;
  return 0;
}

export const highest = (versions: Iterable<string>) => [...versions].filter(isVersion).sort(compareVersions).at(-1);

export interface Candidate {
  version: string;
  /** The registry's `dist.integrity` for the tarball, checked again after npm installed it (SEC-150-09 step 4). */
  integrity: string;
  /** The registry's publication time; the provenance's time is added by verify (SEC-150-05). */
  publishedAt: number;
}

export interface ChooseInput {
  packument: unknown;
  /** The version in use, if any. */
  current: string | undefined;
  installed: readonly string[];
  invalid: readonly string[];
  now: number;
  waitHours: number;
  /** «Update now»: skips the wait, never the other rules. */
  force: boolean;
}

export type Choice = { candidate: Candidate; latest: string } | { none: string; latest?: string };

const record = (value: unknown) => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined);

/**
 * The `latest` dist-tag, only if it is x.y.z, at least MIN_VERSION, strictly newer than the version in use and than every
 * installed one, never marked invalid, not deprecated, with an sha512 integrity and published at least `waitHours` ago.
 */
export function chooseCandidate(input: ChooseInput): Choice {
  const doc = record(input.packument);
  const latest = record(doc?.["dist-tags"])?.latest;
  if (!isVersion(latest)) return { none: "no x.y.z latest version" };
  const known = [input.current, ...input.installed].filter(isVersion);
  if (compareVersions(latest, MIN_VERSION) < 0) return { none: `latest ${latest} is below ${MIN_VERSION}`, latest };
  if (known.some((version) => compareVersions(latest, version) <= 0)) return { none: "up to date", latest };
  if (input.invalid.includes(latest)) return { none: `${latest} failed verification before`, latest };
  const entry = record(record(doc?.versions)?.[latest]);
  if (!entry) return { none: `${latest} missing from the packument`, latest };
  if (entry.deprecated !== undefined) return { none: `${latest} is deprecated`, latest };
  const integrity = record(entry.dist)?.integrity;
  if (typeof integrity !== "string" || !/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity)) return { none: `${latest} has no sha512 integrity`, latest };
  const time = record(doc?.time)?.[latest];
  const publishedAt = typeof time === "string" ? Date.parse(time) : NaN;
  if (!Number.isFinite(publishedAt)) return { none: `${latest} has no publication time`, latest };
  if (!input.force && input.now < publishedAt + input.waitHours * 3_600_000) return { none: `${latest} is newer than the ${input.waitHours} h wait`, latest };
  return { candidate: { version: latest, integrity, publishedAt }, latest };
}

/** The version in use is deprecated on the registry: the state and doctor say so (SEC-150-05). */
export function deprecated(packument: unknown, version: string): boolean {
  return record(record(record(packument)?.versions)?.[version])?.deprecated !== undefined;
}
