// The body of an approved write as the page sends it to /api/github/prepare (F142-05): one place for every dialog, so
// the shapes stay those of the server's closed list (writes.ts `Operation`, strict objects). writes.test.ts parses
// what this returns for every operation the panel offers. Then the end of a write, in words.
import type { Texts } from "../texts/en.ts";

/** The ids an operation names (writes.ts, `Operation`): a task, a phase, a finding or nothing (O6). */
export type WriteArgs = { task: string } | { phase: string } | { source: string; finding: string } | Record<string, never>;

/**
 * F142-10: O6 takes no argument; the phase inspector offers it next to O7–O9 with the phase, and the server refused it
 * as an unknown operation (real test, 2026-12-20). `extra` is the field O2 and O3 ask for.
 */
export function operation(op: string, args: WriteArgs, extra: Record<string, string> = {}) {
  return { op, ...(op === "O6" ? {} : args), ...extra };
}

/** The answer of a POST (api.ts): status 0 when the session does not answer. */
export interface Reply {
  status: number;
  json: unknown;
  text: string;
}
/** What approve returns (writes.ts): how many calls were made and, if one failed, GitHub's answer. */
export interface Executed {
  done: number;
  total: number;
  failed?: { status: number; permissions: string | null; public?: true };
}
/** The end of a write in words; `server` when the text is the server's, in the server's language. */
export interface Outcome {
  text: string;
  detail: string;
  failed: boolean;
  server: boolean;
}

/** Refused before anything was written: the server's reason, or no answer. */
export const refusal = (reply: Reply, texts: Texts): Outcome => ({ text: (reply.status !== 0 && reply.text) || texts.noResponse, detail: "", failed: true, server: reply.status !== 0 });

/** An approved write that ran, whole or in part. */
export function outcome({ done, total, failed }: Executed, texts: Texts): Outcome {
  if (!failed) return { text: texts.gh.written(done, total), detail: "", failed: false, server: false };
  const text = failed.public ? texts.gh.public : failed.status === 0 ? texts.gh.noAnswer : texts.gh.failed(done, total, failed.status);
  return { text, detail: failed.permissions ? texts.gh.permissions(failed.permissions) : "", failed: true, server: false };
}
