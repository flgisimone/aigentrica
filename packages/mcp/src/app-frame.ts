// F154-04: the project's app in the Dev Room's frame. The rules of its address and of who may frame it, pure, so the page
// (packages/panel) and the panel's process share them. SEC-154-01: the app never has the panel's origin, because the
// address is always built here as «localhost» with a port that is not the panel's; the panel answers only on 127.0.0.1.

/** What is kept of what the user wrote: port, path (with query and fragment) and https only if written. */
export interface AppAddress {
  port: number;
  path: string;
  https: boolean;
}
export type AppAddressProblem = "invalid" | "host" | "panel";

const MAX_PATH = 2000;

/** The address from its parts, wherever they come from (the field, the preferences, the page's request), or null. */
export function appAddress(port: unknown, path: unknown, https: unknown, panelPort: number): AppAddress | null {
  if (typeof port !== "number" || !Number.isInteger(port) || port < 1 || port > 65_535 || port === panelPort) return null;
  if (typeof path !== "string" || !path.startsWith("/") || path.length > MAX_PATH || /[\\\s\p{Cc}]/u.test(path)) return null;
  if (path.split(/[?#]/, 1)[0]!.includes("//")) return null;
  return { port, path, https: https === true };
}

/** The only place that writes the address of the frame: host always localhost. */
export const appUrl = ({ port, path, https }: AppAddress): string => new URL(`${https ? "https" : "http"}://localhost:${port}${path}`).href;

/**
 * What the user wrote in the field: a port («3000», «3000/app») or a localhost address. 127.0.0.1 and [::1] become
 * localhost, and `swapped` says it (SEC-154-01: on 127.0.0.1 the panel's cookies would reach the app).
 */
export function parseAppAddress(text: string, panelPort: number): { address: AppAddress; swapped: boolean } | { problem: AppAddressProblem } {
  const [, scheme, authority = "", rest = ""] = /^(?:(https?):\/\/)?([^/?#]*)(.*)$/is.exec(text.trim()) ?? [];
  const bare = scheme === undefined && /^\d+$/.test(authority);
  const [, host = "", written] = (bare ? ["", "localhost", authority] : /^(\[[^\]]*\]|[^:@[\]]*)(?::(\d+))?$/.exec(authority)) ?? [];
  if (!host) return { problem: "invalid" };
  const name = host.toLowerCase();
  const swapped = name === "127.0.0.1" || name === "[::1]";
  // «abc» alone is a mistyped port; a name with a dot, a port or a scheme is another host.
  if (name !== "localhost" && !swapped) return { problem: scheme || written || /[.[]/.test(name) ? "host" : "invalid" };
  const https = scheme?.toLowerCase() === "https";
  const port = written === undefined ? (https ? 443 : 80) : Number(written);
  if (port === panelPort) return { problem: "panel" };
  const address = appAddress(port, rest.startsWith("/") ? rest : `/${rest}`, https, panelPort);
  return address ? { address, swapped } : { problem: "invalid" };
}

/** The answer of /api/app/check (SEC-154-05): nothing of the app's text, only whether it answers and may be framed. */
export type AppCheck = { reachable: false } | { reachable: true; status: number; frame: "yes" | "no" | "unknown" };

/** One source of frame-ancestors against the panel's origin, http://127.0.0.1:<port>. */
function allowsPanel(source: string, panelPort: number): boolean {
  if (source === "*" || source === "http:") return true;
  const match = /^(?:http:\/\/)?(?:127\.0\.0\.1|\*):(\*|\d+)\/?$/.exec(source);
  return match !== null && (match[1] === "*" || match[1] === String(panelPort));
}

/**
 * Whether the app lets the panel frame it, from the headers of its answer. As browsers do: every policy with
 * frame-ancestors must allow the panel, and only without one X-Frame-Options counts (DENY and SAMEORIGIN; other values are
 * ignored). A redirect is not followed, so the page it leads to is not known.
 */
export function frameAllowed(status: number, csp: string | undefined, xFrameOptions: string | undefined, panelPort: number): "yes" | "no" | "unknown" {
  if (status >= 300 && status < 400) return "unknown";
  const ancestors = (csp ?? "")
    .toLowerCase()
    .split(",")
    .flatMap((policy) => policy.split(";").map((d) => d.trim().split(/\s+/)).find(([name]) => name === "frame-ancestors")?.slice(1).join(" ") ?? []);
  if (ancestors.length > 0) return ancestors.every((list) => list.split(" ").some((source) => allowsPanel(source, panelPort))) ? "yes" : "no";
  return /\b(deny|sameorigin)\b/i.test(xFrameOptions ?? "") ? "no" : "yes";
}
