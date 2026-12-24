// F151-11 (S151-01), F151-05 (S151-07): what a command of this user asks the live panel, as its page asks it (cookie,
// Origin, JSON): an opening code for the browser and «Restart» of a panel older than this package. The only requests are
// to http://127.0.0.1 on the panel's port; the panel itself, in panel-process.ts, opens none but the check of the project's app (panel-api.ts, checkApp).
import { readLivePanel, type PanelInfo } from "./panel-process.ts";
import { VERSION } from "./prompt.ts";
import { isNewer } from "./update.ts";

/** How long a request to the panel, and the wait for a restarted one, may take. */
const WAIT_MS = 5_000;
/** F158: the panel may wait for a page that comes back and then for its confirmation, about 6 seconds together. */
const OPEN_WAIT_MS = 10_000;
const CODE = /^[0-9a-f]{64}$/;
const codeAddress = (info: PanelInfo, code: string, project: string) => `http://127.0.0.1:${info.port}/?c=${code}#/?project=${encodeURIComponent(project)}`;

/** F151-11: a POST to a live panel as its page sends it (cookie, Origin, JSON), from a command of this user; null if it fails. */
async function askPanel(info: PanelInfo, path: string, sent: object = {}, wait = WAIT_MS): Promise<{ status: number; body: unknown } | null> {
  const origin = `http://127.0.0.1:${info.port}`;
  const token = new URL(info.url).searchParams.get("t");
  try {
    const res = await fetch(`${origin}${path}`, {
      method: "POST",
      headers: { cookie: `aigentrica_panel_${info.port}=${token}`, origin, "content-type": "application/json" },
      body: JSON.stringify(sent),
      signal: AbortSignal.timeout(wait),
    });
    return { status: res.status, body: res.headers.get("content-type")?.startsWith("application/json") ? await res.json() : undefined };
  } catch {
    return null;
  }
}

/**
 * F151-11 (S151-01): the panel's address opened on one project with a one-time code, asked to the panel as the page asks,
 * so the token goes in no process argument and in no browser history. route.ts reads `project` from the hash, which the
 * 303 keeps. Null if the panel gives no code.
 */
export async function openingAddress(info: PanelInfo, project: string): Promise<string | null> {
  const reply = await askPanel(info, "/api/panel/code");
  const code = reply?.status === 200 ? (reply.body as { code?: unknown } | undefined)?.code : undefined;
  return typeof code === "string" && CODE.test(code) ? codeAddress(info, code, project) : null;
}

/**
 * F158: asks the panel whether to open the browser on `project`. The address to open, «page» (one is open: nothing to
 * do), «shown» (an open page shows the notice), «opening» (another session is opening it); undefined for a panel that
 * does not know the request or the project, null for any other failure.
 */
export async function askToOpen(info: PanelInfo, project: string, auto: boolean): Promise<{ address: string } | "page" | "shown" | "opening" | undefined | null> {
  const reply = await askPanel(info, "/api/panel/open", { project, auto }, OPEN_WAIT_MS);
  if (reply?.status === 404) return undefined;
  const { open, code } = ((reply?.status === 200 ? reply.body : null) ?? {}) as { open?: unknown; code?: unknown };
  if (open === "browser" && typeof code === "string" && CODE.test(code)) return { address: codeAddress(info, code, project) };
  return open === "page" || open === "shown" || open === "opening" ? open : null;
}

/**
 * F151-05 (S151-07): a live panel older than this package no longer closes by itself while a page is open, so the command
 * that opens it asks it to restart into the installed version («Restart», F147-05) and waits for the new one. The panel
 * as it is if it is not older, cannot restart or the new one does not come within `wait`.
 */
export async function renewPanel(home: string, info: PanelInfo, wait = WAIT_MS): Promise<PanelInfo> {
  if (!isNewer(VERSION, info.packageVersion) || (await askPanel(info, "/api/panel/restart"))?.status !== 202) return info;
  for (const end = Date.now() + wait; Date.now() < end; ) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    const renewed = await readLivePanel(home);
    if (renewed && renewed.startedAt !== info.startedAt) return renewed;
  }
  return info;
}
