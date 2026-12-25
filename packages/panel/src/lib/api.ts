// The panel's API (panel-process.ts, panel-api.ts): GET for the data, POST with JSON. The server checks the Origin and the
// cookie; the page sends nothing else. Since F140-06 every request names the project of the address, added here in one
// point unless the caller names one (the Workspace reads every project).
import { currentProject } from "@/lib/route";

export function withProject(path: string): string {
  const url = new URL(path, location.origin);
  if (currentProject() && !url.searchParams.has("project")) url.searchParams.set("project", currentProject());
  return url.pathname + url.search;
}

/** GET as JSON; null if the session does not answer or answers with an error. */
export async function getJson<T>(path: string): Promise<T | null> {
  const response = await fetch(withProject(path)).catch(() => null);
  if (!response?.ok) return null;
  return (await response.json().catch(() => null)) as T | null;
}

/** POST with JSON, with the project of the address if there is one (F161-23: the closed schemas of the settings refuse
 *  an empty one): the status and the body (JSON or text); status 0 if the session does not answer. */
export async function post(path: string, body: unknown, headers: Record<string, string> = {}): Promise<{ status: number; json: unknown; text: string }> {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify({ project: currentProject() || undefined, ...(body as object) }) }).catch(() => null);
  if (!response) return { status: 0, json: null, text: "" };
  const text = await response.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // A text answer: the server's error message.
  }
  return { status: response.status, json, text };
}
