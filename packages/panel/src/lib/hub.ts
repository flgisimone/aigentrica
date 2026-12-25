// F158-09 (QA-154-04): the fixed connections of the panel, one pair for every page of the browser. Chrome grants six
// connections to an address: with two for each page the third page with a terminal waited for ever. This module runs in a
// SharedWorker (hub-worker.ts), or in the page where there is none (hub-client.ts), and keeps /api/events and, from the
// first terminal, /api/terminal/stream. Contract: aigentrica-state docs/f158-architettura.md §5; SEC-158-06..09.

/** In a registered project, or in the user's home for «New project» (F161-05): never a folder. */
export type OpenTerminal = ({ project: string } | { newProject: true }) & { shell: string; cols: number; rows: number };

/** From the page. `hello` names the Web Lock the page already holds: the hub gets it only when the page is gone. */
export type ToHub = { t: "hello"; lock: string } | { t: "open"; n: number; key: string; body: OpenTerminal } | { t: "taken"; project: string };

/** To the page. The terminal's key never leaves the hub (SEC-158-07). */
export type FromHub =
  | { t: "link"; up: boolean }
  | { t: "change" }
  | { t: "notice"; id: string; project: string }
  /** Another page has used or closed the notice for this project. */
  | { t: "taken"; project: string }
  | { t: "opened"; n: number; status: number; id: string | null; text: string }
  | { t: "term"; id: string; data: string }
  | { t: "exit"; id: string; code: number }
  /** The output stream is another one or is gone: the server has closed every terminal of the old one. */
  | { t: "dropped" };

export interface Port {
  postMessage(message: FromHub): void;
  onmessage: ((event: MessageEvent<ToHub>) => void) | null;
}

/** What the hub takes from the browser; the tests give their own. */
export interface HubEnv {
  source(url: string): Pick<EventSource, "addEventListener" | "readyState" | "close">;
  /** Resolves when the lock is free, which means that the page holding it is gone; never, without Web Locks. */
  released(lock: string): Promise<void>;
  post(path: string, key: string, body: object): Promise<{ status: number; text: string }>;
}

const CLOSED = 2;

export const browserEnv: HubEnv = {
  source: (url) => new EventSource(url),
  released: (lock) => (navigator.locks ? navigator.locks.request(lock, () => {}) : new Promise(() => {})),
  async post(path, key, body) {
    const response = await fetch(`/api/terminal/${path}`, { method: "POST", headers: { "Content-Type": "application/json", "X-AIgentrica-Terminal": key }, body: JSON.stringify(body) }).catch(() => null);
    return response ? { status: response.status, text: await response.text().catch(() => "") } : { status: 0, text: "" };
  },
};

/** Gives the function that adds a page. */
export function createHub(env: HubEnv): (port: Port) => void {
  const pages = new Set<Port>();
  /** SEC-158-08: each terminal's page, by its port: what a message declares does not count. */
  const owners = new Map<string, Port>();
  /** Output that arrives before the answer to its «open», kept only while one is on its way. */
  const early = new Map<string, FromHub[]>();
  let opening = 0;
  let up: boolean | null = null;
  /** The last key the server accepted, for the terminals of a page that is gone; dropped at a 403 (SEC-158-07). */
  let key = "";
  let stream: { id: string; source: ReturnType<HubEnv["source"]> } | null = null;
  let streamWait: Promise<string | null> | null = null;

  const all = (message: FromHub, except?: Port) => pages.forEach((page) => page !== except && page.postMessage(message));
  const link = (now: boolean) => {
    up = now;
    all({ t: "link", up });
  };
  const data = <T>(event: Event) => JSON.parse((event as MessageEvent<string>).data) as T;

  let events: ReturnType<HubEnv["source"]> | null = null;
  /**
   * The panel's events, opened again when a page arrives and they are closed: a panel started anew refuses the cookie of
   * the pages it finds (403) and the browser does not retry, but a page opened later brings the new cookie for all.
   */
  function listen(): void {
    if (events && events.readyState !== CLOSED) return;
    events = env.source("/api/events");
    events.addEventListener("open", () => link(true));
    events.addEventListener("error", () => link(false));
    events.addEventListener("change", () => all({ t: "change" }));
    events.addEventListener("notice", (e) => {
      const { id, project } = data<{ id: string; project: string }>(e);
      all({ t: "notice", id, project });
    });
  }

  /** To the page of the terminal; without one, kept while an «open» is on its way, else dropped. */
  function deliver(id: string, message: FromHub): void {
    const owner = owners.get(id);
    if (owner) owner.postMessage(message);
    else if (opening > 0) early.set(id, [...(early.get(id) ?? []), message]);
  }

  function dropped(): void {
    owners.clear();
    early.clear();
    all({ t: "dropped" });
  }

  /** The id of the output stream, opened at the first terminal; null if the server refuses it. */
  function openStream(given: string): Promise<string | null> {
    if (stream) return Promise.resolve(stream.id);
    return (streamWait ??= new Promise((resolve) => {
      const source = env.source(`/api/terminal/stream?key=${given}`);
      source.addEventListener("hello", (e) => {
        const { stream: id } = data<{ stream: string }>(e);
        // A new stream after a drop or a restart of the panel: the server closes the terminals of the old one.
        if (stream && stream.id !== id) dropped();
        stream = { id, source };
        streamWait = null;
        resolve(id);
      });
      source.addEventListener("term", (e) => {
        const { id, data: text } = data<{ id: string; data: string }>(e);
        deliver(id, { t: "term", id, data: text });
      });
      source.addEventListener("exit", (e) => {
        const { id, code } = data<{ id: string; code: number }>(e);
        deliver(id, { t: "exit", id, code });
        owners.delete(id);
      });
      source.addEventListener("error", () => {
        // A refused stream (403) does not come back; a dropped one retries by itself and says hello again.
        if (source.readyState !== CLOSED) return;
        if (stream) dropped();
        stream = null;
        streamWait = null;
        key = "";
        resolve(null);
      });
    }));
  }

  async function open(port: Port, n: number, given: string, body: OpenTerminal): Promise<void> {
    opening++;
    const streamId = await openStream(given);
    const reply = streamId ? await env.post("open", given, { stream: streamId, ...body }) : { status: 0, text: "" };
    opening--;
    if (reply.status === 201) key = given;
    else if (reply.status === 403 && key === given) key = "";
    let id: string | null = null;
    if (reply.status === 201) {
      try {
        id = (JSON.parse(reply.text) as { id: string }).id;
      } catch {
        // not the panel's answer: no terminal
      }
    }
    // SEC-158-09: the page closed while its shell was starting.
    if (id && !pages.has(port)) void env.post("close", given, { id });
    else {
      port.postMessage({ t: "opened", n, status: reply.status, id, text: id ? "" : reply.text });
      if (id) {
        owners.set(id, port);
        for (const message of early.get(id) ?? []) port.postMessage(message);
      }
    }
    if (id) early.delete(id);
    if (opening === 0) early.clear();
  }

  function leave(port: Port): void {
    pages.delete(port);
    for (const [id, owner] of owners) {
      if (owner !== port) continue;
      owners.delete(id);
      void env.post("close", key, { id });
    }
  }

  return (port) => {
    port.onmessage = ({ data: message }) => {
      if (message.t === "hello") {
        pages.add(port);
        listen();
        if (up !== null) port.postMessage({ t: "link", up });
        void env.released(message.lock).then(() => leave(port));
      } else if (message.t === "open") {
        void open(port, message.n, message.key, message.body);
      } else all({ t: "taken", project: message.project }, port);
    };
  };
}
