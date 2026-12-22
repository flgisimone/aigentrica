// The launcher's constants (F150-06). The launcher is copied alone into ~/.aigentrica/launcher/app, so every file of this
// folder imports only node:* and its siblings (launcher.test.ts checks it). The identity a release must carry is here, in
// the code, never read from configuration, the environment or the package (SEC-150-01).

/** Raised when the launcher's protocol with the package changes; a package declares the lowest one it needs (ADR D7). */
export const LAUNCHER_CONTRACT = 1;

export const PACKAGE = "@aigentrica/mcp";
export const REGISTRY = "https://registry.npmjs.org/";
/** Only x.y.z, no prerelease nor build (SEC-150-03), as update.ts has always accepted. */
export const SEMVER = /^(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/;
/**
 * The first release published with the launcher and its dependencies bundled (ADR D5, F150-07): nothing older is ever
 * installed by the launcher (SEC-150-03). ponytail: set to the planned F150-12 minor; to move if that release gets
 * another number.
 */
export const MIN_VERSION = "2.13.0";

/** The first npm whose `audit signatures` has --include-attestations: without it no version can be verified (SEC-150-13). Node 24.15 and 26 carry it, Node 22 does not. */
export const MIN_NPM = "11.12.0";
/** `inactive` of update.json for an older npm: readers recognise it with OLD_NPM. */
export const oldNpmReason = (version: string) => `npm ${version} is older than ${MIN_NPM}, which the verification needs (Node 24.15 or newer carries it)`;
export const OLD_NPM = /^npm \S+ is older than /;

export const RELEASE = {
  repository: "https://github.com/flgisimone/aigentrica",
  workflowPath: ".github/workflows/release.yml",
  issuer: "https://token.actions.githubusercontent.com",
  builder: "https://github.com/actions/runner/github-hosted",
} as const;
export const PUBLISH_PREDICATE = "https://github.com/npm/attestation/tree/main/specs/publish/v0.1";
export const SLSA_PREDICATE = "https://slsa.dev/provenance/v1";

const HOUR = 3_600_000;
/** One registry check every 6 hours per computer (ADR D6, PRIV-150-04). */
export const CHECK_EVERY_MS = 6 * HOUR;
/** The wait after publication chosen in F150-05: 24 hours, configurable only upwards, skipped only by «Update now». */
export const WAIT_HOURS = 24;
export const MAX_WAIT_HOURS = 720;
/** How often a launcher rereads update.json for a version another session installed (ADR D6). */
export const REREAD_MS = 60_000;
export const PREPARE_TIMEOUT_MS = 15_000;
/** A start over the time limit may be a slow computer: only this many make a version invalid (SEC-150-14). */
export const MAX_SLOW_STARTS = 3;
export const ROLLBACK_WINDOW_MS = 60_000;
/** A prepared child waiting longer than this for a quiet moment is closed and prepared again later (ADR D2). */
export const READY_MAX_MS = 10 * 60_000;
export const STOP_GRACE_MS = 5_000;

/** Set in the child's environment: the server knows a launcher runs it and leaves the registry to it. */
export const LAUNCHER_ENV = "AIGENTRICA_LAUNCHER";

/** The launcher's own flags, taken out before the arguments reach the server. */
export const NO_AUTO_UPDATE = "--no-auto-update";
export const NO_UPDATE_CHECK = "--no-update-check";
