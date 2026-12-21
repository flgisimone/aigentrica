// The body of an approved write as the page sends it to /api/github/prepare (F142-05): one place for every dialog, so
// the shapes stay those of the server's closed list (writes.ts `Operation`, strict objects). writes.test.ts parses
// what this returns for every operation the panel offers.

/** The ids an operation names (writes.ts, `Operation`): a task, a phase, a finding or nothing (O6). */
export type WriteArgs = { task: string } | { phase: string } | { source: string; finding: string } | Record<string, never>;

/**
 * F142-10: O6 takes no argument; the phase inspector offers it next to O7–O9 with the phase, and the server refused it
 * as an unknown operation (real test, 2026-12-20). `extra` is the field O2 and O3 ask for.
 */
export function operation(op: string, args: WriteArgs, extra: Record<string, string> = {}) {
  return { op, ...(op === "O6" ? {} : args), ...extra };
}
