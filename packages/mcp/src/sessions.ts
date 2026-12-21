// Session files of the single panel (F140-04): ~/.aigentrica/sessions/<projectKey>-<session>.json, one per running MCP
// server, so the panel knows which sessions are alive without talking to them. The server writes it at startup, writes it
// again every 60 seconds and deletes it when it closes. Alive means pid alive and file touched in the last 3 minutes: a
// pid reused after a crash does not keep a dead session alive (F140-A-04). The real path is inside only while the folder
// is not in the registry, for «Add to the registry» in the page (§2.6, F140-A-02). Contract: aigentrica-state
// docs/f140-pannello-per-progetto.md §2.4.
import { lstatSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { z } from "zod";
import { KEY, projectKey, SESSION } from "./history.ts";
import { pidAlive, safeDir, writePrivate } from "./local-files.ts";
import { dataDir, defaultName, MAX_NAME, NAME, readRegistry } from "./projects.ts";
import { VERSION } from "./prompt.ts";

/** The versions of session files this package reads (F138-S8); panel.json lists them in `contracts`. */
export const SESSION_VERSIONS = [1] as const;
export const HEARTBEAT_MS = 60_000;
export const ALIVE_MS = 3 * 60_000;
const MAX_SESSION_FILE_BYTES = 10_000;

export const sessionsDir = (home = homedir()) => join(dataDir(home), "sessions");

const SessionSchema = z.strictObject({
  version: z.literal(1),
  packageVersion: z.string().max(50),
  session: z.string().regex(SESSION),
  project: z.string().regex(KEY),
  pid: z.number().int().positive(),
  startedAt: z.iso.datetime(),
  name: z.string().min(1).max(MAX_NAME).regex(NAME),
  root: z.string().min(1).max(4096).optional(),
});
export type SessionFile = z.infer<typeof SessionSchema>;

/**
 * Writes this session's file and keeps it alive; gives the function that stops the heartbeat and deletes the file. Null
 * (nothing written) if the folder is not safe or the write fails: the session goes on without the single panel.
 */
export function startSession(root: string, session: string, home = homedir(), now = new Date(), every = HEARTBEAT_MS): (() => void) | null {
  const dir = sessionsDir(home);
  const project = projectKey(root);
  const name = `${project}-${session}.json`;
  const base = { version: 1 as const, packageVersion: VERSION, session, project, pid: process.pid, startedAt: now.toISOString(), name: defaultName(root, project) };
  // Writing it again, not only touching it, also brings back a file deleted by mistake. The registry is read at every
  // write, so the path leaves the file at the next beat once the folder is registered (F140-PRIV-08-01). An unreadable
  // registry counts as «not registered»: the page can still offer to register the folder.
  const write = () => {
    const registry = readRegistry(home);
    const registered = "projects" in registry && registry.projects.some((p) => p.id === project);
    const file: SessionFile = { ...base, ...(registered ? {} : { root }) };
    writePrivate(dir, name, `${JSON.stringify(file)}\n`);
  };
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (!safeDir(dir)) return null;
    write();
  } catch {
    return null;
  }
  const beat = setInterval(() => {
    try {
      write();
    } catch {
      // A failed beat is tried again at the next one; after 3 minutes the panel counts the session as ended.
    }
  }, every);
  beat.unref();
  return () => {
    clearInterval(beat);
    rmSync(join(dir, name), { force: true });
  };
}

/** The files in sessions/ that are regular files of this user and not too big, with their JSON and last change. */
function sessionFiles(home: string): { path: string; mtime: number; raw: unknown }[] {
  const dir = sessionsDir(home);
  let names: string[];
  try {
    if (!safeDir(dir)) return [];
    names = readdirSync(dir).filter((n) => n.endsWith(".json"));
  } catch {
    return [];
  }
  const files: { path: string; mtime: number; raw: unknown }[] = [];
  for (const name of names) {
    const path = join(dir, name);
    try {
      const stat = lstatSync(path);
      if (!stat.isFile() || (process.platform !== "win32" && stat.uid !== process.getuid?.()) || stat.size > MAX_SESSION_FILE_BYTES) continue;
      files.push({ path, mtime: stat.mtimeMs, raw: JSON.parse(readFileSync(path, "utf8")) });
    } catch {
      continue;
    }
  }
  return files;
}

/**
 * The live sessions. A file is read only if it is a regular file of this user; one of an unknown version is ignored and
 * left where it is (§2.3). With `clean` the files of version 1 that are invalid or of ended sessions are deleted (F138-P6).
 */
export function liveSessions(home = homedir(), now = Date.now(), clean = false): SessionFile[] {
  const live: SessionFile[] = [];
  for (const { path, mtime, raw } of sessionFiles(home)) {
    if ((raw as { version?: unknown } | null)?.version !== 1) continue;
    const parsed = SessionSchema.safeParse(raw);
    const ok = parsed.success && basename(path) === `${parsed.data.project}-${parsed.data.session}.json` && pidAlive(parsed.data.pid) && now - mtime < ALIVE_MS;
    if (ok) live.push(parsed.data);
    else if (clean) rmSync(path, { force: true });
  }
  return live;
}

/** A package version as the page may show it: no control characters, nothing that is not a version. */
export const PACKAGE_VERSION = /^[0-9A-Za-z.+-]{1,50}$/;

/**
 * F140-07: the package versions of the sessions whose file has a format this package does not read, touched in the last 3
 * minutes. Only the envelope is read (§2.3): the rest of an unknown format means nothing here.
 */
export function otherSessions(home = homedir(), now = Date.now()): string[] {
  const versions = new Set<string>();
  for (const { mtime, raw } of sessionFiles(home)) {
    const { version, packageVersion } = (raw ?? {}) as { version?: unknown; packageVersion?: unknown };
    if (version === 1 || !Number.isInteger(version) || typeof packageVersion !== "string" || !PACKAGE_VERSION.test(packageVersion)) continue;
    if (now - mtime < ALIVE_MS) versions.add(packageVersion);
  }
  return [...versions].sort();
}
