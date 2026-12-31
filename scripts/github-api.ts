// GitHub's API for the scripts that run in a workflow (F179): only this repository, only api.github.com, with the
// workflow token. contribution-check.ts reads with it; bot.ts also writes comments.
import { REPO } from "./contribution-lib.ts";

const PER_PAGE = 100;

/** Reads `path` of this repository, or posts `body` to it. */
export async function github(path: string, body?: object): Promise<unknown> {
  const response = await fetch(`https://api.github.com/repos/${REPO}/${path}`, {
    method: body ? "POST" : "GET",
    headers: { accept: "application/vnd.github+json", authorization: `Bearer ${process.env.GITHUB_TOKEN}` },
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status} to ${path.replace(/\?.*/, "")}: run it again`);
  return response.json();
}

/** The rows of a list, page after page, up to `limit` pages. */
export async function pages<T>(path: string, limit: number, read: (path: string) => Promise<unknown> = github): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; page <= limit; page++) {
    const found = (await read(`${path}${path.includes("?") ? "&" : "?"}per_page=${PER_PAGE}&page=${page}`)) as T[];
    rows.push(...found);
    if (found.length < PER_PAGE) break;
  }
  return rows;
}
