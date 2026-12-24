// F158-05: the requests to open a project, one for each project, the newest first (UX-158-04). They stay until they are
// used or closed, unlike the short notices of toaster.tsx.

export interface OpenRequest {
  project: string;
  /** New at every request, so a repeated one is announced again. */
  key: number;
  /** Used or closed: it is going away, and says nothing any more. */
  leaving?: true;
}

const MAX = 3;

export const added = (list: readonly OpenRequest[], project: string): OpenRequest[] =>
  [{ project, key: Math.max(0, ...list.map((r) => r.key)) + 1 }, ...without(list, project)].slice(0, MAX);

/** Marks the requests that `gone` tells; the same list if there is none, so a render can call it. */
export const leaving = (list: OpenRequest[], gone: (project: string) => boolean): OpenRequest[] =>
  list.some((r) => !r.leaving && gone(r.project)) ? list.map((r) => (gone(r.project) ? { ...r, leaving: true } : r)) : list;

export const without = (list: readonly OpenRequest[], project: string): OpenRequest[] => list.filter((r) => r.project !== project);
